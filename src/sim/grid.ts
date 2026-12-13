/**
 * Uniform spatial hash on a wrapping (toroidal) world. Rebuilt every tick;
 * makes "what is near me" queries cheap enough for thousands of agents.
 */
export interface Positioned {
  x: number;
  y: number;
}

export class SpatialGrid<T extends Positioned> {
  readonly cols: number;
  readonly rows: number;
  /** Actual cell sizes: the requested size stretched so cells tile the wrapping world exactly. */
  private readonly cellW: number;
  private readonly cellH: number;
  private readonly cells: T[][];

  constructor(
    readonly width: number,
    readonly height: number,
    readonly cellSize: number,
  ) {
    this.cols = Math.max(1, Math.ceil(width / cellSize));
    this.rows = Math.max(1, Math.ceil(height / cellSize));
    this.cellW = width / this.cols;
    this.cellH = height / this.rows;
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
  }

  clear(): void {
    for (const cell of this.cells) cell.length = 0;
  }

  private index(x: number, y: number): number {
    const cx = ((Math.floor(x / this.cellW) % this.cols) + this.cols) % this.cols;
    const cy = ((Math.floor(y / this.cellH) % this.rows) + this.rows) % this.rows;
    return cy * this.cols + cx;
  }

  insert(item: T): void {
    this.cells[this.index(item.x, item.y)]!.push(item);
  }

  /** Calls `visit` for every item within `radius` of (x, y), wrapping across edges. */
  query(x: number, y: number, radius: number, visit: (item: T, dx: number, dy: number, dist2: number) => void): void {
    const r2 = radius * radius;
    const cx0 = Math.floor(x / this.cellW);
    const cy0 = Math.floor(y / this.cellH);
    // Cells to scan either side; if that would cover the whole axis, scan each cell exactly once instead.
    const [xFrom, xTo] = span(Math.ceil(radius / this.cellW), this.cols);
    const [yFrom, yTo] = span(Math.ceil(radius / this.cellH), this.rows);
    for (let oy = yFrom; oy <= yTo; oy++) {
      for (let ox = xFrom; ox <= xTo; ox++) {
        const cx = (((cx0 + ox) % this.cols) + this.cols) % this.cols;
        const cy = (((cy0 + oy) % this.rows) + this.rows) % this.rows;
        for (const item of this.cells[cy * this.cols + cx]!) {
          const dx = wrapDelta(item.x - x, this.width);
          const dy = wrapDelta(item.y - y, this.height);
          const d2 = dx * dx + dy * dy;
          if (d2 <= r2) visit(item, dx, dy, d2);
        }
      }
    }
  }
}

function span(reach: number, count: number): [number, number] {
  return 2 * reach + 1 >= count ? [0, count - 1] : [-reach, reach];
}

/** Shortest signed offset along a wrapping axis of length `size`. */
export function wrapDelta(d: number, size: number): number {
  if (d > size / 2) return d - size;
  if (d < -size / 2) return d + size;
  return d;
}

export function wrap(v: number, size: number): number {
  return ((v % size) + size) % size;
}
