import { describe, expect, it } from "vitest";
import { SpatialGrid, wrap, wrapDelta } from "../src/sim/grid";
import { Rng } from "../src/sim/rng";

describe("SpatialGrid", () => {
  it("finds exactly the points a brute-force search finds, across wrapped edges", () => {
    const W = 500;
    const H = 300;
    const grid = new SpatialGrid<{ x: number; y: number; id: number }>(W, H, 40);
    const r = new Rng(2);
    const pts = Array.from({ length: 400 }, (_, id) => ({ x: r.range(0, W), y: r.range(0, H), id }));
    pts.forEach((p) => grid.insert(p));
    for (let q = 0; q < 50; q++) {
      const x = r.range(0, W);
      const y = r.range(0, H);
      const radius = r.range(5, 90);
      const found = new Set<number>();
      grid.query(x, y, radius, (p) => found.add(p.id));
      const expected = pts.filter((p) => {
        const dx = wrapDelta(p.x - x, W);
        const dy = wrapDelta(p.y - y, H);
        return dx * dx + dy * dy <= radius * radius;
      });
      expect(found.size).toBe(expected.length);
      for (const p of expected) expect(found.has(p.id)).toBe(true);
    }
  });

  it("wrap helpers take the short way round", () => {
    expect(wrap(-1, 100)).toBe(99);
    expect(wrap(105, 100)).toBe(5);
    expect(wrapDelta(90, 100)).toBe(-10);
    expect(wrapDelta(-90, 100)).toBe(10);
  });
});
