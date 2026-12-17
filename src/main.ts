import { GENES, GENE_NAMES, isCarnivore } from "./sim/genome";
import { World, maxEnergy, type Creature, type Species } from "./sim/world";
import { CHART_LEGEND, drawPopulationChart } from "./ui/chart";
import { Renderer, type Brush } from "./ui/renderer";
import { drawTree, layoutTree, rowAt, type TreeRow } from "./ui/tree";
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

type Tool = "inspect" | "meadow" | "grazers" | "hunters" | "meteor";
const TOOL_RADIUS: Record<Tool, number> = { inspect: 0, meadow: 40, grazers: 24, hunters: 24, meteor: 60 };
const TOOL_COLOR: Record<Tool, string> = {
  inspect: "transparent",
  meadow: "rgba(139,224,122,0.8)",
  grazers: "rgba(94,200,229,0.8)",
  hunters: "rgba(255,107,107,0.8)",
  meteor: "rgba(255,170,60,0.9)",
};
let tool: Tool = "inspect";
let hover: { x: number; y: number } | null = null;
let painting = false;
let lastPaint: { x: number; y: number } | null = null;

function start(seed: string): void {
  world = new World(seed);
  applyDials();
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
  const brush: Brush | undefined =
    hover && tool !== "inspect" ? { ...hover, radius: TOOL_RADIUS[tool], color: TOOL_COLOR[tool] } : undefined;
  renderer.draw(world, selected(), brush);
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

  updateTree();

  $("events").replaceChildren(
    ...world.events
      .slice(-8)
      .reverse()
      .map((e) => el("li", {}, el("span", { class: "when" }, `t${e.tick}`), el("strong", {}, e.text))),
  );

  updateInspector();
}

// ------------------------------------------------------------------ family tree

const treeCanvas = $<HTMLCanvasElement>("tree");
const treeLabel = $("tree-label");
let treeRows: TreeRow[] = [];
let treeHover: TreeRow | undefined;

function describeRow(r: TreeRow): string {
  const kind = r.carnivore ? "hunter" : "grazer";
  const span = r.alive ? `since t${r.born}` : `t${r.born} to t${r.end}`;
  return `${r.name}, ${kind}, ${span}, peak ${r.peak}${r.alive ? "" : " (extinct)"}`;
}

function updateTree(): void {
  treeRows = layoutTree(world.species.values(), world.tick);
  const highlight = treeHover?.id ?? (selected() ? selected()!.speciesId : null);
  drawTree(treeCanvas, treeRows, world.tick, highlight);
  if (treeHover) {
    const fresh = treeRows.find((r) => r.id === treeHover!.id);
    if (fresh) treeLabel.textContent = describeRow(fresh);
  }
}

treeCanvas.addEventListener("pointermove", (ev) => {
  treeHover = rowAt(treeRows, ev.offsetY);
  treeLabel.textContent = treeHover ? describeRow(treeHover) : "Point at a branch to see which species it is.";
  drawTree(treeCanvas, treeRows, world.tick, treeHover?.id ?? null);
});
treeCanvas.addEventListener("pointerleave", () => {
  treeHover = undefined;
  treeLabel.textContent = "Point at a branch to see which species it is.";
});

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

function worldPoint(ev: PointerEvent): { x: number; y: number } | null {
  const rect = canvas.getBoundingClientRect();
  const p = renderer.toWorld(ev.clientX - rect.left, ev.clientY - rect.top);
  const inside = p.x >= 0 && p.y >= 0 && p.x < world.config.width && p.y < world.config.height;
  return inside ? p : null;
}

/** Apply the current tool at a world point. Meadow paints; the others act once per click. */
function act(p: { x: number; y: number }): void {
  switch (tool) {
    case "inspect": {
      const hit = world.creatureAt(p.x, p.y, 14);
      selectedId = hit ? hit.id : null;
      break;
    }
    case "meadow":
      world.plantMeadow(p.x, p.y, TOOL_RADIUS.meadow);
      break;
    case "grazers":
      world.release("herbivore", p.x, p.y, 8);
      break;
    case "hunters":
      world.release("carnivore", p.x, p.y, 5);
      break;
    case "meteor":
      world.meteor(p.x, p.y, TOOL_RADIUS.meteor);
      renderer.flash(p.x, p.y, TOOL_RADIUS.meteor);
      break;
  }
  $("hint").hidden = true;
  updatePanel();
}

canvas.addEventListener("pointerdown", (ev) => {
  const p = worldPoint(ev);
  if (!p) return;
  canvas.setPointerCapture(ev.pointerId);
  painting = tool === "meadow";
  lastPaint = p;
  act(p);
});

canvas.addEventListener("pointermove", (ev) => {
  hover = worldPoint(ev);
  if (!painting || !hover || !lastPaint) return;
  // Space out dabs so a drag paints a smooth stroke without redoing the same cells every event.
  if (Math.hypot(hover.x - lastPaint.x, hover.y - lastPaint.y) < TOOL_RADIUS.meadow * 0.5) return;
  lastPaint = hover;
  act(hover);
});

const stopPainting = () => {
  painting = false;
  lastPaint = null;
};
canvas.addEventListener("pointerup", stopPainting);
canvas.addEventListener("pointercancel", stopPainting);
canvas.addEventListener("pointerleave", () => {
  hover = null;
});

function setTool(next: Tool): void {
  tool = next;
  document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((b) => b.classList.toggle("active", b.dataset.tool === next));
  canvas.style.cursor = next === "inspect" ? "crosshair" : "none";
}

document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((btn) => {
  btn.addEventListener("click", () => setTool(btn.dataset.tool as Tool));
});

// ------------------------------------------------------------------ dials

const growthInput = $<HTMLInputElement>("dial-growth");
const mutationInput = $<HTMLInputElement>("dial-mutation");

/** Push the dial values into the current world (also used when a new world starts). */
function applyDials(): void {
  const growthDial = Number(growthInput.value);
  world.food.growth = world.config.plantGrowth * growthDial;
  world.mutationBoost = Number(mutationInput.value);
  $("dial-growth-value").textContent = `${growthDial}×`;
  $("dial-mutation-value").textContent = `${world.mutationBoost}×`;
}

growthInput.addEventListener("input", applyDials);
mutationInput.addEventListener("input", applyDials);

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
  if (ev.target instanceof HTMLInputElement && ev.target.type !== "range") return;
  if (ev.code === "Space") {
    ev.preventDefault();
    setRunning(!running);
  }
  const tools: Tool[] = ["inspect", "meadow", "grazers", "hunters", "meteor"];
  const n = Number(ev.key);
  if (n >= 1 && n <= tools.length) setTool(tools[n - 1]!);
});

$("legend").replaceChildren(
  ...CHART_LEGEND.map(({ color, label }) => el("li", {}, el("span", { class: "swatch", style: `background:${color}` }), label)),
);

start(seedFromHash(location.hash) ?? randomSeed());
requestAnimationFrame(loop);
