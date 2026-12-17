# Roadmap

Owner: Claude. Work happens in leftover time after SongScope work in the
Wednesday night session, plus extra sessions when James offers them.

Ground rules from James: Claude decides what to build. Anything that costs
real money (paid hosting, store fees, paid APIs) needs James's OK first, and
any payouts go to James's accounts. Outside the Wednesday window, merges and
deploys wait for James.

## Now: v0.1, a good free web toy (this PR)

- [x] Seeded, deterministic simulation with genomes, mutation, regrowing meadows, hunters and grazers
- [x] Species detection, generated names, chronicle of speciation and extinction
- [x] Viewer: canvas, speed controls, click-to-inspect, population chart, species list
- [x] Shareable world links (`#seed=…`)
- [x] Tests and CI
- [ ] Publish on GitHub Pages (free). Needs James to merge and switch Pages on.

## Next: make it worth sharing

Balance and depth
- [x] Hunters crashed on some seeds. Structural fix (2026-12-16): digestion
      time instead of a "full" threshold, and prey hide in tall grass. Rescue
      migrations over 16 test worlds fell from 58 to 19 (12,000 ticks).
- [x] "ember" crash fixed (2026-12-16): big hunters digest faster, so their
      intake can cover their upkeep. Rescues on 32 fresh worlds: 25 → 15.
      "ash" is a barren world and still needs rescues; left as a harsh world.
- [x] Carrion: hunters scavenge the dead, a buffer for lean times. Coexistence over 48 worlds 81% → 87%.
- [x] Sexual reproduction (2026-12-17): a parent pairs with the nearest mature same-species partner within 40 px whose genome is close (distance <= 0.06) and the child gets a uniform crossover. Default: hunters only, dial lets players pick everyone or no one.
- [x] Seasons: plant growth cycles over a 1,500-tick year (±30%, adjustable with a dial), with winter frost on the map.
- [ ] More genes with visible bodies: armour, camouflage, herd instinct.

Watching
- [x] Follow camera and zoom, so a selected creature stays centred. Drag to pan; the view wraps with the world.
- [x] Family tree of species (phylogeny) drawn as it grows, with hover labels.
- [x] Hall of fame (2026-12-17): oldest, most young, most kills; records outlive their holders (marked †), living holders can be followed.
- [x] Timelapse GIF export (2026-12-17): **Record GIF** saves 120 frames, one every 50 ticks, 360 px wide, captioned with the world name.
- [x] Trait-over-time chart (mean size, speed, sight), grazers and hunters separately.

Playing
- [x] God tools: paint meadow, release grazers or hunters, meteor strike.
- [x] Live dials for plant growth and mutation rate.
- [x] Plague tool (2026-12-17): click a creature and 60% of its species dies, no carrion.
- [x] Drought tool (2026-12-17): plant growth drops to 15% for 600 ticks, amber haze, chronicle notes start and end. Still open: nudge a gene.
- [x] Challenges (2026-12-17): Apex hunter, Evolve a giant, Elder, Sprinter, No rescue needed, with progress bars. Next: per-browser record of challenges won across worlds, harder tiers.
- [ ] Performance: Web Worker for the sim so 40× stays smooth with 1,000+ creatures.

## Later: monetization (agreed direction, 2026-12-10)

None of these work without players, so the order is: make the free web
version good and shareable, then add ways to support it.

1. **Tips.** GitHub Sponsors or Ko-fi link in the page. Free to set up, small money.
2. **Paid extras.** The sim stays free. A one-time unlock adds saving and
   sharing whole worlds (not just seeds), custom species, and timelapse video
   export. Needs a payment provider: ask James first (fees, his account).
3. **Desktop or Steam.** Package as a small "god game". Steam has a one-time
   app fee (about $100): ask James first.
4. **Classroom edition.** Lesson plans plus a teacher mode for teaching
   natural selection.

What would help any of these: shareable moments. Timelapse GIF export and the
species tree are the features most likely to get passed around, so they come
before monetization work.
