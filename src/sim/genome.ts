import type { Rng } from "./rng";

/**
 * A creature's heritable traits. Every gene is a plain number inside fixed
 * bounds, so mutation, comparison and display all work the same way.
 */
export interface Genome {
  /** Body size. Bigger bodies store more energy and can eat smaller creatures, but burn more. */
  size: number;
  /** Top speed. Movement cost grows with the square of speed. */
  speed: number;
  /** How far the creature can see, in world units. Seeing far costs energy too. */
  sense: number;
  /** 0 = eats only plants, 1 = eats only other creatures. */
  diet: number;
  /** Share of max energy the creature waits for before splitting in two. */
  fertility: number;
  /** How likely each gene is to change when passed on. Itself heritable. */
  mutation: number;
  /** Colour on the hue wheel. Neutral, but it drifts, which makes lineages visible. */
  hue: number;
}

export type GeneName = keyof Genome;

export interface GeneSpec {
  min: number;
  max: number;
  label: string;
  /** Wraps around instead of clamping (hue). */
  circular?: boolean;
}

export const GENES: Record<GeneName, GeneSpec> = {
  size: { min: 0.5, max: 3, label: "Size" },
  speed: { min: 0.2, max: 3, label: "Speed" },
  sense: { min: 10, max: 140, label: "Sight" },
  diet: { min: 0, max: 1, label: "Diet (plant → meat)" },
  fertility: { min: 0.3, max: 0.95, label: "Breeding threshold" },
  mutation: { min: 0.01, max: 0.35, label: "Mutation rate" },
  hue: { min: 0, max: 360, label: "Hue", circular: true },
};

export const GENE_NAMES = Object.keys(GENES) as GeneName[];

/** Diet above this counts as a carnivore for stats and hunting. */
export const CARNIVORE_DIET = 0.5;

export function isCarnivore(g: Genome): boolean {
  return g.diet >= CARNIVORE_DIET;
}

function clampGene(name: GeneName, value: number): number {
  const spec = GENES[name];
  if (spec.circular) {
    const span = spec.max - spec.min;
    return ((((value - spec.min) % span) + span) % span) + spec.min;
  }
  return Math.min(spec.max, Math.max(spec.min, value));
}

export function randomGenome(rng: Rng, kind: "herbivore" | "carnivore"): Genome {
  const carn = kind === "carnivore";
  return {
    size: carn ? rng.range(1.3, 1.9) : rng.range(0.8, 1.3),
    speed: carn ? rng.range(1.2, 1.7) : rng.range(0.8, 1.3),
    sense: carn ? rng.range(50, 80) : rng.range(30, 55),
    diet: carn ? rng.range(0.75, 0.95) : rng.range(0.02, 0.15),
    fertility: rng.range(0.55, 0.75),
    mutation: rng.range(0.06, 0.12),
    hue: carn ? rng.range(340, 380) % 360 : rng.range(70, 200),
  };
}

/**
 * Copy a genome with random changes. Each gene mutates with probability
 * `genome.mutation` (times `boost`, a world-wide dial); the step is Gaussian,
 * 8% of the gene's range on average.
 */
export function mutate(genome: Genome, rng: Rng, boost = 1): Genome {
  const child = { ...genome };
  for (const name of GENE_NAMES) {
    if (!rng.chance(genome.mutation * boost)) continue;
    const spec = GENES[name];
    const step = (spec.max - spec.min) * 0.08 * rng.normal();
    child[name] = clampGene(name, genome[name] + step);
  }
  return child;
}

/** Uniform crossover: each gene comes from one parent or the other, at random. */
export function crossover(a: Genome, b: Genome, rng: Rng): Genome {
  const child = { ...a };
  for (const name of GENE_NAMES) if (rng.chance(0.5)) child[name] = b[name];
  return child;
}

/** Normalised distance between two genomes, 0 (identical) to roughly 1. Hue is ignored: it is cosmetic. */
export function genomeDistance(a: Genome, b: Genome): number {
  let sum = 0;
  let n = 0;
  for (const name of GENE_NAMES) {
    const spec = GENES[name];
    if (spec.circular) continue;
    const d = (a[name] - b[name]) / (spec.max - spec.min);
    sum += d * d;
    n++;
  }
  return Math.sqrt(sum / n);
}

export function isValidGenome(g: Genome): boolean {
  return GENE_NAMES.every((name) => {
    const v = g[name];
    const spec = GENES[name];
    return Number.isFinite(v) && v >= spec.min && v <= spec.max;
  });
}
