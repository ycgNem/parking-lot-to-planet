import type { Assets, ImageKey } from "./assets";

/**
 * Paints a small copy of the site's backdrop behind the whole page. CSS blurs and darkens it, so the
 * space around the panels takes the site's colours, and greens up with the scene as the site recovers.
 */
export class Ambient {
  private readonly ctx: CanvasRenderingContext2D | null;
  private drawn = "";

  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly assets: Assets,
  ) {
    // Tiny on purpose: the browser's smoothing when it is stretched does most of the blurring.
    canvas.width = 64;
    canvas.height = 36;
    this.ctx = canvas.getContext("2d");
    if (this.ctx) this.ctx.imageSmoothingEnabled = true;
  }

  /** `life` is the scene's 0 (barren) to 1 (alive). Redraws only when what it shows has changed. */
  draw(backdrop: string, life: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const level = Math.round(Math.min(1, Math.max(0, life)) * 50) / 50;
    const key = `${backdrop}:${level}`;
    if (key === this.drawn) return;
    const barren = this.assets.get(`bg_${backdrop}_barren` as ImageKey);
    const alive = this.assets.get(`bg_${backdrop}_alive` as ImageKey);
    if (!barren) return;
    this.drawn = key;
    const { width, height } = this.canvas;
    ctx.globalAlpha = 1;
    ctx.drawImage(barren, 0, 0, width, height);
    if (alive && level > 0) {
      ctx.globalAlpha = level;
      ctx.drawImage(alive, 0, 0, width, height);
      ctx.globalAlpha = 1;
    }
  }
}
