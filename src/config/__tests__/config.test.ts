import { afterEach, describe, expect, it, vi } from 'vitest';
import { merge } from '../merge.ts';
import { validate } from '../validate.ts';
import { resolve, trace } from '../resolve.ts';
import { system } from '../system.ts';
import { DEFAULTS } from '../defaults.ts';
import { DARK, LIGHT } from '../presets.ts';
import type { Options } from '../../types.ts';

describe('merge', () => {
  it('merges groups field by field', () => {
    const base: Options = { y: { min: 0, ticks: 4 }, theme: { text: 'red', font: { size: 10 } } };
    const out = merge(base, { y: { max: 100 }, theme: { font: { family: 'mono' } } });
    expect(out.y).toEqual({ min: 0, ticks: 4, max: 100 });
    expect(out.theme).toEqual({ text: 'red', font: { size: 10, family: 'mono' } });
  });

  it('replaces series, palette and padding', () => {
    const base: Options = { series: [{ name: 'a' }], palette: ['#000'], padding: [1, 1, 1, 1] };
    const out = merge(base, { series: [{ name: 'b' }], palette: ['#fff'], padding: [2, 2, 2, 2] });
    expect(out.series).toEqual([{ name: 'b' }]);
    expect(out.palette).toEqual(['#fff']);
    expect(out.padding).toEqual([2, 2, 2, 2]);
  });

  it('does not mutate its inputs', () => {
    const base: Options = { y: { min: 0 } };
    merge(base, { y: { max: 1 } });
    expect(base).toEqual({ y: { min: 0 } });
  });
});

describe('validate', () => {
  afterEach(() => vi.restoreAllMocks());

  it('normalizes invalid values with a warning, without mutating the input', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const input = {
      window: -1,
      padding: [-1, 2, 3, 4],
      y: { min: 10, max: 5 },
      x: { type: 'bogus' },
      gaps: 'bogus',
      series: [{ name: '', axis: 'up', gaps: 'nope' }],
    } as unknown as Options;
    const snapshot = structuredClone(input);
    const out = validate(input);
    expect(input).toEqual(snapshot);
    expect(out.window).toBe(0);
    expect(out.padding).toEqual([0, 2, 3, 4]);
    expect(out.y).toMatchObject({ min: 5, max: 10 });
    expect(out.x?.type).toBe('linear');
    expect(out.gaps).toBe('break');
    expect(out.series?.[0]).toEqual({ name: 'Series 0', axis: 'left' });
    expect(warn).toHaveBeenCalled();
  });

  it('passes valid options through silently', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const input: Options = { window: 10, series: [{ name: 'a', axis: 'right' }] };
    expect(validate(input)).toEqual(input);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('resolve', () => {
  it('fills every group from the defaults', () => {
    expect(resolve({})).toEqual(DEFAULTS);
  });

  it('keeps user values over defaults', () => {
    const config = resolve({ x: { ticks: 3 }, theme: { ...LIGHT, font: { size: 14 } }, window: 50, limit: 10 });
    expect(config.x).toEqual({ type: 'linear', ticks: 3 });
    expect(config.theme.background).toBe(LIGHT.background);
    expect(config.theme.font).toEqual({ size: 14, family: DEFAULTS.theme.font.family });
    expect(config.window).toBe(50);
    expect(config.limit).toBe(10);
  });
});

describe('trace', () => {
  it('applies series → defaults → palette → built-in precedence', () => {
    const options: Options = { defaults: { width: 3 }, palette: ['#a', '#b'] };
    expect(trace({ name: 's', color: '#c' }, 0, options).color).toBe('#c');
    expect(trace({ name: 's' }, 1, options).color).toBe('#b');
    expect(trace({ name: 's' }, 2, options).color).toBe('#a');
    expect(trace({ name: 's' }, 0, { defaults: { color: '#d' }, palette: ['#a'] }).color).toBe('#d');
    expect(trace({ name: 's' }, 0, options).width).toBe(3);
    expect(trace({ name: 's', width: 1 }, 0, options).width).toBe(1);
  });

  it('defaults fill to the series colour and gaps to the chart', () => {
    const t = trace({ name: 's', color: '#c' }, 0, { gaps: 'zero' });
    expect(t.fill).toBe('#c');
    expect(t.gaps).toBe('zero');
    expect(t.axis).toBe('left');
    expect(t.hidden).toBe(false);
  });

  it('keeps the public series for tooltip.y', () => {
    const series = { name: 's' };
    expect(trace(series, 0, {}).series).toBe(series);
  });
});

describe('system', () => {
  afterEach(() => vi.unstubAllGlobals());

  function media(active: string): void {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === active }));
  }

  it('returns the theme unchanged without preferences', () => {
    media('');
    const theme = DEFAULTS.theme;
    expect(system(theme)).toBe(theme);
  });

  it('uses system colours under forced-colors', () => {
    media('(forced-colors: active)');
    expect(system(DEFAULTS.theme)).toMatchObject({ background: 'Canvas', text: 'CanvasText', grid: 'GrayText' });
  });

  it('boosts only the default dark grid/text under prefers-contrast', () => {
    media('(prefers-contrast: more)');
    const boosted = system(DEFAULTS.theme);
    expect(boosted.grid).not.toBe(DARK.grid);
    expect(boosted.text).not.toBe(DARK.text);
    const custom = system({ ...DEFAULTS.theme, grid: 'red' });
    expect(custom.grid).toBe('red');
  });
});
