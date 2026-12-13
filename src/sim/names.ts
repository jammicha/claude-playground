import type { Rng } from "./rng";

const START = [
  "Glim", "Moss", "Brin", "Thal", "Quil", "Vey", "Orr", "Pell", "Sko", "Fen",
  "Lum", "Dras", "Kel", "Nib", "Ura", "Wisp", "Cor", "Zel", "Hob", "Tav",
];
const MIDDLE = ["", "", "a", "e", "i", "o", "ar", "en", "il", "um"];
const GRAZER_END = ["fin", "drift", "bloom", "puff", "mote", "leaf", "skip", "nib", "flit", "pod"];
const HUNTER_END = ["fang", "maw", "claw", "stalk", "shrike", "rend", "spine", "hook", "jaw", "bite"];

/** Procedural species names, flavoured by diet: "Mossafin" grazes, "Drasclaw" hunts. */
export function speciesName(rng: Rng, carnivore: boolean): string {
  const end = carnivore ? HUNTER_END : GRAZER_END;
  return rng.pick(START) + rng.pick(MIDDLE) + rng.pick(end);
}
