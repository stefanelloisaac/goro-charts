/** @file Adapts the resolved theme to the OS accessibility preferences. */

import { DARK } from './presets.ts';
import type { Config } from './resolve.ts';

const CONTRAST = { grid: 'rgba(255,255,255,0.25)', text: 'rgba(255,255,255,0.8)' } as const;

function matches(query: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(query).matches;
}

export function system(theme: Config['theme']): Config['theme'] {
  if (matches('(forced-colors: active)')) {
    return {
      ...theme,
      background: 'Canvas',
      text: 'CanvasText',
      grid: 'GrayText',
      axis: 'GrayText',
      crosshair: 'GrayText',
    };
  }
  if (matches('(prefers-contrast: more)')) {
    return {
      ...theme,
      grid: theme.grid === DARK.grid ? CONTRAST.grid : theme.grid,
      text: theme.text === DARK.text ? CONTRAST.text : theme.text,
    };
  }
  return theme;
}
