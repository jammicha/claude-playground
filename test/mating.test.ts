import { describe, expect, it } from "vitest";
import { GENE_NAMES, crossover, randomGenome } from "../src/sim/genome";
import { Rng } from "../src/sim/rng";
import { World } from "../src/sim/world";

describe("crossover", () => {
  it("takes every gene from one parent or the other, roughly half each", () => {
    const rng = new Rng(7);
    const a = randomGenome(rng, "carnivore");
    const b = randomGenome(rng, "carnivore");
    let fromB = 0;
    let total = 0;
    for (let i = 0; i < 200; i++) {
      const child = crossover(a, b, rng);
      for (const g of GENE_NAMES) {
        expect([a[g], b[g]]).toContain(child[g]);
        if (child[g] === b[g] && a[g] !== b[g]) fromB++;
        if (a[g] !== b[g]) total++;
      }
    }
    expect(fromB / total).toBeGreaterThan(0.4);
    expect(fromB / total).toBeLessThan(0.6);
  });
});

describe("mating setting", () => {
  const run = (mating: World["mating"]) => {
    const w = new World("mates");
    w.mating = mating;
    for (let i = 0; i < 1500; i++) w.step();
    return w.fingerprint();
  };

  it("is deterministic and changes history", () => {
    expect(run("everyone")).toBe(run("everyone"));
    expect(run("everyone")).not.toBe(run("off"));
  });

  it("defaults to hunters", () => {
    expect(new World("x").mating).toBe("hunters");
  });
});
