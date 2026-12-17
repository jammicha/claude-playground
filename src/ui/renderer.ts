import { isCarnivore } from "../sim/genome";
import { bodyRadius, maxEnergy, type Creature, type World } from "../sim/world";
import type { Camera } from "./camera";

/** Where the current tool would act, drawn as a ring under the pointer. */
export interface Brush {
  x: number;
  y: number;
  radius: number;
  color: string;
}

interface Flash {
  x: number;
  y: number;
  radius: number;
  start: number;
}

const FLASH_MS = 700;

/** Draws a world onto a canvas through a camera, with an optional selected creature highlighted. */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private background: HTMLCanvasElement | null = null;
  private backgroundFor: World | null = null;
  private image: ImageData | null = null;
  private flashes: Flash[] = [];
  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is not available");
    this.ctx = ctx;
  }

  /** Match the canvas backing store to its CSS size and the screen's pixel density. */
  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  /** Canvas pixels per CSS pixel. */
  pixelRatio(): number {
    return this.canvas.width / Math.max(1, this.canvas.getBoundingClientRect().width);
  }

  /** Convert a mouse position (CSS pixels relative to the canvas) to world coordinates (not wrapped). */
  toWorld(camera: Camera, cssX: number, cssY: number): { x: number; y: number } {
    const dpr = this.pixelRatio();
    return camera.toWorld(cssX * dpr, cssY * dpr, this.canvas.width, this.canvas.height);
  }

  /** Show a meteor impact at a world position. */
  flash(x: number, y: number, radius: number): void {
    this.flashes.push({ x, y, radius, start: performance.now() });
  }

  draw(world: World, camera: Camera, selected: Creature | undefined, brush?: Brush): void {
    const { ctx, canvas } = this;
    const { width, height } = world.config;
    const scale = camera.scale(canvas.width, canvas.height);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#050b14";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const meadows = this.meadows(world);
    const chill = Math.max(0, 1 - world.growthFactor());
    const now = performance.now();
    this.flashes = this.flashes.filter((f) => now - f.start < FLASH_MS);
    // Visible world rectangle, with a margin so creatures half off-screen still draw.
    const margin = 20;
    const vx0 = camera.cx - canvas.width / 2 / scale - margin;
    const vx1 = camera.cx + canvas.width / 2 / scale + margin;
    const vy0 = camera.cy - canvas.height / 2 / scale - margin;
    const vy1 = camera.cy + canvas.height / 2 / scale + margin;

    // Zoomed in near an edge, the wrapped neighbours of the world show too, so draw each visible copy.
    for (const { ox, oy } of camera.tiles(canvas.width, canvas.height)) {
      ctx.setTransform(scale, 0, 0, scale, (ox - camera.cx) * scale + canvas.width / 2, (oy - camera.cy) * scale + canvas.height / 2);
      // The meadow bitmap carries a one-cell border copied from the opposite edges, so smoothing
      // blends across the wrap. Neighbouring tiles overlap by that border, which holds the same
      // picture, so no clipping (and no anti-aliased seam) is needed.
      const cw = world.food.cellW;
      const ch = world.food.cellH;
      // At zoom 1 the world sits alone in the frame, so clip the border off the letterbox.
      const alone = camera.zoom <= 1;
      if (alone) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
        ctx.clip();
      }
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(meadows, -cw, -ch, width + 2 * cw, height + 2 * ch);
      if (alone) ctx.restore();

      const culled = camera.zoom > 1;
      // Carrion: small dull marks that fade as they rot.
      for (const k of world.carcasses) {
        if (culled && (k.x + ox < vx0 || k.x + ox > vx1 || k.y + oy < vy0 || k.y + oy > vy1)) continue;
        const fresh = Math.min(1, k.energy / 40);
        ctx.fillStyle = `rgba(170, 140, 120, ${0.25 + 0.45 * fresh})`;
        ctx.beginPath();
        ctx.arc(k.x, k.y, 1.5 + 1.5 * fresh, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const c of world.creatures) {
        if (culled && (c.x + ox < vx0 || c.x + ox > vx1 || c.y + oy < vy0 || c.y + oy > vy1)) continue;
        this.drawCreature(c, world.species.get(c.speciesId)?.founder.hue ?? c.genome.hue);
      }

      if (selected?.alive) {
        const r = bodyRadius(selected.genome);
        ctx.strokeStyle = "rgba(255,255,255,0.9)";
        ctx.lineWidth = 1.5 / scale;
        ctx.beginPath();
        ctx.arc(selected.x, selected.y, r + 4, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([4 / scale, 4 / scale]);
        ctx.strokeStyle = "rgba(255,255,255,0.35)";
        ctx.beginPath();
        ctx.arc(selected.x, selected.y, selected.genome.sense, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      for (const f of this.flashes) {
        const t = (now - f.start) / FLASH_MS;
        ctx.fillStyle = `rgba(255, 170, 60, ${0.55 * (1 - t)})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius * (0.6 + 0.6 * t), 0, Math.PI * 2);
        ctx.fill();
      }

      // Winter frost: a cool haze over the land that deepens as growth falls below normal.
      if (chill > 0) {
        ctx.fillStyle = `rgba(190, 215, 255, ${(0.35 * chill).toFixed(3)})`;
        ctx.fillRect(0, 0, width, height);
      }

      // Drought: a dusty amber haze over the whole land.
      if (world.inDrought()) {
        ctx.fillStyle = "rgba(200, 150, 70, 0.22)";
        ctx.fillRect(0, 0, width, height);
      }

      if (brush) {
        ctx.strokeStyle = brush.color;
        ctx.lineWidth = 1.5 / scale;
        ctx.beginPath();
        ctx.arc(brush.x, brush.y, brush.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  /** Creatures wear their species' colour, so the map matches the species list. */
  private drawCreature(c: Creature, hue: number): void {
    const { ctx } = this;
    const g = c.genome;
    const r = bodyRadius(g);
    const vigour = Math.max(0.25, Math.min(1, c.energy / maxEnergy(g)));
    const carn = isCarnivore(g);
    const light = carn ? 52 : 62;

    ctx.fillStyle = `hsla(${hue.toFixed(0)}, 75%, ${light}%, ${0.55 + 0.45 * vigour})`;
    ctx.beginPath();
    ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
    ctx.fill();

    // Heading: a pointed snout for hunters, a short line for grazers.
    const hx = Math.cos(c.heading);
    const hy = Math.sin(c.heading);
    if (carn) {
      ctx.fillStyle = `hsl(${hue.toFixed(0)}, 80%, 35%)`;
      ctx.beginPath();
      ctx.moveTo(c.x + hx * (r + 3.5), c.y + hy * (r + 3.5));
      ctx.lineTo(c.x - hy * r * 0.7, c.y + hx * r * 0.7);
      ctx.lineTo(c.x + hy * r * 0.7, c.y - hx * r * 0.7);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.strokeStyle = "rgba(255,255,255,0.5)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(c.x + hx * r * 0.3, c.y + hy * r * 0.3);
      ctx.lineTo(c.x + hx * (r + 1.5), c.y + hy * (r + 1.5));
      ctx.stroke();
    }
  }

  /**
   * Plant cover, one pixel per meadow cell plus a wrapped one-pixel border,
   * scaled up smoothly. Redrawn every frame so grazing shows live.
   */
  private meadows(world: World): HTMLCanvasElement {
    const { food } = world;
    if (!this.background || this.backgroundFor !== world) {
      this.background = document.createElement("canvas");
      this.background.width = food.cols + 2;
      this.background.height = food.rows + 2;
      this.backgroundFor = world;
      this.image = null;
    }
    const bctx = this.background.getContext("2d")!;
    const pw = food.cols + 2;
    this.image ??= bctx.createImageData(pw, food.rows + 2);
    const data = this.image.data;
    const max = food.maxBiomass;
    for (let p = 0; p < pw * (food.rows + 2); p++) {
      // Padded pixel (px, py) shows meadow cell (px - 1, py - 1), wrapped round the world.
      const cx = ((p % pw) - 1 + food.cols) % food.cols;
      const cy = (Math.floor(p / pw) - 1 + food.rows) % food.rows;
      const i = cy * food.cols + cx;
      const g = food.biomass[i]! / max; // how lush this cell is right now
      const soil = food.capacity[i]! / max; // how lush it could be
      const o = p * 4;
      // Deep water blue (barren) to green (lush); grazed fertile ground shows as a duller olive.
      data[o] = 8 + 26 * soil * (1 - g);
      data[o + 1] = 18 + 22 * soil + 70 * g;
      data[o + 2] = 34 + 4 * g;
      data[o + 3] = 255;
    }
    bctx.putImageData(this.image, 0, 0);
    return this.background;
  }
}
