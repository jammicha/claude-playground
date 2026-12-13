import { isCarnivore } from "../sim/genome";
import { bodyRadius, maxEnergy, type Creature, type World } from "../sim/world";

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

/** Draws a world onto a canvas, scaled to fit, with an optional selected creature highlighted. */
export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private background: HTMLCanvasElement | null = null;
  private backgroundFor: World | null = null;
  private image: ImageData | null = null;
  private flashes: Flash[] = [];
  scale = 1;
  offsetX = 0;
  offsetY = 0;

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

  /** Convert a mouse position (CSS pixels relative to the canvas) to world coordinates. */
  toWorld(cssX: number, cssY: number): { x: number; y: number } {
    const dpr = this.canvas.width / Math.max(1, this.canvas.getBoundingClientRect().width);
    return { x: (cssX * dpr - this.offsetX) / this.scale, y: (cssY * dpr - this.offsetY) / this.scale };
  }

  /** Show a meteor impact at a world position. */
  flash(x: number, y: number, radius: number): void {
    this.flashes.push({ x, y, radius, start: performance.now() });
  }

  draw(world: World, selected: Creature | undefined, brush?: Brush): void {
    const { ctx, canvas } = this;
    const { width, height } = world.config;
    this.scale = Math.min(canvas.width / width, canvas.height / height);
    this.offsetX = (canvas.width - width * this.scale) / 2;
    this.offsetY = (canvas.height - height * this.scale) / 2;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#050b14";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(this.scale, 0, 0, this.scale, this.offsetX, this.offsetY);

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.meadows(world), 0, 0, width, height);

    // Creatures
    for (const c of world.creatures) this.drawCreature(c, world.species.get(c.speciesId)?.founder.hue ?? c.genome.hue);

    if (selected?.alive) {
      const r = bodyRadius(selected.genome);
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 1.5 / this.scale;
      ctx.beginPath();
      ctx.arc(selected.x, selected.y, r + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([4 / this.scale, 4 / this.scale]);
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath();
      ctx.arc(selected.x, selected.y, selected.genome.sense, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const now = performance.now();
    this.flashes = this.flashes.filter((f) => now - f.start < FLASH_MS);
    for (const f of this.flashes) {
      const t = (now - f.start) / FLASH_MS;
      ctx.fillStyle = `rgba(255, 170, 60, ${0.55 * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius * (0.6 + 0.6 * t), 0, Math.PI * 2);
      ctx.fill();
    }

    if (brush) {
      ctx.strokeStyle = brush.color;
      ctx.lineWidth = 1.5 / this.scale;
      ctx.beginPath();
      ctx.arc(brush.x, brush.y, brush.radius, 0, Math.PI * 2);
      ctx.stroke();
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

  /** Plant cover, one pixel per meadow cell, scaled up smoothly. Redrawn every frame so grazing shows live. */
  private meadows(world: World): HTMLCanvasElement {
    const { food } = world;
    if (!this.background || this.backgroundFor !== world) {
      this.background = document.createElement("canvas");
      this.background.width = food.cols;
      this.background.height = food.rows;
      this.backgroundFor = world;
      this.image = null;
    }
    const bctx = this.background.getContext("2d")!;
    this.image ??= bctx.createImageData(food.cols, food.rows);
    const data = this.image.data;
    const max = food.maxBiomass;
    for (let i = 0; i < food.biomass.length; i++) {
      const g = food.biomass[i]! / max; // how lush this cell is right now
      const soil = food.capacity[i]! / max; // how lush it could be
      const o = i * 4;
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
