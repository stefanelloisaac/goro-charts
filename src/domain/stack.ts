/** @file Stack groups: which series stack together and their cumulative sums. */

import type { SeriesStore } from '../data/series-store.ts';
import type { Trace } from '../config/resolve.ts';

export interface Groups {
  /** Stack id → member series indices, in declaration order. */
  groups: Map<string, number[]>;
  /** Indices of series that belong to a group with 2+ members. */
  stacked: Set<number>;
}

export interface Sums {
  /** Cumulative positive contributions, or `null` when there are none. */
  pos: Float64Array | null;
  /** Cumulative negative contributions, or `null` when there are none. */
  neg: Float64Array | null;
}

/** Groups traces by `stack`, optionally restricted to one Y axis. */
export function group(traces: readonly Trace[], axis?: 'left' | 'right'): Groups {
  const groups = new Map<string, number[]>();
  const stacked = new Set<number>();
  for (let i = 0; i < traces.length; i++) {
    const { stack } = traces[i];
    if (!stack || (axis && traces[i].axis !== axis)) continue;
    const members = groups.get(stack);
    if (members) members.push(i);
    else groups.set(stack, [i]);
  }
  for (const members of groups.values()) {
    if (members.length >= 2) for (const i of members) stacked.add(i);
  }
  return { groups, stacked };
}

/** Warns when a stack group spans both Y axes. */
export function check(traces: readonly Trace[]): void {
  for (const [stack, members] of group(traces).groups) {
    const first = traces[members[0]];
    for (const i of members) {
      if (traces[i].axis === first.axis) continue;
      console.warn(
        `[goro-charts] stack group "${stack}" mixes axis ${first.axis} (series ${members[0]}) and ${traces[i].axis} (series ${i}). ` +
          `All series in a stack group must share the same axis.`,
      );
    }
  }
}

/**
 * Sums the visible members of a stack group point by point. Positive and
 * negative values accumulate on separate tracks so they never cancel out;
 * NaN gaps contribute nothing. Members whose length differs from the first
 * visible member are skipped (warned once per `warned` key).
 */
export function accumulate(
  stores: readonly SeriesStore[],
  traces: readonly Trace[],
  members: readonly number[],
  warned: Set<string>,
): Sums {
  const visible = members.filter((i) => !traces[i].hidden);
  if (visible.length === 0) return { pos: null, neg: null };

  const n = stores[visible[0]].count;
  if (n === 0) return { pos: null, neg: null };

  for (const i of visible) {
    const count = stores[i].count;
    if (count === n || count === 0) continue;
    const key = `${visible.join(',')}:${i}:${count}:${n}`;
    if (warned.has(key)) continue;
    warned.add(key);
    console.warn(
      `[goro-charts] stack accumulation skipped series ${i}: count=${count} doesn't match group length ${n}.`,
    );
  }

  const pos = new Float64Array(n);
  const neg = new Float64Array(n);
  let hasPos = false;
  let hasNeg = false;

  for (const i of visible) {
    const s = stores[i];
    if (s.count !== n) continue;
    let p = s.head;
    let toWrap = s.cap - s.head;
    for (let j = 0; j < n; j++) {
      const v = s.yArr[p];
      if (v > 0) {
        pos[j] += v;
        hasPos = true;
      } else if (v < 0) {
        neg[j] += v;
        hasNeg = true;
      }
      if (--toWrap === 0) {
        p = 0;
        toWrap = s.cap;
      } else p++;
    }
  }
  return { pos: hasPos ? pos : null, neg: hasNeg ? neg : null };
}
