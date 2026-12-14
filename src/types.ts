/** @file Public types, plus the plot/domain/view contract shared by the core and the renderers. */

/** Reference to a series: either its 0-based index or its `id`. */
export type Ref = number | string;

/** Padding `[top, right, bottom, left]` in CSS pixels. */
export type Padding = [number, number, number, number];

/** Number → label formatter. */
export type Format = (value: number) => string;

/**
 * Axis coordinate scale.
 *
 * - `'linear'` — continuous numeric.
 * - `'time'` — epoch-ms treated as continuous; tick labels are calendar-aware.
 * - `'band'` — categorical positions. Reserved for the bar chart; the
 *   transform throws a descriptive error until then.
 */
export type ScaleType = 'linear' | 'time' | 'band';

/**
 * How a series renders a `NaN` (missing) sample.
 *
 * - `'break'` (default): lifts the pen — no line/fill crosses the gap.
 * - `'connect'`: skips the missing sample so its neighbours join directly.
 * - `'zero'`: treats the missing sample as `0` for rendering only.
 */
export type GapMode = 'break' | 'connect' | 'zero';

/** Visual style shared by {@link Series} and {@link Options.defaults}. */
export interface Style {
  /** Line / dot colour. */
  color?: string;
  /** Line stroke width (AreaChart: top stroke width). */
  width?: number;
  /** Line dash pattern, e.g. `[8, 4]`. */
  dash?: number[];
  /** Area fill colour. Defaults to the series colour. */
  fill?: string;
  /** Area fill opacity 0–1. */
  opacity?: number;
  /** Scatter dot radius. */
  radius?: number;
  /** How `NaN` samples render. */
  gaps?: GapMode;
  /** Tooltip value formatter. Wins over {@link Tooltip.y}. */
  format?: Format;
}

/** One series. Style fields fall back to `defaults`, then `palette`, then built-ins. */
export interface Series extends Style {
  /** Stable unique id — accepted anywhere an index is. */
  id?: string;
  /** Display name for the legend and tooltip. */
  name: string;
  /** Y axis this series maps to. Default `'left'`. */
  axis?: 'left' | 'right';
  /** Stack group. Series sharing a value render cumulatively (AreaChart). */
  stack?: string;
  /** Fixed Y lower bound for this series only. */
  min?: number;
  /** Fixed Y upper bound for this series only. */
  max?: number;
  /** Excluded from render, domain, legend, and crosshair. */
  hidden?: boolean;
}

/** X axis scale and labels. */
export interface XAxis {
  /** Coordinate scale. Default `'linear'`. */
  type?: ScaleType;
  /** Approximate tick count. Default `8`. */
  ticks?: number;
  /** Tick label formatter. */
  format?: Format;
  /** IANA time zone for the built-in time formatter (`type: 'time'`). */
  zone?: string;
}

/** Y axis labels and range (shared by left and right axes). */
export interface YAxis {
  /** Approximate tick count. Default `6`. */
  ticks?: number;
  /** Tick label formatter. */
  format?: Format;
  /** Fixed lower bound. `undefined` = auto. */
  min?: number;
  /** Fixed upper bound. `undefined` = auto. */
  max?: number;
}

/** Label font. */
export interface Font {
  /** Size in CSS pixels. Default `11`. */
  size?: number;
  /** CSS font family. */
  family?: string;
}

/** Chart chrome colours. */
export interface Theme {
  background?: string;
  text?: string;
  axis?: string;
  grid?: string;
  crosshair?: string;
  font?: Font;
}

/** Crosshair line and marker. */
export interface Crosshair {
  /** Guide line width. Default `1`. */
  width?: number;
  /** Hover marker radius. Default `4`. */
  radius?: number;
}

/** Crosshair tooltip formatting. */
export interface Tooltip {
  /** X row formatter. Defaults to a time-aware formatter on time axes. */
  x?: Format;
  /** Value formatter. {@link Style.format} wins when set on the series. */
  y?: (value: number, series: Series) => string;
}

/** Chart configuration shared by every chart type. */
export interface Options {
  /** One entry per series. Defaults to a single unnamed series. */
  series?: Series[];
  /** Style applied to every series that does not set the field itself. */
  defaults?: Style;
  /** Colours assigned by series index to series without a `color`. */
  palette?: string[];
  x?: XAxis;
  y?: YAxis;
  theme?: Theme;
  crosshair?: Crosshair;
  tooltip?: Tooltip;
  /** Streaming window size. `> 0` enables `push`/`frame`; `0` = snapshot mode. */
  window?: number;
  /** Coalesce pushes into one `requestAnimationFrame` draw. */
  auto?: boolean;
  /** Chart-wide `NaN` rendering. Default `'break'`. */
  gaps?: GapMode;
  padding?: Padding;
}

/** {@link ScatterChart} options. */
export interface ScatterOptions extends Options {
  /** Max dots per series before stride thinning. Default `2000`. */
  limit?: number;
}

/** Runtime patch for `update()`. Groups merge field by field. */
export type Patch<O extends Options = Options> = Partial<O>;

/**
 * Visible X window set by `zoom()`, wheel, or pan.
 *
 * `fit` (default `true`) scales Y to the samples inside `[from, to]`;
 * `false` keeps Y bound to the full-data extent. `y.min`/`y.max` still win.
 */
export interface View {
  from: number;
  to: number;
  fit?: boolean;
}

/**
 * Values for `frame(x, values)`: an array (by series index), a `Map` keyed by
 * {@link Ref}, or a record keyed by series id. Absent series carry their last
 * value forward.
 */
export type Frame = readonly number[] | ReadonlyMap<Ref, number> | Record<string, number>;

/** Payload of the `frame` event. */
export interface FrameEvent {
  /** Series that received a value (including carry-forward). */
  updated: number;
  /** Whether the frame triggered a render. */
  render: boolean;
}

/** Event payloads by name. */
export interface Events {
  frame: FrameEvent;
  zoom: View;
  destroy: Record<string, never>;
}

export type EventName = keyof Events;

export type Listener<K extends EventName> = (ev: Events[K]) => void;

// ---- Render contract (not exported) ----------------------------------------

/** Plot area in CSS pixels, padding already applied. */
export interface PlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Domain {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

/**
 * Columnar series window. Logical index `[0, count)` starts at physical slot
 * `head` and wraps at `cap` in streaming mode; x is sorted in logical order.
 */
export interface SeriesView extends Domain {
  readonly xArr: Float64Array<ArrayBufferLike>;
  readonly yArr: Float64Array<ArrayBufferLike>;
  readonly head: number;
  readonly count: number;
  readonly cap: number;
  physOf(logical: number): number;
  /** Largest logical index whose x ≤ `target`, clamped to `[0, count-1]`. */
  bracketLogical(target: number): number;
}
