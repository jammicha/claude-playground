// Grid-search the BALANCE knobs for worlds where grazers and hunters coexist.
// Build: npx rolldown scripts/sweep.ts --platform node -f esm -o /tmp/sweep.mjs && node /tmp/sweep.mjs
import { BALANCE, World } from "../src/sim/world";

const seeds = ["tidepool", "coral", "ember", "fjord"];
const ticks = Number(process.argv[2] ?? 12000);
const grid = {
  plantGrowth: [0.0012, 0.002],
  meatPerSize: [24, 36],
  satiety: [0.5, 0.8],
};

type Knobs = Partial<typeof BALANCE> & { plantGrowth?: number };
function* combos(): Generator<Knobs> {
  for (const plantGrowth of grid.plantGrowth)
    for (const meatPerSize of grid.meatPerSize)
      for (const satiety of grid.satiety) yield { plantGrowth, meatPerSize, satiety };
}

const results: { knobs: Knobs; score: number; detail: string }[] = [];
for (const knobs of combos()) {
  const { plantGrowth, ...balance } = knobs;
  Object.assign(BALANCE, balance);
  let score = 0;
  const detail: string[] = [];
  for (const seed of seeds) {
    const w = new World(seed, plantGrowth ? { plantGrowth } : {});
    for (let i = 0; i < ticks; i++) w.step();
    const late = w.samples.filter((s) => s.tick > 2000);
    const coexist = late.filter((s) => s.herbivores >= 30 && s.carnivores >= 6).length / late.length;
    const migrations = w.events.filter((e) => e.kind === "migration").length;
    const last = w.samples[w.samples.length - 1]!;
    score += coexist - migrations * 0.05;
    detail.push(`${seed}:${(coexist * 100).toFixed(0)}% h${last.herbivores}/c${last.carnivores}/s${last.species}`);
  }
  results.push({ knobs, score: score / seeds.length, detail: detail.join(" ") });
  console.error(JSON.stringify(knobs), (score / seeds.length).toFixed(2));
}
results.sort((a, b) => b.score - a.score);
for (const r of results.slice(0, 6)) console.log(r.score.toFixed(2), JSON.stringify(r.knobs), r.detail);
