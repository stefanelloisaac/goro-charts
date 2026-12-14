/**
 * @file Tick values and labels, recomputed only when the tick set or the
 * axis formatting changes. Labels are cached per tick value, so a sliding
 * window reformats only the ticks that just appeared.
 */

import { generateTicks, generateTimeTicks, type TimeTickUnit } from './ticks.ts';
import { formatNumber, formatTimeTick } from './format.ts';
import type { Domain } from '../types.ts';
import type { Config } from '../config/resolve.ts';

type X = Config['x'];
type Y = Config['y'];

/** Cache keys at a point in time, compared to detect drift. */
export interface TickCacheSnapshot {
  xKey: string;
  yLeftKey: string;
  yRightKey: string;
  formatSig: string;
}

/** X tick values (and the time unit, for time axes) for a domain. */
export function xTicks(d: Domain, x: X): { values: number[]; unit?: TimeTickUnit } {
  if (x.type === 'time') return generateTimeTicks(d.xMin, d.xMax, x.ticks);
  return { values: generateTicks(d.xMin, d.xMax, x.ticks) };
}

/** Label for one X tick: `x.format`, then the time-aware default, then a plain number. */
export function xLabel(value: number, unit: TimeTickUnit | undefined, x: X): string {
  if (x.format) return x.format(value);
  if (x.type === 'time' && unit) return formatTimeTick(value, unit, x.zone);
  return formatNumber(value);
}

/** Label for one Y tick: `y.format` or a plain number. */
export function yLabel(value: number, y: Y): string {
  return y.format ? y.format(value) : formatNumber(value);
}

function signature(x: X, y: Y): string {
  return [x.type, x.zone ?? '', x.format?.toString() ?? '', y.format?.toString() ?? '', x.ticks, y.ticks].join('|');
}

function tickKey(values: number[], sig: string, axis: 'x' | 'yl' | 'yr'): string {
  return values.join(',') + '|' + sig + '|' + axis;
}

export class TickCache {
  private _xTicks: number[] = [];
  private _xUnit: TimeTickUnit | undefined;
  private _yLeftTicks: number[] = [];
  private _yRightTicks: number[] = [];

  private _xLabels: string[] = [];
  private _yLeftLabels: string[] = [];
  private _yRightLabels: string[] = [];

  private xLabelByTick = new Map<string, string>();
  private yLeftLabelByTick = new Map<string, string>();
  private yRightLabelByTick = new Map<string, string>();

  private _lastXKey = '';
  private _lastYLeftKey = '';
  private _lastYRightKey = '';
  private _lastFormatSig = '';

  get xTicks(): readonly number[] {
    return this._xTicks;
  }
  get xUnit(): TimeTickUnit | undefined {
    return this._xUnit;
  }
  get xLabels(): readonly string[] {
    return this._xLabels;
  }
  get yLeftTicks(): readonly number[] {
    return this._yLeftTicks;
  }
  get yLeftLabels(): readonly string[] {
    return this._yLeftLabels;
  }
  get yRightTicks(): readonly number[] {
    return this._yRightTicks;
  }
  get yRightLabels(): readonly string[] {
    return this._yRightLabels;
  }

  /**
   * Recompute ticks and labels for the current domains. `right` is `null`
   * without a right axis. Returns which axes changed tick sets.
   */
  refresh(
    left: Domain,
    right: Domain | null,
    x: X,
    y: Y,
  ): { xChanged: boolean; yLeftChanged: boolean; yRightChanged: boolean } {
    const sig = signature(x, y);
    const sigChanged = sig !== this._lastFormatSig;
    if (sigChanged) {
      this.xLabelByTick.clear();
      this.yLeftLabelByTick.clear();
      this.yRightLabelByTick.clear();
    }

    const { values: xValues, unit: xUnit } = xTicks(left, x);
    const xKey = tickKey(xValues, sig, 'x');
    const xChanged = sigChanged || xKey !== this._lastXKey;

    const yLeftTicks = generateTicks(left.yMin, left.yMax, y.ticks);
    const yLeftKey = tickKey(yLeftTicks, sig, 'yl');
    const yLeftChanged = sigChanged || yLeftKey !== this._lastYLeftKey;

    let yRightTicks: number[] = [];
    let yRightKey = '';
    let yRightChanged = false;
    if (right) {
      yRightTicks = generateTicks(right.yMin, right.yMax, y.ticks);
      yRightKey = tickKey(yRightTicks, sig, 'yr');
      yRightChanged = sigChanged || yRightKey !== this._lastYRightKey;
    }

    if (xChanged) this._xLabels = xValues.map((v) => this.labelX(v, xUnit, x));
    if (yLeftChanged) this._yLeftLabels = yLeftTicks.map((v) => this.labelY(v, y, this.yLeftLabelByTick));
    if (yRightChanged) this._yRightLabels = yRightTicks.map((v) => this.labelY(v, y, this.yRightLabelByTick));

    this._xTicks = xValues;
    this._xUnit = xUnit;
    this._yLeftTicks = yLeftTicks;
    this._yRightTicks = yRightTicks;
    this._lastXKey = xKey;
    this._lastYLeftKey = yLeftKey;
    this._lastYRightKey = yRightKey;
    this._lastFormatSig = sig;

    return { xChanged, yLeftChanged, yRightChanged };
  }

  snapshotKeys(): TickCacheSnapshot {
    return {
      xKey: this._lastXKey,
      yLeftKey: this._lastYLeftKey,
      yRightKey: this._lastYRightKey,
      formatSig: this._lastFormatSig,
    };
  }

  keysChanged(before: TickCacheSnapshot): boolean {
    return (
      this._lastXKey !== before.xKey ||
      this._lastYLeftKey !== before.yLeftKey ||
      this._lastYRightKey !== before.yRightKey ||
      this._lastFormatSig !== before.formatSig
    );
  }

  /** Force a full recompute on the next refresh. */
  invalidate(): void {
    this._lastXKey = '';
    this._lastYLeftKey = '';
    this._lastYRightKey = '';
    this._lastFormatSig = '';
    this.xLabelByTick.clear();
    this.yLeftLabelByTick.clear();
    this.yRightLabelByTick.clear();
  }

  private labelX(value: number, unit: TimeTickUnit | undefined, x: X): string {
    const key = `${value}|${unit ?? ''}`;
    let label = this.xLabelByTick.get(key);
    if (label === undefined) {
      label = xLabel(value, unit, x);
      this.xLabelByTick.set(key, label);
    }
    return label;
  }

  private labelY(value: number, y: Y, labels: Map<string, string>): string {
    const key = String(value);
    let label = labels.get(key);
    if (label === undefined) {
      label = yLabel(value, y);
      labels.set(key, label);
    }
    return label;
  }
}
