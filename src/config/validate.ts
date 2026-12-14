/** @file Normalizes user options, warning about each value it repairs. Never mutates the input. */

import type { GapMode, Options, Padding, ScaleType, Series } from '../types.ts';

const SCALES: readonly ScaleType[] = ['linear', 'time', 'band'];
const GAPS: readonly GapMode[] = ['break', 'connect', 'zero'];

function warn(message: string): void {
  console.warn(`[goro-charts] ${message}`);
}

export function validate<O extends Options>(o: O): O {
  const fixes: Options = {};

  if (o.window !== undefined && o.window < 0) {
    warn(`window must be >= 0, got ${o.window}. Using 0.`);
    fixes.window = 0;
  }
  const size = o.theme?.font?.size;
  if (size !== undefined && size < 6) {
    warn(`font size ${size} is very small. Minimum recommended: 6.`);
  }
  if (o.padding?.some((p) => p < 0)) {
    warn(`padding values must be >= 0, got [${o.padding}]. Clamping to 0.`);
    fixes.padding = o.padding.map((p) => Math.max(0, p)) as Padding;
  }
  const y = o.y;
  if (y?.min !== undefined && y.max !== undefined && y.min >= y.max) {
    warn(`y.min (${y.min}) must be < y.max (${y.max}). Swapping.`);
    fixes.y = { ...y, min: y.max, max: y.min };
  }
  if (o.x?.type !== undefined && !SCALES.includes(o.x.type)) {
    warn(`x.type "${o.x.type}" is invalid. Using "linear".`);
    fixes.x = { ...o.x, type: 'linear' };
  }
  if (o.gaps !== undefined && !GAPS.includes(o.gaps)) {
    warn(`gaps "${o.gaps}" is invalid. Using "break".`);
    fixes.gaps = 'break';
  }
  if (o.series) fixes.series = o.series.map(series);
  return { ...o, ...fixes };
}

function series(s: Series, i: number): Series {
  const out: Series = { ...s };
  if (!s.name || s.name.trim() === '') {
    warn(`series[${i}] name is empty. Using "Series ${i}".`);
    out.name = `Series ${i}`;
  }
  if (s.axis !== undefined && s.axis !== 'left' && s.axis !== 'right') {
    warn(`series[${i}] has invalid axis "${s.axis}". Using "left".`);
    out.axis = 'left';
  }
  if (s.gaps !== undefined && !GAPS.includes(s.gaps)) {
    warn(`series[${i}] has invalid gaps "${s.gaps}". Using the chart default.`);
    delete out.gaps;
  }
  return out;
}
