/** @file Applies an `update()` patch: groups merge field by field, everything else is replaced. */

import type { Options } from '../types.ts';

function group<T extends object>(base: T | undefined, patch: T | undefined): T | undefined {
  return patch ? { ...base, ...patch } : base;
}

export function merge<O extends Options>(base: O, patch: Partial<O>): O {
  const theme = group(base.theme, patch.theme);
  return {
    ...base,
    ...patch,
    defaults: group(base.defaults, patch.defaults),
    x: group(base.x, patch.x),
    y: group(base.y, patch.y),
    theme: theme && { ...theme, font: group(base.theme?.font, patch.theme?.font) },
    crosshair: group(base.crosshair, patch.crosshair),
    tooltip: group(base.tooltip, patch.tooltip),
  };
}
