import type { Rng } from "./rng";

/**
 * Fertility map: smooth, wrapping value noise in [0, 1]. Plants grow far more
 * often on fertile ground, which gives each world its own geography of
 * meadows and deserts, and so different evolutionary pressures.
 */
export class Terrain {
  private readonly octaves: { grid: Float32Array; n: number; weight: number }[] = [];

  constructor(
    readonly width: number,
    readonly height: number,
    rng: Rng,
  ) {
    const layers = [
      { n: 4, weight: 0.6 },
      { n: 9, weight: 0.3 },
      { n: 20, weight: 0.1 },
    ];
    for (const { n, weight } of layers) {
      const grid = new Float32Array(n * n);
      for (let i = 0; i < grid.length; i++) grid[i] = rng.next();
      this.octaves.push({ grid, n, weight });
    }
  }

  /** Fertility at a world position, 0..1, contrast-stretched so there are real deserts. */
  fertility(x: number, y: number): number {
    let v = 0;
    for (const { grid, n, weight } of this.octaves) {
      const gx = (x / this.width) * n;
      const gy = (y / this.height) * n;
      const x0 = Math.floor(gx);
      const y0 = Math.floor(gy);
      const tx = smooth(gx - x0);
      const ty = smooth(gy - y0);
      const at = (ix: number, iy: number) => grid[(((iy % n) + n) % n) * n + (((ix % n) + n) % n)]!;
      const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
      const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
      v += (top * (1 - ty) + bottom * ty) * weight;
    }
    const stretched = (v - 0.3) / 0.4;
    return Math.min(1, Math.max(0, stretched));
  }
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}
