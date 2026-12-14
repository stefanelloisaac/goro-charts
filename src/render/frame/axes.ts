/**
 * @file Grid and tick labels. The grid is a dashed lattice inside a closed
 * frame; labels sit outside the frame. With a {@link TickCache} the ticks and
 * labels are read from it instead of being recomputed.
 */

import type { Domain, PlotRect } from '../../types.ts';
import type { Config } from '../../config/resolve.ts';
import { generateTicks } from '../../math/ticks.ts';
import { TickCache, xLabel, xTicks, yLabel } from '../../math/tick-cache.ts';
import { xToPx, yToPx } from '../../math/scale.ts';

/** The parts of the chart config the grid and axes read. */
export type Axes = Pick<Config, 'x' | 'y' | 'theme'>;

/** Draw the background grid (dashed internal lines + closed frame). */
export function renderGrid(
  ctx: CanvasRenderingContext2D,
  d: Domain,
  plot: PlotRect,
  axes: Axes,
  cache?: TickCache,
): void {
  const { x, y, theme } = axes;
  ctx.setLineDash([6, 4]);

  const bottom = plot.y + plot.h;
  const right = plot.x + plot.w;

  ctx.strokeStyle = theme.grid;
  ctx.lineWidth = 0.5;

  // Lines on the frame edges are skipped; the frame draws those.
  const yValues = cache ? cache.yLeftTicks : generateTicks(d.yMin, d.yMax, y.ticks);
  ctx.beginPath();
  for (const v of yValues) {
    const py = yToPx(v, d, plot);
    if (py <= plot.y || py >= bottom) continue;
    ctx.moveTo(plot.x, py);
    ctx.lineTo(right, py);
  }
  ctx.stroke();

  const xValues = cache ? cache.xTicks : xTicks(d, x).values;
  ctx.beginPath();
  for (const v of xValues) {
    const px = xToPx(v, d, plot, x.type);
    if (px <= plot.x || px >= right) continue;
    ctx.moveTo(px, plot.y);
    ctx.lineTo(px, bottom);
  }
  ctx.stroke();

  ctx.strokeStyle = theme.axis;
  ctx.lineWidth = 0.8;
  ctx.strokeRect(plot.x, plot.y, plot.w, plot.h);

  ctx.setLineDash([]);
}

/** Draw tick labels: Y on the given side, X below (left side only). */
export function renderAxes(
  ctx: CanvasRenderingContext2D,
  d: Domain,
  plot: PlotRect,
  axes: Axes,
  side: 'left' | 'right' = 'left',
  cache?: TickCache,
): void {
  const { x, y, theme } = axes;
  ctx.font = `${theme.font.size}px ${theme.font.family}`;
  ctx.fillStyle = theme.text;

  const yValues = cache
    ? side === 'right'
      ? cache.yRightTicks
      : cache.yLeftTicks
    : generateTicks(d.yMin, d.yMax, y.ticks);
  const yLabels = cache ? (side === 'right' ? cache.yRightLabels : cache.yLeftLabels) : null;

  ctx.textAlign = side === 'right' ? 'left' : 'right';
  ctx.textBaseline = 'middle';
  const ypx = side === 'right' ? plot.x + plot.w + 6 : plot.x - 6;
  for (let i = 0; i < yValues.length; i++) {
    const label = yLabels ? yLabels[i] : yLabel(yValues[i], y);
    ctx.fillText(label, ypx, yToPx(yValues[i], d, plot));
  }

  if (side !== 'left') return;

  const { values, unit } = cache ? { values: cache.xTicks, unit: cache.xUnit } : xTicks(d, x);
  const xLabels = cache?.xLabels;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let i = 0; i < values.length; i++) {
    const label = xLabels ? xLabels[i] : xLabel(values[i], unit, x);
    ctx.fillText(label, xToPx(values[i], d, plot, x.type), plot.y + plot.h + 6);
  }
}
