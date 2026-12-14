/**
 * @file Series line as one batched stroke. Above 2 points per pixel column it
 * draws a min/max envelope per column instead of the raw polyline.
 */

import type { SeriesView, PlotRect } from '../../types.ts';
import type { Trace } from '../../config/resolve.ts';
import { resolveRenderWindow } from '../../math/window.ts';

export function renderLine(ctx: CanvasRenderingContext2D, view: SeriesView, plot: PlotRect, trace: Trace): void {
  const { xArr, yArr, count: n, cap } = view;
  if (n === 0) return;
  const win = resolveRenderWindow(view, view.xMin, view.xMax);
  if (win.iEnd < win.iStart) return;
  const nVisible = win.iEnd - win.iStart + 1;

  ctx.strokeStyle = trace.color;
  ctx.lineWidth = trace.width;
  const dense = nVisible > plot.w * 2;
  ctx.lineJoin = dense ? 'bevel' : 'round';
  ctx.lineCap = dense ? 'butt' : 'round';
  ctx.beginPath();

  const xRange = view.xMax - view.xMin;
  const yRange = view.yMax - view.yMin;
  const xScale = xRange > 0 ? plot.w / xRange : 0;
  const xOff = plot.x - view.xMin * xScale;
  const yScale = yRange > 0 ? plot.h / yRange : 0;
  const yOff = plot.y + plot.h + view.yMin * yScale;
  const gapMode = trace.gaps;

  let p = win.pStart;
  let toWrap = win.toWrapStart;

  if (dense) {
    let col = -1;
    let colMinY = 0;
    let colMaxY = 0;
    let colHasData = false;
    // Columns are joined into one sub-path so the envelope reads as a ribbon.
    let penDown = false;

    const flush = (cx: number) => {
      if (!penDown) {
        ctx.moveTo(cx, colMinY);
        penDown = true;
      } else {
        ctx.lineTo(cx, colMinY);
      }
      ctx.lineTo(cx, colMaxY);
    };

    const closeColumn = () => {
      if (colHasData) flush(col + 0.5);
      else if (gapMode === 'break') penDown = false;
    };

    for (let i = win.iStart; i <= win.iEnd; i++) {
      const px = xOff + xArr[p] * xScale;
      const c = px | 0;
      const rawY = yArr[p];
      const isGap = Number.isNaN(rawY);

      if (c !== col) {
        closeColumn();
        col = c;
        colHasData = false;
      }

      if (!isGap || gapMode === 'zero') {
        const y = isGap ? 0 : rawY;
        const py = yOff - y * yScale;
        if (!colHasData) {
          colMinY = colMaxY = py;
          colHasData = true;
        } else {
          if (py < colMinY) colMinY = py;
          if (py > colMaxY) colMaxY = py;
        }
      }

      if (--toWrap === 0) {
        p = 0;
        toWrap = cap;
      } else p++;
    }
    closeColumn();
  } else {
    let segOpen = false;
    for (let i = win.iStart; i <= win.iEnd; i++) {
      const rawY = yArr[p];
      const isGap = Number.isNaN(rawY);

      if (isGap && gapMode !== 'zero') {
        if (gapMode === 'break') segOpen = false;
      } else {
        const y = isGap ? 0 : rawY;
        const px = xOff + xArr[p] * xScale;
        const py = yOff - y * yScale;
        if (!segOpen) {
          ctx.moveTo(px, py);
          segOpen = true;
        } else {
          ctx.lineTo(px, py);
        }
      }

      if (--toWrap === 0) {
        p = 0;
        toWrap = cap;
      } else p++;
    }
  }
  ctx.stroke();
}
