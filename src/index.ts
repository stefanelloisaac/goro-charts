/** @file Public entry point; everything else is internal. */

export { LineChart } from './charts/line.ts';
export { AreaChart } from './charts/area.ts';
export { ScatterChart } from './charts/scatter.ts';
export { DARK, LIGHT } from './config/presets.ts';
export type {
  Options,
  ScatterOptions,
  Patch,
  Series,
  Style,
  Ref,
  XAxis,
  YAxis,
  Theme,
  Font,
  Crosshair,
  Tooltip,
  Format,
  Padding,
  View,
  Frame,
  FrameEvent,
  Events,
  EventName,
  Listener,
  ScaleType,
  GapMode,
} from './types.ts';
export type { Hit } from './render/overlay/crosshair.ts';
