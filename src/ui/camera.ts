import { wrap, wrapDelta } from "../sim/grid";

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;
/** Zoom the camera moves to when you start following a creature from the whole-world view. */
export const FOLLOW_ZOOM = 3;

/**
 * Where the viewer looks. Zoom 1 shows the whole world, centred and fitted to
 * the canvas. Zoomed in, the centre can be anywhere: the world wraps at its
 * edges, so the view wraps with it.
 */
export class Camera {
  zoom = MIN_ZOOM;
  cx: number;
  cy: number;
  /** Id of the creature the camera keeps centred, if any. */
  following: number | null = null;

  constructor(
    readonly worldWidth: number,
    readonly worldHeight: number,
  ) {
    this.cx = worldWidth / 2;
    this.cy = worldHeight / 2;
  }

  /** Screen pixels per world unit, for a canvas of the given size. */
  scale(canvasW: number, canvasH: number): number {
    return Math.min(canvasW / this.worldWidth, canvasH / this.worldHeight) * this.zoom;
  }

  /** A screen point (canvas pixels) as a world point. Not wrapped, so callers can tell the letterbox at zoom 1 from the world. */
  toWorld(sx: number, sy: number, canvasW: number, canvasH: number): { x: number; y: number } {
    const s = this.scale(canvasW, canvasH);
    return { x: this.cx + (sx - canvasW / 2) / s, y: this.cy + (sy - canvasH / 2) / s };
  }

  /** Zoom by `factor`, keeping the world point under the screen point (sx, sy) where it is. */
  zoomAt(factor: number, sx: number, sy: number, canvasW: number, canvasH: number): void {
    const before = this.toWorld(sx, sy, canvasW, canvasH);
    this.zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.zoom * factor));
    if (this.zoom <= MIN_ZOOM) {
      this.reset();
      return;
    }
    // Following keeps the creature centred, so only a free camera pivots on the pointer.
    if (this.following === null) {
      const s = this.scale(canvasW, canvasH);
      this.cx = wrap(before.x - (sx - canvasW / 2) / s, this.worldWidth);
      this.cy = wrap(before.y - (sy - canvasH / 2) / s, this.worldHeight);
    }
  }

  /** Move the view by a drag of (dx, dy) screen pixels. Does nothing at zoom 1, where the whole world is in view. */
  pan(dx: number, dy: number, canvasW: number, canvasH: number): void {
    if (this.zoom <= MIN_ZOOM) return;
    const s = this.scale(canvasW, canvasH);
    this.following = null;
    this.cx = wrap(this.cx - dx / s, this.worldWidth);
    this.cy = wrap(this.cy - dy / s, this.worldHeight);
  }

  /** Start following a creature, zooming in if the whole world is in view. */
  follow(id: number): void {
    this.following = id;
    if (this.zoom <= MIN_ZOOM) this.zoom = FOLLOW_ZOOM;
  }

  /**
   * Glide toward the followed creature's position. `ease` is the share of the
   * remaining distance covered this frame; the shortest way round the wrapped
   * world is used, so crossing an edge doesn't swing the camera across the map.
   */
  track(x: number, y: number, ease = 0.2): void {
    if (this.zoom <= MIN_ZOOM) return;
    this.cx = wrap(this.cx + wrapDelta(x - this.cx, this.worldWidth) * ease, this.worldWidth);
    this.cy = wrap(this.cy + wrapDelta(y - this.cy, this.worldHeight) * ease, this.worldHeight);
  }

  /** Back to the whole world. */
  reset(): void {
    this.zoom = MIN_ZOOM;
    this.following = null;
    this.cx = this.worldWidth / 2;
    this.cy = this.worldHeight / 2;
  }

  /**
   * World-sized tile offsets that overlap the view. At zoom 1 that is just the
   * world itself; zoomed in near an edge it includes the wrapped neighbours.
   */
  tiles(canvasW: number, canvasH: number): { ox: number; oy: number }[] {
    if (this.zoom <= MIN_ZOOM) return [{ ox: 0, oy: 0 }];
    const s = this.scale(canvasW, canvasH);
    const x0 = this.cx - canvasW / 2 / s;
    const x1 = this.cx + canvasW / 2 / s;
    const y0 = this.cy - canvasH / 2 / s;
    const y1 = this.cy + canvasH / 2 / s;
    const out: { ox: number; oy: number }[] = [];
    for (let tx = Math.floor(x0 / this.worldWidth); tx * this.worldWidth < x1; tx++) {
      for (let ty = Math.floor(y0 / this.worldHeight); ty * this.worldHeight < y1; ty++) {
        out.push({ ox: tx * this.worldWidth, oy: ty * this.worldHeight });
      }
    }
    return out;
  }
}
