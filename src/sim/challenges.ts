import { isCarnivore } from "./genome";
import type { World } from "./world";

// Goals for the player. Each challenge measures one number from the world;
// the tracker keeps the best value seen and when the target was first hit.
// Targets were set from peaks over 8 worlds × 30,000 ticks left alone
// (scripts/challenge-stats.ts): a couple happen on their own in most worlds,
// the rest usually need a nudge from the god tools or the dials.

export interface Challenge {
  id: string;
  title: string;
  detail: string;
  target: number;
  /** Current value in this world; the tracker keeps the best. */
  measure(world: World, state: TrackerState): number;
  /** How to print a value, e.g. 2.5 → "2.50". */
  format?(value: number): string;
}

export interface TrackerState {
  /** Set once any rescue migration has arrived in this world. */
  rescued: boolean;
}

const maxOver = (world: World, f: (c: World["creatures"][number]) => number | null): number => {
  let best = 0;
  for (const c of world.creatures) {
    const v = f(c);
    if (v !== null && v > best) best = v;
  }
  return best;
};

export const CHALLENGES: Challenge[] = [
  {
    id: "apex",
    title: "Apex hunter",
    detail: "A hunter that makes 100 kills.",
    target: 100,
    measure: (w) => maxOver(w, (c) => (isCarnivore(c.genome) ? c.kills : null)),
  },
  {
    id: "giant",
    title: "Evolve a giant",
    detail: "Any creature of size 2.5 or more.",
    target: 2.5,
    measure: (w) => maxOver(w, (c) => c.genome.size),
    format: (v) => v.toFixed(2),
  },
  {
    id: "elder",
    title: "Elder",
    detail: "A creature that lives to 5,000 ticks.",
    target: 5000,
    measure: (w) => maxOver(w, (c) => c.age),
  },
  {
    id: "sprinter",
    title: "Sprinter",
    detail: "A hunter with speed 2.3 or more.",
    target: 2.3,
    measure: (w) => maxOver(w, (c) => (isCarnivore(c.genome) ? c.genome.speed : null)),
    format: (v) => v.toFixed(2),
  },
  {
    id: "unaided",
    title: "No rescue needed",
    detail: "Reach generation 100 without a rescue herd or pack arriving.",
    target: 100,
    measure: (w, s) => (s.rescued ? 0 : w.maxGeneration),
  },
];

export interface ChallengeStatus {
  challenge: Challenge;
  best: number;
  /** 0..1 */
  progress: number;
  doneAt: number | null;
}

export class ChallengeTracker {
  readonly state: TrackerState = { rescued: false };
  private readonly best = new Map<string, number>();
  private readonly doneAt = new Map<string, number>();
  private lastEventTick = -1;

  constructor(readonly challenges: Challenge[] = CHALLENGES) {}

  /** Measure every challenge; returns the ones completed by this update. */
  update(world: World): Challenge[] {
    for (const e of world.events) {
      if (e.tick <= this.lastEventTick) continue;
      if (e.kind === "migration") this.state.rescued = true;
    }
    if (world.events.length) this.lastEventTick = world.events[world.events.length - 1]!.tick;

    const fresh: Challenge[] = [];
    for (const ch of this.challenges) {
      if (this.doneAt.has(ch.id)) continue;
      const v = ch.measure(world, this.state);
      const best = Math.max(this.best.get(ch.id) ?? 0, v);
      this.best.set(ch.id, best);
      if (best >= ch.target) {
        this.doneAt.set(ch.id, world.tick);
        fresh.push(ch);
      }
    }
    return fresh;
  }

  status(): ChallengeStatus[] {
    return this.challenges.map((challenge) => {
      const best = this.best.get(challenge.id) ?? 0;
      const doneAt = this.doneAt.get(challenge.id) ?? null;
      const failed = challenge.id === "unaided" && this.state.rescued && doneAt === null;
      return {
        challenge,
        best: failed ? 0 : best,
        progress: doneAt !== null ? 1 : failed ? 0 : Math.min(1, best / challenge.target),
        doneAt,
      };
    });
  }
}
