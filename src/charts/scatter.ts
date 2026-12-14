/** @file Scatter chart: one dot per point, stride-thinned to at most `limit` dots per series. */

import { ChartBase } from '../core/chart.ts';
import { renderScatter } from '../render/series/scatter.ts';
import type { Trace } from '../config/resolve.ts';
import type { PlotRect, ScatterOptions, SeriesView } from '../types.ts';

/** Canvas 2D scatter chart. */
export class ScatterChart extends ChartBase<ScatterOptions> {
  constructor(canvas: HTMLCanvasElement, options: ScatterOptions = {}) {
    super(canvas, options);
  }

  protected renderSeries(ctx: CanvasRenderingContext2D, view: SeriesView, plot: PlotRect, trace: Trace): void {
    renderScatter(ctx, view, plot, trace, this.config.limit);
  }
}
