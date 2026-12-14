# Goro Charts

[![CI](https://github.com/stefanelloisaac/goro-charts/actions/workflows/ci.yml/badge.svg)](https://github.com/stefanelloisaac/goro-charts/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/goro-charts.svg)](https://www.npmjs.com/package/goro-charts)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

**[Live demo →](https://stefanelloisaac.github.io/goro-charts/)**

<p align="center">
  <img
    src="./src/assets/gorocharts-avatar.png"
    alt="GoroCharts mascot"
    width="180"
  />
</p>

Minimal high-performance chart engine. **Canvas 2D only. Zero runtime dependencies. Framework-agnostic.** Inspired by [uPlot](https://github.com/leeoniya/uPlot) — small, fast, and covers only what you need.

- **LineChart** — batched polyline with per-pixel-column min/max decimation
- **AreaChart** — filled region below the line with the same decimation path
- **ScatterChart** — stride-thinned scatter plot, one circle per sampled point
- **Multi-series** — one chart, many series, each with its own colour, width, fill, dash, and Y-axis
- **Dual Y-axis** — left and right domains, independent scales per series
- **Stacked area** — series sharing a `stack` id render cumulatively
- **Fixed Y range** — lock the grid with `y: { min, max }` (ideal for 0–100 % dashboards)
- **Time axis** — calendar-aware ticks for epoch-ms X values, custom tick/tooltip formatters
- **Missing data** — `NaN` gaps with `break` / `connect` / `zero` rendering modes
- Columnar `Float64Array` data per series (no object-per-point overhead)
- Streaming ring mode with O(1) append and O(1) sliding-window min/max via monotonic deques
- Dashed, boxed grid with a locked domain that expands but never shrinks — a real visual anchor
- `devicePixelRatio`-aware for sharp retina rendering
- Layered offscreen rendering — streaming redraws only the series layer, crosshair repaint never touches data
- Built-in legend and multi-series crosshair with an interpolated tooltip card
- `frame()` — atomically stream one sample per series with automatic carry-forward
- Typed events (`frame`, `zoom`, `destroy`) with add/remove listeners
- Wheel zoom, drag pan, and two-finger pinch out of the box (Pointer Events, touch-aware); auto-Y rescales to the visible window
- `ResizeObserver` auto-sizing, `rAF`-coalesced auto-draw

```bash
npm install goro-charts
```

---

## Quick start

```ts
import { LineChart } from 'goro-charts';

const canvas = document.querySelector('canvas') as HTMLCanvasElement;

const chart = new LineChart(canvas, {
  series: [
    { id: 'cpu', name: 'CPU', color: '#4ea8ff' },
    { id: 'temp', name: 'Temp', color: '#ffb454', width: 1.2 },
  ],
  window: 2000,
  auto: true,
});

chart.push('cpu', 0, 52); // CPU  @ x=0
chart.push('temp', 0, 38); // Temp @ x=0

chart.push('cpu', [1, 2, 3], [55, 58, 57]);
chart.push('temp', [1, 2, 3], [39, 40, 39]);
```

The whole configuration surface at a glance:

```ts
const options: Options = {
  series: [
    { id: 'cpu', name: 'CPU', color: '#4ea8ff', width: 2 },
    { id: 'mem', name: 'Mem', color: '#ffb454', dash: [4, 2], axis: 'right', min: 0, max: 100 },
  ],
  x: { type: 'time', ticks: 8, zone: 'UTC' },
  y: { ticks: 6, min: 0, format: (v) => `${v}%` },
  theme: DARK,
  crosshair: { width: 1, radius: 4 },
  tooltip: { y: (v, s) => `${s.name}: ${v.toFixed(1)}` },
  window: 1000,
  auto: true,
  gaps: 'break',
};
```

---

## Series model

Every chart holds one or more series. Each series owns its visual identity:

```ts
// signature
import type { Series, Style } from 'goro-charts';

interface Style {
  /** Line stroke, scatter dot, crosshair dot, and legend swatch colour. */
  color?: string;
  /** Line stroke width (AreaChart: top stroke width). */
  width?: number;
  /** Line dash pattern, e.g. [8, 4]. */
  dash?: number[];
  /** Area fill colour (AreaChart). Defaults to the series colour. */
  fill?: string;
  /** Area fill opacity 0–1 (AreaChart). */
  opacity?: number;
  /** Scatter dot radius (ScatterChart). */
  radius?: number;
  /** How NaN samples render. */
  gaps?: 'break' | 'connect' | 'zero';
  /** Tooltip value formatter for this series. */
  format?: (value: number) => string;
}

interface Series extends Style {
  /** Stable unique identifier — accepted anywhere a series index is. */
  id?: string;
  /** Display name for the legend and crosshair tooltip. */
  name: string;
  /** Which Y axis this series maps to. Default 'left'. */
  axis?: 'left' | 'right';
  /** Stack group id — series sharing one id render cumulatively (AreaChart). */
  stack?: string;
  /** Fixed Y lower bound for this series only. */
  min?: number;
  /** Fixed Y upper bound for this series only. */
  max?: number;
  /** Exclude the series from render, domain, legend, and crosshair. Toggle with show/hide. */
  hidden?: boolean;
}
```

Style resolves per field in this order: **series → `defaults` → `palette` (colour only, `palette[i % length]`) → built-in**. When `series` is omitted a single default series is created automatically.

```ts
new LineChart(canvas, {
  defaults: { width: 2, gaps: 'connect' },
  palette: ['#4ea8ff', '#52d4a0', '#ffb454'],
  series: [{ name: 'A' }, { name: 'B' }, { name: 'C', color: '#f07167', width: 1 }],
});
```

---

## Chart types

### `LineChart`

```ts
// signature
new LineChart(canvas, options?: Options)
```

Each series is drawn as a single batched polyline. When the dataset is dense (more than 2× the plot width in samples) the renderer auto-switches to per-pixel-column min/max decimation — the visual envelope of the signal — so 500k points render as ~width vertical segments with no aliasing. Multiple series are drawn in config order, each with its own colour.

### `AreaChart`

```ts
// signature
new AreaChart(canvas, options?: Options)
```

Each series is drawn as a filled region below the line plus a top stroke. The area fill and the stroke are separate paths; only the visible top line is stroked (the bottom and side closure edges are never painted). `fill` and `opacity` are per-series. Set `opacity: 0` on a series to render it as a plain line overlay inside an area chart.

```ts
const chart = new AreaChart(canvas, {
  series: [
    { name: 'Req/s', color: '#52d4a0', opacity: 0.08 },
    { name: 'Baseline', color: '#c792ff', width: 1, opacity: 0 },
  ],
  window: 2000,
  auto: true,
});
```

---

### `ScatterChart`

```ts
// signature
new ScatterChart(canvas, options?: ScatterOptions) // Options & { limit?: number }
```

Each series is drawn as filled circles of radius `radius`, one per sampled point. When the visible window exceeds `limit` (default 2000) the renderer switches to **stride thinning** — it draws every `floor(n / limit)`-th visible point so the chart stays responsive at any data volume.

```ts
const chart = new ScatterChart(canvas, {
  series: [
    { name: 'Packets', color: '#f07167', radius: 3 },
    { name: 'Errors', color: '#ffb454' },
  ],
  limit: 2000,
  window: 5000,
  auto: true,
});
```

---

## Data API

Every per-series method takes a **`Ref`** (0-based index or the series' `id`) as the first argument — see [Referencing series](#referencing-series). `frame()`, `clear()`, and `draw()` operate on all series.

| Method        | Signature                                                     | Description                                                                                   |
| ------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `set`         | `(ref, x: Float64Array, y: Float64Array, { borrow? })`        | Snapshot: replace a series. O(n) extent. Copies by default; `borrow: true` keeps your arrays. |
| `push`        | `(ref, x: number, y: number)`                                 | Streaming: append one point. O(1) amortized.                                                  |
| `push`        | `(ref, xs: ArrayLike<number>, ys: ArrayLike<number>)`         | Streaming: append a batch. O(k).                                                              |
| `frame`       | `(x: number, values: number[] \| Map<Ref, number> \| Record)` | Streaming: atomically append one sample per series. Absent series receive carry-forward.      |
| `clear`       | `()`                                                          | Empty all series and reset the grid domain.                                                   |
| `draw`        | `()`                                                          | Manual paint. No-op when clean and no crosshair.                                              |
| `suspendDraw` | `()`                                                          | Pause rAF-coalesced drawing. Nestable — pair with `resumeDraw()`.                             |
| `resumeDraw`  | `()`                                                          | Resume after matching `suspendDraw()`. Draws immediately if dirty.                            |
| `toImage`     | `()`                                                          | Export the canvas as a PNG data URL.                                                          |
| `destroy`     | `()`                                                          | Detach observers, release buffers.                                                            |

### Copy vs borrow

`set` copies your arrays by default:

- **copy** (default) — the chart copies your arrays into fresh buffers. You may reuse or mutate the originals freely after the call.
- **`{ borrow: true }`** — the chart keeps your arrays by reference to avoid allocation. You **must** treat them as immutable while the chart holds them.

```ts
// Safe default — caller can mutate the originals later
chart.set('cpu', x, y);

// Zero-copy — caller must not mutate x or y after this call
chart.set('cpu', x, y, { borrow: true });
```

### Referencing series

Every data and metric method accepts a **`Ref`** — either the 0-based index or the series' `id`. Give a series a stable `id` and use it everywhere:

```ts
const chart = new LineChart(canvas, {
  series: [
    { id: 'cpu', name: 'CPU', color: '#4ea8ff' },
    { id: 'mem', name: 'Memory', color: '#52d4a0' },
  ],
  window: 2000,
  auto: true,
});

chart.push('cpu', 0, 52);
chart.pointCount('mem'); // → number of samples in the 'mem' window
```

Duplicate ids are rejected at construction and by `add`.

### Read-only properties

| Property          | Type           | Description                                                      |
| ----------------- | -------------- | ---------------------------------------------------------------- |
| `seriesCount`     | `number`       | Number of configured series                                      |
| `visible`         | `number`       | Samples inside the visible window across all series              |
| `drawn`           | `number`       | Upper-bound estimate of points drawn after per-column decimation |
| `view`            | `View \| null` | Current zoom window (`null` when not zoomed)                     |
| `pointCount(ref)` | `number`       | Samples in the window for a series                               |
| `lastValue(ref)`  | `number`       | Most recent y (NaN if empty)                                     |
| `extentMin(ref)`  | `number`       | Window y minimum (O(1))                                          |
| `extentMax(ref)`  | `number`       | Window y maximum (O(1))                                          |

### Series & options at runtime

| Method          | Description                                                               |
| --------------- | ------------------------------------------------------------------------- |
| `update(patch)` | Update options in place; groups merge (`{ y: { max: 100 } }` keeps `min`) |
| `add(series)`   | Append a series at runtime; returns its index                             |
| `remove(ref)`   | Remove a series and reflow                                                |
| `show(ref)`     | Un-hide a series                                                          |
| `hide(ref)`     | Exclude a series from render, domain, legend, and crosshair               |
| `batch(fn)`     | Group mutations into a single frame                                       |

```ts
// Recolour without recomputing the domain
chart.update({ theme: { crosshair: '#ffffff' } });

// Resize the streaming window
chart.update({ window: 5000 });

// Add, hide, and batch
const idx = chart.add({ id: 'io', name: 'IO', color: '#f07167' });
chart.hide('io');

chart.batch(() => {
  chart.push('cpu', 10, 40);
  chart.push('mem', 10, 55);
}); // one repaint
```

`update` keeps the series count — pass the same number of series, and use `add` / `remove` to change it.

---

## Snapshot mode

Replace entire series at once.

```ts
const x = new Float64Array([0, 1, 2, 3, 4]);
const cpu = new Float64Array([50, 53, 55, 52, 51]);
const temp = new Float64Array([36, 37, 38, 37, 36]);

chart.set('cpu', x, cpu);
chart.set('temp', x, temp);
chart.draw();
```

---

## Streaming mode

Requires `window` (max points kept per series). Each series gets its own ring buffer. `update({ window })` resizes all windows atomically. `auto` coalesces rapid pushes into a single `requestAnimationFrame` paint.

```ts
const chart = new LineChart(canvas, {
  series: [{ id: 'cpu', name: 'CPU', color: '#4ea8ff' }],
  window: 2000,
  auto: true,
});

let t = 0;
setInterval(() => {
  chart.push('cpu', t, Math.random() * 100);
  t++;
}, 1000);
```

### Atomic multi-series frames

When streaming multiple series, use `frame` to keep every series aligned at a shared `x`. Values can be an array (by index), a `Map`, or a record keyed by id. Series absent from the frame receive a carry-forward of their last value so the window stays synchronised:

```ts
const chart = new LineChart(canvas, {
  series: [
    { id: 'cpu', name: 'CPU', color: '#4ea8ff' },
    { id: 'mem', name: 'Memory', color: '#52d4a0' },
    { id: 'net', name: 'Network', color: '#f07167' },
  ],
  window: 2000,
  auto: true,
});

let t = 0;
setInterval(() => {
  chart.frame(t, {
    cpu: Math.random() * 100,
    mem: Math.random() * 100,
    // 'net' absent → carries forward its last y
  });
  t++;
}, 1000);

chart.frame(t, [42, 70, 3]); // array form: one value per series, by index
```

## Events

Register typed listeners for chart lifecycle and streaming events. Listeners are automatically cleaned up on `destroy()`.

```ts
chart.on('frame', (ev) => {
  console.log(`${ev.updated} series updated, render=${ev.render}`);
});

chart.on('destroy', () => {
  console.log('chart destroyed');
});

// To remove a listener later, keep a reference and pass it to off().
const onZoom: Listener<'zoom'> = (view) => {
  console.log(`zoom ${view.from} → ${view.to}`);
};
chart.on('zoom', onZoom);
chart.off('zoom', onZoom);
```

| Event     | Payload                                | When                                                         |
| --------- | -------------------------------------- | ------------------------------------------------------------ |
| `frame`   | `{ updated: number; render: boolean }` | After every `frame()` call                                   |
| `zoom`    | `{ from: number; to: number }`         | After `zoom` / `reset` / wheel / drag / pinch / auto-reclamp |
| `destroy` | `{}`                                   | Once, just before listeners clear                            |

---

## Options

### `Options` (constructor and `update`)

| Option      | Default                   | Description                                                                          |
| ----------- | ------------------------- | ------------------------------------------------------------------------------------ |
| `series`    | `[{ name: 'Series 0' }]`  | Array of `Series`                                                                    |
| `defaults`  | —                         | `Style` applied to every series that doesn't set the field itself                    |
| `palette`   | —                         | Colours assigned by series index when a series has no `color`                        |
| `x`         | `{ type: 'linear' }`      | `XAxis` — scale type, tick count, formatter, time zone                               |
| `y`         | `{}`                      | `YAxis` — tick count, formatter, fixed `min` / `max`                                 |
| `theme`     | `DARK`                    | `Theme` — colours and font                                                           |
| `crosshair` | `{ width: 1, radius: 4 }` | `Crosshair` — guide line width and marker dot radius                                 |
| `tooltip`   | `{}`                      | `Tooltip` — X and value formatters                                                   |
| `window`    | `0`                       | Points kept per series in streaming mode (`0` = snapshot mode)                       |
| `auto`      | `false`                   | Coalesce data changes into one rAF draw                                              |
| `gaps`      | `'break'`                 | Chart-wide default for `NaN` samples — see [Missing data (gaps)](#missing-data-gaps) |
| `padding`   | `[16, 16, 32, 56]`        | `[top, right, bottom, left]` in CSS pixels                                           |
| `limit`     | `2000`                    | `ScatterChart` only — max dots before stride-thinning                                |

### Groups

| Group       | Field        | Default                  | Description                                                         |
| ----------- | ------------ | ------------------------ | ------------------------------------------------------------------- |
| `x`         | `type`       | `'linear'`               | `'linear'` \| `'time'` — see [Time axis](#time-axis-and-formatters) |
|             | `ticks`      | `8`                      | Approximate tick count                                              |
|             | `format`     | —                        | Tick label formatter                                                |
|             | `zone`       | local                    | IANA time zone for the built-in time labels                         |
| `y`         | `ticks`      | `6`                      | Approximate tick count                                              |
|             | `format`     | —                        | Tick label formatter (both left and right axes)                     |
|             | `min`/`max`  | `undefined` (auto)       | Fixed bounds — see [Fixed Y range](#fixed-y-range)                  |
| `theme`     | `background` | `'#111'`                 | Canvas background                                                   |
|             | `text`       | `rgba(255,255,255,0.5)`  | Tick labels, legend, tooltip                                        |
|             | `axis`       | `rgba(255,255,255,0.25)` | Grid frame                                                          |
|             | `grid`       | `rgba(255,255,255,0.08)` | Dashed internal grid                                                |
|             | `crosshair`  | `rgba(255,255,255,0.3)`  | Crosshair guide lines                                               |
|             | `font`       | `{ size: 11 }`           | `{ size, family }` for all text                                     |
| `crosshair` | `width`      | `1`                      | Guide line width                                                    |
|             | `radius`     | `4`                      | Marker dot radius                                                   |
| `tooltip`   | `x`          | —                        | `(x) => string` header formatter                                    |
|             | `y`          | —                        | `(value, series) => string` value formatter                         |

### `Series` fields

| Field     | Default                       | Description                                                       |
| --------- | ----------------------------- | ----------------------------------------------------------------- |
| `id`      | —                             | Stable unique id; usable anywhere a series index is accepted      |
| `name`    | required                      | Legend and tooltip label                                          |
| `color`   | `defaults` → `palette` → blue | Line, dot, and legend swatch colour                               |
| `width`   | `1.5`                         | Stroke width                                                      |
| `dash`    | —                             | Dash pattern, e.g. `[8, 4]`                                       |
| `fill`    | series colour                 | Area fill colour                                                  |
| `opacity` | `0.15`                        | Area fill opacity                                                 |
| `radius`  | `4`                           | Scatter dot radius                                                |
| `gaps`    | chart `gaps`                  | How `NaN` samples render                                          |
| `format`  | —                             | Tooltip value formatter (overrides `tooltip.y`)                   |
| `axis`    | `'left'`                      | Which Y axis (`'left'` \| `'right'`)                              |
| `min`     | —                             | Pin the lower bound of this series' Y scale                       |
| `max`     | —                             | Pin the upper bound of this series' Y scale                       |
| `stack`   | —                             | Stack group id; `AreaChart` series sharing it render cumulatively |
| `hidden`  | `false`                       | Start hidden (excluded from render, domain, legend, crosshair)    |

Every field except `id`, `name`, `axis`, `min`, `max`, `stack`, and `hidden` can also be set once in `defaults`.

---

## Grid & axes

The grid is intentionally stable — it does not recompute a tight Y range on every append. Instead the grid domain locks to the data extent on the first draw and only expands when the data exceeds it (with a 10 % margin). The grid **never shrinks**, keeping horizontal reference lines stationary so the eye tracks movement inside a stable frame.

The grid itself is a dashed internal lattice plus a closed rectangular frame drawn via `strokeRect`. The frame replaces old-style axis strokes — tick labels sit outside the frame with no extra axis lines.

---

## Time axis and formatters

By default the X axis treats values as plain numbers (`x.type: 'linear'`, the default). Set `type: 'time'` to treat X values as epoch milliseconds — ticks then snap to calendar-sensible steps (second → minute → hour → day/week → month/quarter → year) instead of arbitrary linear divisions, and labels default to a granularity-matched date/time format.

> `'band'` is also a valid `ScaleType` value (reserved for the future bar chart). It is recognised by the public type now so consumers can reference it without a breaking change later, but using it at runtime throws until the implementation lands.

```ts
const chart = new LineChart(canvas, {
  x: {
    type: 'time',
    // Only affects the built-in default formatter — has no effect when
    // format is supplied; the library does not implement general time
    // zone conversion.
    zone: 'America/Sao_Paulo',
  },
});
```

Every axis and the tooltip accept a custom formatter. Formatters are presentation-only — they never mutate the stored numeric value:

```ts
const chart = new LineChart(canvas, {
  x: {
    type: 'time',
    format: (ms) => new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(ms),
  },
  y: {
    format: (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value),
  },
  tooltip: {
    x: (ms) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'medium' }).format(ms),
    y: (value, series) => `${series.name}: ${value.toFixed(1)}`,
  },
  series: [{ name: 'Price', color: '#4ea8ff', format: (value) => `$${value.toFixed(2)}` }],
});
```

Formatter precedence for the tooltip value: series `format` → `defaults.format` → `tooltip.y` → the built-in default. Axis tick labels follow `x.format` / `y.format` → the built-in default (time-aware when `x.type: 'time'`, plain number formatting otherwise).

---

## Missing data (gaps)

Use `NaN` in a series' Y array to represent a missing sample. `NaN` never participates in the grid domain, stacking, or the crosshair tooltip regardless of `gaps` — only how the _gap itself_ renders is controlled by `gaps`:

```ts
type GapMode = 'break' | 'connect' | 'zero';
```

- `'break'` (default): lifts the pen — no line or fill crosses the gap.
- `'connect'`: skips the missing sample so its valid neighbours join directly.
- `'zero'`: treats the missing sample as `0` for rendering only; the stored data is never mutated.

`gaps` can be set chart-wide (`Options.gaps`), in `defaults`, or per series (which takes precedence):

```ts
const chart = new LineChart(canvas, {
  gaps: 'break',
  series: [
    { name: 'Sensor A', color: '#4ea8ff' }, // uses the chart-wide 'break'
    { name: 'Sensor B', color: '#52d4a0', gaps: 'connect' },
  ],
});

const y = new Float64Array([10, 12, Number.NaN, Number.NaN, 17]) as unknown as Float64Array<ArrayBufferLike>;
```

Stacked series (`AreaChart` with a shared `stack` id): a `NaN` sample in one layer contributes `0` to that layer's cumulative sum at that index instead of poisoning every later cumulative value.

---

## Crosshair

- A dashed vertical guide line is always drawn.
- A dashed horizontal guide appears only when exactly one series has a value under the cursor.
- Marker dots sit at each series' interpolated position with a dark halo for readability over filled areas.
- Y values are linearly interpolated between the two samples bracketing the cursor — the readout slides smoothly, never jumping by whole samples.

The tooltip is a rounded card:

```
┌──────────────────────────┐
│ x                    42.6│   header row
│ ──────────────────────── │   divider
│ ● CPU              67.5% │   series dot + name + value
│ ● Temp             48.2° │
└──────────────────────────┘
```

---

## Legend

Rendered automatically when two or more visible (non-hidden) series are configured. Placed in the top-right corner of the plot. Laid out horizontally in a rounded pill; falls back to a vertical stack if the row would overflow the plot width.

---

## Dual Y-axis

When a series declares `axis: 'right'` the chart maintains a separate Y domain for it, with tick labels rendered on the right side of the frame. Each series uses its own domain for scale mapping; the crosshair reads the correct axis per series.

```ts
const chart = new LineChart(canvas, {
  series: [
    { id: 'temp', name: 'Temp (°C)', color: '#ffb454' },
    { id: 'humidity', name: 'Humidity (%)', color: '#4ea8ff', axis: 'right' },
  ],
  window: 2000,
  auto: true,
});
```

---

## Stacked area

Series that share the same `stack` id render cumulatively: each layer's Y
values are added on top of the previous layer's accumulated Y within the
group, so the bands sit flush against each other. Meaningful only on an
`AreaChart`. The crosshair dots follow the accumulated band edges.

```ts
const chart = new AreaChart(canvas, {
  series: [
    { id: 'sys', name: 'System', color: '#4ea8ff', stack: 'cpu' },
    { id: 'user', name: 'User', color: '#52d4a0', stack: 'cpu' },
    { id: 'io', name: 'IO Wait', color: '#ffb454', stack: 'cpu' },
  ],
  window: 2000,
  auto: true,
});
```

A `stack` group with fewer than two populated series falls back to a normal
(non-stacked) area render.

Like `LineChart` / `AreaChart`, stacked bands auto-switch to per-pixel-column
min/max decimation once a layer is denser than 2× the plot width, so large
windows (tens of thousands of points per series) stay cheap — the cost is
bounded by the visible vertex count (~2× the plot width) rather than the total
data size.

---

## Presets

`DARK` and `LIGHT` are ready-made `Theme` objects. Spread one to tweak a field.

```ts
import { LineChart, DARK, LIGHT } from 'goro-charts';

// Dark (default) — explicit
new LineChart(canvas, { theme: DARK, series: [/* ... */] });

// Light theme with a custom background
new LineChart(canvas, { theme: { ...LIGHT, background: '#fafafa' }, series: [/* ... */] });
```

---

## Bulk loading

`batch(fn)` groups many `push` / `set` calls into a single repaint — drawing is suspended for the callback and resumed afterwards (even if it throws).

```ts
chart.batch(() => {
  for (const b of batches) {
    chart.push('cpu', b.x, b.y);
  }
}); // one draw, then normal scheduling resumes
```

For manual control, `suspendDraw()` / `resumeDraw()` are also available (nestable — pause N times, resume N times).

---

## Fixed Y range

Set `y.min` and `y.max` to pin the grid domain to a known range. The grid won't auto-expand — ideal for dashboards where the scale is fixed (e.g. always 0–100 %).

```ts
new LineChart(canvas, {
  y: { min: 0, max: 100 },
  series: [{ id: 'cpu', name: 'CPU', color: '#4ea8ff' }],
});
```

Both default to `undefined` (auto): the grid domain expands automatically from data. `0` is a valid bound, and each works independently — set only `min: 0` to pin the floor while the top still auto-expands. Per-series `min` / `max` pin the bounds of a single series' scale instead (they win over `y.min` / `y.max`).

---

## Viewport, zoom, pan

Interact with the chart directly (mouse, touchpad, touch) or drive the visible
X window programmatically. Both paths funnel through the same viewport: whichever
was set most recently wins, and every change emits `zoom`.

### Built-in gestures

- **Wheel zoom.** Rolling the mouse wheel over the plot zooms in/out anchored at
  the cursor. `deltaY` is normalised across `deltaMode` (line / page / pixel) and
  clamped per event, so a coarse mouse wheel and a high-precision touchpad both
  feel natural.
- **Drag pan.** `pointerdown` inside the plot followed by `pointermove` shifts
  the window. Pan respects the data extent — dragging past the edge locks the
  edge in place and preserves the window width.
- **Pinch zoom + pan (touch).** Two fingers on the canvas: distance drives zoom
  (anchored at the centroid), centroid movement drives pan. Lift one finger and
  the gesture hands off to single-finger pan automatically.
- **Keyboard.** `ArrowLeft` / `ArrowRight` step the crosshair one sample
  (`Shift` = 10); `Escape` hides it. The canvas is focusable (`tabIndex: 0`).

`canvas.style.touchAction = 'none'` is set automatically so gestures reach the
chart without blocking scroll on the rest of the page.

### Programmatic viewport

```ts
// Zoom into a specific X range
chart.zoom({ from: 100, to: 200 });

// Same, but keep Y anchored to the full-data extent
chart.zoom({ from: 100, to: 200, fit: false });

// Read the current window (null when not zoomed)
const view = chart.view;

// Clear and return to the auto/streaming domain
chart.reset();

// React to any zoom change (gesture-driven or programmatic)
chart.on('zoom', ({ from, to }) => {
  console.log(`view = [${from}, ${to}]`);
});
```

`View.fit` (default `true`) rescales Y to the samples inside the visible X
window — zooming into a small feature makes it fill the plot vertically instead
of staying flat against the global peak. `y.min` / `y.max` still win over
fit. Under streaming mode, `push` / `frame` / `update({ window })` / `clear`
automatically shift-clamp the view when the ring slides so the window never
strays outside the data.

---

## Chart sync

Bidirectionally sync the crosshair between two or more charts. When the mouse
moves on one chart, the crosshair guide, marker dots, and tooltip card appear on
all synced charts at the matching x coordinate — ideal for multi-panel dashboards
where you want to compare the same time window across views.

```ts
chart1.sync(chart2);
chart1.sync(chart3);
```

Calling `sync()` pairs charts in both directions — there is no master/slave
relationship. The crosshair position on one chart is mirrored on every synced
target. Only the crosshair is shared; each chart keeps its own domain and
zoom. `chart1.unsync(chart2)` removes the pairing in both directions.

---

## Custom tooltips (DOM)

The `onHover` callback fires on every `mousemove` with the interpolated data
for every visible series at the cursor position. Use it to build DOM-based
tooltips, update framework state, or pipe values into external widgets.

```ts
chart.onHover = (hits) => {
  myTooltipEl.innerHTML = hits.map((h) => `${h.label}: ${h.yVal.toFixed(1)}`).join('<br>');
};
```

Each hit contains the series name, colour, interpolated (x, y) value, and the
pixel position. See the `Hit` type for the full shape.

---

## Export (PNG)

Call `toImage()` to export the current canvas as a PNG data URL. Useful for
reports, screenshots, or image-generation pipelines.

```ts
const url = chart.toImage();
// e.g. <img src="..."> or download link
```

---

## Accessibility

Goro Charts renders to Canvas 2D, which is not natively accessible to screen
readers. The library compensates with several built-in features:

- **`role="img"`** + dynamic **`aria-label`** on the canvas element, updated
  each draw with a summary of visible series values.
- **Keyboard navigation** — when the canvas is focused (Tab key), use:
  - ← / → to move the crosshair 1 data point
  - Shift + ← / → to move 10 data points
  - Escape to hide the crosshair
- **`aria-live` region** — crosshair values are announced to screen readers
  via a hidden `aria-live="polite"` element inserted next to the canvas.
- **`prefers-reduced-motion`** — when the user's system preference is set,
  the chart disables `requestAnimationFrame` coalescing and draws synchronously.
- **`prefers-contrast: more`** — grid and text colours are boosted for
  readability when the user requests higher contrast.
- **`forced-colors: active`** — the chart uses CSS system colours (`Canvas`,
  `CanvasText`, `GrayText`) when Windows High Contrast Mode is active.

The canvas element receives `tabindex="0"` so it can receive keyboard focus.
For optimal accessibility, pair the chart with a data table fallback rendered
outside the canvas.

---

## Troubleshooting

### Canvas is blank / black

- Ensure the canvas element has non-zero CSS width and height.
- Check that `chart.draw()` is being called after `set()` (or enable
  `auto` for streaming mode).
- If using `ResizeObserver` in a container with `display: none`, the canvas
  may have zero dimensions. Call `chart.draw()` after the container becomes
  visible.

### "Canvas 2D context not available"

- This error means `canvas.getContext('2d')` returned `null`. Common causes:
  - The canvas element does not exist in the DOM at construction time.
  - The canvas was already claimed by a WebGL context.
  - You are running in a server-side environment (Node.js without `node-canvas`).

### "push() requires the chart to be created with { window }"

- Streaming methods (`push`, `frame`) require ring mode, which is activated by
  passing `window` (a positive number) to the constructor or via `update({ window })`.
- Use `set()` for snapshot mode (full replacement).

### Crosshair does not appear

- The crosshair only shows when the mouse is inside the plot area (the inner
  rectangle after padding is applied).
- Check that `onHover` or mouse events are not being consumed by an overlay
  element above the canvas.

### Performance is slow with many points

- Verify that decimation is working: the line/area renderers auto-switch to
  per-pixel-column decimation when `count > 2 × plotWidth`.
- For scatter charts, lower `limit` (default 2000) to increase stride thinning.
- Use `suspendDraw()` / `resumeDraw()` when batch-loading large datasets.

---

## Architecture

```
src/
  index.ts               Public barrel
  types.ts               Public types (Options, Series, Style, Theme, View, events) + render contract

  charts/                Public chart classes, one renderer each
    line.ts              LineChart
    area.ts              AreaChart
    scatter.ts           ScatterChart

  core/                  The chart engine behind every chart class
    chart.ts             ChartBase: data API, update effects, dirty flags/rAF, painting
    input.ts             Pointer, pinch and wheel handling
    emitter.ts           Typed event registry
    a11y.ts              Live region, aria label, reduced motion

  config/                Options → Config / Trace
    defaults.ts          Built-in defaults
    presets.ts           DARK / LIGHT themes
    merge.ts             Per-group merge for update()
    validate.ts          Normalise + warn, never mutates the caller's object
    resolve.ts           Options → Config, Series → Trace (style precedence)
    system.ts            prefers-contrast / forced-colors theme adjustments

  domain/                What range is on screen
    grid.ts              Locked grid domain, dual-Y, zoom priority
    stack.ts             Stack groups and cumulative sums
    viewport.ts          Zoom / pan / streaming-follow window math

  data/                  Where points live
    series-store.ts      Unified snapshot + ring data store
    ring-buffer.ts       O(1) append ring, no memmove
    monotonic-extent.ts  O(1) sliding min/max via dual monotonic deques
    slot.ts              Reusable series view for render and crosshair

  render/                Pure Canvas 2D drawing
    surface.ts           DPR, offscreen frame + series layers, composition
    shape.ts             Canvas path helper (roundedRect)
    frame/
      axes.ts            Dashed grid + tick labels, dual-Y support
      legend.ts          Horizontal compact legend pill
    series/
      line.ts            Batched line with per-pixel decimation
      area.ts            Batched area fill + stroke (same decimation, separate paths)
      stacked.ts         Cumulative stacked-area bands
      scatter.ts         Stride-thinned scatter plot
    overlay/
      crosshair.ts       Multi-series interpolated crosshair + tooltip card

  math/
    scale.ts             Data ↔ pixel transforms
    ticks.ts             Nice tick generation (1, 2, 5 × 10ⁿ) + calendar time ticks
    tick-cache.ts        Memoised ticks/labels per domain
    window.ts            Visible-window index lookup for viewport rendering
    format.ts            Numeric and time label formatting
```

---

## License

MIT
