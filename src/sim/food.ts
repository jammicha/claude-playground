import type { Terrain } from "./terrain";

/**
 * Plant cover as a grid of meadow cells. Each cell regrows logistically
 * toward a capacity set by the terrain's fertility, and grazers eat from the
 * cell they stand on, down to a root reserve they can't reach. Grazed cells
 * regrow from that reserve, so herds must keep moving, and the map shows where
 * they have been.
 */
/** Share of each cell's capacity that grazers can't eat. */
export const ROOT_RESERVE = 0.25;

export class Food {
  readonly cols: number;
  readonly rows: number;
  readonly cellW: number;
  readonly cellH: number;
  readonly biomass: Float32Array;
  readonly capacity: Float32Array;
  private totalCapacity = 0;

  constructor(
    readonly width: number,
    readonly height: number,
    terrain: Terrain,
    readonly maxBiomass: number,
    /** Regrowth rate; mutable so the player can turn the seasons up or down. */
    public growth: number,
    cellSize = 10,
  ) {
    this.cols = Math.ceil(width / cellSize);
    this.rows = Math.ceil(height / cellSize);
    this.cellW = width / this.cols;
    this.cellH = height / this.rows;
    this.biomass = new Float32Array(this.cols * this.rows);
    this.capacity = new Float32Array(this.cols * this.rows);
    for (let cy = 0; cy < this.rows; cy++) {
      for (let cx = 0; cx < this.cols; cx++) {
        const f = terrain.fertility((cx + 0.5) * this.cellW, (cy + 0.5) * this.cellH);
        const i = cy * this.cols + cx;
        // Even barren ground grows a little, so deserts are crossable rather than lethal walls.
        this.capacity[i] = maxBiomass * (0.08 + 0.92 * f);
        this.biomass[i] = this.capacity[i]! * 0.8;
        this.totalCapacity += this.capacity[i]!;
      }
    }
  }

  index(x: number, y: number): number {
    const cx = ((Math.floor(x / this.cellW) % this.cols) + this.cols) % this.cols;
    const cy = ((Math.floor(y / this.cellH) % this.rows) + this.rows) % this.rows;
    return cy * this.cols + cx;
  }

  /** How tall the plants are at (x, y), 0 (bare) to 1 (the richest meadow anywhere). */
  coverAt(x: number, y: number): number {
    return this.biomass[this.index(x, y)]! / this.maxBiomass;
  }

  /** Plant matter a grazer could eat at (x, y): everything above the root reserve. */
  at(x: number, y: number): number {
    const i = this.index(x, y);
    return Math.max(0, this.biomass[i]! - this.capacity[i]! * ROOT_RESERVE);
  }

  /** Remove up to `amount` from the cell at (x, y), never below the root reserve; returns what was eaten. */
  graze(x: number, y: number, amount: number): number {
    const i = this.index(x, y);
    const eaten = Math.min(Math.max(0, this.biomass[i]! - this.capacity[i]! * ROOT_RESERVE), amount);
    this.biomass[i]! -= eaten;
    return eaten;
  }

  /** One tick of logistic regrowth, plus a trickle so bare cells can restart. `factor` scales it (seasons). */
  grow(factor = 1): void {
    const r = this.growth * factor;
    for (let i = 0; i < this.biomass.length; i++) {
      const cap = this.capacity[i]!;
      const b = this.biomass[i]!;
      this.biomass[i] = Math.min(cap, b + r * b * (1 - b / cap) + r * 0.02 * cap);
    }
  }

  /** Make every cell within `radius` of (x, y) as fertile as the richest land and fully grown. */
  enrich(x: number, y: number, radius: number): void {
    this.forCellsNear(x, y, radius, (i) => {
      this.totalCapacity += this.maxBiomass - this.capacity[i]!;
      this.capacity[i] = this.maxBiomass;
      this.biomass[i] = this.maxBiomass;
    });
  }

  /** Burn plant cover within `radius` down to a little of its root reserve. Land regrows over time. */
  scorch(x: number, y: number, radius: number): void {
    this.forCellsNear(x, y, radius, (i) => {
      this.biomass[i] = Math.min(this.biomass[i]!, this.capacity[i]! * ROOT_RESERVE * 0.3);
    });
  }

  private forCellsNear(x: number, y: number, radius: number, visit: (i: number) => void): void {
    const rx = Math.ceil(radius / this.cellW);
    const ry = Math.ceil(radius / this.cellH);
    const cx0 = Math.floor(x / this.cellW);
    const cy0 = Math.floor(y / this.cellH);
    const seen = new Set<number>();
    for (let oy = -ry; oy <= ry; oy++) {
      for (let ox = -rx; ox <= rx; ox++) {
        const dx = ox * this.cellW;
        const dy = oy * this.cellH;
        if (dx * dx + dy * dy > radius * radius) continue;
        const cx = (((cx0 + ox) % this.cols) + this.cols) % this.cols;
        const cy = (((cy0 + oy) % this.rows) + this.rows) % this.rows;
        const i = cy * this.cols + cx;
        if (seen.has(i)) continue;
        seen.add(i);
        visit(i);
      }
    }
  }

  /** Share of total capacity currently grown, 0..1. */
  cover(): number {
    let sum = 0;
    for (let i = 0; i < this.biomass.length; i++) sum += this.biomass[i]!;
    return sum / this.totalCapacity;
  }
}
