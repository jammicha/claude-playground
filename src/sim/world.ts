import { CARNIVORE_DIET, GENE_NAMES, crossover, genomeDistance, type GeneName, isCarnivore, mutate, randomGenome, type Genome } from "./genome";
import { SpatialGrid, wrap, wrapDelta } from "./grid";
import { speciesName } from "./names";
import { Rng, hashSeed } from "./rng";
import { Food } from "./food";
import { Terrain } from "./terrain";

export interface WorldConfig {
  width: number;
  height: number;
  initialHerbivores: number;
  initialCarnivores: number;
  /** Most plant matter one meadow cell can hold, on the most fertile ground. */
  maxBiomass: number;
  /** Logistic regrowth rate of plant cover per tick. */
  plantGrowth: number;
  maxCreatures: number;
  /** Genome distance from a species' founder at which a lineage counts as a new species. */
  speciationDistance: number;
  /** Bring in a few wild creatures when a diet group dies out, so the world never goes silent. */
  migration: boolean;
  /** Ticks in one year of seasons. */
  yearLength: number;
  /** How far plant growth swings with the seasons: 0 is no seasons, 1 stops growth in deep winter. */
  seasonStrength: number;
}

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];

export const DEFAULT_CONFIG: WorldConfig = {
  width: 1200,
  height: 800,
  initialHerbivores: 70,
  initialCarnivores: 8,
  maxBiomass: 3,
  plantGrowth: 0.0012,
  maxCreatures: 1500,
  speciationDistance: 0.12,
  migration: true,
  yearLength: 1500,
  seasonStrength: 0.3,
};

export type Mood = "wander" | "graze" | "hunt" | "flee" | "rest";

export interface Creature {
  id: number;
  x: number;
  y: number;
  heading: number;
  energy: number;
  age: number;
  genome: Genome;
  generation: number;
  speciesId: number;
  parentId: number | null;
  alive: boolean;
  children: number;
  kills: number;
  mood: Mood;
  /** Tick until which this hunter is digesting its last meal and won't hunt. */
  digestUntil: number;
}

export interface Species {
  id: number;
  name: string;
  founder: Genome;
  /** Average genome of living members, refreshed with each stats sample. New species branch off from this. */
  centroid: Genome;
  carnivore: boolean;
  /** Whether the species has grown big enough to be announced in the event log. */
  established: boolean;
  parentId: number | null;
  bornTick: number;
  extinctTick: number | null;
  population: number;
  peak: number;
}

export interface StatSample {
  tick: number;
  /** Plant cover as a percentage of what the land could hold. */
  plants: number;
  herbivores: number;
  carnivores: number;
  species: number;
  /** Mean body traits of each diet group, or null while the group is empty. */
  grazers: TraitMeans | null;
  hunters: TraitMeans | null;
}

export interface TraitMeans {
  size: number;
  speed: number;
  sense: number;
}

export interface WorldEvent {
  tick: number;
  kind: "speciation" | "extinction" | "migration" | "milestone" | "intervention";
  text: string;
  speciesId?: number;
}

/** Remains of a creature that starved or died of old age, which hunters can scavenge until it rots. */
export interface Carcass {
  x: number;
  y: number;
  /** Meat energy left; rots away a little every tick. */
  energy: number;
}

interface Prey {
  dx: number;
  dy: number;
  d2: number;
  /** A live creature to chase, or a carcass to scavenge. */
  ref: Creature | Carcass;
}

function isCreature(t: Creature | Carcass): t is Creature {
  return "genome" in t;
}

const STAT_INTERVAL = 10;
const MAX_SAMPLES = 1200;
const MAX_EVENTS = 60;
const MATURITY_TICKS = 120;
const ESTABLISHED_POPULATION = 8;

/**
 * Balance knobs, tuned with scripts/sweep.ts so grazers and hunters keep
 * coexisting across seeds. Mutable only so the tuning script can explore them.
 */
export type Mating = "off" | "hunters" | "everyone";

export const BALANCE = {
  baseCost: 0.03,
  moveCost: 0.02,
  senseCost: 0.0008,
  lunge: 1.5,
  fleeRange: 0.6,
  /** Diet efficiency exponent: >1 rewards specialists over omnivores. */
  specialism: 2,
  meatPerSize: 36,
  /** Plant matter a size-1 grazer can eat per tick. */
  bite: 0.25,
  /** Energy per unit of plant matter, before diet efficiency. */
  biomassEnergy: 3,
  /**
   * How well tall grass hides prey that isn't running: at full cover a hunter
   * spots it only within (1 - hide) of its sight. Grazers eat their own cover,
   * so a crowded herd is exposed and a dwindling one can hide and recover.
   */
  hide: 0.9,
  /**
   * Ticks a size-1 hunter spends digesting per unit of energy eaten (handling time).
   * It caps how fast hunters can kill without stopping them from breeding.
   * It replaced a fixed "full" threshold, which sat below most hunters'
   * breeding line, so well-fed hunters rested instead of breeding and died out.
   * Bigger hunters digest faster (time divides by size squared), so the most a
   * hunter can eat grows with its body, as its upkeep does.
   */
  handling: 8,
  /**
   * Share of a body's meat left as carrion when a creature starves or dies of
   * old age (0 turns carrion off). Scavenging tides hunters over lean spells.
   */
  carrion: 0.5,
  /** Share of a carcass's energy that rots away each tick. */
  rot: 0.006,
  /**
   * How far (world units) a ready parent looks for a mate of its own species.
   * With one in reach the child mixes both genomes; otherwise it buds alone,
   * so a lone creature can still found a population. 0 turns mating off.
   */
  mateRange: 40,
  /** Mates must be at least this alike (genome distance); choosy mating keeps odd hybrids rare. */
  mateSimilarity: 0.06,
};

export function maxEnergy(g: Genome): number {
  return 60 * g.size * g.size;
}

export function bodyRadius(g: Genome): number {
  return 2 + g.size * 2.5;
}

/** Energy burned per tick at a given throttle (0..1 of top speed). */
export function upkeep(g: Genome, throttle: number): number {
  const v = g.speed * throttle;
  return BALANCE.baseCost * g.size * g.size + BALANCE.moveCost * g.size * v * v + BALANCE.senseCost * g.sense;
}

export function lifespan(g: Genome): number {
  return 2400 + 900 * g.size;
}

/** Whether `hunter` can catch and eat `prey`: it must lean carnivore, be big enough, and not be close kin. */
export function canEat(hunter: Creature, prey: Creature): boolean {
  return (
    hunter.genome.diet >= 0.35 &&
    hunter.genome.size >= prey.genome.size * 0.9 &&
    genomeDistance(hunter.genome, prey.genome) > 0.12
  );
}

/** Share of plant energy a creature can digest. */
export function plantEfficiency(g: Genome): number {
  return (1 - g.diet) ** BALANCE.specialism;
}

/** Share of meat energy a creature can digest. */
export function meatEfficiency(g: Genome): number {
  return g.diet ** BALANCE.specialism;
}

export class World {
  readonly config: WorldConfig;
  readonly seed: string;
  readonly terrain: Terrain;
  tick = 0;
  readonly food: Food;
  creatures: Creature[] = [];
  carcasses: Carcass[] = [];
  species = new Map<number, Species>();
  samples: StatSample[] = [];
  events: WorldEvent[] = [];
  maxGeneration = 0;
  totalBirths = 0;

  private rng: Rng;
  private nextCreatureId = 1;
  private nextSpeciesId = 1;
  private creatureGrid: SpatialGrid<Creature>;
  private carcassGrid: SpatialGrid<Carcass>;
  private generationMilestone = 10;

  constructor(seed: string, config: Partial<WorldConfig> = {}) {
    this.seed = seed;
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.seasonStrength = this.config.seasonStrength;
    const { width, height } = this.config;
    const master = new Rng(hashSeed(seed));
    this.terrain = new Terrain(width, height, master.fork());
    this.rng = master.fork();
    this.food = new Food(width, height, this.terrain, this.config.maxBiomass, this.config.plantGrowth);
    this.creatureGrid = new SpatialGrid(width, height, 64);
    this.carcassGrid = new SpatialGrid(width, height, 64);

    this.populate("herbivore", this.config.initialHerbivores);
    this.populate("carnivore", this.config.initialCarnivores);
    this.recordSample();
  }

  // ---------------------------------------------------------------- setup

  /** Found a new species of `count` creatures, scattered over the world or clustered around `at`. */
  private populate(kind: "herbivore" | "carnivore", count: number, at?: { x: number; y: number }): Species | null {
    if (count <= 0) return null;
    // Each founding group shares a base genome with small individual variation.
    const base = randomGenome(this.rng, kind);
    const species = this.newSpecies(base, null);
    for (let i = 0; i < count; i++) {
      const genome = mutate(mutate(base, this.rng), this.rng);
      const x = at ? wrap(at.x + this.rng.normal() * 12, this.config.width) : this.rng.range(0, this.config.width);
      const y = at ? wrap(at.y + this.rng.normal() * 12, this.config.height) : this.rng.range(0, this.config.height);
      this.spawn(genome, x, y, {
        speciesId: species.id,
        generation: 0,
        parentId: null,
        energy: maxEnergy(genome) * this.rng.range(0.4, 0.7),
      });
    }
    return species;
  }

  // ---------------------------------------------------------------- player actions

  /** Release a new founding group near (x, y). Returns the new species. */
  release(kind: "herbivore" | "carnivore", x: number, y: number, count = 6): Species | null {
    const room = this.config.maxCreatures - this.creatures.length;
    const sp = this.populate(kind, Math.min(count, room), { x, y });
    if (sp) this.log({ tick: this.tick, kind: "intervention", text: `You released ${sp.name}`, speciesId: sp.id });
    return sp;
  }

  /** Turn the land around (x, y) into rich, fully grown meadow. */
  plantMeadow(x: number, y: number, radius = 40): void {
    this.food.enrich(x, y, radius);
  }

  /** Kill every creature within `radius` of (x, y) and scorch the ground. Returns how many died. */
  meteor(x: number, y: number, radius = 60): number {
    let killed = 0;
    for (const c of this.creatures) {
      if (!c.alive) continue;
      const dx = wrapDelta(c.x - x, this.config.width);
      const dy = wrapDelta(c.y - y, this.config.height);
      if (dx * dx + dy * dy <= radius * radius) {
        this.kill(c, false);
        killed++;
      }
    }
    this.creatures = this.creatures.filter((c) => c.alive);
    // The blast burns any remains too.
    this.carcasses = this.carcasses.filter((k) => {
      const dx = wrapDelta(k.x - x, this.config.width);
      const dy = wrapDelta(k.y - y, this.config.height);
      return dx * dx + dy * dy > radius * radius;
    });
    this.food.scorch(x, y, radius);
    this.log({ tick: this.tick, kind: "intervention", text: `A meteor struck: ${killed} creature${killed === 1 ? "" : "s"} died` });
    return killed;
  }

  /**
   * A plague on the species of the creature nearest (x, y): each member dies
   * with probability `lethality`, leaving no carrion. Survivors carry on, so
   * it's a bottleneck, not an extinction. Returns the species and the toll, or
   * null when no creature is within `radius`.
   */
  plague(x: number, y: number, radius = 30, lethality = 0.6): { species: Species; killed: number } | null {
    let target: Creature | undefined;
    let best = radius * radius;
    for (const c of this.creatures) {
      const dx = wrapDelta(c.x - x, this.config.width);
      const dy = wrapDelta(c.y - y, this.config.height);
      const d2 = dx * dx + dy * dy;
      if (d2 <= best) {
        best = d2;
        target = c;
      }
    }
    if (!target) return null;
    const species = this.species.get(target.speciesId);
    if (!species) return null;
    let killed = 0;
    for (const c of this.creatures) {
      if (c.alive && c.speciesId === species.id && this.rng.chance(lethality)) {
        this.kill(c, false);
        killed++;
      }
    }
    this.creatures = this.creatures.filter((c) => c.alive);
    this.log({
      tick: this.tick,
      kind: "intervention",
      text: `A plague struck ${species.name}: ${killed} died`,
      speciesId: species.id,
    });
    return { species, killed };
  }

  /** Tick when the current drought ends, or 0 when the rains are normal. */
  droughtUntil = 0;

  /** Plant growth multiplier while a drought lasts. */
  static readonly DROUGHT_GROWTH = 0.15;

  /** Whether a drought is on now. */
  inDrought(): boolean {
    return this.tick < this.droughtUntil;
  }

  /**
   * Start a world-wide drought (or extend the current one): plant regrowth
   * drops to DROUGHT_GROWTH of normal for `ticks` ticks, then the rains return.
   */
  drought(ticks = 600): void {
    const extending = this.inDrought();
    this.droughtUntil = Math.max(this.droughtUntil, this.tick + ticks);
    this.log({ tick: this.tick, kind: "intervention", text: extending ? "The drought deepened" : "A drought began: plants barely grow" });
  }

  /** World-wide mutation dial: 1 is normal, 0 freezes evolution, 3 is chaos. */
  mutationBoost = 1;

  /**
   * Who looks for a mate before breeding (see BALANCE.mateRange). Hunters by
   * default: over 32 worlds, mating hunters left coexistence unchanged, while
   * mating grazers cut it from 87% to 83% and needed more rescues.
   */
  mating: Mating = "hunters";

  private newSpecies(founder: Genome, parentId: number | null): Species {
    const species: Species = {
      id: this.nextSpeciesId++,
      name: speciesName(this.rng, isCarnivore(founder)),
      founder: { ...founder },
      centroid: { ...founder },
      carnivore: isCarnivore(founder),
      established: parentId === null,
      parentId,
      bornTick: this.tick,
      extinctTick: null,
      population: 0,
      peak: 0,
    };
    this.species.set(species.id, species);
    return species;
  }

  private spawn(
    genome: Genome,
    x: number,
    y: number,
    init: { speciesId: number; generation: number; parentId: number | null; energy: number },
  ): Creature {
    const c: Creature = {
      id: this.nextCreatureId++,
      x,
      y,
      heading: this.rng.range(0, Math.PI * 2),
      energy: init.energy,
      age: 0,
      genome,
      generation: init.generation,
      speciesId: init.speciesId,
      parentId: init.parentId,
      alive: true,
      children: 0,
      kills: 0,
      mood: "wander",
      digestUntil: 0,
    };
    this.creatures.push(c);
    const sp = this.species.get(c.speciesId)!;
    sp.population++;
    sp.peak = Math.max(sp.peak, sp.population);
    return c;
  }

  // ---------------------------------------------------------------- tick

  /** World-wide seasons dial, a live copy of config.seasonStrength the player can change. */
  seasonStrength: number;

  /** Plant growth multiplier now: a sine over the year, peaking mid-summer and bottoming out mid-winter. */
  growthFactor(): number {
    return 1 + this.seasonStrength * Math.sin((2 * Math.PI * this.tick) / this.config.yearLength);
  }

  /** Which season it is. Each season is centred on its point of the growth curve (summer on the peak). */
  season(): Season {
    const phase = (this.tick / this.config.yearLength + 1 / 8) % 1;
    return SEASONS[Math.floor(phase * 4)]!;
  }

  step(): void {
    this.tick++;

    this.food.grow(this.growthFactor() * (this.inDrought() ? World.DROUGHT_GROWTH : 1));
    if (this.droughtUntil > 0 && this.tick === this.droughtUntil) {
      this.log({ tick: this.tick, kind: "intervention", text: "The rains returned" });
    }

    this.creatureGrid.clear();
    for (const c of this.creatures) this.creatureGrid.insert(c);
    this.rotCarcasses();

    // Births are appended to this.creatures by spawn(); only act on creatures alive at tick start.
    const acting = this.creatures.slice();
    for (const c of acting) {
      if (!c.alive) continue;
      this.think(c);
      this.metabolise(c);
      if (c.alive) this.maybeReproduce(c);
    }

    this.creatures = this.creatures.filter((c) => c.alive);
    this.carcasses = this.carcasses.filter((k) => k.energy > 0);

    if (this.config.migration && this.tick % 600 === 0) this.migrate();
    if (this.tick % STAT_INTERVAL === 0) this.recordSample();
  }

  private think(c: Creature): void {
    const g = c.genome;
    const herbivory = plantEfficiency(g);
    const carnivory = meatEfficiency(g);
    let threatD2 = Infinity;
    let threatDx = 0;
    let threatDy = 0;
    // Assigned inside the query callback, so TypeScript can't narrow it; the cast keeps the full type.
    let prey = null as Prey | null;
    let bestScore = 0;

    this.creatureGrid.query(c.x, c.y, g.sense, (other, dx, dy, d2) => {
      if (other === c || !other.alive) return;
      if (canEat(other, c)) {
        if (d2 < threatD2) {
          threatD2 = d2;
          threatDx = dx;
          threatDy = dy;
        }
      } else if (carnivory > 0.05 && canEat(c, other)) {
        if (other.mood !== "flee" && BALANCE.hide > 0) {
          const seen = g.sense * (1 - BALANCE.hide * this.food.coverAt(other.x, other.y));
          if (d2 > seen * seen) return;
        }
        const value = (other.energy + BALANCE.meatPerSize * other.genome.size ** 2) * carnivory;
        const score = value / (Math.sqrt(d2) + 8);
        if (score > bestScore) {
          bestScore = score;
          prey = { dx, dy, d2, ref: other };
        }
      }
    });

    // Scavengers smell carrion as far as they can see; it can't hide or run, so it ranks like prey.
    if (g.diet >= 0.35 && carnivory > 0.05) {
      this.carcassGrid.query(c.x, c.y, g.sense, (k, dx, dy, d2) => {
        if (k.energy <= 0) return;
        const score = (k.energy * carnivory) / (Math.sqrt(d2) + 8);
        if (score > bestScore) {
          bestScore = score;
          prey = { dx, dy, d2, ref: k };
        }
      });
    }

    const bite = BALANCE.bite * g.size;
    const here = herbivory > 0.02 ? this.food.at(c.x, c.y) : 0;
    const fleeRange = g.sense * BALANCE.fleeRange;
    let throttle = 0.35;

    if (threatD2 < fleeRange * fleeRange) {
      c.mood = "flee";
      this.steer(c, Math.atan2(-threatDy, -threatDx));
      throttle = 1;
    } else if (carnivory > herbivory && this.tick < c.digestUntil) {
      // A hunter rests while it digests (handling time), so it can't kill faster than it can eat.
      c.mood = "rest";
      throttle = 0.05;
      c.heading += this.rng.normal() * 0.2;
    } else if (prey && (carnivory >= herbivory || here < bite)) {
      c.mood = "hunt";
      this.steer(c, Math.atan2(prey.dy, prey.dx));
      const target = prey.ref;
      if (isCreature(target)) {
        const reach = bodyRadius(g) + bodyRadius(target.genome);
        // Hunters lunge when close: a short burst that makes ambush, not endurance, the way to catch prey.
        throttle = prey.d2 < (reach * 4) ** 2 ? BALANCE.lunge : 1;
        if (prey.d2 <= reach * reach) this.eatPrey(c, target);
      } else {
        // Carrion doesn't run: walk up to it and eat.
        const reach = bodyRadius(g) + 2;
        throttle = 0.6;
        if (prey.d2 <= reach * reach) this.scavenge(c, target);
      }
    } else if (herbivory > 0.02 && here >= bite) {
      c.mood = "graze";
      throttle = 0.05;
      c.heading += this.rng.normal() * 0.3;
      const eaten = this.food.graze(c.x, c.y, bite);
      c.energy = Math.min(maxEnergy(g), c.energy + eaten * BALANCE.biomassEnergy * herbivory);
    } else if (herbivory > 0.02) {
      // Look around for better pasture: sample a few spots within sight and head for the richest.
      let best = here;
      let bestAngle: number | null = null;
      for (let k = 0; k < 5; k++) {
        const angle = this.rng.range(0, Math.PI * 2);
        const dist = this.rng.range(0.3, 1) * g.sense;
        const b = this.food.at(c.x + Math.cos(angle) * dist, c.y + Math.sin(angle) * dist);
        if (b > best) {
          best = b;
          bestAngle = angle;
        }
      }
      if (bestAngle !== null) {
        c.mood = "graze";
        this.steer(c, bestAngle);
        throttle = 0.75;
      } else {
        c.mood = "wander";
        c.heading += this.rng.normal() * 0.25;
        throttle = 0.6;
      }
    } else {
      c.mood = "wander";
      c.heading += this.rng.normal() * 0.25;
    }

    const v = g.speed * 1.2 * throttle;
    c.x = wrap(c.x + Math.cos(c.heading) * v, this.config.width);
    c.y = wrap(c.y + Math.sin(c.heading) * v, this.config.height);
    c.energy -= upkeep(g, Math.min(throttle, BALANCE.lunge));
  }

  private steer(c: Creature, desired: number): void {
    let diff = desired - c.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    const maxTurn = 0.35;
    c.heading += Math.max(-maxTurn, Math.min(maxTurn, diff)) + this.rng.normal() * 0.03;
  }

  private eatPrey(c: Creature, prey: Creature): void {
    if (!prey.alive) return;
    const gain = (prey.energy + BALANCE.meatPerSize * prey.genome.size ** 2) * meatEfficiency(c.genome);
    c.energy = Math.min(maxEnergy(c.genome), c.energy + gain);
    c.digestUntil = this.tick + Math.round((BALANCE.handling * gain) / c.genome.size ** 2);
    c.kills++;
    this.kill(prey, false);
  }

  private scavenge(c: Creature, carcass: Carcass): void {
    if (carcass.energy <= 0) return;
    const gain = carcass.energy * meatEfficiency(c.genome);
    c.energy = Math.min(maxEnergy(c.genome), c.energy + gain);
    c.digestUntil = this.tick + Math.round((BALANCE.handling * gain) / c.genome.size ** 2);
    carcass.energy = 0;
  }

  /** Carrion rots a little each tick and is re-indexed for this tick's scavengers. */
  private rotCarcasses(): void {
    this.carcassGrid.clear();
    for (const k of this.carcasses) {
      k.energy *= 1 - BALANCE.rot;
      if (k.energy < 1) k.energy = 0;
      else this.carcassGrid.insert(k);
    }
  }

  private metabolise(c: Creature): void {
    c.age++;
    if (c.energy <= 0 || c.age > lifespan(c.genome)) this.kill(c);
  }

  /** Remove a creature. Unless it was eaten or blasted, its body stays behind as carrion. */
  private kill(c: Creature, leavesCarcass = true): void {
    if (!c.alive) return;
    c.alive = false;
    if (leavesCarcass && BALANCE.carrion > 0) {
      const energy = BALANCE.carrion * BALANCE.meatPerSize * c.genome.size ** 2 + Math.max(0, c.energy);
      this.carcasses.push({ x: c.x, y: c.y, energy });
    }
    const sp = this.species.get(c.speciesId)!;
    sp.population--;
    if (sp.population === 0 && sp.extinctTick === null) {
      sp.extinctTick = this.tick;
      // Only report species that actually got going; tiny offshoots blink in and out constantly.
      if (sp.established) this.log({ tick: this.tick, kind: "extinction", text: `${sp.name} went extinct (peak ${sp.peak})`, speciesId: sp.id });
    }
  }

  /** The nearest grown member of c's species within BALANCE.mateRange, if any. */
  private findMate(c: Creature): Creature | null {
    if (BALANCE.mateRange <= 0) return null;
    if (this.mating === "off" || (this.mating === "hunters" && !isCarnivore(c.genome))) return null;
    let mate: Creature | null = null;
    let best = Infinity;
    this.creatureGrid.query(c.x, c.y, BALANCE.mateRange, (other, _dx, _dy, d2) => {
      if (other === c || !other.alive || other.speciesId !== c.speciesId || other.age < MATURITY_TICKS) return;
      if (genomeDistance(c.genome, other.genome) > BALANCE.mateSimilarity) return;
      if (d2 < best || (d2 === best && mate !== null && other.id < mate.id)) {
        best = d2;
        mate = other;
      }
    });
    return mate;
  }

  private maybeReproduce(c: Creature): Creature | null {
    const g = c.genome;
    if (c.age < MATURITY_TICKS) return null;
    if (c.energy < g.fertility * maxEnergy(g)) return null;
    if (this.creatures.length >= this.config.maxCreatures) return null;

    const mate = this.findMate(c);
    const childGenome = mutate(mate ? crossover(g, mate.genome, this.rng) : g, this.rng, this.mutationBoost);
    if (mate) mate.children++;
    const share = c.energy * 0.45;
    c.energy *= 0.45; // 10% of the parent's energy is lost to the effort of breeding.
    c.children++;

    let speciesId = c.speciesId;
    const parentSpecies = this.species.get(c.speciesId)!;
    if (genomeDistance(childGenome, parentSpecies.centroid) > this.config.speciationDistance) {
      speciesId = this.newSpecies(childGenome, parentSpecies.id).id;
    }

    const angle = this.rng.range(0, Math.PI * 2);
    const child = this.spawn(
      childGenome,
      wrap(c.x + Math.cos(angle) * 6, this.config.width),
      wrap(c.y + Math.sin(angle) * 6, this.config.height),
      { speciesId, generation: c.generation + 1, parentId: c.id, energy: Math.min(share, maxEnergy(childGenome)) },
    );
    this.totalBirths++;
    if (child.generation > this.maxGeneration) {
      this.maxGeneration = child.generation;
      if (this.maxGeneration >= this.generationMilestone) {
        this.log({ tick: this.tick, kind: "milestone", text: `Generation ${this.generationMilestone} reached` });
        this.generationMilestone = this.generationMilestone < 100 ? this.generationMilestone + 10 : this.generationMilestone + 50;
      }
    }
    return child;
  }

  private migrate(): void {
    let herb = 0;
    let carn = 0;
    for (const c of this.creatures) (c.genome.diet >= CARNIVORE_DIET ? carn++ : herb++);
    if (herb < 6) {
      this.populate("herbivore", 12);
      this.log({ tick: this.tick, kind: "migration", text: "A herd of grazers wandered in" });
    }
    if (carn < 3 && herb > 40) {
      this.populate("carnivore", 6);
      this.log({ tick: this.tick, kind: "migration", text: "A pack of hunters arrived" });
    }
  }

  // ---------------------------------------------------------------- stats

  private log(e: WorldEvent): void {
    this.events.push(e);
    if (this.events.length > MAX_EVENTS) this.events.shift();
  }

  /** Recompute each species' average genome and announce offshoots that took hold. */
  private updateSpecies(): void {
    const sums = new Map<number, { n: number; g: Record<GeneName, number> }>();
    for (const c of this.creatures) {
      let acc = sums.get(c.speciesId);
      if (!acc) {
        acc = { n: 0, g: Object.fromEntries(GENE_NAMES.map((k) => [k, 0])) as Record<GeneName, number> };
        sums.set(c.speciesId, acc);
      }
      acc.n++;
      for (const k of GENE_NAMES) acc.g[k] += c.genome[k];
    }
    for (const [id, acc] of sums) {
      const sp = this.species.get(id)!;
      const centroid = { ...sp.centroid };
      // Hue is circular and cosmetic: keep the founder's so the species' colour stays stable.
      for (const k of GENE_NAMES) if (k !== "hue") centroid[k] = acc.g[k] / acc.n;
      sp.centroid = centroid;
      if (!sp.established && sp.population >= ESTABLISHED_POPULATION) {
        sp.established = true;
        const parent = sp.parentId !== null ? this.species.get(sp.parentId) : undefined;
        this.log({
          tick: this.tick,
          kind: "speciation",
          text: parent ? `${sp.name} branched off from ${parent.name}` : `${sp.name} appeared`,
          speciesId: sp.id,
        });
      }
    }
  }

  private recordSample(): void {
    this.updateSpecies();
    const sums = { grazers: { n: 0, size: 0, speed: 0, sense: 0 }, hunters: { n: 0, size: 0, speed: 0, sense: 0 } };
    for (const c of this.creatures) {
      const acc = c.genome.diet >= CARNIVORE_DIET ? sums.hunters : sums.grazers;
      acc.n++;
      acc.size += c.genome.size;
      acc.speed += c.genome.speed;
      acc.sense += c.genome.sense;
    }
    const means = (a: { n: number; size: number; speed: number; sense: number }): TraitMeans | null =>
      a.n === 0 ? null : { size: a.size / a.n, speed: a.speed / a.n, sense: a.sense / a.n };
    const herb = sums.grazers.n;
    const carn = sums.hunters.n;
    this.samples.push({
      tick: this.tick,
      plants: Math.round(this.food.cover() * 100),
      herbivores: herb,
      carnivores: carn,
      species: this.livingSpecies().length,
      grazers: means(sums.grazers),
      hunters: means(sums.hunters),
    });
    if (this.samples.length > MAX_SAMPLES) {
      // Halve resolution instead of dropping old history, so the chart always spans the whole run.
      this.samples = this.samples.filter((_, i) => i % 2 === 0);
    }
  }

  livingSpecies(): Species[] {
    return [...this.species.values()].filter((s) => s.population > 0).sort((a, b) => b.population - a.population);
  }

  /** Cheap fingerprint of the full world state, for determinism checks. */
  fingerprint(): string {
    let h = 0;
    const mix = (v: number) => {
      h = Math.imul(h ^ Math.round(v * 1000), 2654435761) >>> 0;
    };
    mix(this.tick);
    mix(this.creatures.length);
    mix(this.food.cover());
    mix(this.carcasses.length);
    for (const c of this.creatures) {
      mix(c.id);
      mix(c.x);
      mix(c.y);
      mix(c.energy);
    }
    return `${this.tick}:${this.creatures.length}:${h.toString(16)}`;
  }

  findCreature(id: number): Creature | undefined {
    return this.creatures.find((c) => c.id === id);
  }

  /** Nearest living creature to a world point within `radius`, for click-to-inspect. */
  creatureAt(x: number, y: number, radius: number): Creature | undefined {
    let best: Creature | undefined;
    let bestD2 = radius * radius;
    for (const c of this.creatures) {
      const dx = c.x - x;
      const dy = c.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        best = c;
        bestD2 = d2;
      }
    }
    return best;
  }
}
