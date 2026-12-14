/**
 * @file Area fill plus top-line stroke, decimated like the line renderer.
 * Under `'break'` gaps every run of valid samples is its own fill + stroke.
 */

import type { SeriesView, PlotRect } from '../../types.ts';
import type { Trace } from '../../config/resolve.ts';
import { resolveRenderWindow } from '../../math/window.ts';

/** Column centre x, then first, min, max and last y of the column. */
type ColData = [number, number, number, number, number];

function paintRun(ctx: CanvasRenderingContext2D, run: readonly ColData[], bottomY: number, trace: Trace): void {
  const firstCol = run[0];
  const lastCol = run[run.length - 1];

  ctx.beginPath();
  ctx.moveTo(firstCol[0], firstCol[1]);
  for (const col of run) {
    ctx.lineTo(col[0], col[1]);
    ctx.lineTo(col[0], col[2]);
    ctx.lineTo(col[0], col[3]);
    ctx.lineTo(col[0], col[4]);
  }
  ctx.lineTo(lastCol[0], bottomY);
  ctx.lineTo(firstCol[0], bottomY);
  ctx.closePath();

  ctx.fillStyle = trace.fill;
  if (trace.opacity < 1) ctx.globalAlpha = trace.opacity;
  ctx.fill();
  ctx.globalAlpha = 1;

  // The stroke traces only the top edge, never the closure.
  ctx.beginPath();
  ctx.strokeStyle = trace.color;
  ctx.lineWidth = trace.width;
  ctx.lineCap = 'round';
  ctx.moveTo(firstCol[0], firstCol[1]);
  for (const col of run) {
    ctx.lineTo(col[0], col[1]);
    ctx.lineTo(col[0], col[2]);
    ctx.lineTo(col[0], col[3]);
    ctx.lineTo(col[0], col[4]);
  }
  ctx.stroke();
}

export function renderArea(ctx: CanvasRenderingContext2D, view: SeriesView, plot: PlotRect, trace: Trace): void {
  const { xArr, yArr, count: n, cap } = view;
  if (n === 0) return;

  const win = resolveRenderWindow(view, view.xMin, view.xMax);
  if (win.iEnd < win.iStart) return;
  const nVisible = win.iEnd - win.iStart + 1;

  const xRange = view.xMax - view.xMin;
  const yRange = view.yMax - view.yMin;
  const xScale = xRange > 0 ? plot.w / xRange : 0;
  const xOff = plot.x - view.xMin * xScale;
  const yScale = yRange > 0 ? plot.h / yRange : 0;
  const yOff = plot.y + plot.h + view.yMin * yScale;
  const bottomY = plot.y + plot.h;
  const gapMode = trace.gaps;

  let p = win.pStart;
  let toWrap = win.toWrapStart;

  ctx.lineJoin = 'round';

  const N_DENSE = plot.w * 2;

  if (nVisible > N_DENSE) {
    const runs: ColData[][] = [];
    let currentRun: ColData[] = [];
    let ci = -1;
    let cMinY = 0;
    let cMaxY = 0;
    let cFirstY = 0;
    let cLastY = 0;
    let colHasData = false;

    const closeColumn = () => {
      if (colHasData) {
        currentRun.push([ci + 0.5, cFirstY, cMinY, cMaxY, cLastY]);
      } else if (gapMode === 'break' && currentRun.length > 0) {
        runs.push(currentRun);
        currentRun = [];
      }
    };

    for (let i = win.iStart; i <= win.iEnd; i++) {
      const px = xOff + xArr[p] * xScale;
      const c = px | 0;
      const rawY = yArr[p];
      const isGap = Number.isNaN(rawY);

      if (c !== ci) {
        closeColumn();
        ci = c;
        colHasData = false;
      }

      if (!isGap || gapMode === 'zero') {
        const y = isGap ? 0 : rawY;
        const py = yOff - y * yScale;
        if (!colHasData) {
          cFirstY = cMinY = cMaxY = cLastY = py;
          colHasData = true;
        } else {
          if (py < cMinY) cMinY = py;
          if (py > cMaxY) cMaxY = py;
          cLastY = py;
        }
      }

      if (--toWrap === 0) {
        p = 0;
        toWrap = cap;
      } else p++;
    }
    closeColumn();
    if (currentRun.length > 0) runs.push(currentRun);

    for (const run of runs) paintRun(ctx, run, bottomY, trace);
  } else {
    const runs: ColData[][] = [];
    let currentRun: ColData[] = [];
    p = win.pStart;
    toWrap = win.toWrapStart;
    for (let i = win.iStart; i <= win.iEnd; i++) {
      const rawY = yArr[p];
      const isGap = Number.isNaN(rawY);

      if (isGap && gapMode !== 'zero') {
        if (gapMode === 'break' && currentRun.length > 0) {
          runs.push(currentRun);
          currentRun = [];
        }
      } else {
        const y = isGap ? 0 : rawY;
        const px = xOff + xArr[p] * xScale;
        const py = yOff - y * yScale;
        currentRun.push([px, py, py, py, py]);
      }

      if (--toWrap === 0) {
        p = 0;
        toWrap = cap;
      } else p++;
    }
    if (currentRun.length > 0) runs.push(currentRun);

    for (const run of runs) paintRun(ctx, run, bottomY, trace);
  }
}
