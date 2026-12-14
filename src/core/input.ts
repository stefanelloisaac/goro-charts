/** @file Pointer, wheel and pinch gestures translated into pan, zoom and hover. */

import type { PlotRect } from '../types.ts';

/** What the chart exposes to the gesture layer. State changes apply synchronously. */
export interface Host {
  canvas: HTMLCanvasElement;
  /** Cached canvas client rect. */
  rect(): { left: number; top: number };
  plot(): PlotRect;
  pan(dx: number): void;
  zoom(anchor: number, factor: number): void;
  hover(x: number, y: number): void;
  /** Pointer left the canvas (outside a gesture). */
  leave(): void;
  /** Hides the crosshair without redrawing (pinch in progress). */
  hide(): void;
  /** Coalesced repaint. */
  repaint(): void;
}

interface Point {
  x: number;
  y: number;
}

/** CSS pixels per wheel line and page, so every device scrolls on one scale. */
const LINE = 16;
const PAGE = 400;
/** Largest single wheel step, in normalized pixels. */
const WHEEL_CAP = 500;
/** Largest per-event pinch zoom factor (and its inverse). */
const PINCH_CAP = 2;

export class Input {
  dragging = false;
  pinching = false;
  private readonly pointers = new Map<number, Point>();
  private lastX = 0;
  private pinchDist = 0;
  private pinchX = 0;
  private readonly host: Host;

  constructor(host: Host) {
    this.host = host;
  }

  move(e: PointerEvent): void {
    const { x, y } = this.locate(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x, y });

    if (this.pointers.size === 2) {
      this.pinch();
      this.host.hide();
      this.host.repaint();
      return;
    }

    if (this.dragging) {
      const dx = x - this.lastX;
      this.lastX = x;
      if (dx !== 0) this.host.pan(dx);
    }
    this.host.hover(x, y);
  }

  down(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const { x, y } = this.locate(e);
    const plot = this.host.plot();
    if (x < plot.x || x > plot.x + plot.w || y < plot.y || y > plot.y + plot.h) return;

    this.pointers.set(e.pointerId, { x, y });
    if (this.pointers.size === 1) {
      this.dragging = true;
      this.lastX = x;
    } else if (this.pointers.size === 2) {
      this.dragging = false;
      this.pinching = true;
      this.pinchDist = 0;
      this.pinchX = 0;
    }
    try {
      this.host.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Capture is optional; panning still works while the pointer stays over the canvas.
    }
  }

  up(e: PointerEvent): void {
    const tracked = this.pointers.delete(e.pointerId);
    if (this.pinching && this.pointers.size < 2) {
      this.pinching = false;
      const rest = this.pointers.values().next().value;
      if (rest) {
        this.dragging = true;
        this.lastX = rest.x;
      }
    }
    if (this.pointers.size === 0) this.dragging = false;
    if (!tracked) return;
    try {
      this.host.canvas.releasePointerCapture(e.pointerId);
    } catch {
      // Already released (pointercancel).
    }
  }

  leave(): void {
    if (this.dragging || this.pinching) return;
    this.host.leave();
  }

  /** Positive deltaY zooms out; `exp(delta / 500)` makes 100 px ≈ a 22 % step. */
  wheel(e: WheelEvent): void {
    e.preventDefault();
    let delta = e.deltaY;
    if (e.deltaMode === 1) delta *= LINE;
    else if (e.deltaMode === 2) delta *= PAGE;
    delta = Math.max(-WHEEL_CAP, Math.min(WHEEL_CAP, delta));
    this.host.zoom(this.locate(e).x, Math.exp(delta / WHEEL_CAP));
    this.host.repaint();
  }

  /** Finger spread zooms around the centroid; centroid travel pans. The first move only seeds. */
  private pinch(): void {
    const it = this.pointers.values();
    const a = it.next().value!;
    const b = it.next().value!;
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const x = (a.x + b.x) / 2;

    if (this.pinchDist !== 0 && dist !== 0) {
      const factor = Math.max(1 / PINCH_CAP, Math.min(PINCH_CAP, this.pinchDist / dist));
      if (factor !== 1) this.host.zoom(x, factor);
      const dx = x - this.pinchX;
      if (dx !== 0) this.host.pan(dx);
    }
    this.pinchDist = dist;
    this.pinchX = x;
  }

  private locate(e: MouseEvent): Point {
    const rect = this.host.rect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
}
