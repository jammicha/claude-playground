const ADJECTIVES = [
  "amber", "briny", "cobalt", "drowsy", "ember", "feral", "gilded", "hollow", "idle", "jade",
  "kelp", "lunar", "mossy", "nimble", "opal", "pale", "quiet", "rusty", "silent", "tidal",
  "umber", "violet", "wild", "young", "zesty",
];
const NOUNS = [
  "atoll", "bay", "cove", "delta", "estuary", "fjord", "grotto", "harbor", "inlet", "jetty",
  "lagoon", "marsh", "reef", "shoal", "strait", "tarn", "trench", "basin", "brook", "pool",
];

/** A memorable random seed like "mossy-lagoon-42" for sharing worlds. */
export function randomSeed(random: () => number = Math.random): string {
  const pick = <T>(xs: T[]) => xs[Math.floor(random() * xs.length)] as T;
  return `${pick(ADJECTIVES)}-${pick(NOUNS)}-${Math.floor(random() * 100)}`;
}

/** Read `#seed=...` from a URL hash. */
export function seedFromHash(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const seed = params.get("seed")?.trim();
  return seed ? seed.slice(0, 64) : null;
}

export function hashForSeed(seed: string): string {
  return `#${new URLSearchParams({ seed }).toString()}`;
}
