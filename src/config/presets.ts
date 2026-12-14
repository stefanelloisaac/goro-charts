/** @file Ready-made themes: `new LineChart(canvas, { theme: LIGHT })`. */

import type { Theme } from '../types.ts';

/** Dark theme (the default). */
export const DARK = {
  background: '#111',
  text: 'rgba(255,255,255,0.5)',
  axis: 'rgba(255,255,255,0.25)',
  grid: 'rgba(255,255,255,0.08)',
  crosshair: 'rgba(255,255,255,0.3)',
} as const satisfies Theme;

/** Light theme. */
export const LIGHT = {
  background: '#fff',
  text: 'rgba(0,0,0,0.55)',
  axis: 'rgba(0,0,0,0.18)',
  grid: 'rgba(0,0,0,0.08)',
  crosshair: 'rgba(0,0,0,0.18)',
} as const satisfies Theme;
