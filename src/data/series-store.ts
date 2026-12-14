/**
 * @file One series' samples behind a single {@link SeriesView} contract.
 *
 * Snapshot mode (`set`) holds the arrays with head = 0; streaming mode
 * (`push`/`extend`) keeps a {@link RingBuffer} and mirrors its geometry.
 */

import { RingBuffer } from './ring-buffer.ts';
import type { SeriesView } from '../types.ts';

export class SeriesStore implements SeriesView {
  xArr: Float64Array<ArrayBufferLike> = new Float64Array();
  yArr: Float64Array<ArrayBufferLike> = new Float64Array();
  head = 0;
  count = 0;
  cap = 0;
  xMin = 0;
  xMax = 0;
  yMin = 0;
  yMax = 0;

  private ring: RingBuffer | null = null;

  get streaming(): boolean {
    return this.ring !== null;
  }

  /** Most recent y, or `NaN` when empty. */
  get last(): number {
    if (this.count === 0) return NaN;
    return this.yArr[this.physOf(this.count - 1)];
  }

  /** Enter streaming mode with a window of `size` samples, or resize it keeping the newest. */
  stream(size: number): void {
    if (size < 1) throw new Error('window must be >= 1');
    if (this.ring) this.ring.resize(size);
    else this.ring = new RingBuffer(size);
    this.syncFromRing();
  }

  /**
   * Replace the data and leave streaming mode. Arrays are copied unless
   * `borrow` is set, in which case the caller must not mutate them afterwards.
   */
  set(x: Float64Array<ArrayBufferLike>, y: Float64Array<ArrayBufferLike>, borrow = false): void {
    validateSnapshot(x, y);

    this.ring = null;
    this.xArr = borrow ? x : new Float64Array(x);
    this.yArr = borrow ? y : new Float64Array(y);
    this.head = 0;
    this.count = x.length;
    this.cap = x.length;
    this.xMin = x[0];
    this.xMax = x[x.length - 1];

    let yMin = Infinity;
    let yMax = -Infinity;
    for (let i = 0; i < y.length; i++) {
      const v = y[i];
      if (Number.isNaN(v)) continue;
      if (v < yMin) yMin = v;
      if (v > yMax) yMax = v;
    }
    if (yMin === Infinity) yMin = yMax = 0;
    this.applyExtent(yMin, yMax);
  }

  push(x: number, y: number): void {
    const r = this.requireRing();
    if (!Number.isFinite(x)) throw new Error(`push x=${x} is not finite`);
    if (r.count > 0 && x < r.xLast) {
      throw new Error(`push x=${x} is < last x=${r.xLast}; x must be monotonically increasing`);
    }
    if (!isFiniteOrNaN(y)) throw new Error(`push y=${y} is not finite`);
    r.push(x, y);
    this.syncFromRing();
  }

  /** Push many samples. The whole batch is validated first, so a rejected batch changes nothing. */
  extend(xs: ArrayLike<number>, ys: ArrayLike<number>): void {
    const r = this.requireRing();
    if (xs.length !== ys.length) throw new Error('xs and ys must have same length');
    const k = xs.length;
    if (k === 0) return;
    for (let i = 0; i < k; i++) {
      if (!Number.isFinite(xs[i])) throw new Error(`xs[${i}]=${xs[i]} is not finite`);
      if (i > 0 && xs[i] < xs[i - 1]) {
        throw new Error(
          `xs not monotonically increasing at batch index ${i}: xs[${i}]=${xs[i]} < xs[${i - 1}]=${xs[i - 1]}`,
        );
      }
      if (!isFiniteOrNaN(ys[i])) throw new Error(`ys[${i}]=${ys[i]} is not finite`);
    }
    for (let i = 0; i < k; i++) r.push(xs[i], ys[i]);
    this.syncFromRing();
  }

  clear(): void {
    if (this.ring) {
      this.ring.clear();
      this.syncFromRing();
    } else {
      this.head = this.count = this.cap = 0;
      this.xArr = new Float64Array();
      this.yArr = new Float64Array();
    }
  }

  physOf(logical: number): number {
    const p = this.head + logical;
    return p >= this.cap ? p - this.cap : p;
  }

  bracketLogical(target: number): number {
    const n = this.count;
    let lo = 0;
    let hi = n - 1;
    if (target <= this.xArr[this.physOf(0)]) return 0;
    if (target >= this.xArr[this.physOf(hi)]) return hi;
    while (lo < hi) {
      const mid = (lo + hi + 1) >>> 1;
      if (this.xArr[this.physOf(mid)] <= target) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  private requireRing(): RingBuffer {
    if (!this.ring) throw new Error('push() requires the chart to be created with { window }');
    return this.ring;
  }

  private syncFromRing(): void {
    const r = this.ring!;
    this.xArr = r.x;
    this.yArr = r.y;
    this.head = r.head;
    this.count = r.count;
    this.cap = r.cap;
    if (r.count > 0) {
      this.xMin = r.xFirst;
      this.xMax = r.xLast;
      this.applyExtent(r.yMin, r.yMax);
    }
  }

  /** A flat range is widened by ±1 so the series stays visible. */
  private applyExtent(yMin: number, yMax: number): void {
    if (yMax - yMin === 0) {
      this.yMin = yMin - 1;
      this.yMax = yMax + 1;
    } else {
      this.yMin = yMin;
      this.yMax = yMax;
    }
  }
}

function validateSnapshot(x: Float64Array<ArrayBufferLike>, y: Float64Array<ArrayBufferLike>): void {
  if (x.length !== y.length) {
    throw new Error(`x and y length mismatch: x.length=${x.length}, y.length=${y.length}`);
  }
  if (x.length === 0) throw new Error('data arrays must not be empty');
  if (!Number.isFinite(x[0])) throw new Error(`x[0]=${x[0]} is not finite`);
  for (let i = 1; i < x.length; i++) {
    if (!Number.isFinite(x[i])) throw new Error(`x[${i}]=${x[i]} is not finite`);
    if (x[i] < x[i - 1]) {
      throw new Error(`x not monotonically increasing at index ${i}: x[${i}]=${x[i]} < x[${i - 1}]=${x[i - 1]}`);
    }
  }
  for (let i = 0; i < y.length; i++) {
    if (!isFiniteOrNaN(y[i])) throw new Error(`y[${i}]=${y[i]} is not finite`);
  }
}

/** `NaN` marks a gap and is accepted; `±Infinity` would corrupt the scale. */
function isFiniteOrNaN(v: number): boolean {
  return Number.isFinite(v) || Number.isNaN(v);
}
