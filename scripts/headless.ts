// Run a world without a browser and print population over time. Used to tune balance.
// Usage: npx rolldown scripts/headless.ts --platform node -f esm -o /tmp/headless.mjs && node /tmp/headless.mjs [seed] [ticks]
import { World } from "../src/sim/world";

const seed = process.argv[2] ?? "tidepool";
const ticks = Number(process.argv[3] ?? 20000);
const world = new World(seed);
const t0 = performance.now();
for (let i = 1; i <= ticks; i++) {
  world.step();
  if (i % 1000 === 0) {
    const s = world.samples[world.samples.length - 1]!;
    console.log(
      `t=${i} plants=${s.plants} herb=${s.herbivores} carn=${s.carnivores} species=${s.species} gen=${world.maxGeneration} size=${s.meanSize.toFixed(2)} speed=${s.meanSpeed.toFixed(2)} sense=${s.meanSense.toFixed(0)}`,
    );
  }
}
console.log(`${ticks} ticks in ${((performance.now() - t0) / 1000).toFixed(1)}s`);
for (const e of world.events.slice(-12)) console.log(`  [${e.tick}] ${e.kind}: ${e.text}`);
