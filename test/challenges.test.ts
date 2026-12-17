import { describe, expect, it } from "vitest";
import { CHALLENGES, ChallengeTracker, type Challenge } from "../src/sim/challenges";
import type { World } from "../src/sim/world";

// A minimal stand-in for the parts of World the challenges read.
function fakeWorld(over: Partial<World> = {}): World {
  return {
    tick: 100,
    creatures: [],
    events: [],
    maxGeneration: 0,
    ...over,
  } as unknown as World;
}

const creature = (genome: Partial<{ size: number; speed: number; diet: number }>, extra = {}) => ({
  genome: { size: 1, speed: 1, diet: 0, sense: 50, ...genome },
  kills: 0,
  age: 0,
  ...extra,
});

describe("ChallengeTracker", () => {
  it("latches the best value and the tick a target was first hit", () => {
    const t = new ChallengeTracker();
    t.update(fakeWorld({ creatures: [creature({ size: 2.1 })] as never }));
    expect(t.status().find((s) => s.challenge.id === "giant")!.progress).toBeCloseTo(2.1 / 2.5);
    // The big one dies; the best stays.
    t.update(fakeWorld({ creatures: [creature({ size: 1 })] as never }));
    expect(t.status().find((s) => s.challenge.id === "giant")!.best).toBe(2.1);
    const fresh = t.update(fakeWorld({ tick: 900, creatures: [creature({ size: 2.6 })] as never }));
    expect(fresh.map((c) => c.id)).toEqual(["giant"]);
    const giant = t.status().find((s) => s.challenge.id === "giant")!;
    expect(giant.doneAt).toBe(900);
    expect(giant.progress).toBe(1);
    // Done challenges aren't reported again.
    expect(t.update(fakeWorld({ tick: 950, creatures: [creature({ size: 2.9 })] as never }))).toEqual([]);
  });

  it("only counts hunters for hunter challenges", () => {
    const t = new ChallengeTracker();
    t.update(
      fakeWorld({
        creatures: [creature({ diet: 0, speed: 2.8 }, { kills: 150 }), creature({ diet: 0.9, speed: 2.0 }, { kills: 40 })] as never,
      }),
    );
    const byId = Object.fromEntries(t.status().map((s) => [s.challenge.id, s]));
    expect(byId.apex!.best).toBe(40);
    expect(byId.sprinter!.best).toBe(2);
  });

  it("fails 'No rescue needed' once a migration arrives", () => {
    const t = new ChallengeTracker();
    t.update(fakeWorld({ maxGeneration: 40 }));
    t.update(
      fakeWorld({ tick: 600, maxGeneration: 45, events: [{ tick: 600, kind: "migration", text: "A pack of hunters arrived" }] }),
    );
    const unaided = t.status().find((s) => s.challenge.id === "unaided")!;
    expect(t.state.rescued).toBe(true);
    expect(unaided.progress).toBe(0);
    t.update(fakeWorld({ tick: 9000, maxGeneration: 120 }));
    expect(t.status().find((s) => s.challenge.id === "unaided")!.doneAt).toBeNull();
  });

  it("accepts a custom list", () => {
    const one: Challenge = { id: "x", title: "X", detail: "", target: 1, measure: (w) => w.maxGeneration };
    const t = new ChallengeTracker([one]);
    expect(t.update(fakeWorld({ maxGeneration: 1 }))).toEqual([one]);
    expect(CHALLENGES.length).toBeGreaterThanOrEqual(5);
  });
});
