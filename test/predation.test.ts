import { describe, expect, it } from "vitest";
import { CARNIVORE_DIET } from "../src/sim/genome";
import { World } from "../src/sim/world";

// Hunters in these tests: every carnivore currently in the world.
const hunters = (w: World) => w.creatures.filter((c) => c.genome.diet >= CARNIVORE_DIET);

describe("predation balance", () => {
  it("a hunter that just ate rests while it digests", () => {
    const w = new World("digest");
    let digesting = 0;
    let resting = 0;
    for (let i = 0; i < 1500; i++) {
      w.step();
      for (const h of hunters(w)) {
        if (w.tick < h.digestUntil) {
          digesting++;
          // think() runs before the meal on the tick it eats, so only count later ticks.
          if (h.mood === "rest" || h.mood === "flee") resting++;
        }
      }
    }
    expect(digesting).toBeGreaterThan(0);
    // Every digesting hunter rests, except on the tick of the kill itself.
    expect(resting / digesting).toBeGreaterThan(0.9);
  });

  it("hunters keep breeding instead of dying out on a world that used to lose them", () => {
    // "ember" lost its hunters within 5,000 ticks before handling time replaced
    // the fixed satiety threshold.
    const w = new World("ember");
    for (let i = 0; i < 6000; i++) w.step();
    const migrations = w.events.filter((e) => e.kind === "migration").length;
    expect(hunters(w).length).toBeGreaterThanOrEqual(6);
    expect(migrations).toBeLessThanOrEqual(1);
  });
});
