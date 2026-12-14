/** @file Built-in values for every option. `y.min`/`y.max` stay unset (auto). */

import { DARK } from './presets.ts';
import type { Config } from './resolve.ts';

/** Series style used when neither the series, `defaults`, nor `palette` sets a field. */
export const STYLE = {
  color: '#4ea8ff',
  width: 1.5,
  opacity: 0.15,
  radius: 4,
} as const;

export const DEFAULTS: Config = {
  padding: [16, 16, 32, 56],
  x: { type: 'linear', ticks: 8 },
  y: { ticks: 6 },
  theme: { ...DARK, font: { size: 11, family: 'system-ui, -apple-system, sans-serif' } },
  crosshair: { width: 1, radius: 4 },
  tooltip: {},
  window: 0,
  auto: false,
  gaps: 'break',
  limit: 2000,
};
