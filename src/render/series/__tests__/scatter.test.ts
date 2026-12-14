import { describe, it, expect } from 'vitest';
import { createMockCtx } from '../../../test/ctx-mock.ts';
import { renderScatter } from '../scatter.ts';
import { line } from '../../../test/fixtures.ts';

function makeView(xs: number[], ys: number[]) {
  const xArr = new Float64Array(xs) as unknown as Float64Array<ArrayBufferLike>;
  const yArr = new Float64Array(ys) as unknown as Float64Array<ArrayBufferLike>;
  return {
    xArr,
    yArr,
    head: 0,
    count: xs.length,
    cap: xs.length,
    xMin: xs[0] ?? 0,
    xMax: xs[xs.length - 1] ?? 0,
    yMin: Math.min(...ys),
    yMax: Math.max(...ys),
    physOf: (i: number) => i,
    // Real bracketLogical: largest logical index with x ≤ target, clamped
    // to [0, n-1]. Matches SeriesStore.bracketLogical so the render-window
    // windowing helper produces the same iteration bounds it would in prod.
    bracketLogical: (t: number) => {
      const n = xs.length;
      if (n === 0) return 0;
      if (t <= xs[0]) return 0;
      if (t >= xs[n - 1]) return n - 1;
      let lo = 0;
      let hi = n - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >>> 1;
        if (xs[mid] <= t) lo = mid;
        else hi = mid - 1;
      }
      return lo;
    },
  };
}

const plot = { x: 50, y: 30, w: 400, h: 200 };
const base = line({ color: '#f00', opacity: 0.15, radius: 4 });

describe('renderScatter', () => {
  it('série vazia não desenha nada', () => {
    const mc = createMockCtx();
    renderScatter(mc, makeView([], []), plot, base, 2000);
    expect(mc.calls.beginPath).toBe(0);
    expect(mc.calls.fill).toBe(0);
  });

  it('N < limit: desenha todos os pontos', () => {
    const mc = createMockCtx();
    const xs = [0, 50, 100];
    const ys = [10, 50, 90];
    renderScatter(mc, makeView(xs, ys), plot, base, 2000);
    expect(mc.calls.beginPath).toBe(1);
    expect(mc.calls.fill).toBe(1);
    expect(mc.calls.arc.length).toBe(3);
  });

  it('N > limit: stride thinning reduz pontos (step=2)', () => {
    const mc = createMockCtx();
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < 5000; i++) {
      xs.push(i);
      ys.push(Math.random() * 100);
    }
    // limit=2000 => step = floor(5000/2000) = 2 => ~2500 pontos
    // stride thinning desenha a cada step pontos, não exatamente limit
    const limit = 2000;
    const expectedStep = Math.floor(5000 / limit);
    const expectedCount = Math.ceil(5000 / expectedStep);
    renderScatter(mc, makeView(xs, ys), plot, base, limit);
    expect(mc.calls.beginPath).toBe(1);
    expect(mc.calls.fill).toBe(1);
    expect(mc.calls.arc.length).toBe(expectedCount);
  });

  describe('gaps', () => {
    it('"break" (padrão): NaN não desenha um dot', () => {
      const mc = createMockCtx();
      renderScatter(mc, makeView([0, 50, 100], [10, NaN, 90]), plot, base, 2000);
      expect(mc.calls.arc.length).toBe(2);
    });

    it('"connect": NaN também não desenha um dot (idêntico a "break" no scatter)', () => {
      const mc = createMockCtx();
      const connectTrace = line({ color: '#f00', opacity: 0.15, radius: 4, gaps: 'connect' });
      renderScatter(mc, makeView([0, 50, 100], [10, NaN, 90]), plot, connectTrace, 2000);
      expect(mc.calls.arc.length).toBe(2);
    });

    it('"zero": NaN desenha um dot em y=0', () => {
      const mc = createMockCtx();
      const zeroTrace = line({ color: '#f00', opacity: 0.15, radius: 4, gaps: 'zero' });
      renderScatter(mc, makeView([0, 50, 100], [10, NaN, 90]), plot, zeroTrace, 2000);
      expect(mc.calls.arc.length).toBe(3);
    });
  });
});
