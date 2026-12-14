/** @file Line chart: each series drawn as one batched polyline (min/max envelope when dense). */

import { ChartBase } from '../core/chart.ts';
import { renderLine } from '../render/series/line.ts';
import type { Trace } from '../config/resolve.ts';
import type { Options, PlotRect, SeriesView } from '../types.ts';

/** Canvas 2D line chart. */
export class LineChart extends ChartBase {
  constructor(canvas: HTMLCanvasElement, options: Options = {}) {
    super(canvas, options);
  }

  protected renderSeries(ctx: CanvasRenderingContext2D, view: SeriesView, plot: PlotRect, trace: Trace): void {
    renderLine(ctx, view, plot, trace);
  }
}
