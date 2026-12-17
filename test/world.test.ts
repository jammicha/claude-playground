import { describe, expect, it } from "vitest";
import { isValidGenome } from "../src/sim/genome";
import { World, maxEnergy } from "../src/sim/world";

describe("World", () => {
  it("is deterministic: the same seed gives the same world", () => {
    const a = new World("determinism");
    const b = new World("determinism");
    for (let i = 0; i < 600; i++) {
      a.step();
      b.step();
    }
    expect(a.fingerprint()).toBe(b.fingerprint());
  });

  it("different seeds give different worlds", () => {
    const a = new World("one");
    const b = new World("two");
    for (let i = 0; i < 100; i++) {
      a.step();
      b.step();
    }
    expect(a.fingerprint()).not.toBe(b.fingerprint());
  });

  it("keeps creatures inside the world, alive, valid and under their energy cap", () => {
    const w = new World("invariants");
    for (let i = 0; i < 1500; i++) w.step();
    expect(w.creatures.length).toBeGreaterThan(0);
    for (const c of w.creatures) {
      expect(c.alive).toBe(true);
      expect(c.x).toBeGreaterThanOrEqual(0);
      expect(c.x).toBeLessThan(w.config.width);
      expect(c.y).toBeGreaterThanOrEqual(0);
      expect(c.y).toBeLessThan(w.config.height);
      expect(c.energy).toBeGreaterThan(0);
      expect(c.energy).toBeLessThanOrEqual(maxEnergy(c.genome) + 1e-9);
      expect(isValidGenome(c.genome)).toBe(true);
    }
  });

  it("species population counters match the creatures", () => {
    const w = new World("census");
    for (let i = 0; i < 1500; i++) w.step();
    const counts = new Map<number, number>();
    for (const c of w.creatures) counts.set(c.speciesId, (counts.get(c.speciesId) ?? 0) + 1);
    for (const sp of w.species.values()) {
      expect(sp.population).toBe(counts.get(sp.id) ?? 0);
      if (sp.population > 0) expect(sp.extinctTick).toBeNull();
    }
  });

  it("evolves: generations pass and creatures are born", () => {
    const w = new World("evolution");
    for (let i = 0; i < 3000; i++) w.step();
    expect(w.maxGeneration).toBeGreaterThan(5);
    expect(w.totalBirths).toBeGreaterThan(50);
  });

  it("never exceeds the creature cap", () => {
    const w = new World("caps", { maxCreatures: 120 });
    for (let i = 0; i < 2000; i++) {
      w.step();
      expect(w.creatures.length).toBeLessThanOrEqual(120);
    }
  });

  it("keeps plant cover between the root reserve and capacity", () => {
    const w = new World("meadows");
    for (let i = 0; i < 2000; i++) w.step();
    const { biomass, capacity } = w.food;
    for (let i = 0; i < biomass.length; i++) {
      expect(biomass[i]).toBeGreaterThanOrEqual(0);
      expect(biomass[i]).toBeLessThanOrEqual(capacity[i]! + 1e-6);
    }
    const cover = w.food.cover();
    expect(cover).toBeGreaterThan(0.2);
    expect(cover).toBeLessThanOrEqual(1);
  });
});

describe("seasons", () => {
  it("cycles through spring, summer, autumn and winter, with growth peaking in summer", () => {
    const w = new World("seasons", { yearLength: 400 });
    const seen: string[] = [];
    let summerGrowth = 0;
    let winterGrowth = Infinity;
    for (let i = 0; i < 400; i++) {
      w.step();
      const s = w.season();
      if (seen[seen.length - 1] !== s) seen.push(s);
      if (s === "summer") summerGrowth = Math.max(summerGrowth, w.growthFactor());
      if (s === "winter") winterGrowth = Math.min(winterGrowth, w.growthFactor());
    }
    expect(seen).toEqual(["spring", "summer", "autumn", "winter", "spring"]);
    expect(summerGrowth).toBeCloseTo(1 + w.seasonStrength);
    expect(winterGrowth).toBeCloseTo(1 - w.seasonStrength);
  });

  it("strength 0 turns seasons off", () => {
    const w = new World("flat", { seasonStrength: 0 });
    for (let i = 0; i < 1000; i++) {
      w.step();
      expect(w.growthFactor()).toBe(1);
    }
  });
});
