/** @file Reusable {@link SeriesView} bound to a store with chart-specific bounds, so draws don't allocate. */

import type { SeriesView } from '../types.ts';

export class Slot implements SeriesView {
  xArr!: Float64Array<ArrayBufferLike>;
  yArr!: Float64Array<ArrayBufferLike>;
  head = 0;
  count = 0;
  cap = 0;
  xMin = 0;
  xMax = 0;
  yMin = 0;
  yMax = 0;
  private store!: SeriesView;

  /** Rebinds in place; `y` replaces the store's Y array (stacked cumulative sums). */
  bind(
    store: SeriesView,
    xMin: number,
    xMax: number,
    yMin: number,
    yMax: number,
    y: Float64Array<ArrayBufferLike> = store.yArr,
  ): this {
    this.store = store;
    this.xArr = store.xArr;
    this.yArr = y;
    this.head = store.head;
    this.count = store.count;
    this.cap = store.cap;
    this.xMin = xMin;
    this.xMax = xMax;
    this.yMin = yMin;
    this.yMax = yMax;
    return this;
  }

  physOf(logical: number): number {
    return this.store.physOf(logical);
  }

  bracketLogical(target: number): number {
    return this.store.bracketLogical(target);
  }
}
