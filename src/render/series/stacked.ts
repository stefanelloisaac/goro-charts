/**
 * @file Stacked area bands: each layer fills between its cumulative edge and
 * the previous one (or the plot bottom). Decimated per column like the line.
 */

import type { SeriesView, PlotRect, Domain } from '../../types.ts';
import type { Trace } from '../../config/resolve.ts';
import { resolveRenderWindow } from '../../math/window.ts';

type LayerStyle = Pick<Trace, 'color' | 'width' | 'fill' | 'opacity'>;

/** Per-column min (`top`) and max (`bot`) pixel y of one cumulative edge. */
interface Decimated {
  cx: number[];
  top: number[];
  bot: number[];
}

/** `stores` and `styles` are ordered bottom layer first. */
export function renderStackedBands(
  ctx: CanvasRenderingContext2D,
  stores: readonly SeriesView[],
  styles: readonly LayerStyle[],
  plot: PlotRect,
  domain: Domain,
): void {
  const first = stores[0];
  if (first.count === 0) return;

  const win = resolveRenderWindow(first, domain.xMin, domain.xMax);
  if (win.iEnd < win.iStart) return;
  const nVis = win.iEnd - win.iStart + 1;

  const { xArr, cap } = first;

  const xRange = domain.xMax - domain.xMin;
  const yRange = domain.yMax - domain.yMin;
  const xScale = xRange > 0 ? plot.w / xRange : 0;
  const xOff = plot.x - domain.xMin * xScale;
  const yScale = yRange > 0 ? plot.h / yRange : 0;
  const yOff = plot.y + plot.h + domain.yMin * yScale;
  const bottomY = plot.y + plot.h;
  const topY = plot.y;

  // Clamped so a band never spills past the frame when the domain lags the sums.
  const clampY = (yPx: number): number => (yPx < topY ? topY : yPx > bottomY ? bottomY : yPx);
  const py = (cumY: number): number => clampY(yOff - cumY * yScale);

  // NaN adds 0 so a gap does not poison the layers above it.
  const cumYArr: Float64Array[] = [];
  const running = new Float64Array(nVis);
  for (let li = 0; li < stores.length; li++) {
    const s = stores[li];
    let p = s.physOf(win.iStart);
    let toWrap = s.cap - p;
    for (let j = 0; j < nVis; j++) {
      const v = s.yArr[p];
      if (!Number.isNaN(v)) running[j] += v;
      if (--toWrap === 0) {
        p = 0;
        toWrap = s.cap;
      } else p++;
    }
    cumYArr.push(new Float64Array(running));
  }

  ctx.lineJoin = 'round';

  const pStart = win.pStart;
  if (nVis > plot.w * 2) {
    renderDecimated(ctx, cumYArr, styles, xArr, pStart, cap, xOff, xScale, py, bottomY);
  } else {
    renderSparse(ctx, cumYArr, styles, xArr, pStart, cap, nVis, xOff, xScale, py, bottomY);
  }
}

function renderSparse(
  ctx: CanvasRenderingContext2D,
  cumYArr: Float64Array[],
  styles: readonly LayerStyle[],
  xArr: Float64Array<ArrayBufferLike>,
  head: number,
  cap: number,
  n: number,
  xOff: number,
  xScale: number,
  py: (cumY: number) => number,
  bottomY: number,
): void {
  const xs = new Float64Array(n);
  let p = head;
  let toWrap = cap - head;
  for (let j = 0; j < n; j++) {
    xs[j] = xOff + xArr[p] * xScale;
    if (--toWrap === 0) {
      p = 0;
      toWrap = cap;
    } else p++;
  }

  for (let li = 0; li < cumYArr.length; li++) {
    const cumCurr = cumYArr[li];
    const style = styles[li];

    ctx.beginPath();
    ctx.fillStyle = style.fill;
    if (style.opacity < 1) ctx.globalAlpha = style.opacity;

    ctx.moveTo(xs[0], py(cumCurr[0]));
    for (let j = 1; j < n; j++) ctx.lineTo(xs[j], py(cumCurr[j]));

    if (li === 0) {
      ctx.lineTo(xs[n - 1], bottomY);
      ctx.lineTo(xs[0], bottomY);
    } else {
      const cumPrev = cumYArr[li - 1];
      for (let j = n - 1; j >= 0; j--) ctx.lineTo(xs[j], py(cumPrev[j]));
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.width;
    ctx.lineCap = 'round';
    ctx.moveTo(xs[0], py(cumCurr[0]));
    for (let j = 1; j < n; j++) ctx.lineTo(xs[j], py(cumCurr[j]));
    ctx.stroke();
  }
}

function renderDecimated(
  ctx: CanvasRenderingContext2D,
  cumYArr: Float64Array[],
  styles: readonly LayerStyle[],
  xArr: Float64Array<ArrayBufferLike>,
  head: number,
  cap: number,
  xOff: number,
  xScale: number,
  py: (cumY: number) => number,
  bottomY: number,
): void {
  const n = cumYArr[0].length;

  const colOf = new Int32Array(n);
  {
    let p = head;
    let toWrap = cap - head;
    for (let j = 0; j < n; j++) {
      colOf[j] = (xOff + xArr[p] * xScale) | 0;
      if (--toWrap === 0) {
        p = 0;
        toWrap = cap;
      } else p++;
    }
  }

  const layers: Decimated[] = cumYArr.map((cum) => {
    const cx: number[] = [];
    const top: number[] = [];
    const bot: number[] = [];
    let col = -1;
    let minY = 0;
    let maxY = 0;
    for (let j = 0; j < n; j++) {
      const c = colOf[j];
      const yPx = py(cum[j]);
      if (c !== col) {
        if (col >= 0) {
          cx.push(col + 0.5);
          top.push(minY);
          bot.push(maxY);
        }
        col = c;
        minY = maxY = yPx;
      } else {
        if (yPx < minY) minY = yPx;
        if (yPx > maxY) maxY = yPx;
      }
    }
    if (col >= 0) {
      cx.push(col + 0.5);
      top.push(minY);
      bot.push(maxY);
    }
    return { cx, top, bot };
  });

  for (let li = 0; li < layers.length; li++) {
    const cur = layers[li];
    const m = cur.cx.length;
    if (m === 0) continue;
    const style = styles[li];

    ctx.beginPath();
    ctx.fillStyle = style.fill;
    if (style.opacity < 1) ctx.globalAlpha = style.opacity;

    ctx.moveTo(cur.cx[0], cur.top[0]);
    for (let k = 0; k < m; k++) {
      ctx.lineTo(cur.cx[k], cur.top[k]);
      ctx.lineTo(cur.cx[k], cur.bot[k]);
    }

    if (li === 0) {
      ctx.lineTo(cur.cx[m - 1], bottomY);
      ctx.lineTo(cur.cx[0], bottomY);
    } else {
      const prev = layers[li - 1];
      for (let k = prev.cx.length - 1; k >= 0; k--) {
        ctx.lineTo(prev.cx[k], prev.bot[k]);
        ctx.lineTo(prev.cx[k], prev.top[k]);
      }
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.strokeStyle = style.color;
    ctx.lineWidth = style.width;
    ctx.lineCap = 'round';
    ctx.moveTo(cur.cx[0], cur.top[0]);
    for (let k = 0; k < m; k++) {
      ctx.lineTo(cur.cx[k], cur.top[k]);
      ctx.lineTo(cur.cx[k], cur.bot[k]);
    }
    ctx.stroke();
  }
}
