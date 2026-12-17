# Decisions

Short log of choices and why, newest first.

## 2026-12-17: challenges

- **Why.** The tools made Tidepool a toy; goals make it a game, and a
  finished challenge is something to share (with the new GIF export).
- **Targets from data.** `scripts/challenge-stats.ts` ran 8 worlds for
  30,000 ticks untouched. A 100-kill hunter happened in 5 of 8, a size-2.5
  giant in 2, a 5,000-tick elder in 1, a speed-2.3 hunter in 1, generation
  100 with no rescue in 1. So a few come free in good worlds and the rest
  push the player to use the dials and tools.
- **Outside the sim.** The tracker only reads the world, so challenges never
  change a world's history or its determinism fingerprint.

## 2026-12-17: timelapse GIF export

- **Why now.** The roadmap names shareable moments as the thing every later
  step (tips, paid extras) depends on. A GIF drops into any chat or post;
  a seed link needs the reader to click and wait.
- **Own encoder, no dependency.** GIF89a with LZW is ~150 lines; a test
  round-trips it through a reference decoder, including the 4,096-code
  reset, and Chromium decodes the files.
- **Timed in ticks, not seconds.** One frame every 50 ticks, so a GIF covers
  the same stretch of history (4 seasons) at any speed setting.
- **Adaptive palette.** A fixed 252-colour cube turned the dark, smooth
  meadows into blotches. Frames are kept as 15-bit colour; at the end the
  palette is a coarse 64-colour cube (so a rare species colour still has a
  near match) plus the 192 most common colours. Files are ~1.7 MB for
  120 frames at 360 px, fine for chat apps and social posts.
- **Cropped to the world.** Frames use the world's aspect ratio, which drops
  the letterbox at zoom 1 and keeps the size fixed if you zoom mid-recording.

## 2026-12-13: interactivity

- **God tools before cameras or challenges.** Letting the player cause booms,
  crashes and new species is the fastest route from "screensaver" to "toy".
  Tools go through the world's seeded RNG, so a world plus the same actions
  stays reproducible, but a touched world no longer matches its plain seed link.
- **Released creatures found a new species** so their fate is easy to follow
  in the species list and the chronicle.

## 2026-12-16 (late): seasons

- **What.** Plant growth follows a sine over a 1,500-tick year, ±30% by
  default (`yearLength`, `seasonStrength` in the world config). The panel
  names the season, winter frosts the map, and a Seasons dial runs from off
  to ±100%.
- **Why.** A world that never changes settles into one winning strategy.
  Seasons reward storing energy and punish booms, and give the toy a rhythm.
- **Cost, measured on 32 fresh worlds:** off 89% coexistence / 14 rescues;
  ±30% over 1,500 ticks 87% / 17; ±50% over 4,000 ticks 81% / 21; ±80% 61% / 71.
  Long, harsh winters starve hunters, so the default is gentle and short.

## 2026-12-16 (late): carrion

- **What.** A creature that starves or dies of old age leaves a carcass worth
  half its body's meat (`BALANCE.carrion`), which rots by 0.6% a tick.
  Hunters (diet 0.35 and up) smell it within sight and walk over to eat it;
  digestion time applies as for a kill. Eaten or meteor-struck creatures leave
  nothing.
- **Why.** Lean spells kill hunters before prey recovers. Carrion is a buffer
  that comes from the prey's own die-offs, so it helps most exactly when
  hunters need it.
- **Result** over 48 worlds × 12,000 ticks (16 named + 32 fresh): coexistence
  81% → 87% with rescue migrations unchanged (28 → 29). Leaving the whole
  body (carrion 1) raised rescues on the 32 fresh worlds from 15 to 23.

## 2026-12-16 (later): big hunters digest faster

- **Cause on "ember".** Digestion time was 5 ticks per unit of energy for
  every hunter, so no hunter could take in more than 0.2 energy a tick. A
  size-1.7 hunter burns about 0.13 a tick standing still and 0.25 while
  chasing, so big hunters sat at break-even and slowly starved beside 450
  grazers that had evolved small and fast.
- **Fix.** Digestion time divides by size squared, like upkeep and energy
  storage, and the base is now 8 ticks for a size-1 hunter.
- **Result.** On 32 worlds that were never used for tuning (`SEEDS=32`),
  rescue migrations fell from 25 to 15 and coexistence rose from 80% to 82%.
  "ember" now needs no rescue in 12,000 ticks.
- **"ash" is a barren world** (its land holds about a third of the usual
  plants), so its herd stays small and hunters still need rescuing. That is
  fair for a harsh world, so it is left alone.
- **Tried and dropped:** letting grazers eat a partial bite on poor land. It
  helped big grazers on "ash" but raised migrations elsewhere.

## 2026-12-16: why hunters died out, and the fix

- **Cause.** Hunters stopped hunting above 50% energy ("satiety"), but their
  breeding threshold is 55% to 75%. Well-fed hunters rested instead of
  breeding, so their numbers never recovered from a dip. Grazers also evolved
  down to the minimum size, so each kill was too small to push a hunter over
  its breeding line. Measured with a diagnostic that logged mean traits and
  hunter moods every 600 ticks.
- **Fix: handling time.** After a kill a hunter rests for 5 ticks per unit of
  energy eaten (`BALANCE.handling`). This caps how fast hunters can kill, as
  satiety did, without blocking breeding. Satiety is gone.
- **Prey hide in tall grass.** A prey animal that isn't running is only spotted
  within `1 - 0.9 × cover` of a hunter's sight. Grazers eat their own cover, so
  a crowded herd is exposed and a thin one can hide and recover.
- **Tried and dropped:** hunter interference (crowded hunters miss more) and
  lurking (cheap upkeep while waiting). Neither moved the numbers.
- **Result** over 16 worlds × 12,000 ticks: rescue migrations 58 → 19, mean
  coexistence 68% → 76% (90% over 24,000 ticks). Single worlds are chaotic, so
  compare averages, not one seed. `scripts/sweep.ts` now covers 8 seeds and
  the new knobs.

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
- **Mating for hunters only, by default.** Crossover mixes genes and slows
  speciation, but sweeps showed it costs stability when grazers do it too
  (32 fresh worlds, seasons 0.3: everyone mating 81% coexistence and 22
  rescue herds vs 87% and 17 with cloning; grazers only 83% / 27; hunters only
  87% / 18). Hunters-only keeps cloning's stability while hunter lineages mix,
  so it's the default; the Mating dial lets players turn it up or off.
