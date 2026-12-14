/**
 * @file Chart orchestrator shared by every chart type: options, data, dirty
 * layers, drawing and interaction. Subclasses only draw one series shape.
 */

import { merge } from '../config/merge.ts';
import { validate } from '../config/validate.ts';
import { resolve, trace, type Config, type Trace } from '../config/resolve.ts';
import { system } from '../config/system.ts';
import { SeriesStore } from '../data/series-store.ts';
import { Surface } from '../render/surface.ts';
import { renderGrid, renderAxes } from '../render/frame/axes.ts';
import { renderCrosshair, computeHits, type Hit } from '../render/overlay/crosshair.ts';
import { renderLegend } from '../render/frame/legend.ts';
import { renderStackedBands } from '../render/series/stacked.ts';
import { TickCache } from '../math/tick-cache.ts';
import { pxToX, xToPx } from '../math/scale.ts';
import { Grid, visible, type Source } from '../domain/grid.ts';
import { group, check, type Groups } from '../domain/stack.ts';
import { Emitter } from './emitter.ts';
import { Input } from './input.ts';
import { Slot } from '../data/slot.ts';
import * as viewport from '../domain/viewport.ts';
import * as a11y from './a11y.ts';
import type {
  Options,
  ScatterOptions,
  Patch,
  Series,
  Ref,
  SeriesView,
  PlotRect,
  Domain,
  EventName,
  Listener,
  Frame,
  View,
} from '../types.ts';

/** What an option group invalidates when it changes through `update()`. */
type Effect = 'layout' | 'frame' | 'series' | 'overlay' | 'none';

const EFFECTS: Record<keyof ScatterOptions, Effect> = {
  padding: 'layout',
  x: 'layout',
  y: 'layout',
  window: 'layout',
  theme: 'frame',
  crosshair: 'overlay',
  tooltip: 'overlay',
  auto: 'none',
  gaps: 'series',
  defaults: 'series',
  palette: 'series',
  series: 'series',
  limit: 'series',
};

const SOLID: number[] = [];

/** Which layers a series change invalidates: domain-shaping fields re-anchor the grid, legend fields repaint the frame. */
function diff(before: readonly Trace[], after: readonly Trace[]): Effect {
  const legend = after.filter((t) => !t.hidden).length >= 2;
  let effect: Effect = 'series';
  for (let i = 0; i < after.length; i++) {
    const a = before[i];
    const b = after[i];
    if (
      a.id !== b.id ||
      a.axis !== b.axis ||
      a.stack !== b.stack ||
      a.min !== b.min ||
      a.max !== b.max ||
      a.hidden !== b.hidden
    ) {
      return 'layout';
    }
    if (legend && (a.name !== b.name || a.color !== b.color)) effect = 'frame';
  }
  return effect;
}

export abstract class ChartBase<O extends Options = Options> {
  /** Called on every hover with the interpolated value of each visible series. */
  onHover?: (hits: Hit[]) => void;

  protected config!: Config;
  protected readonly surface: Surface;

  private options!: O;
  private traces!: Trace[];
  private ids!: Map<string, number>;
  private stacks!: Groups;
  private source!: Source;
  private readonly stores: SeriesStore[] = [];

  private readonly grid = new Grid();
  private readonly ticks = new TickCache();
  private readonly events = new Emitter();
  private readonly input: Input;
  private range: View | null = null;

  private dirtyDomain = true;
  private dirtyFrame = true;
  private dirtySeries = true;
  private dirtyOverlay = false;

  private cursorX = 0;
  private cursorY = 0;
  /** Logical index of the keyboard cursor in the first visible series; `-1` = none. */
  private cursorLogical = -1;
  private showCrosshair = false;
  private crosshairPainted = false;

  private readonly slot = new Slot();
  private readonly hovers: Slot[] = [];
  private readonly syncTargets = new Set<ChartBase>();

  private drawId = 0;
  private moveId = 0;
  private suspendCount = 0;
  private destroyed = false;
  private liveRegion: HTMLElement | null;
  private observer: ResizeObserver | null = null;
  private readonly aborter = new AbortController();
  private readonly unwatch: () => void;

  constructor(canvas: HTMLCanvasElement, options: O) {
    this.apply({ ...options, series: options.series?.length ? options.series : [{ name: 'Series 0' }] });
    this.surface = new Surface(canvas);
    for (let i = 0; i < this.traces.length; i++) this.stores.push(new SeriesStore());
    this.stream();

    this.input = new Input({
      canvas,
      rect: () => this.surface.clientRect(),
      plot: () => this.plotRect(),
      pan: (dx) => this.pan(dx),
      zoom: (anchor, factor) => this.scale(anchor, factor),
      hover: (x, y) => this.hover(x, y),
      leave: () => this.leave(),
      hide: () => {
        this.showCrosshair = false;
      },
      repaint: () => this.repaint(),
    });
    this.attach();
    this.unwatch = a11y.motion(() => this.draw());
    this.liveRegion = a11y.region(canvas);
  }

  /** Draws one series. `view` is already bound to the series' axis domain. */
  protected abstract renderSeries(ctx: CanvasRenderingContext2D, view: SeriesView, plot: PlotRect, trace: Trace): void;

  // ---- Data ----------------------------------------------------------------

  /**
   * Snapshot mode: replace the data of series `ref`.
   * @param ref - Series index or id
   * @param x - X values, finite and monotonically increasing
   * @param y - Y values; `NaN` marks a gap
   * @param opts - `{ borrow: true }` keeps the arrays by reference instead of
   *   copying them; they must not be mutated afterwards.
   * @throws {Error} on unknown `ref`, length mismatch, empty data, or non-finite / non-monotonic X
   */
  set(ref: Ref, x: Float64Array<ArrayBufferLike>, y: Float64Array<ArrayBufferLike>, opts?: { borrow?: boolean }): void {
    if (this.destroyed) return;
    const idx = this.index(ref);
    try {
      this.stores[idx].set(x, y, opts?.borrow);
    } catch (e) {
      throw this.fail(ref, e);
    }
    this.grid.reset();
    this.reclamp();
    this.invalidate();
  }

  /**
   * Streaming mode: push one sample, or a batch of samples, to series `ref`.
   * @param ref - Series index or id
   * @param x - X value(s), finite and monotonically increasing
   * @param y - Y value(s); `NaN` marks a gap
   * @throws {Error} without `window`, on unknown `ref`, length mismatch,
   *   non-finite / non-monotonic X, or non-finite Y
   */
  push(ref: Ref, x: number, y: number): void;
  push(ref: Ref, xs: ArrayLike<number>, ys: ArrayLike<number>): void;
  push(ref: Ref, x: number | ArrayLike<number>, y: number | ArrayLike<number>): void {
    if (this.destroyed) return;
    const store = this.stores[this.index(ref)];
    try {
      if (typeof x === 'number') store.push(x, y as number);
      else store.extend(x, y as ArrayLike<number>);
    } catch (e) {
      throw this.fail(ref, e);
    }
    this.reclamp();
    this.dirtyDomain = true;
    this.dirtySeries = true;
    this.schedule();
  }

  /**
   * Streaming mode: append one sample per series at a shared `x`, atomically.
   *
   * Series absent from `values` that already hold data repeat their last value
   * at `x` (hidden ones included), so every series stays aligned frame by
   * frame. Series that never received data are skipped. The whole frame is
   * validated before anything is written.
   *
   * @param x - Shared X, finite and not lower than any series' last X
   * @param values - Y per series: array (by index), `Map<Ref, number>`, or record (id → y)
   * @throws {Error} without `window`, on non-finite `x`, unknown or duplicate
   *   refs, non-finite Y, or non-monotonic X
   */
  frame(x: number, values: Frame): void {
    if (this.destroyed) return;
    if (this.config.window <= 0) throw new Error('frame() requires streaming (create the chart with { window })');

    const entries: { ref: Ref; y: number }[] = [];
    if (values instanceof Map) {
      for (const [ref, y] of values) entries.push({ ref, y });
    } else if (Array.isArray(values)) {
      for (let i = 0; i < values.length; i++) entries.push({ ref: i, y: values[i] });
    } else {
      for (const [id, y] of Object.entries(values)) entries.push({ ref: id, y });
    }
    if (entries.length === 0) return;
    if (!Number.isFinite(x)) throw new Error(`frame x=${x} is not finite`);

    const parsed: { idx: number; y: number }[] = [];
    const present = new Set<number>();
    for (let i = 0; i < entries.length; i++) {
      const { ref, y } = entries[i];
      const idx = this.index(ref);
      const s = this.stores[idx];
      if (!s.streaming) {
        throw new Error(
          `frame series ${this.describe(ref)}: streaming not active. Create the chart with { window } to enable streaming.`,
        );
      }
      if (!(Number.isFinite(y) || Number.isNaN(y))) throw new Error(`frame y=${y} at entry ${i} is not finite`);
      if (s.count > 0 && x < s.xMax) {
        throw new Error(
          `frame series ${this.describe(ref)}: x=${x} < last x=${s.xMax}; x must be monotonically increasing`,
        );
      }
      if (present.has(idx)) {
        throw new Error(`frame: duplicate series ref "${this.describe(ref)}" (resolves to same index ${idx})`);
      }
      present.add(idx);
      parsed.push({ idx, y });
    }

    let carried = 0;
    for (let i = 0; i < this.stores.length; i++) {
      const s = this.stores[i];
      if (present.has(i) || !s.streaming || s.count === 0 || x <= s.xMax) continue;
      s.push(x, s.last);
      carried++;
    }
    for (const { idx, y } of parsed) this.stores[idx].push(x, y);

    this.reclamp();
    this.dirtyDomain = true;
    this.dirtySeries = true;
    this.events.emit('frame', {
      updated: parsed.length + carried,
      render: this.config.auto && this.suspendCount === 0,
    });
    this.schedule();
  }

  /** Empties every series. */
  clear(): void {
    if (this.destroyed) return;
    for (const s of this.stores) s.clear();
    this.grid.reset();
    this.reclamp();
    this.invalidate();
  }

  // ---- Options and series --------------------------------------------------

  /**
   * Applies an options patch. Groups (`x`, `y`, `theme`, `crosshair`,
   * `tooltip`, `defaults`) merge field by field — `update({ y: { max: 100 } })`
   * keeps `y.min`; everything else is replaced. Only the affected layers redraw.
   * @throws {Error} if `series` changes length (use `add` / `remove`) or repeats an id
   */
  update(patch: Patch<O>): void {
    if (this.destroyed) return;
    if (patch.series && patch.series.length !== this.traces.length) {
      throw new Error(
        `update: series length ${patch.series.length} must match current ${this.traces.length}; use add/remove to change the count`,
      );
    }
    const before = this.traces;
    const window = this.config.window;
    this.apply(merge(this.options, patch));

    const effects = new Set<Effect>();
    for (const [key, effect] of Object.entries(EFFECTS)) if (key in patch) effects.add(effect);
    if (effects.has('series')) effects.add(diff(before, this.traces));
    if (this.config.window !== window) this.stream();

    if (effects.has('layout')) {
      this.grid.reset();
      this.invalidate();
      return;
    }
    if (effects.has('frame')) this.dirtyFrame = true;
    if (effects.has('series')) this.dirtySeries = true;
    if (effects.has('overlay')) this.dirtyOverlay = true;
    this.schedule();
  }

  /**
   * Appends a series and returns its index.
   * @throws {Error} if `series.id` is already in use
   */
  add(series: Series): number {
    if (this.destroyed) return -1;
    if (series.id !== undefined && this.ids.has(series.id)) throw new Error(`duplicate series id "${series.id}"`);
    this.apply({ ...this.options, series: [...this.list(), series] });
    const store = new SeriesStore();
    if (this.config.window > 0) store.stream(this.config.window);
    this.stores.push(store);
    this.grid.reset();
    this.invalidate();
    return this.stores.length - 1;
  }

  /** Removes series `ref`; later series shift down one index. */
  remove(ref: Ref): void {
    if (this.destroyed) return;
    const idx = this.index(ref);
    this.apply({ ...this.options, series: this.list().filter((_, i) => i !== idx) });
    this.stores[idx].clear();
    this.stores.splice(idx, 1);
    this.cursorLogical = -1;
    this.grid.reset();
    this.invalidate();
  }

  /** Shows series `ref` again (legend, domain, crosshair). */
  show(ref: Ref): void {
    this.toggle(ref, false);
  }

  /** Hides series `ref` from render, domain, legend and crosshair. Its data is kept. */
  hide(ref: Ref): void {
    this.toggle(ref, true);
  }

  // ---- Reads ---------------------------------------------------------------

  get seriesCount(): number {
    return this.destroyed ? 0 : this.stores.length;
  }

  /** Points currently held across all series, before decimation. */
  get visible(): number {
    if (this.destroyed) return 0;
    return this.stores.reduce((sum, s) => sum + s.count, 0);
  }

  /** Upper bound of points drawn per frame: dense series decimate to ~2 per pixel column. */
  get drawn(): number {
    if (this.destroyed) return 0;
    const cap = this.plotRect().w * 2;
    if (cap <= 0) return this.visible;
    return this.stores.reduce((sum, s) => sum + (s.count > cap ? Math.min(s.count, Math.ceil(cap)) : s.count), 0);
  }

  /** Current zoom window, or `null` when the full extent is shown. */
  get view(): View | null {
    return this.range && { ...this.range };
  }

  pointCount(ref: Ref): number {
    return this.destroyed ? 0 : this.stores[this.index(ref)].count;
  }

  extentMin(ref: Ref): number {
    return this.destroyed ? NaN : this.stores[this.index(ref)].yMin;
  }

  extentMax(ref: Ref): number {
    return this.destroyed ? NaN : this.stores[this.index(ref)].yMax;
  }

  lastValue(ref: Ref): number {
    return this.destroyed ? NaN : this.stores[this.index(ref)].last;
  }

  // ---- Zoom ----------------------------------------------------------------

  /**
   * Shows only `[from, to]` on X. `fit: false` keeps the Y range of the full data.
   * @throws {Error} unless `from < to`, both finite
   */
  zoom(view: View): void {
    if (this.destroyed) return;
    if (!(Number.isFinite(view.from) && Number.isFinite(view.to) && view.from < view.to)) {
      throw new Error('[goro-charts] zoom requires finite from < to');
    }
    this.focus(view.from, view.to, view.fit);
  }

  /** Back to the full extent. */
  reset(): void {
    if (this.destroyed || !this.range) return;
    this.range = null;
    this.invalidate();
    this.events.emit('zoom', this.extent() ?? { from: 0, to: 0 });
  }

  // ---- Drawing -------------------------------------------------------------

  /** Holds automatic draws until the matching `resumeDraw()`. Calls nest. */
  suspendDraw(): void {
    this.suspendCount++;
  }

  resumeDraw(): void {
    if (this.suspendCount === 0) return;
    this.suspendCount--;
    if (this.suspendCount === 0 && (this.dirtyDomain || this.dirtyFrame || this.dirtySeries)) this.schedule();
  }

  /** Runs `fn` with automatic draws suspended, then draws once. */
  batch(fn: () => void): void {
    this.suspendDraw();
    try {
      fn();
    } finally {
      this.resumeDraw();
    }
  }

  /** PNG data URL of the current canvas. */
  toImage(): string {
    return this.destroyed ? '' : this.surface.canvas.toDataURL('image/png');
  }

  /** Repaints the layers that changed since the last draw. */
  draw(): void {
    if (this.destroyed) return;
    if (this.showCrosshair && this.dirtySeries) this.dirtyOverlay = true;

    const paint = this.dirtyDomain || this.dirtyFrame || this.dirtySeries;
    const dirty = paint || this.dirtyOverlay;
    if (!dirty && !this.showCrosshair && !this.crosshairPainted) return;

    const { cssW, cssH } = this.surface;
    if (cssW <= 0 || cssH <= 0) return;
    const plot = this.plotRect();
    if (plot.w <= 0 || plot.h <= 0) return;

    if (!dirty && !this.showCrosshair) {
      this.surface.blit();
      this.crosshairPainted = false;
      this.onHover?.([]);
      return;
    }

    if (this.dirtyDomain) {
      this.grid.update(this.source, this.range, this.config.y);
      this.dirtyDomain = false;
    }
    if (paint) {
      const before = this.ticks.snapshotKeys();
      this.ticks.refresh(this.grid.left, this.source.right ? this.grid.right : null, this.config.x, this.config.y);
      if (this.ticks.keysChanged(before)) this.dirtyFrame = true;
    }
    // Without a series layer, frame and series share one buffer.
    if (!this.surface.seriesLayerEnabled && (this.dirtyFrame || this.dirtySeries)) {
      this.dirtyFrame = true;
      this.dirtySeries = true;
    }

    if (this.dirtyFrame) this.paintFrame(plot);
    if (this.dirtySeries) this.paintSeries(plot);
    if (paint || this.dirtyOverlay) this.surface.blit();

    if (this.showCrosshair) this.paintOverlay(plot);
    else if (this.liveRegion) this.liveRegion.textContent = '';

    if (this.dirtyFrame || this.dirtySeries) {
      this.surface.canvas.setAttribute('aria-label', a11y.label(this.traces, this.stores));
    }
    this.dirtyFrame = false;
    this.dirtySeries = false;
    this.dirtyOverlay = false;
    this.crosshairPainted = this.showCrosshair;
  }

  // ---- Events and sync -----------------------------------------------------

  /** Subscribes to `'frame'`, `'zoom'` or `'destroy'`. */
  on<K extends EventName>(type: K, fn: Listener<K>): void {
    if (!this.destroyed) this.events.on(type, fn);
  }

  off<K extends EventName>(type: K, fn: Listener<K>): void {
    if (!this.destroyed) this.events.off(type, fn);
  }

  /** Mirrors the crosshair between both charts, by X value. Zoom stays independent. */
  sync(other: ChartBase): void {
    if (this.destroyed || other === this) return;
    this.syncTargets.add(other);
    other.syncTargets.add(this);
  }

  unsync(other: ChartBase): void {
    this.syncTargets.delete(other);
    other.syncTargets.delete(this);
  }

  /** Releases listeners, observers and buffers. Safe to call twice. */
  destroy(): void {
    if (this.destroyed) return;
    this.events.emit('destroy', {});
    this.destroyed = true;
    this.events.clear();
    cancelAnimationFrame(this.drawId);
    cancelAnimationFrame(this.moveId);
    this.observer?.disconnect();
    this.observer = null;
    this.aborter.abort();
    this.unwatch();
    this.liveRegion?.remove();
    this.liveRegion = null;
    for (const other of this.syncTargets) other.syncTargets.delete(this);
    this.syncTargets.clear();
    this.surface.dispose();
    this.stores.length = 0;
  }

  // ---- State ---------------------------------------------------------------

  /** Validates and resolves `options` into config and traces, committing only if every id is unique. */
  private apply(options: O): void {
    const valid = validate(options);
    const traces = (valid.series ?? []).map((s, i) => trace(s, i, valid));
    const ids = new Map<string, number>();
    traces.forEach((t, i) => {
      if (t.id === undefined) return;
      if (ids.has(t.id)) throw new Error(`duplicate series id "${t.id}"`);
      ids.set(t.id, i);
    });
    const config = resolve(valid);

    this.options = valid;
    this.config = { ...config, theme: system(config.theme) };
    this.traces = traces;
    this.ids = ids;
    this.stacks = group(traces);
    this.source = {
      stores: this.stores,
      traces,
      groups: { left: group(traces, 'left'), right: group(traces, 'right') },
      right: traces.some((t) => t.axis === 'right'),
    };
    check(traces);
  }

  private list(): Series[] {
    return this.options.series ?? [];
  }

  private toggle(ref: Ref, hidden: boolean): void {
    if (this.destroyed) return;
    const idx = this.index(ref);
    if (this.traces[idx].hidden === hidden) return;
    const series = this.list().map((s, i) => (i === idx ? { ...s, hidden } : s));
    this.apply({ ...this.options, series });
    this.grid.reset();
    this.invalidate();
  }

  /** Turns every store into a ring of `window` points (no-op in snapshot mode). */
  private stream(): void {
    const { window } = this.config;
    if (window <= 0) return;
    for (const s of this.stores) s.stream(window);
    this.surface.enableSeriesLayer();
    this.reclamp();
  }

  private index(ref: Ref): number {
    if (typeof ref === 'string') {
      const idx = this.ids.get(ref);
      if (idx === undefined) throw new Error(`series id "${ref}" not found`);
      return idx;
    }
    if (!Number.isInteger(ref) || ref < 0 || ref >= this.stores.length) {
      throw new Error(`series index ${ref} out of range (${this.stores.length} series)`);
    }
    return ref;
  }

  private describe(ref: Ref): string {
    return typeof ref === 'string' ? `"${ref}"` : String(ref);
  }

  private fail(ref: Ref, e: unknown): Error {
    return new Error(`series ${this.describe(ref)}: ${(e as Error).message}`, { cause: e });
  }

  private isVisible(i: number): boolean {
    return visible(this.source, i);
  }

  private domain(axis: 'left' | 'right'): Domain {
    return axis === 'right' ? this.grid.right : this.grid.left;
  }

  private plotRect(): PlotRect {
    const [top, right, bottom, left] = this.config.padding;
    return { x: left, y: top, w: this.surface.cssW - left - right, h: this.surface.cssH - top - bottom };
  }

  /** Marks every layer dirty and schedules a draw when `auto` is on. */
  private invalidate(): void {
    this.dirtyDomain = true;
    this.dirtyFrame = true;
    this.dirtySeries = true;
    this.schedule();
  }

  private schedule(): void {
    if (!this.config.auto || this.suspendCount > 0 || this.drawId) return;
    this.drawId = requestAnimationFrame(() => {
      this.drawId = 0;
      this.draw();
    });
  }

  /** Interaction repaint, coalesced to one per frame regardless of `auto`. */
  private repaint(): void {
    if (this.destroyed || this.moveId) return;
    this.moveId = requestAnimationFrame(() => {
      this.moveId = 0;
      this.draw();
    });
  }

  // ---- Zoom internals ------------------------------------------------------

  private extent(): viewport.Range | null {
    let from = Infinity;
    let to = -Infinity;
    for (let i = 0; i < this.stores.length; i++) {
      if (!this.isVisible(i)) continue;
      const s = this.stores[i];
      if (s.xMin < from) from = s.xMin;
      if (s.xMax > to) to = s.xMax;
    }
    return Number.isFinite(from) ? { from, to } : null;
  }

  private focus(from: number, to: number, fit = this.range?.fit): void {
    const next = viewport.fit(from, to, this.extent());
    if (!next) {
      this.reset();
      return;
    }
    this.range = fit === undefined ? next : { ...next, fit };
    this.invalidate();
    this.events.emit('zoom', { from: next.from, to: next.to });
  }

  /** Keeps the zoom window inside the data after it changed. */
  private reclamp(): void {
    if (!this.range) return;
    const extent = this.extent();
    const next = viewport.follow(this.range, extent);
    if (next === this.range) return;
    this.range = next;
    this.events.emit('zoom', next ? { from: next.from, to: next.to } : (extent ?? { from: 0, to: 0 }));
  }

  private scale(px: number, factor: number): void {
    const extent = this.extent();
    if (!extent) return;
    const current = this.range ?? extent;
    if (current.to <= current.from) return;
    const window = { xMin: current.from, xMax: current.to, yMin: 0, yMax: 0 };
    const anchor = pxToX(px, window, this.plotRect(), this.config.x.type);
    const next = viewport.scale(current, extent, anchor, factor);
    if (next === null) this.reset();
    else if (next) this.focus(next.from, next.to);
  }

  private pan(px: number): void {
    const extent = this.extent();
    if (!extent) return;
    const current = this.range ?? extent;
    const span = current.to - current.from;
    const { w } = this.plotRect();
    if (span <= 0 || w <= 0) return;
    const next = viewport.shift(current, extent, -(px / w) * span);
    if (next) this.focus(next.from, next.to);
  }

  // ---- Painting ------------------------------------------------------------

  private paintFrame(plot: PlotRect): void {
    const ctx = this.surface.frameContext();
    const { cssW, cssH } = this.surface;
    ctx.clearRect(0, 0, cssW, cssH);
    ctx.fillStyle = this.config.theme.background;
    ctx.fillRect(0, 0, cssW, cssH);
    if (!this.stores.some((_, i) => this.isVisible(i))) return;

    renderGrid(ctx, this.grid.left, plot, this.config, this.ticks);
    renderAxes(ctx, this.grid.left, plot, this.config, 'left', this.ticks);
    if (this.source.right) renderAxes(ctx, this.grid.right, plot, this.config, 'right', this.ticks);
    renderLegend(
      ctx,
      this.traces.filter((t) => !t.hidden),
      plot,
      this.config.theme.font,
    );
  }

  private paintSeries(plot: PlotRect): void {
    const ctx = this.surface.seriesContext();
    if (ctx) ctx.clearRect(0, 0, this.surface.cssW, this.surface.cssH);
    const target = ctx ?? this.surface.frameContext();

    target.save();
    target.beginPath();
    target.rect(plot.x, plot.y, plot.w, plot.h);
    target.clip();

    const { groups, stacked } = this.stacks;
    for (let i = 0; i < this.stores.length; i++) {
      if (!stacked.has(i) && this.isVisible(i)) this.paintTrace(target, i, plot);
    }
    for (const members of groups.values()) {
      if (members.length < 2) continue;
      const shown = members.filter((i) => this.isVisible(i));
      if (shown.length < 2) {
        for (const i of shown) this.paintTrace(target, i, plot);
        continue;
      }
      renderStackedBands(
        target,
        shown.map((i) => this.stores[i]),
        shown.map((i) => this.traces[i]),
        plot,
        this.domain(this.traces[shown[0]].axis),
      );
    }
    target.restore();
  }

  private paintTrace(ctx: CanvasRenderingContext2D, i: number, plot: PlotRect): void {
    const t = this.traces[i];
    const d = this.domain(t.axis);
    if (t.dash) ctx.setLineDash(t.dash);
    this.renderSeries(ctx, this.slot.bind(this.stores[i], d.xMin, d.xMax, t.min ?? d.yMin, t.max ?? d.yMax), plot, t);
    if (t.dash) ctx.setLineDash(SOLID);
  }

  private paintOverlay(plot: PlotRect): void {
    const views = this.hovered();
    if (this.onHover || this.liveRegion) {
      const hits = computeHits(views, this.traces, plot, this.cursorX, this.config.x.type);
      if (this.onHover && hits.length > 0) this.onHover(hits);
      if (this.liveRegion) this.liveRegion.textContent = a11y.announce(hits);
    }
    renderCrosshair(
      this.surface.ctx,
      views,
      this.traces,
      plot,
      this.config,
      { x: this.cursorX, y: this.cursorY },
      this.surface.cssW,
    );
  }

  /** One view per series for hit-testing; stacked members read their cumulative sums. */
  private hovered(): SeriesView[] {
    const sums = new Map<number, Float64Array>();
    for (const members of this.stacks.groups.values()) {
      if (members.length < 2) continue;
      const first = this.stores[members[0]];
      const n = first.count;
      if (n === 0) continue;
      // Physical layout (length = cap) so physOf() indexes correctly after the ring wraps.
      const running = new Float64Array(first.cap);
      for (const i of members) {
        const s = this.stores[i];
        if (s.count !== n) continue;
        const sum = new Float64Array(s.cap);
        let p = s.head;
        let toWrap = s.cap - s.head;
        for (let j = 0; j < n; j++) {
          running[p] += s.yArr[p];
          sum[p] = running[p];
          if (--toWrap === 0) {
            p = 0;
            toWrap = s.cap;
          } else {
            p++;
          }
        }
        sums.set(i, sum);
      }
    }

    if (this.hovers.length > this.stores.length) this.hovers.length = this.stores.length;
    return this.stores.map((store, i) => {
      const t = this.traces[i];
      const d = this.domain(t.axis);
      const slot = (this.hovers[i] ??= new Slot());
      return slot.bind(store, d.xMin, d.xMax, t.min ?? d.yMin, t.max ?? d.yMax, sums.get(i));
    });
  }

  // ---- Interaction ---------------------------------------------------------

  private attach(): void {
    const canvas = this.surface.canvas;
    const { signal } = this.aborter;
    const shift = () => this.surface.invalidateClientRect();

    // The chart owns wheel and drag gestures on the canvas, not page scroll elsewhere.
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointermove', (e) => this.input.move(e), { signal });
    canvas.addEventListener('pointerdown', (e) => this.input.down(e), { signal });
    canvas.addEventListener('pointerup', (e) => this.input.up(e), { signal });
    canvas.addEventListener('pointercancel', (e) => this.input.up(e), { signal });
    canvas.addEventListener('pointerleave', () => this.input.leave(), { signal });
    canvas.addEventListener('wheel', (e) => this.input.wheel(e), { passive: false, signal });
    canvas.addEventListener('keydown', (e) => this.key(e), { signal });
    // Capture catches scrolling in any ancestor, which moves the canvas too.
    window.addEventListener('scroll', shift, { passive: true, capture: true, signal });
    window.addEventListener('resize', shift, { passive: true, signal });

    this.observer = new ResizeObserver(() => {
      if (!this.surface.measure()) return;
      this.dirtyDomain = true;
      this.dirtyFrame = true;
      this.dirtySeries = true;
      this.draw();
    });
    this.observer.observe(canvas);
  }

  private hover(x: number, y: number): void {
    this.cursorX = x;
    this.cursorY = y;
    this.showCrosshair = true;
    this.dirtyOverlay = true;
    this.notifySyncCrosshair();
    this.repaint();
  }

  private leave(): void {
    this.showCrosshair = false;
    this.dirtyOverlay = true;
    this.draw();
    for (const other of this.syncTargets) other.injectCursorLeave();
  }

  /** Arrow keys step the crosshair through the first visible series (Shift: 10 points); Escape hides it. */
  private key(e: KeyboardEvent): void {
    if (document.activeElement !== this.surface.canvas) return;
    const ref = this.stores.findIndex((_, i) => this.isVisible(i));
    if (ref < 0) return;
    const store = this.stores[ref];
    const step = e.shiftKey ? 10 : 1;
    const outside = this.cursorLogical < 0 || this.cursorLogical >= store.count;

    switch (e.key) {
      case 'ArrowLeft':
        this.cursorLogical = outside ? store.count - 1 : Math.max(0, this.cursorLogical - step);
        break;
      case 'ArrowRight':
        this.cursorLogical = outside ? 0 : Math.min(store.count - 1, this.cursorLogical + step);
        break;
      case 'Escape':
        e.preventDefault();
        this.leave();
        return;
      default:
        return;
    }
    e.preventDefault();

    const x = store.xArr[store.physOf(this.cursorLogical)];
    this.cursorX = xToPx(x, this.domain(this.traces[ref].axis), this.plotRect(), this.config.x.type);
    this.showCrosshair = true;
    this.dirtyOverlay = true;
    this.draw();
    this.notifySyncCrosshair();
  }

  /** Sends the cursor X value to synced charts while it is inside the plot. */
  private notifySyncCrosshair(): void {
    const plot = this.plotRect();
    const { cursorX: x, cursorY: y } = this;
    if (x < plot.x || x > plot.x + plot.w || y < plot.y || y > plot.y + plot.h) return;
    const value = pxToX(x, this.grid.left, plot, this.config.x.type);
    for (const other of this.syncTargets) other.injectCursor(value);
  }

  /** Shows the crosshair at data X `value`, as pushed by a synced chart. */
  private injectCursor(value: number): void {
    const d = this.grid.left;
    if (d.xMax <= d.xMin) return;
    const plot = this.plotRect();
    this.cursorX = xToPx(Math.min(d.xMax, Math.max(d.xMin, value)), d, plot);
    const hit = computeHits(this.hovered(), this.traces, plot, this.cursorX, this.config.x.type)[0];
    const y = hit ? hit.py : plot.y + plot.h / 2;
    this.cursorY = Math.min(plot.y + plot.h, Math.max(plot.y, y));
    this.showCrosshair = true;
    this.dirtyOverlay = true;
    this.draw();
  }

  private injectCursorLeave(): void {
    this.showCrosshair = false;
    this.dirtyOverlay = true;
    this.draw();
  }
}
