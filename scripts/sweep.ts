// Grid-search the BALANCE knobs for worlds where grazers and hunters coexist.
// Build: npx rolldown scripts/sweep.ts --platform node -f esm -o /tmp/sweep.mjs && node /tmp/sweep.mjs
import { BALANCE, World, type Mating, type WorldConfig } from "../src/sim/world";

const seeds = [
  "tidepool", "coral", "ember", "fjord", "moss", "dune", "kelp", "basalt",
  "ash", "reef", "tundra", "delta", "marsh", "lagoon", "cinder", "glacier",
];
// SEEDS=n swaps in n other worlds (w1..wn) to check a result isn't tuned to the list above.
if (process.env.SEEDS) seeds.splice(0, seeds.length, ...Array.from({ length: Number(process.env.SEEDS) }, (_, i) => `w${i + 1}`));
const ticks = Number(process.argv[2] ?? 12000);
// MATE=n sets BALANCE.mateRange (0 = asexual budding only).
if (process.env.MATE) BALANCE.mateRange = Number(process.env.MATE);
if (process.env.SIMILAR) BALANCE.mateSimilarity = Number(process.env.SIMILAR);
const grid = {
  seasonStrength: (process.env.SEASONS ?? "0,0.5,0.8").split(",").map(Number),
};

// Knobs named like WorldConfig fields go to the world config; the rest go to BALANCE.
type Knobs = Partial<typeof BALANCE> & Partial<Pick<WorldConfig, "plantGrowth" | "seasonStrength">>;
function* combos(): Generator<Knobs> {
  for (const seasonStrength of grid.seasonStrength) yield { seasonStrength };
}

const results: { knobs: Knobs; score: number; detail: string }[] = [];
for (const knobs of combos()) {
  const { plantGrowth, seasonStrength, ...balance } = knobs;
  Object.assign(BALANCE, balance);
  let score = 0;
  let totalMigrations = 0;
  const detail: string[] = [];
  for (const seed of seeds) {
    const config: Partial<WorldConfig> = {};
    if (plantGrowth !== undefined) config.plantGrowth = plantGrowth;
    if (seasonStrength !== undefined) config.seasonStrength = seasonStrength;
    if (process.env.YEAR) config.yearLength = Number(process.env.YEAR);
    const w = new World(seed, config);
    // MATING=off|hunters|everyone picks who mates.
    if (process.env.MATING) w.mating = process.env.MATING as Mating;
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
