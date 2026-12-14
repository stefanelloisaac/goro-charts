/** @file Screen-reader output: canvas aria-label, live crosshair region, motion preference. */

import type { SeriesStore } from '../data/series-store.ts';
import type { Trace } from '../config/resolve.ts';
import type { Hit } from '../render/overlay/crosshair.ts';
import { formatNumber } from '../math/format.ts';

const HIDDEN = 'position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;';

/** Creates the polite live region next to the canvas; `null` without a DOM parent. */
export function region(canvas: HTMLCanvasElement): HTMLElement | null {
  const parent = canvas.parentElement;
  if (!parent || typeof document === 'undefined') return null;
  const el = document.createElement('div');
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('aria-atomic', 'true');
  el.style.cssText = HIDDEN;
  parent.appendChild(el);
  return el;
}

/** `Chart: CPU 42, Mem 70` — last value of every visible series. */
export function label(traces: readonly Trace[], stores: readonly SeriesStore[]): string {
  const parts: string[] = [];
  for (let i = 0; i < traces.length; i++) {
    if (traces[i].hidden || stores[i].count === 0) continue;
    parts.push(`${traces[i].name} ${formatNumber(stores[i].last)}`);
  }
  return parts.length === 0 ? 'Chart: no data' : `Chart: ${parts.join(', ')}`;
}

/** `CPU: 42, Mem: 70` — values under the crosshair. */
export function announce(hits: readonly Hit[]): string {
  return hits.map((h) => `${h.label}: ${formatNumber(h.yVal)}`).join(', ');
}

/** Subscribes to `prefers-reduced-motion`; returns the unsubscribe function. */
export function motion(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia('(prefers-reduced-motion: reduce)');
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}
