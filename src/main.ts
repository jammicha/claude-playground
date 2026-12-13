import { GENES, GENE_NAMES, isCarnivore } from "./sim/genome";
import { World, maxEnergy, type Creature, type Species } from "./sim/world";
import { CHART_LEGEND, drawPopulationChart } from "./ui/chart";
import { Renderer } from "./ui/renderer";
import { hashForSeed, randomSeed, seedFromHash } from "./ui/seed";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Build an element with text children only, so nothing from the URL is ever parsed as HTML. */
function el(tag: string, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElement {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children);
  return node;
}

const canvas = $<HTMLCanvasElement>("world");
const renderer = new Renderer(canvas);
const seedInput = $<HTMLInputElement>("seed");
const playButton = $<HTMLButtonElement>("play");

let world: World;
let running = true;
let speed = 3;
let selectedId: number | null = null;
let frame = 0;

function start(seed: string): void {
  world = new World(seed);
  selectedId = null;
  seedInput.value = seed;
  if (location.hash !== hashForSeed(seed)) history.replaceState(null, "", hashForSeed(seed));
  document.title = `Tidepool · ${seed}`;
  updatePanel();
}

function selected(): Creature | undefined {
  return selectedId === null ? undefined : world.findCreature(selectedId);
}

// ------------------------------------------------------------------ loop

function loop(): void {
  renderer.resize();
  if (running) {
    // Spend at most ~12 ms per frame simulating, so high speeds degrade gracefully on slow machines.
    const budgetEnd = performance.now() + 12;
    for (let i = 0; i < speed && performance.now() < budgetEnd; i++) world.step();
  }
  renderer.draw(world, selected());
  if (frame++ % 12 === 0) updatePanel();
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------ panel

function speciesSwatch(sp: Species): HTMLElement {
  return el("span", { class: "swatch", style: `background:hsl(${sp.founder.hue.toFixed(0)},75%,${sp.carnivore ? 52 : 62}%)` });
}

function updatePanel(): void {
  const living = world.livingSpecies();
  const hunters = world.creatures.filter((c) => isCarnivore(c.genome)).length;
  const stats: [string, string][] = [
    ["Time", world.tick.toLocaleString()],
    ["Generation", world.maxGeneration.toLocaleString()],
    ["Grazers", (world.creatures.length - hunters).toLocaleString()],
    ["Hunters", hunters.toLocaleString()],
    ["Species alive", living.length.toLocaleString()],
    ["Species ever", world.species.size.toLocaleString()],
  ];
  $("stats").replaceChildren(...stats.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v))));

  drawPopulationChart($<HTMLCanvasElement>("chart"), world.samples);

  $("species").replaceChildren(
    ...living.slice(0, 8).map((sp) =>
      el(
        "li",
        {},
        speciesSwatch(sp),
        el("span", { class: "name" }, sp.name),
        el("span", { class: `tag${sp.carnivore ? " hunter" : ""}` }, sp.carnivore ? "hunter" : "grazer"),
        el("span", { class: "count" }, String(sp.population)),
      ),
    ),
  );

  $("events").replaceChildren(
    ...world.events
      .slice(-8)
      .reverse()
      .map((e) => el("li", {}, el("span", { class: "when" }, `t${e.tick}`), el("strong", {}, e.text))),
  );

  updateInspector();
}

function updateInspector(): void {
  const section = $("inspector");
  const c = selected();
  if (!c) {
    if (selectedId !== null && !section.hidden) {
      $("inspector-body").replaceChildren(el("p", { class: "creature-facts" }, "This creature has died."));
      return;
    }
    section.hidden = true;
    return;
  }
  section.hidden = false;
  const sp = world.species.get(c.speciesId)!;
  const energy = Math.round((100 * c.energy) / maxEnergy(c.genome));
  const genes = GENE_NAMES.filter((n) => n !== "hue").flatMap((name) => {
    const spec = GENES[name];
    const v = c.genome[name];
    const pct = ((v - spec.min) / (spec.max - spec.min)) * 100;
    return [
      el("span", {}, spec.label),
      el("div", { class: "meter" }, el("span", { style: `width:${pct.toFixed(0)}%` })),
      el("span", { class: "value" }, v.toFixed(v >= 10 ? 0 : 2)),
    ];
  });
  $("inspector-body").replaceChildren(
    el("div", { class: "creature-head" }, speciesSwatch(sp), el("strong", {}, `${sp.name} #${c.id}`)),
    el(
      "p",
      { class: "creature-facts" },
      `Generation ${c.generation} · age ${c.age} · energy ${energy}% · ${c.mood} · ${c.children} young · ${c.kills} kills`,
    ),
    el("div", { class: "genes" }, ...genes),
  );
}

// ------------------------------------------------------------------ input

canvas.addEventListener("click", (ev) => {
  const rect = canvas.getBoundingClientRect();
  const p = renderer.toWorld(ev.clientX - rect.left, ev.clientY - rect.top);
  const hit = world.creatureAt(p.x, p.y, 14);
  selectedId = hit ? hit.id : null;
  $("hint").hidden = true;
  updatePanel();
});

$("deselect").addEventListener("click", () => {
  selectedId = null;
  updatePanel();
});

function setRunning(on: boolean): void {
  running = on;
  playButton.textContent = on ? "Pause" : "Play";
}

playButton.addEventListener("click", () => setRunning(!running));

document.querySelectorAll<HTMLButtonElement>("[data-speed]").forEach((btn) => {
  btn.addEventListener("click", () => {
    speed = Number(btn.dataset.speed);
    document.querySelectorAll("[data-speed]").forEach((b) => b.classList.toggle("active", b === btn));
    setRunning(true);
  });
});

$("seed-form").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const seed = seedInput.value.trim();
  if (seed) start(seed.slice(0, 64));
});

$("new-world").addEventListener("click", () => start(randomSeed()));

$("share").addEventListener("click", async () => {
  const btn = $<HTMLButtonElement>("share");
  try {
    await navigator.clipboard.writeText(location.href);
    btn.textContent = "Link copied";
  } catch {
    btn.textContent = "Copy the address bar";
  }
  setTimeout(() => (btn.textContent = "Share"), 1800);
});

window.addEventListener("hashchange", () => {
  const seed = seedFromHash(location.hash);
  if (seed && seed !== world.seed) start(seed);
});

window.addEventListener("keydown", (ev) => {
  if (ev.code === "Space" && !(ev.target instanceof HTMLInputElement)) {
    ev.preventDefault();
    setRunning(!running);
  }
});

$("legend").replaceChildren(
  ...CHART_LEGEND.map(({ color, label }) => el("li", {}, el("span", { class: "swatch", style: `background:${color}` }), label)),
);

start(seedFromHash(location.hash) ?? randomSeed());
requestAnimationFrame(loop);
