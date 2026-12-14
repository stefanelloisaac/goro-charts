/**
 * @file Logical index window of a view restricted to `[xMin, xMax]`, so
 * renderers skip samples that would be clipped anyway.
 */

import type { SeriesView } from '../types.ts';

/** Walk `iStart..iEnd` from physical slot `pStart`, wrapping after `toWrapStart` steps. Empty when `iEnd < iStart`. */
export interface RenderWindow {
  iStart: number;
  iEnd: number;
  pStart: number;
  toWrapStart: number;
}

/** Includes one sample past each edge so entry/exit segments slope into the plot border. */
export function resolveRenderWindow(view: SeriesView, xMin: number, xMax: number): RenderWindow {
  const n = view.count;
  const empty: RenderWindow = { iStart: 0, iEnd: -1, pStart: view.head, toWrapStart: view.cap - view.head };
  if (n === 0) return empty;

  // Degenerate domains (single sample, all-NaN series) still render the whole series.
  if (!(xMax > xMin) || !Number.isFinite(xMin) || !Number.isFinite(xMax)) {
    return { iStart: 0, iEnd: n - 1, pStart: view.head, toWrapStart: view.cap - view.head };
  }

  let iStart = view.bracketLogical(xMin);
  let iEnd = view.bracketLogical(xMax) + 1;
  if (iStart > 0) iStart -= 1;
  if (iEnd > n - 1) iEnd = n - 1;
  if (iStart > iEnd) return empty;

  const pStart = view.physOf(iStart);
  return { iStart, iEnd, pStart, toWrapStart: view.cap - pStart };
}
