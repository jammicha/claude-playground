import { describe, expect, it } from "vitest";
import { wrapDelta } from "../src/sim/grid";
import { World } from "../src/sim/world";

describe("player actions", () => {
  it("release adds a new founding species near the click", () => {
    const w = new World("release");
    const before = w.creatures.length;
    const sp = w.release("carnivore", 300, 200, 6)!;
    expect(sp.carnivore).toBe(true);
    expect(sp.population).toBe(6);
    expect(w.creatures.length).toBe(before + 6);
    for (const c of w.creatures.filter((c) => c.speciesId === sp.id)) {
      expect(Math.hypot(wrapDelta(c.x - 300, w.config.width), wrapDelta(c.y - 200, w.config.height))).toBeLessThan(80);
    }
    expect(w.events.at(-1)?.kind).toBe("intervention");
  });

  it("release respects the creature cap", () => {
    const w = new World("cap", { maxCreatures: 80, initialHerbivores: 70, initialCarnivores: 8 });
    w.release("herbivore", 10, 10, 20);
    expect(w.creatures.length).toBeLessThanOrEqual(80);
  });

  it("meteor kills everything in range, keeps the census right, and scorches the ground", () => {
    const w = new World("meteor");
    w.release("herbivore", 600, 400, 10);
    const killed = w.meteor(600, 400, 60);
    expect(killed).toBeGreaterThanOrEqual(10);
    for (const c of w.creatures) {
      expect(Math.hypot(wrapDelta(c.x - 600, 1200), wrapDelta(c.y - 400, 800))).toBeGreaterThan(60);
    }
    for (const sp of w.species.values()) {
      expect(sp.population).toBe(w.creatures.filter((c) => c.speciesId === sp.id).length);
    }
    expect(w.food.at(600, 400)).toBe(0);
  });

  it("planting a meadow makes the land as lush as it gets", () => {
    const w = new World("meadow");
    w.plantMeadow(100, 100, 40);
    const i = w.food.index(100, 100);
    expect(w.food.capacity[i]).toBe(w.config.maxBiomass);
    expect(w.food.biomass[i]).toBe(w.config.maxBiomass);
    expect(w.food.cover()).toBeLessThanOrEqual(1);
  });

  it("mutation boost 0 freezes evolution", () => {
    const w = new World("frozen", { migration: false });
    w.mutationBoost = 0;
    const founders = new Map([...w.species.values()].map((s) => [s.id, s.founder]));
    for (let i = 0; i < 800; i++) w.step();
    // With no mutation every newborn is a copy, so no new species can appear.
    expect([...w.species.keys()].every((id) => founders.has(id))).toBe(true);
  });

  it("plague strikes only the clicked creature's species, deterministically", () => {
    const run = () => {
      const w = new World("plague");
      const sp = w.release("herbivore", 500, 300, 40)!;
      const others = w.creatures.filter((c) => c.speciesId !== sp.id).length;
      const hit = w.plague(500, 300, 60)!;
      return { w, sp, others, hit };
    };
    const { w, sp, others, hit } = run();
    expect(hit.species.id).toBe(sp.id);
    expect(hit.killed).toBeGreaterThan(10);
    expect(hit.killed).toBeLessThan(40);
    expect(w.creatures.filter((c) => c.speciesId !== sp.id).length).toBe(others);
    expect(sp.population).toBe(40 - hit.killed);
    expect(w.events.at(-1)?.text).toContain("plague");
    expect(run().w.fingerprint()).toBe(w.fingerprint());
  });

  it("plague does nothing far from any creature", () => {
    const w = new World("plague-miss", { initialHerbivores: 0, initialCarnivores: 0 });
    expect(w.plague(100, 100, 30)).toBeNull();
  });

  it("drought slows regrowth for its length, extends on repeat, and the rains return", () => {
    const run = (dry: boolean) => {
      const w = new World("drought", { initialHerbivores: 0, initialCarnivores: 0 });
      w.meteor(600, 400, 300);
      if (dry) w.drought(200);
      const start = w.food.cover();
      for (let i = 0; i < 200; i++) w.step();
      return { w, gained: w.food.cover() - start };
    };
    const wet = run(false);
    const dry = run(true);
    expect(dry.gained).toBeLessThan(wet.gained * 0.5);
    expect(dry.w.inDrought()).toBe(false);
    expect(dry.w.events.some((e) => e.text === "The rains returned")).toBe(true);

    const w = new World("drought-extend", { initialHerbivores: 0, initialCarnivores: 0 });
    w.drought(100);
    w.drought(300);
    expect(w.droughtUntil).toBe(300);
    expect(w.events.some((e) => e.text === "The drought deepened")).toBe(true);
  });
});
