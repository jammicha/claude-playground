import { describe, expect, it, vi } from "vitest";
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
    // the fixed satiety threshold, and still needed rescues until big hunters
    // digested faster (2026-12-16).
    const w = new World("ember");
    for (let i = 0; i < 6000; i++) w.step();
    const migrations = w.events.filter((e) => e.kind === "migration").length;
    expect(hunters(w).length).toBeGreaterThanOrEqual(6);
    expect(migrations).toBe(0);
  });
});

describe("digestion", () => {
  it("bigger hunters digest the same meal faster, so their intake keeps up with their upkeep", () => {
    const w = new World("stomach");
    const [small, big, preyA, preyB] = w.creatures;
    small!.genome = { ...small!.genome, diet: 0.9, size: 1 };
    big!.genome = { ...big!.genome, diet: 0.9, size: 2 };
    for (const p of [preyA!, preyB!]) {
      p.genome = { ...p.genome, size: 0.5 };
      p.energy = 5;
    }
    small!.energy = big!.energy = 1;
    // eatPrey is private; the cast reaches it so the rule can be tested in isolation.
    const eat = (w as unknown as { eatPrey(c: unknown, p: unknown): void }).eatPrey.bind(w);
    eat(small, preyA);
    eat(big, preyB);
    // Same meal, same energy gained, a quarter of the digestion time at twice the size.
    expect(small!.digestUntil - w.tick).toBeGreaterThan(0);
    expect(big!.digestUntil - w.tick).toBeCloseTo((small!.digestUntil - w.tick) / 4, 0);
  });
});

describe("carrion", () => {
  it("a creature that starves leaves a carcass that rots away", () => {
    const w = new World("carrion", { initialCarnivores: 0, migration: false });
    const victim = w.creatures[0]!;
    victim.energy = -1;
    w.step();
    expect(victim.alive).toBe(false);
    expect(w.carcasses.length).toBeGreaterThanOrEqual(1);
    const k = w.carcasses.find((c) => c.x === victim.x && c.y === victim.y)!;
    const start = k.energy;
    for (let i = 0; i < 50; i++) w.step();
    expect(k.energy).toBeLessThan(start);
  });

  it("an eaten creature leaves no carcass", () => {
    const w = new World("stomach");
    const [hunter, prey] = w.creatures;
    hunter!.genome = { ...hunter!.genome, diet: 0.9, size: 2 };
    prey!.genome = { ...prey!.genome, size: 0.5 };
    const before = w.carcasses.length;
    (w as unknown as { eatPrey(c: unknown, p: unknown): void }).eatPrey(hunter, prey);
    expect(prey!.alive).toBe(false);
    expect(w.carcasses.length).toBe(before);
  });

  it("hunters find and eat carrion", () => {
    const w = new World("scavenge");
    // scavenge is private; spying on it through a cast counts meals without changing them.
    const spy = vi.spyOn(w as unknown as { scavenge(c: unknown, k: unknown): void }, "scavenge");
    for (let i = 0; i < 3000; i++) w.step();
    expect(spy.mock.calls.length).toBeGreaterThan(0);
  });
});
