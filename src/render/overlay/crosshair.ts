/**
 * @file Crosshair guides, markers and the tooltip card. Values are linearly
 * interpolated between the two samples bracketing the cursor.
 */

import type { SeriesView, PlotRect, ScaleType } from '../../types.ts';
import type { Config, Trace } from '../../config/resolve.ts';
import { formatNumber, formatTimeTick } from '../../math/format.ts';
import { xToPx, yToPx, pxToX } from '../../math/scale.ts';
import { roundedRect } from '../shape.ts';

/** Interpolated sample for one series at the cursor position. */
export interface Hit {
  px: number;
  py: number;
  xVal: number;
  yVal: number;
  color: string;
  /** Series name. */
  label: string;
  /** Index of the series in the chart. */
  seriesIndex: number;
}

export type Overlay = Pick<Config, 'x' | 'theme' | 'crosshair' | 'tooltip'>;

/** Gaps (NaN) and markers outside the plot produce no hit. */
export function computeHits(
  views: readonly SeriesView[],
  traces: readonly Trace[],
  plot: PlotRect,
  cursorX: number,
  scaleType?: ScaleType,
): Hit[] {
  const hits: Hit[] = [];

  for (let s = 0; s < views.length; s++) {
    if (traces[s].hidden) continue;
    const view = views[s];
    const n = view.count;
    if (n === 0) continue;

    const cursorVal = pxToX(cursorX, view, plot, scaleType);
    const loLogical = view.bracketLogical(cursorVal);
    const hiLogical = loLogical + 1 < n ? loLogical + 1 : n - 1;
    const lo = view.physOf(loLogical);
    const hi = view.physOf(hiLogical);

    const x0 = view.xArr[lo];
    const x1 = view.xArr[hi];
    const y0 = view.yArr[lo];
    const y1 = view.yArr[hi];
    let t = x1 > x0 ? (cursorVal - x0) / (x1 - x0) : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const xVal = x0 + (x1 - x0) * t;
    const yVal = y0 + (y1 - y0) * t;
    const px = xToPx(xVal, view, plot, scaleType);
    const py = yToPx(yVal, view, plot);

    if (!Number.isFinite(yVal) || !Number.isFinite(px) || !Number.isFinite(py)) continue;
    if (px < plot.x || px > plot.x + plot.w) continue;
    if (py < plot.y || py > plot.y + plot.h) continue;

    hits.push({
      px,
      py,
      xVal,
      yVal,
      color: traces[s].color,
      label: traces[s].name,
      seriesIndex: s,
    });
  }
  return hits;
}

export function renderCrosshair(
  ctx: CanvasRenderingContext2D,
  views: readonly SeriesView[],
  traces: readonly Trace[],
  plot: PlotRect,
  overlay: Overlay,
  cursor: { x: number; y: number },
  cssW: number,
): void {
  if (cursor.x < plot.x || cursor.x > plot.x + plot.w) return;
  if (cursor.y < plot.y || cursor.y > plot.y + plot.h) return;

  const { x, theme, crosshair, tooltip } = overlay;
  const hits = computeHits(views, traces, plot, cursor.x, x.type);
  if (hits.length === 0) return;

  const guidePx = hits[0].px;
  const cursorX = hits[0].xVal;

  ctx.strokeStyle = theme.crosshair;
  ctx.lineWidth = crosshair.width;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(guidePx, plot.y);
  ctx.lineTo(guidePx, plot.y + plot.h);
  ctx.stroke();
  ctx.setLineDash([]);

  if (hits.length === 1) {
    const h = hits[0];
    ctx.strokeStyle = theme.crosshair;
    ctx.lineWidth = crosshair.width;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(plot.x, h.py);
    ctx.lineTo(plot.x + plot.w, h.py);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // The dark halo keeps markers readable over filled areas.
  for (const h of hits) {
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.beginPath();
    ctx.arc(h.px, h.py, crosshair.radius + 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = h.color;
    ctx.beginPath();
    ctx.arc(h.px, h.py, crosshair.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const fv = (h: Hit): string => {
    const trace = traces[h.seriesIndex];
    if (trace.format) return trace.format(h.yVal);
    if (tooltip.y) return tooltip.y(h.yVal, trace.series);
    return formatNumber(h.yVal);
  };
  const fxRow = (value: number): string => {
    if (tooltip.x) return tooltip.x(value);
    if (x.type === 'time') return formatTimeTick(value, 'second', x.zone);
    return formatNumber(value);
  };
  const { size, family } = theme.font;
  const nameFont = `${size}px ${family}`;
  const valueFont = `600 ${size + 1}px ${family}`;
  const pad = 10;
  const dotR = 4;
  const colGap = 8;
  const rowH = size + 6;
  const cardR = 6;

  ctx.font = nameFont;
  const nameW = Math.max(...hits.map((h) => ctx.measureText(h.label).width));

  ctx.font = valueFont;
  const valueW = Math.max(...hits.map((h) => ctx.measureText(fv(h)).width));

  ctx.font = nameFont;
  const xLabelW = ctx.measureText('x').width;
  ctx.font = valueFont;
  const xValW = ctx.measureText(fxRow(cursorX)).width;

  const col2W = Math.max(0, nameW, xLabelW);
  const col3W = Math.max(valueW, xValW);

  const cardW = pad * 2 + dotR * 2 + colGap + col2W + colGap + col3W;
  const headerH = rowH + 4;
  const dividerH = 2;
  const cardH = pad * 2 + headerH + dividerH + hits.length * rowH;

  let tx = guidePx + 14;
  if (tx + cardW > cssW) tx = Math.max(2, guidePx - cardW - 14);
  let ty = cursor.y - cardH - 10;
  if (ty < 2) ty = cursor.y + 10;
  if (ty + cardH > plot.y + plot.h) {
    ty = Math.max(2, cursor.y - cardH - 10);
  }

  ctx.fillStyle = 'rgba(10,12,14,0.70)';
  ctx.beginPath();
  roundedRect(ctx, tx, ty, cardW, cardH, cardR);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  roundedRect(ctx, tx, ty, cardW, cardH, cardR);
  ctx.stroke();

  const xRowY = ty + pad;
  ctx.fillStyle = theme.text;
  ctx.globalAlpha = 0.5;
  ctx.font = nameFont;
  ctx.fillText('x', tx + pad + dotR * 2 + colGap, xRowY + rowH - 4);
  ctx.globalAlpha = 1;

  ctx.font = valueFont;
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillText(fxRow(cursorX), tx + cardW - pad, xRowY + rowH - 4);

  const divY = ty + pad + headerH + 1;
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(tx + pad, divY);
  ctx.lineTo(tx + cardW - pad, divY);
  ctx.stroke();

  for (let i = 0; i < hits.length; i++) {
    const h = hits[i];
    const ry = ty + pad + headerH + dividerH + i * rowH;

    ctx.fillStyle = h.color;
    ctx.beginPath();
    ctx.arc(tx + pad + dotR, ry + rowH / 2, dotR, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = nameFont;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.fillText(h.label, tx + pad + dotR * 2 + colGap, ry + rowH - 4);

    ctx.font = valueFont;
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.90)';
    ctx.fillText(fv(h), tx + cardW - pad, ry + rowH - 4);
  }

  ctx.textAlign = 'left';
  ctx.globalAlpha = 1;
}
