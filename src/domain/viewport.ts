/**
 * @file Pure X-window math for zoom, pan and streaming reclamp.
 * Every function returns a new range or `null` (no window: show the full extent).
 */

import type { View } from '../types.ts';

export interface Range {
  from: number;
  to: number;
}

/** Fit `[from, to]` inside `extent`, keeping its width. `null` when it covers the whole extent. */
export function fit(from: number, to: number, extent: Range | null): Range | null {
  if (!extent) return { from, to };
  if (from <= extent.from && to >= extent.to) return null;
  if (from < extent.from) {
    to = Math.min(extent.to, to + (extent.from - from));
    from = extent.from;
  }
  if (to > extent.to) {
    from = Math.max(extent.from, from - (to - extent.to));
    to = extent.to;
  }
  return { from, to };
}

/**
 * Scale `current` by `factor` around `anchor` (`< 1` zooms in), clipped to `extent`.
 * `null` when the result covers the whole extent; `undefined` when it would be degenerate.
 */
export function scale(current: Range, extent: Range, anchor: number, factor: number): Range | null | undefined {
  const from = anchor - (anchor - current.from) * factor;
  const to = anchor + (current.to - anchor) * factor;
  if (from >= to) return undefined;
  if (from <= extent.from && to >= extent.to) return null;
  const clipped = { from: Math.max(from, extent.from), to: Math.min(to, extent.to) };
  return clipped.from < clipped.to ? clipped : undefined;
}

/** Shift `current` by `dx` data units, sliding back inside `extent` at the edges. */
export function shift(current: Range, extent: Range, dx: number): Range | undefined {
  let from = current.from + dx;
  let to = current.to + dx;
  if (from < extent.from) {
    to += extent.from - from;
    from = extent.from;
  }
  if (to > extent.to) {
    from -= to - extent.to;
    to = extent.to;
  }
  from = Math.max(from, extent.from);
  to = Math.min(to, extent.to);
  return from < to ? { from, to } : undefined;
}

/**
 * Keep `view` inside `extent` after the data moved. Returns `view` itself when
 * nothing changed, `null` when the window no longer makes sense (no data, or
 * wider than the data), otherwise the slid window.
 */
export function follow(view: View, extent: Range | null): View | null {
  if (!extent) return null;
  if (view.to - view.from >= extent.to - extent.from) return null;
  const next = shift(view, extent, 0);
  if (!next || (next.from === view.from && next.to === view.to)) return view;
  return { ...view, from: next.from, to: next.to };
}
