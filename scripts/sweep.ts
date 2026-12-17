// Grid-search the BALANCE knobs for worlds where grazers and hunters coexist.
// Build: npx rolldown scripts/sweep.ts --platform node -f esm -o /tmp/sweep.mjs && node /tmp/sweep.mjs
import { BALANCE, World } from "../src/sim/world";

const seeds = [
  "tidepool", "coral", "ember", "fjord", "moss", "dune", "kelp", "basalt",
  "ash", "reef", "tundra", "delta", "marsh", "lagoon", "cinder", "glacier",
];
// SEEDS=n swaps in n other worlds (w1..wn) to check a result isn't tuned to the list above.
if (process.env.SEEDS) seeds.splice(0, seeds.length, ...Array.from({ length: Number(process.env.SEEDS) }, (_, i) => `w${i + 1}`));
const ticks = Number(process.argv[2] ?? 12000);
const grid = {
  handling: [5, 8, 12],
  hide: [0.6, 0.9],
};

type Knobs = Partial<typeof BALANCE> & { plantGrowth?: number };
function* combos(): Generator<Knobs> {
  for (const handling of grid.handling) for (const hide of grid.hide) yield { handling, hide };
}

const results: { knobs: Knobs; score: number; detail: string }[] = [];
for (const knobs of combos()) {
  const { plantGrowth, ...balance } = knobs;
  Object.assign(BALANCE, balance);
  let score = 0;
  let totalMigrations = 0;
  const detail: string[] = [];
  for (const seed of seeds) {
    const w = new World(seed, plantGrowth ? { plantGrowth } : {});
    for (let i = 0; i < ticks; i++) w.step();
    const late = w.samples.filter((s) => s.tick > 2000);
    const coexist = late.filter((s) => s.herbivores >= 30 && s.carnivores >= 6).length / late.length;
    const migrations = w.events.filter((e) => e.kind === "migration").length;
    const last = w.samples[w.samples.length - 1]!;
    score += coexist - migrations * 0.05;
    totalMigrations += migrations;
    detail.push(`${seed}:${(coexist * 100).toFixed(0)}% h${last.herbivores}/c${last.carnivores}/s${last.species}`);
  }
  results.push({ knobs, score: score / seeds.length, detail: detail.join(" ") });
  console.error(JSON.stringify(knobs), (score / seeds.length).toFixed(2), `migrations ${totalMigrations}`);
}
results.sort((a, b) => b.score - a.score);
for (const r of results.slice(0, 6)) console.log(r.score.toFixed(2), JSON.stringify(r.knobs), r.detail);
