import type { Creature, World } from "./world";

// Record holders of this world, kept outside the simulation (read-only, so
// determinism is untouched). A record stays after its holder dies.

export type RecordKind = "oldest" | "parent" | "hunter";

export interface FameRecord {
  kind: RecordKind;
  creatureId: number;
  speciesId: number;
  speciesName: string;
  value: number;
  /** Tick the record was last raised. */
  tick: number;
}

export const RECORD_LABELS: Record<RecordKind, { title: string; unit: string }> = {
  oldest: { title: "Oldest", unit: "ticks old" },
  parent: { title: "Most young", unit: "young" },
  hunter: { title: "Most kills", unit: "kills" },
};

const VALUE: Record<RecordKind, (c: Creature) => number> = {
  oldest: (c) => c.age,
  parent: (c) => c.children,
  hunter: (c) => c.kills,
};

export class HallOfFame {
  private readonly records = new Map<RecordKind, FameRecord>();

  update(world: World): void {
    for (const c of world.creatures) {
      for (const kind of Object.keys(VALUE) as RecordKind[]) {
        const v = VALUE[kind](c);
        if (v <= 0) continue;
        const cur = this.records.get(kind);
        // Ties keep the first holder; the holder itself only moves up.
        if (cur && v <= cur.value) continue;
        const sp = world.species.get(c.speciesId);
        this.records.set(kind, {
          kind,
          creatureId: c.id,
          speciesId: c.speciesId,
          speciesName: sp?.name ?? "Unknown",
          value: v,
          tick: world.tick,
        });
      }
    }
  }

  list(): FameRecord[] {
    return (["oldest", "parent", "hunter"] as RecordKind[])
      .map((k) => this.records.get(k))
      .filter((r): r is FameRecord => r !== undefined);
  }
}
