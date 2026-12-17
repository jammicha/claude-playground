import { describe, expect, it } from "vitest";
import { HallOfFame } from "../src/sim/hall-of-fame";
import { World } from "../src/sim/world";

describe("HallOfFame", () => {
  it("keeps record holders after they die and only raises records", () => {
    const fake = (creatures: object[], tick: number) =>
      ({
        tick,
        creatures,
        species: new Map([[1, { name: "Mosspuff" }]]),
      }) as unknown as World;
    const c = (id: number, age: number, children: number, kills: number) => ({
      id,
      age,
      children,
      kills,
      speciesId: 1,
      genome: { hue: 10 },
    });
    const hof = new HallOfFame();
    hof.update(fake([c(1, 500, 3, 0), c(2, 300, 9, 4)], 10));
    hof.update(fake([c(2, 400, 9, 4)], 20)); // creature 1 died
    const byKind = Object.fromEntries(hof.list().map((r) => [r.kind, r]));
    expect(byKind.oldest).toMatchObject({ creatureId: 1, value: 500, speciesName: "Mosspuff" });
    expect(byKind.parent).toMatchObject({ creatureId: 2, value: 9, tick: 10 });
    expect(byKind.hunter).toMatchObject({ creatureId: 2, value: 4 });
    hof.update(fake([c(2, 600, 9, 4)], 30));
    expect(hof.list()[0]).toMatchObject({ creatureId: 2, value: 600, tick: 30 });
  });

  it("does not change the world's history", () => {
    const a = new World("hof");
    const b = new World("hof");
    const hof = new HallOfFame();
    for (let i = 0; i < 400; i++) {
      a.step();
      b.step();
      if (i % 20 === 0) hof.update(a);
    }
    expect(a.fingerprint()).toBe(b.fingerprint());
    expect(hof.list().length).toBeGreaterThan(0);
  });
});
