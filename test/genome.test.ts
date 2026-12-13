import { describe, expect, it } from "vitest";
import { GENES, genomeDistance, isValidGenome, mutate, randomGenome } from "../src/sim/genome";
import { Rng } from "../src/sim/rng";

describe("genome", () => {
  it("random genomes are valid and match their diet", () => {
    const r = new Rng(3);
    for (let i = 0; i < 50; i++) {
      const h = randomGenome(r, "herbivore");
      const c = randomGenome(r, "carnivore");
      expect(isValidGenome(h)).toBe(true);
      expect(isValidGenome(c)).toBe(true);
      expect(h.diet).toBeLessThan(0.5);
      expect(c.diet).toBeGreaterThan(0.5);
    }
  });

  it("mutation never leaves gene bounds, even over many generations", () => {
    const r = new Rng(9);
    let g = { ...randomGenome(r, "herbivore"), mutation: GENES.mutation.max };
    for (let i = 0; i < 5000; i++) {
      g = mutate(g, r);
      expect(isValidGenome(g)).toBe(true);
    }
  });

  it("does not modify the parent genome", () => {
    const r = new Rng(11);
    const parent = { ...randomGenome(r, "herbivore"), mutation: GENES.mutation.max };
    const before = { ...parent };
    mutate(parent, r);
    expect(parent).toEqual(before);
  });

  it("distance is zero for identical genomes, symmetric, and ignores hue", () => {
    const r = new Rng(5);
    const a = randomGenome(r, "herbivore");
    const b = randomGenome(r, "carnivore");
    expect(genomeDistance(a, a)).toBe(0);
    expect(genomeDistance(a, b)).toBeCloseTo(genomeDistance(b, a));
    expect(genomeDistance(a, { ...a, hue: (a.hue + 180) % 360 })).toBe(0);
    expect(genomeDistance(a, b)).toBeGreaterThan(0.1);
  });
});
