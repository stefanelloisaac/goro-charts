/**
 * @file Public options → fully filled internal config.
 *
 * Series style precedence: series → `defaults` → `palette` (colour only) → built-in.
 */

import { DEFAULTS, STYLE } from './defaults.ts';
import type {
  Crosshair,
  Font,
  Format,
  GapMode,
  Padding,
  ScaleType,
  ScatterOptions,
  Series,
  Theme,
  Tooltip,
  XAxis,
  YAxis,
} from '../types.ts';

export interface Config {
  padding: Padding;
  x: XAxis & { type: ScaleType; ticks: number };
  y: YAxis & { ticks: number };
  theme: Required<Omit<Theme, 'font'>> & { font: Required<Font> };
  crosshair: Required<Crosshair>;
  tooltip: Tooltip;
  window: number;
  auto: boolean;
  gaps: GapMode;
  limit: number;
}

/** A series with every style field filled. */
export interface Trace {
  id?: string;
  name: string;
  color: string;
  width: number;
  dash?: number[];
  fill: string;
  opacity: number;
  radius: number;
  gaps: GapMode;
  format?: Format;
  axis: 'left' | 'right';
  stack?: string;
  min?: number;
  max?: number;
  hidden: boolean;
  /** The public series, handed to `tooltip.y`. */
  series: Series;
}

export function resolve(o: ScatterOptions): Config {
  const d = DEFAULTS;
  return {
    padding: o.padding ?? d.padding,
    x: { ...d.x, ...o.x },
    y: { ...d.y, ...o.y },
    theme: { ...d.theme, ...o.theme, font: { ...d.theme.font, ...o.theme?.font } },
    crosshair: { ...d.crosshair, ...o.crosshair },
    tooltip: { ...o.tooltip },
    window: o.window ?? d.window,
    auto: o.auto ?? d.auto,
    gaps: o.gaps ?? d.gaps,
    limit: o.limit ?? d.limit,
  };
}

export function trace(series: Series, index: number, o: ScatterOptions): Trace {
  const def = o.defaults ?? {};
  const palette = o.palette?.length ? o.palette[index % o.palette.length] : undefined;
  const color = series.color ?? def.color ?? palette ?? STYLE.color;
  return {
    id: series.id,
    name: series.name,
    color,
    width: series.width ?? def.width ?? STYLE.width,
    dash: series.dash ?? def.dash,
    fill: series.fill ?? def.fill ?? color,
    opacity: series.opacity ?? def.opacity ?? STYLE.opacity,
    radius: series.radius ?? def.radius ?? STYLE.radius,
    gaps: series.gaps ?? def.gaps ?? o.gaps ?? DEFAULTS.gaps,
    format: series.format ?? def.format,
    axis: series.axis ?? 'left',
    stack: series.stack,
    min: series.min,
    max: series.max,
    hidden: series.hidden ?? false,
    series,
  };
}
