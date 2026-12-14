/** @file TickCache: hit/miss, format drift, snapshot/keysChanged and dual-Y isolation. */

import { describe, it, expect } from 'vitest';
import { TickCache } from '../tick-cache.ts';
import type { Config } from '../../config/resolve.ts';
import type { Domain } from '../../types.ts';

const BASE: Domain = { xMin: 0, xMax: 100, yMin: 0, yMax: 50 };
const X: Config['x'] = { type: 'linear', ticks: 5 };
const Y: Config['y'] = { ticks: 5 };

describe('TickCache', () => {
  it('primeiro refresh é sempre miss', () => {
    const cache = new TickCache();
    const r = cache.refresh(BASE, null, X, Y);
    expect(r.xChanged).toBe(true);
    expect(r.yLeftChanged).toBe(true);
    expect(r.yRightChanged).toBe(false);
  });

  it('segundo refresh com mesmo domínio é hit', () => {
    const cache = new TickCache();
    cache.refresh(BASE, null, X, Y);
    const r = cache.refresh(BASE, null, X, Y);
    expect(r.xChanged).toBe(false);
    expect(r.yLeftChanged).toBe(false);
  });

  it('domínio diferente → miss', () => {
    const cache = new TickCache();
    cache.refresh(BASE, null, X, Y);
    const r = cache.refresh({ xMin: 0, xMax: 200, yMin: 0, yMax: 100 }, null, X, Y);
    expect(r.xChanged).toBe(true);
    expect(r.yLeftChanged).toBe(true);
  });

  it('mesmo domínio mas format diferente → miss', () => {
    const cache = new TickCache();
    cache.refresh(BASE, null, X, Y);
    const r = cache.refresh(BASE, null, { ...X, format: (v) => `${v}ms` }, Y);
    expect(r.xChanged).toBe(true);
  });

  it('dual-Y: right axis isolado', () => {
    const cache = new TickCache();
    const right: Domain = { xMin: 0, xMax: 100, yMin: -10, yMax: 10 };
    expect(cache.refresh(BASE, right, X, Y).yRightChanged).toBe(true);
    expect(cache.refresh(BASE, right, X, Y).yRightChanged).toBe(false);
  });

  it('labels são strings formatadas', () => {
    const cache = new TickCache();
    cache.refresh(BASE, null, X, Y);
    expect(cache.xLabels.length).toBeGreaterThan(0);
    expect(cache.yLeftLabels.length).toBeGreaterThan(0);
    expect(cache.xLabels.every((l) => l.length > 0)).toBe(true);
  });

  it('reutiliza labels por valor quando o conjunto de ticks muda parcialmente', () => {
    let calls = 0;
    const x: Config['x'] = {
      ...X,
      format: (v) => {
        calls++;
        return `X${v}`;
      },
    };
    const cache = new TickCache();
    cache.refresh({ ...BASE, xMin: 0, xMax: 100 }, null, x, Y);
    const first = calls;

    cache.refresh({ ...BASE, xMin: 20, xMax: 120 }, null, x, Y);

    expect(calls).toBe(first + 1);
  });

  it('snapshotKeys + keysChanged', () => {
    const cache = new TickCache();
    cache.refresh(BASE, null, X, Y);
    const snap = cache.snapshotKeys();
    expect(cache.keysChanged(snap)).toBe(false);

    cache.invalidate();
    expect(cache.keysChanged(snap)).toBe(true);
  });

  it('invalidate força refresh completo no próximo refresh', () => {
    const cache = new TickCache();
    cache.refresh(BASE, null, X, Y);
    cache.invalidate();
    const r = cache.refresh(BASE, null, X, Y);
    expect(r.xChanged).toBe(true);
    expect(r.yLeftChanged).toBe(true);
  });
});
