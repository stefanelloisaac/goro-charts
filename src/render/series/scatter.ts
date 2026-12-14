/**
 * @file One dot per point. Above `limit` visible points only every
 * `floor(n / limit)`-th point is drawn.
 */

import type { SeriesView, PlotRect } from '../../types.ts';
import type { Trace } from '../../config/resolve.ts';
import { resolveRenderWindow } from '../../math/window.ts';

function advance(p: number, k: number, cap: number): number {
  const next = p + k;
  return next >= cap ? next - cap : next;
}

export function renderScatter(
  ctx: CanvasRenderingContext2D,
  view: SeriesView,
  plot: PlotRect,
  trace: Trace,
  limit: number,
): void {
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
  const gapMode = trace.gaps;
  const step = nVisible > limit ? Math.max(1, Math.floor(nVisible / limit)) : 1;
  const r = trace.radius;

  let p = win.pStart;

  ctx.fillStyle = trace.color;
  ctx.beginPath();

  for (let i = win.iStart; i <= win.iEnd; i += step) {
    const rawY = yArr[p];
    const isGap = Number.isNaN(rawY);
    if (!isGap || gapMode === 'zero') {
      const y = isGap ? 0 : rawY;
      const px = xOff + xArr[p] * xScale;
      const py = yOff - y * yScale;
      ctx.moveTo(px + r, py);
      ctx.arc(px, py, r, 0, Math.PI * 2);
    }
    p = advance(p, step, cap);
  }
  ctx.fill();
}
