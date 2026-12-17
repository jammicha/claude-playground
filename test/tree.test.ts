import { describe, expect, it } from "vitest";
import type { Species } from "../src/sim/world";
import { World } from "../src/sim/world";
import { layoutTree } from "../src/ui/tree";

function sp(id: number, parentId: number | null, over: Partial<Species> = {}): Species {
  const genome = { size: 1, speed: 1, sense: 40, diet: 0.1, fertility: 0.6, mutation: 0.1, hue: 120 };
  return {
    id,
    name: `S${id}`,
    founder: genome,
    centroid: genome,
    carnivore: false,
    established: true,
    parentId,
    bornTick: id * 10,
    extinctTick: null,
    population: 5,
    peak: 10,
    ...over,
  };
}

describe("family tree layout", () => {
  it("puts children directly under their parent, oldest first", () => {
    const rows = layoutTree([sp(1, null), sp(2, 1), sp(3, null), sp(4, 1), sp(5, 2)], 100);
    expect(rows.map((r) => r.id)).toEqual([1, 2, 5, 4, 3]);
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(5)!.parentRow).toBe(byId.get(2)!.row);
    expect(byId.get(4)!.parentRow).toBe(byId.get(1)!.row);
    expect(byId.get(3)!.parentRow).toBeNull();
  });

  it("skips offshoots that never took hold and links their children to the nearest shown ancestor", () => {
    const rows = layoutTree([sp(1, null), sp(2, 1, { established: false }), sp(3, 2)], 100);
    expect(rows.map((r) => r.id)).toEqual([1, 3]);
    expect(rows[1]!.parentRow).toBe(0);
  });

  it("ends extinct species at their extinction and living ones at now", () => {
    const rows = layoutTree([sp(1, null, { extinctTick: 40, population: 0 }), sp(2, 1)], 100);
    expect(rows[0]).toMatchObject({ alive: false, end: 40 });
    expect(rows[1]).toMatchObject({ alive: true, end: 100 });
  });

  it("keeps living species and their ancestors when there are too many to show", () => {
    const many = [sp(1, null, { population: 0, extinctTick: 50, peak: 1 })];
    for (let i = 2; i <= 40; i++) many.push(sp(i, null, { population: 0, extinctTick: 500, peak: 100 }));
    many.push(sp(41, 1, { population: 3 }));
    const rows = layoutTree(many, 1000, 10);
    expect(rows).toHaveLength(10);
    const ids = rows.map((r) => r.id);
    // The tiny extinct founder stays because a living species descends from it.
    expect(ids).toContain(1);
    expect(ids).toContain(41);
  });

  it("lays out a real world's history without losing living species", () => {
    const w = new World("tree");
    for (let i = 0; i < 3000; i++) w.step();
    const rows = layoutTree(w.species.values(), w.tick);
    const shown = new Set(rows.map((r) => r.id));
    for (const s of w.livingSpecies().filter((s) => s.established)) expect(shown.has(s.id)).toBe(true);
    for (const r of rows) if (r.parentRow !== null) expect(r.parentRow).toBeLessThan(r.row);
  });
});
