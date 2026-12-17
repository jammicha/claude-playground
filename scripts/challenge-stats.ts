// Peak values a world reaches, to set challenge thresholds.
// Usage: npx rolldown scripts/challenge-stats.ts --platform node -f esm -o /tmp/cs.mjs && node /tmp/cs.mjs 30000
import { World } from "../src/sim/world";
import { isCarnivore } from "../src/sim/genome";

const ticks = Number(process.argv[2] ?? 30000);
const seeds = ["coral", "ember", "ash", "kelp", "moss", "tide", "reef", "fern"];
for (const seed of seeds) {
  const w = new World(seed);
  let maxSize = 0, maxSpecies = 0, maxKills = 0, maxAge = 0, maxHunterSpeed = 0, maxSense = 0;
  for (let i = 0; i < ticks; i++) {
    w.step();
    if (i % 50 === 0) {
      for (const c of w.creatures) {
        maxSize = Math.max(maxSize, c.genome.size);
        maxKills = Math.max(maxKills, c.kills);
        maxAge = Math.max(maxAge, c.age);
        maxSense = Math.max(maxSense, c.genome.sense);
        if (isCarnivore(c.genome)) maxHunterSpeed = Math.max(maxHunterSpeed, c.genome.speed);
      }
      maxSpecies = Math.max(maxSpecies, w.livingSpecies().length);
    }
  }
  const migr = w.events.filter((e) => e.kind === "migration").length;
  console.log(`${seed}: size ${maxSize.toFixed(2)} species ${maxSpecies} kills ${maxKills} age ${maxAge} hunterSpeed ${maxHunterSpeed.toFixed(2)} sense ${maxSense.toFixed(0)} gen ${w.maxGeneration} migr(last60) ${migr}`);
}
