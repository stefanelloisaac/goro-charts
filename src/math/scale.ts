/**
 * @file Data ↔ pixel transforms. `'time'` is epoch-ms, so it shares the linear
 * math; `'band'` is not implemented yet. Zero-width ranges collapse to the origin.
 */

import type { Domain, PlotRect, ScaleType } from '../types.ts';

function linear(scaleType?: ScaleType): void {
  if (scaleType === 'band') throw new Error('[goro-charts] band scale is not implemented');
}

export function xToPx(x: number, d: Domain, plot: PlotRect, scaleType?: ScaleType): number {
  linear(scaleType);
  const range = d.xMax - d.xMin;
  if (range <= 0) return plot.x;
  return plot.x + ((x - d.xMin) / range) * plot.w;
}

/** Y grows downward. */
export function yToPx(y: number, d: Domain, plot: PlotRect): number {
  const range = d.yMax - d.yMin;
  if (range <= 0) return plot.y;
  return plot.y + (1 - (y - d.yMin) / range) * plot.h;
}

export function pxToX(px: number, d: Domain, plot: PlotRect, scaleType?: ScaleType): number {
  linear(scaleType);
  const range = d.xMax - d.xMin;
  if (range <= 0) return d.xMin;
  return d.xMin + ((px - plot.x) / plot.w) * range;
}
