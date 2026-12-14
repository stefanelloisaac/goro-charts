/** @file Grid domains for the left and right Y axes and the shared X range. */

import type { Domain, View } from '../types.ts';
import type { SeriesStore } from '../data/series-store.ts';
import type { Trace } from '../config/resolve.ts';
import { accumulate, type Groups } from './stack.ts';

type Axis = 'left' | 'right';

/** Everything the domain needs to know about the current series. */
export interface Source {
  stores: readonly SeriesStore[];
  traces: readonly Trace[];
  groups: Record<Axis, Groups>;
  /** Whether any trace uses the right Y axis. */
  right: boolean;
}

/** User-pinned Y bounds; either side may be open. */
export interface Bounds {
  min?: number;
  max?: number;
}

/** Margin kept around streaming and zoomed extents so peaks don't touch the frame. */
const MARGIN = 0.05;
/** Headroom added when snapshot data outgrows the pinned grid. */
const GROWTH = 0.1;

const empty = (): Domain => ({ xMin: 0, xMax: 1, yMin: 0, yMax: 1 });

/**
 * Owns the grid domains. Priority, highest first:
 * 1. a user view (zoom) fixes X and, unless `fit` is false, fits Y to the window;
 * 2. streaming recomputes the extent every tick so the grid follows the window;
 * 3. snapshot data pins the grid on first draw and only grows it afterwards.
 * User `y.min` / `y.max` override the automatic Y in every regime.
 */
export class Grid {
  readonly left: Domain = empty();
  readonly right: Domain = empty();
  /** Snapshot grid has been anchored; cleared when data or layout is replaced. */
  pinned = false;
  private readonly warned = new Set<string>();

  update(src: Source, view: View | null, bounds: Bounds): void {
    if (src.stores.every((_, i) => !visible(src, i))) return;

    const fixed = bounds.min !== undefined || bounds.max !== undefined;
    const streaming = src.stores.some((s) => s.streaming);

    if (view) {
      const margin = streaming ? MARGIN : 0;
      this.fill(src, this.left, 'left', margin);
      if (src.right) this.fill(src, this.right, 'right', margin);
      if (view.fit !== false) {
        this.fit(src, this.left, 'left', view, margin);
        if (src.right) this.fit(src, this.right, 'right', view, margin);
      }
      this.left.xMin = this.right.xMin = view.from;
      this.left.xMax = this.right.xMax = view.to;
      this.bound(bounds);
      this.pinned = true;
      return;
    }

    if (streaming && !fixed) {
      this.fill(src, this.left, 'left', MARGIN);
      if (src.right) this.fill(src, this.right, 'right', MARGIN);
      this.spanX(src);
      this.pinned = true;
      return;
    }

    if (!this.pinned) {
      this.fill(src, this.left, 'left', 0);
      if (src.right) this.fill(src, this.right, 'right', 0);
      this.bound(bounds);
      this.spanX(src);
      this.pinned = true;
      return;
    }

    this.spanX(src);
    if (fixed) return;
    this.grow(src, this.left, 'left');
    if (src.right) this.grow(src, this.right, 'right');
  }

  /** Forgets the anchored grid and the stack warnings; the next update re-anchors. */
  reset(): void {
    this.pinned = false;
    this.warned.clear();
  }

  /** Cumulative sums of a stack group, warning once per misaligned member. */
  accumulate(src: Source, members: readonly number[]) {
    return accumulate(src.stores, src.traces, members, this.warned);
  }

  private bound({ min, max }: Bounds): void {
    if (min !== undefined) this.left.yMin = this.right.yMin = min;
    if (max !== undefined) this.left.yMax = this.right.yMax = max;
  }

  /** Full-data extent of one axis, stacked groups included. */
  private fill(src: Source, d: Domain, axis: Axis, margin: number): void {
    d.xMin = Infinity;
    d.xMax = -Infinity;
    d.yMin = Infinity;
    d.yMax = -Infinity;
    const { groups, stacked } = src.groups[axis];

    for (const members of groups.values()) {
      if (members.length < 2) continue;
      const { pos, neg } = this.accumulate(src, members);
      if (!pos && !neg) continue;
      for (const i of members) {
        if (!visible(src, i)) continue;
        const s = src.stores[i];
        if (s.xMin < d.xMin) d.xMin = s.xMin;
        if (s.xMax > d.xMax) d.xMax = s.xMax;
      }
      if (pos) extend(d, pos);
      if (neg) extend(d, neg);
    }

    for (let i = 0; i < src.stores.length; i++) {
      if (stacked.has(i) || !visible(src, i) || src.traces[i].axis !== axis) continue;
      const s = src.stores[i];
      if (s.xMin < d.xMin) d.xMin = s.xMin;
      if (s.xMax > d.xMax) d.xMax = s.xMax;
      if (s.yMin < d.yMin) d.yMin = s.yMin;
      if (s.yMax > d.yMax) d.yMax = s.yMax;
    }

    if (margin > 0 && d.yMax > d.yMin) {
      const pad = (d.yMax - d.yMin) * margin;
      d.yMin -= pad;
      d.yMax += pad;
    }
  }

  /** Fits Y to the samples inside the view; keeps the full extent when the window is empty. */
  private fit(src: Source, d: Domain, axis: Axis, view: View, margin: number): void {
    const y = windowed(src, axis, view.from, view.to);
    if (!y) return;
    const pad = margin > 0 && y.max > y.min ? (y.max - y.min) * margin : 0;
    d.yMin = y.min - pad;
    d.yMax = y.max + pad;
  }

  /** Grows Y (never shrinks) when data leaves the pinned grid. */
  private grow(src: Source, d: Domain, axis: Axis): void {
    const range = d.yMax - d.yMin || 1;
    const { groups, stacked } = src.groups[axis];
    let lo = Infinity;
    let hi = -Infinity;

    for (const members of groups.values()) {
      if (members.length < 2) continue;
      const { pos, neg } = this.accumulate(src, members);
      for (const sums of [pos, neg]) {
        if (!sums) continue;
        for (let j = 0; j < sums.length; j++) {
          if (sums[j] < lo) lo = sums[j];
          if (sums[j] > hi) hi = sums[j];
        }
      }
    }

    for (let i = 0; i < src.stores.length; i++) {
      if (stacked.has(i) || !visible(src, i) || src.traces[i].axis !== axis) continue;
      const s = src.stores[i];
      if (s.yMin < lo) lo = s.yMin;
      if (s.yMax > hi) hi = s.yMax;
    }

    let changed = false;
    if (lo < d.yMin) {
      d.yMin = lo - range * GROWTH;
      changed = true;
    }
    if (hi > d.yMax) {
      d.yMax = hi + range * GROWTH;
      changed = true;
    }
    if (!changed) return;

    d.xMin = Infinity;
    d.xMax = -Infinity;
    for (let i = 0; i < src.stores.length; i++) {
      if (!visible(src, i) || src.traces[i].axis !== axis) continue;
      const s = src.stores[i];
      if (s.xMin < d.xMin) d.xMin = s.xMin;
      if (s.xMax > d.xMax) d.xMax = s.xMax;
    }
  }

  /** Shared X range across every visible series. */
  private spanX(src: Source): void {
    let xMin = Infinity;
    let xMax = -Infinity;
    for (let i = 0; i < src.stores.length; i++) {
      if (!visible(src, i)) continue;
      const s = src.stores[i];
      if (s.xMin < xMin) xMin = s.xMin;
      if (s.xMax > xMax) xMax = s.xMax;
    }
    if (xMin > xMax) return;
    this.left.xMin = this.right.xMin = xMin;
    this.left.xMax = this.right.xMax = xMax;
  }
}

/** A series takes part in domain, legend and hit testing when shown and non-empty. */
export function visible(src: Pick<Source, 'stores' | 'traces'>, i: number): boolean {
  return !src.traces[i].hidden && src.stores[i].count > 0;
}

function extend(d: Domain, values: Float64Array): void {
  for (let j = 0; j < values.length; j++) {
    if (values[j] < d.yMin) d.yMin = values[j];
    if (values[j] > d.yMax) d.yMax = values[j];
  }
}

/**
 * Y extent of one axis restricted to `[from, to]`. Stacked groups count only
 * when every member is visible and aligned; a stacked window always includes 0.
 */
function windowed(src: Source, axis: Axis, from: number, to: number): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  let found = false;
  const { groups, stacked } = src.groups[axis];

  for (let i = 0; i < src.stores.length; i++) {
    if (stacked.has(i) || !visible(src, i) || src.traces[i].axis !== axis) continue;
    const s = src.stores[i];
    const end = s.bracketLogical(to);
    for (let j = s.bracketLogical(from); j <= end; j++) {
      const y = s.yArr[s.physOf(j)];
      if (!Number.isFinite(y)) continue;
      if (y < min) min = y;
      if (y > max) max = y;
      found = true;
    }
  }

  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const count = src.stores[members[0]].count;
    if (count <= 0 || members.some((i) => !visible(src, i) || src.stores[i].count !== count)) continue;

    const first = src.stores[members[0]];
    const start = first.bracketLogical(from);
    const end = first.bracketLogical(to);
    if (start > end) continue;

    const n = end - start + 1;
    const pos = new Float64Array(n);
    const neg = new Float64Array(n);
    for (const i of members) {
      const s = src.stores[i];
      let p = s.physOf(start);
      let toWrap = s.cap - p;
      for (let j = 0; j < n; j++) {
        const v = s.yArr[p];
        if (Number.isFinite(v)) {
          if (v >= 0) pos[j] += v;
          else neg[j] += v;
        }
        if (--toWrap === 0) {
          p = 0;
          toWrap = s.cap;
        } else p++;
      }
    }
    for (let j = 0; j < n; j++) {
      if (pos[j] > max) max = pos[j];
      if (neg[j] < min) min = neg[j];
    }
    found = true;
    if (min > 0) min = 0;
    if (max < 0) max = 0;
  }

  return found ? { min, max } : null;
}
