/**
 * @file Visible canvas plus two DPR-aware offscreen layers: frame (background,
 * grid, axes, legend) and series (allocated only once streaming starts).
 */

interface Layer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
}

export class Surface {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  readonly dpr: number;

  cssW = 0;
  cssH = 0;

  private frameCanvas: Layer | null = null;
  private seriesCanvas: Layer | null = null;
  private series = false;
  /** Cached so pointer/wheel handlers never force layout. */
  private rect: { left: number; top: number } | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    canvas.setAttribute('role', 'img');
    canvas.tabIndex = 0;
    this.dpr = window.devicePixelRatio || 1;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context not available');
    this.ctx = ctx;
    this.measure();
  }

  get seriesLayerEnabled(): boolean {
    return this.series;
  }

  /** Idempotent; the layer is kept for the chart's lifetime. */
  enableSeriesLayer(): void {
    this.series = true;
  }

  /** Resizes the backing stores to the CSS box. Returns whether the size changed. */
  measure(): boolean {
    const box = this.canvas.getBoundingClientRect();
    const w = Math.floor(box.width);
    const h = Math.floor(box.height);
    if (w <= 0 || h <= 0) return false;

    const bw = w * this.dpr;
    const bh = h * this.dpr;
    if (this.cssW === w && this.cssH === h && this.canvas.width === bw) return false;

    this.cssW = w;
    this.cssH = h;
    this.canvas.width = bw;
    this.canvas.height = bh;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.frameCanvas = null;
    this.seriesCanvas = null;
    this.rect = null;
    return true;
  }

  clientRect(): { left: number; top: number } {
    if (!this.rect) {
      const box = this.canvas.getBoundingClientRect();
      this.rect = { left: box.left, top: box.top };
    }
    return this.rect;
  }

  invalidateClientRect(): void {
    this.rect = null;
  }

  frameContext(): CanvasRenderingContext2D {
    this.frameCanvas = this.layer(this.frameCanvas);
    return this.frameCanvas.ctx;
  }

  /** `null` until {@link enableSeriesLayer}; callers then draw series on the frame layer. */
  seriesContext(): CanvasRenderingContext2D | null {
    if (!this.series) return null;
    this.seriesCanvas = this.layer(this.seriesCanvas);
    return this.seriesCanvas.ctx;
  }

  /** Composes frame then series onto the visible canvas. */
  blit(): void {
    if (!this.frameCanvas) return;
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.ctx.drawImage(this.frameCanvas.canvas, 0, 0);
    if (this.series && this.seriesCanvas) this.ctx.drawImage(this.seriesCanvas.canvas, 0, 0);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  dispose(): void {
    this.frameCanvas = null;
    this.seriesCanvas = null;
  }

  private layer(current: Layer | null): Layer {
    const { width, height } = this.canvas;
    if (current && current.canvas.width === width && current.canvas.height === height) return current;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Offscreen 2D context not available');
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    return { canvas, ctx };
  }
}
