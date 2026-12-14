/** @file Area chart: the line path closed to the plot bottom and filled, stroke on top. */

import { ChartBase } from '../core/chart.ts';
import { renderArea } from '../render/series/area.ts';
import type { Trace } from '../config/resolve.ts';
import type { Options, PlotRect, SeriesView } from '../types.ts';

/** Canvas 2D area chart. */
export class AreaChart extends ChartBase {
  constructor(canvas: HTMLCanvasElement, options: Options = {}) {
    super(canvas, options);
  }

  protected renderSeries(ctx: CanvasRenderingContext2D, view: SeriesView, plot: PlotRect, trace: Trace): void {
    renderArea(ctx, view, plot, trace);
  }
}
