import { describe, expect, it } from "vitest";
import { CARNIVORE_DIET } from "../src/sim/genome";
import { World } from "../src/sim/world";

describe("trait stats", () => {
  it("records grazer and hunter trait means separately", () => {
    const w = new World("traits");
    for (let i = 0; i < 200; i++) w.step();
    const last = w.samples[w.samples.length - 1]!;
    const hunters = w.creatures.filter((c) => c.genome.diet >= CARNIVORE_DIET);
    const grazers = w.creatures.filter((c) => c.genome.diet < CARNIVORE_DIET);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(last.tick).toBe(200);
    expect(last.grazers!.size).toBeCloseTo(mean(grazers.map((c) => c.genome.size)));
    expect(last.hunters!.speed).toBeCloseTo(mean(hunters.map((c) => c.genome.speed)));
    expect(last.hunters!.size).toBeGreaterThan(last.grazers!.size);
  });

  it("records null for a group that has died out", () => {
    const w = new World("empty", { initialCarnivores: 0, migration: false });
    w.step();
    expect(w.samples[w.samples.length - 1]!.hunters).toBeNull();
  });
});
