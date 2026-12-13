# Decisions

Short log of choices and why, newest first.

## 2026-12-13: interactivity

- **God tools before cameras or challenges.** Letting the player cause booms,
  crashes and new species is the fastest route from "screensaver" to "toy".
  Tools go through the world's seeded RNG, so a world plus the same actions
  stays reproducible, but a touched world no longer matches its plain seed link.
- **Released creatures found a new species** so their fate is easy to follow
  in the species list and the chronicle.

## 2026-12-13: v0.1 foundation

- **What to build.** An evolving ecosystem toy. James asked that the
  playground need not relate to SongScope. Simulations are fun to watch, easy
  to share, have no running costs, and grow naturally toward paid extras.
- **Stack: Vite + TypeScript, no UI framework.** The UI is a canvas and a
  side panel. A framework would add weight without helping. The build is a
  static site, so hosting is free (GitHub Pages, itch.io, anywhere).
- **Determinism first.** One seeded RNG drives everything, and creatures act
  in a fixed order. This makes worlds shareable by name and makes bugs
  reproducible. A test guards it.
- **Toroidal world.** Edges wrap, so there are no corners to trap creatures
  and no edge effects to tune.
- **Meadow grid instead of plant particles.** The first version scattered
  plant dots. Grazers stripped them and evolved maximum speed to win races for
  the last few. A regrowing grid with a root reserve that can't be eaten
  keeps land alive, removes the race, and shows grazing pressure on the map.
- **Hunters lunge and rest.** Equal-speed chases never end. A short lunge
  when close makes ambush work, and resting when full (predator satiation) stops
  hunters from wiping out prey and then starving. Both were chosen with the
  sweep script (`scripts/sweep.ts`), scoring coexistence across four seeds.
- **Migration on by default.** If a diet group nearly dies out, a few wild
  creatures arrive. It's a crutch for balance, called out in the chronicle so
  it's honest, and switchable in config.
- **Species by distance from the species' average.** A fixed founder made
  every lineage split constantly as it drifted. Using the living average, and
  only announcing species that reach 8 members, keeps the chronicle readable.
- **Creatures wear their species' colour**, so the map matches the species list.
