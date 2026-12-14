/** @file Default number and time labels for axes and the tooltip. */

import type { TimeTickUnit } from './ticks.ts';

/** Integers as-is, extreme magnitudes exponential, `toPrecision(3)` below 1, else two decimals. */
export function formatNumber(n: number): string {
  if (Number.isInteger(n)) return n.toFixed(0);
  const abs = Math.abs(n);
  if ((abs >= 1e6 || (abs <= 1e-4 && abs > 0)) && isFinite(n)) return n.toExponential(2);
  if (abs >= 1) return n.toFixed(2);
  return n.toPrecision(3);
}

function intl(unit: TimeTickUnit): Intl.DateTimeFormatOptions {
  switch (unit) {
    case 'ms':
    case 'second':
      return { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' };
    case 'minute':
    case 'hour':
      return { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
    case 'day':
    case 'week':
      return { month: 'short', day: 'numeric' };
    case 'month':
    case 'quarter':
      return { month: 'short', year: 'numeric' };
    case 'year':
      return { year: 'numeric' };
  }
}

/** Formats epoch-ms at the grain of the tick's calendar unit, keeping labels coherent across redraws. */
export function formatTimeTick(ms: number, unit: TimeTickUnit, timeZone?: string): string {
  return new Intl.DateTimeFormat(undefined, { timeZone, ...intl(unit) }).format(ms);
}
