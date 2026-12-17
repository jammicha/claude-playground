import { applyLut, buildPalette, encodeGif, toRgb15 } from "./gif";

// Records the world canvas into a timelapse GIF: one frame every
// `ticksPerFrame` simulation ticks, so the result is the same length at any
// speed. Frames keep the world's aspect ratio (so the letterbox around the
// world at zoom 1 is cropped off), are downscaled and captioned.

export type TimelapseOptions = {
  frames: number;
  ticksPerFrame: number;
  maxWidth: number;
  delayCs: number;
};

export const DEFAULT_TIMELAPSE: TimelapseOptions = {
  frames: 120,
  ticksPerFrame: 50,
  maxWidth: 360,
  delayCs: 8,
};

export class TimelapseRecorder {
  readonly opts: TimelapseOptions;
  private readonly frames: Uint16Array[] = [];
  private readonly scratch: HTMLCanvasElement;
  private width = 0;
  private height = 0;
  private lastTick = -Infinity;

  constructor(opts: Partial<TimelapseOptions> = {}) {
    this.opts = { ...DEFAULT_TIMELAPSE, ...opts };
    this.scratch = document.createElement("canvas");
  }

  get captured(): number {
    return this.frames.length;
  }

  get done(): boolean {
    return this.frames.length >= this.opts.frames;
  }

  /** Call after each render; grabs a frame when enough ticks have passed. */
  maybeCapture(source: HTMLCanvasElement, tick: number, caption: string, worldAspect: number): void {
    if (this.done || tick - this.lastTick < this.opts.ticksPerFrame) return;
    if (source.width === 0 || source.height === 0) return;
    const crop = centredCrop(source.width, source.height, worldAspect);
    if (this.width === 0) {
      const scale = Math.min(1, this.opts.maxWidth / crop.w);
      // Even sizes keep the GIF tidy; the size is fixed at the first frame.
      this.width = Math.max(2, Math.round((crop.w * scale) / 2) * 2);
      this.height = Math.max(2, Math.round((crop.h * scale) / 2) * 2);
      this.scratch.width = this.width;
      this.scratch.height = this.height;
    }
    const ctx = this.scratch.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(source, crop.x, crop.y, crop.w, crop.h, 0, 0, this.width, this.height);
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textBaseline = "bottom";
    const label = `Tidepool · ${caption}`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(0,0,0,0.6)";
    ctx.fillRect(0, this.height - 18, tw + 12, 18);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, 6, this.height - 3);
    const { data } = ctx.getImageData(0, 0, this.width, this.height);
    this.frames.push(toRgb15(data));
    this.lastTick = tick;
  }

  /** Encode what was captured into a GIF blob. */
  encode(): Blob {
    const { palette, lut } = buildPalette(this.frames);
    const indexed = this.frames.map((f) => applyLut(f, lut));
    const bytes = encodeGif(indexed, {
      width: this.width,
      height: this.height,
      palette,
      delayCs: this.opts.delayCs,
    });
    return new Blob([bytes as BlobPart], { type: "image/gif" });
  }
}

/** The largest centred rectangle of the given aspect ratio inside w × h. */
export function centredCrop(w: number, h: number, aspect: number): { x: number; y: number; w: number; h: number } {
  const cw = w / h > aspect ? h * aspect : w;
  const ch = w / h > aspect ? h : w / aspect;
  return { x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch };
}
