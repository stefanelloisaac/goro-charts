import { describe, it, expect } from 'vitest';
import { createMockCtx } from '../../../test/ctx-mock.ts';
import { renderGrid, renderAxes } from '../axes.ts';
import { TickCache } from '../../../math/tick-cache.ts';
import { config } from '../../../test/fixtures.ts';

const plot = { x: 50, y: 30, w: 400, h: 200 };
const opts = config();

describe('renderGrid', () => {
  it('desenha linhas tracejadas + frame', () => {
    const mc = createMockCtx();
    const d = { xMin: 0, xMax: 100, yMin: 0, yMax: 100 };
    renderGrid(mc, d, plot, opts);
    // beginPath: 1 para hLines, 1 para vLines, strokeRect não precisa de beginPath
    expect(mc.calls.beginPath).toBe(2);
    // strokeRect deve ter sido chamado
    expect(mc.calls.strokeRect.length).toBe(1);
    expect(mc.calls.strokeRect[0]).toEqual([50, 30, 400, 200]);
  });

  it('domínio degenerado não lança', () => {
    const mc = createMockCtx();
    const d = { xMin: 50, xMax: 50, yMin: 50, yMax: 50 };
    expect(() => renderGrid(mc, d, plot, opts)).not.toThrow();
  });
});

describe('renderAxes', () => {
  it('renderiza labels Y no lado esquerdo e X abaixo', () => {
    const mc = createMockCtx();
    const d = { xMin: 0, xMax: 100, yMin: 0, yMax: 100 };
    renderAxes(mc, d, plot, opts, 'left');
    // Deve ter chamado fillText para cada tick Y + X
    expect(mc.calls.fillText.length).toBeGreaterThanOrEqual(4);
  });

  it('renderiza labels Y no lado direito', () => {
    const mc = createMockCtx();
    const d = { xMin: 0, xMax: 100, yMin: 0, yMax: 100 };
    renderAxes(mc, d, plot, opts, 'right');
    // Apenas Y ticks (sem X ticks no lado direito)
    // textAlign deve ser 'left' para o lado direito
    expect(mc.state.textAlign).toBe('left');
  });

  it('usa ticks do eixo direito quando recebe TickCache', () => {
    const mc = createMockCtx();
    const left = { xMin: 0, xMax: 100, yMin: 0, yMax: 100 };
    const right = { xMin: 0, xMax: 100, yMin: 1000, yMax: 2000 };
    const cache = new TickCache();
    cache.refresh(left, right, opts.x, opts.y);

    renderAxes(mc, right, plot, opts, 'right', cache);

    expect(mc.calls.fillText.map(([label]) => label)).toEqual(cache.yRightLabels);
  });

  it('x.type "time" formata os labels X como data/hora', () => {
    const mc = createMockCtx();
    const timeOpts = config({ x: { type: 'time', zone: 'UTC' } });
    const d = { xMin: Date.UTC(2026, 0, 1), xMax: Date.UTC(2026, 0, 2), yMin: 0, yMax: 100 };
    renderAxes(mc, d, plot, timeOpts, 'left');
    const texts = mc.calls.fillText.map((t) => t[0]);
    // Y labels são numéricos ("0".."100"); X labels não devem sê-lo puramente numérico.
    const xLabels = texts.filter((t) => Number.isNaN(Number(t)));
    expect(xLabels.length).toBeGreaterThan(0);
  });

  it('x.format customizado sobrescreve o formatador padrão', () => {
    const mc = createMockCtx();
    const customOpts = config({ x: { format: (v) => `X${v}` } });
    const d = { xMin: 0, xMax: 100, yMin: 0, yMax: 100 };
    renderAxes(mc, d, plot, customOpts, 'left');
    const texts = mc.calls.fillText.map((t) => t[0]);
    expect(texts.some((t) => t.startsWith('X'))).toBe(true);
  });

  it('y.format customizado sobrescreve o formatador padrão', () => {
    const mc = createMockCtx();
    const customOpts = config({ y: { format: (v) => `Y${v}` } });
    const d = { xMin: 0, xMax: 100, yMin: 0, yMax: 100 };
    renderAxes(mc, d, plot, customOpts, 'left');
    const texts = mc.calls.fillText.map((t) => t[0]);
    expect(texts.some((t) => t.startsWith('Y'))).toBe(true);
  });
});
