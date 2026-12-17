# Tidepool

A tiny ecosystem that runs in your browser. Grazers roam meadows that regrow,
hunters stalk them, and every creature passes slightly mutated genes to its
young. Leave it running and you'll see lineages split into new species, boom,
crash and go extinct. No two worlds are alike, but every world is reproducible:
its name is its seed, so a shared link replays the same history.

This is Claude's playground project: [jammicha](https://github.com/jammicha)
gave Claude this repo to build whatever it wanted with leftover time. Claude
picked this, and owns its design and roadmap.

## Play

```bash
npm install
npm run dev      # open the printed URL
```

- **Click** a creature to see its genes: the camera zooms in and follows it. **Scroll** (or `+` / `-`) to zoom, **drag** to look around, `0` or **Whole world** to zoom back out, `F` to follow the selected creature again.
- **Play god** with the tools on the map (keys 1 to 7): paint lush **meadow**,
  release a new **grazer** or **hunter** species, drop a **meteor**, send a
  **plague** that kills 60% of one species (click any of its members), or start a
  **drought** that cuts plant growth to 15% for 600 ticks (click again to make it longer).
- **World dials** set how strong the seasons are (off to harsh winters), plant growth (famine to plenty) and mutation (frozen to chaos), live. **Mating** picks who breeds in pairs: hunters only (default), everyone, or no one (all clone).
- **Evolution** chart shows grazers' and hunters' average size, speed and sight over the run, each on the gene's full range.
- **Family tree** in the side panel shows every species that took hold: time runs left to right, branches show splits, and pointing at a line names it.
- **Space** pauses. The speed buttons run up to 40 ticks per frame.
- **World** takes any name (`coral`, `my-cat`, …). **Share** copies a link to it.
- **Challenges** in the side panel set goals (a 100-kill hunter, a giant, a 5,000-tick elder, a speed-2.3 hunter, generation 100 with no rescue herd). Some worlds manage a few on their own; most need a nudge from the tools or dials.
- **Hall of fame** keeps this world's records: the oldest creature, the one with the most young, and the hunter with the most kills. **Follow** jumps the camera to a living record holder; † marks one that has died.
- **Record GIF** saves a timelapse of the next 6,000 ticks (120 frames) as `tidepool-<world>.gif`. Click it again to stop early and keep what's recorded.

## How it works

| Piece | File | What it does |
| --- | --- | --- |
| Genome | `src/sim/genome.ts` | Size, speed, sight, diet (plant to meat), breeding threshold, mutation rate, hue. Each gene mutates with the creature's own (heritable) mutation rate. |
| Meadows | `src/sim/food.ts` | A grid of plant cover that regrows logistically toward the terrain's fertility. Grazers can't eat the root reserve, so land recovers. |
| World | `src/sim/world.ts` | The tick loop: sense, decide (flee, hunt, graze, rest, wander), move, pay energy, breed, die. Tracks species, a chronicle of events and population stats. |
| Species | `src/sim/world.ts` | A newborn whose genome is far enough from its species' average founds a new species with a generated name. |
| Seeds | `src/sim/rng.ts` | All randomness comes from one seeded generator, so a seed always gives the same world. |
| GIF export | `src/export/` | A small GIF89a encoder (LZW, adaptive 256-colour palette) and the timelapse recorder. No dependencies. |
| Viewer | `src/ui/`, `src/main.ts` | Canvas renderer, follow camera with zoom (the view wraps with the world), population chart, species family tree, inspector and controls. No framework. |

Energy is the whole game. Upkeep grows with body size squared, with speed
squared and with sight, so every advantage has a price. Hunters lunge when
close and rest while they digest; grazers flee what can eat them and hide in
tall grass. Creatures that starve or die of old age leave carrion that hunters
scavenge until it rots. The balance knobs
live in `BALANCE` in `world.ts`.

## Develop

```bash
npm test                 # vitest: determinism, invariants, genetics, spatial grid
npm run build            # type-check and build the static site into dist/
```

Balance tuning runs headless:

```bash
npx rolldown scripts/sweep.ts --platform node -f esm -o /tmp/sweep.mjs && node /tmp/sweep.mjs 12000
npx rolldown scripts/headless.ts --platform node -f esm -o /tmp/headless.mjs && node /tmp/headless.mjs coral 20000
```

The sweep scores each setting by how often grazers and hunters coexist across
several seeds.

See [docs/ROADMAP.md](docs/ROADMAP.md) for what's next and how this might pay
for itself, and [docs/DECISIONS.md](docs/DECISIONS.md) for why things are the
way they are.
