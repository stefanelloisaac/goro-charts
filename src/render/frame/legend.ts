/**
 * @file Legend card in the plot's top-right corner, shown with two or more
 * series. One row when it fits the plot width, otherwise one item per line.
 */

import type { PlotRect } from '../../types.ts';
import type { Config, Trace } from '../../config/resolve.ts';
import { roundedRect } from '../shape.ts';

type LegendItem = Pick<Trace, 'name' | 'color'>;

export function renderLegend(
  ctx: CanvasRenderingContext2D,
  traces: readonly LegendItem[],
  plot: PlotRect,
  font: Config['theme']['font'],
): void {
  if (traces.length < 2) return;

  const dotR = 4;
  const dotD = dotR * 2;
  const gap = 6;
  const itemGap = 16;
  const padX = 10;
  const padY = 7;
  const cardR = 6;

  ctx.font = `${font.size}px ${font.family}`;

  const items: { width: number; trace: LegendItem }[] = traces.map((t) => ({
    trace: t,
    width: dotD + gap + ctx.measureText(t.name).width,
  }));
  const totalW = items.reduce((s, it) => s + it.width + (s > 0 ? itemGap : 0), 0);
  const maxItemW = Math.max(...items.map((it) => it.width));

  const horizontal = totalW <= plot.w - 16;

  let cardW: number;
  let cardH: number;

  if (horizontal) {
    cardW = totalW + padX * 2;
    cardH = font.size + padY * 2;
  } else {
    cardW = maxItemW + padX * 2;
    cardH = items.length * (font.size + 6) + padY * 2;
  }

  const x = plot.x + plot.w - cardW - 8;
  const y = plot.y + 8;

  ctx.fillStyle = 'rgba(10,12,14,0.70)';
  ctx.beginPath();
  roundedRect(ctx, x, y, cardW, cardH, cardR);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  roundedRect(ctx, x, y, cardW, cardH, cardR);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  if (horizontal) {
    let cx = x + padX;
    for (let i = 0; i < items.length; i++) {
      if (i > 0) cx += itemGap;
      const it = items[i];
      const cy = y + cardH / 2;

      ctx.fillStyle = it.trace.color;
      ctx.beginPath();
      ctx.arc(cx + dotR, cy, dotR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillText(it.trace.name, cx + dotD + gap, cy);

      cx += it.width;
    }
  } else {
    ctx.textBaseline = 'top';
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const iy = y + padY + i * (font.size + 6);

      ctx.fillStyle = it.trace.color;
      ctx.beginPath();
      ctx.arc(x + padX + dotR, iy + font.size / 2, dotR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.fillText(it.trace.name, x + padX + dotD + gap, iy);
    }
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
}
