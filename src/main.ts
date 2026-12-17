import { GENES, GENE_NAMES, isCarnivore } from "./sim/genome";
import { World, maxEnergy, type Creature, type Mating, type Species } from "./sim/world";
import { Camera, MAX_ZOOM } from "./ui/camera";
import { CHART_LEGEND, drawPopulationChart, drawTraitChart } from "./ui/chart";
import { Renderer, type Brush } from "./ui/renderer";
import { drawTree, layoutTree, rowAt, type TreeRow } from "./ui/tree";
import { hashForSeed, randomSeed, seedFromHash } from "./ui/seed";
import { TimelapseRecorder } from "./export/timelapse";
import { ChallengeTracker } from "./sim/challenges";
import { HallOfFame, RECORD_LABELS } from "./sim/hall-of-fame";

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
let challenges = new ChallengeTracker();
let fame = new HallOfFame();
let camera: Camera;
let running = true;
let speed = 3;
let selectedId: number | null = null;
let frame = 0;

type Tool = "inspect" | "meadow" | "grazers" | "hunters" | "meteor" | "plague" | "drought";
const TOOL_RADIUS: Record<Tool, number> = { inspect: 0, meadow: 40, grazers: 24, hunters: 24, meteor: 60, plague: 30, drought: 0 };
const TOOL_COLOR: Record<Tool, string> = {
  inspect: "transparent",
  meadow: "rgba(139,224,122,0.8)",
  grazers: "rgba(94,200,229,0.8)",
  hunters: "rgba(255,107,107,0.8)",
  meteor: "rgba(255,170,60,0.9)",
  plague: "rgba(190,120,255,0.9)",
  drought: "rgba(220,170,80,0.9)",
};
let tool: Tool = "inspect";
let hover: { x: number; y: number } | null = null;
let painting = false;
let lastPaint: { x: number; y: number } | null = null;

function start(seed: string): void {
  cancelRecording();
  world = new World(seed);
  challenges = new ChallengeTracker();
  fame = new HallOfFame();
  camera = new Camera(world.config.width, world.config.height);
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
    hover && tool !== "inspect" && tool !== "drought" ? { ...hover, radius: TOOL_RADIUS[tool], color: TOOL_COLOR[tool] } : undefined;
  if (camera.following !== null) {
    const target = world.findCreature(camera.following);
    // A followed creature that dies leaves the camera where it fell, still zoomed in.
    if (target) camera.track(target.x, target.y);
    else camera.following = null;
  }
  renderer.draw(world, camera, selected(), brush);
  if (recorder) {
    recorder.maybeCapture(
      canvas,
      world.tick,
      `${world.seed} · tick ${world.tick}`,
      world.config.width / world.config.height,
    );
    gifButton.textContent = `Recording ${recorder.captured}/${recorder.opts.frames}`;
    if (recorder.done) finishRecording();
  }
  updateZoomButtons();
  if (frame++ % 12 === 0) updatePanel();
  requestAnimationFrame(loop);
}

// ------------------------------------------------------------------ panel

function speciesSwatch(sp: Species): HTMLElement {
  return el("span", { class: "swatch", style: `background:hsl(${sp.founder.hue.toFixed(0)},75%,${sp.carnivore ? 52 : 62}%)` });
}

function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

let hintTimer = 0;
/** Briefly show a message in the hint line under the map. */
function showHint(text: string): void {
  const hint = $("hint");
  hint.textContent = text;
  hint.hidden = false;
  hint.classList.add("celebrate");
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => {
    hint.hidden = true;
    hint.classList.remove("celebrate");
  }, 5000);
}

function updatePanel(): void {
  const living = world.livingSpecies();
  const hunters = world.creatures.filter((c) => isCarnivore(c.genome)).length;
  const stats: [string, string][] = [
    ["Time", world.tick.toLocaleString()],
    ["Season", `${capitalise(world.season())}, year ${Math.floor(world.tick / world.config.yearLength) + 1}${world.inDrought() ? " (drought)" : ""}`],
    ["Generation", world.maxGeneration.toLocaleString()],
    ["Grazers", (world.creatures.length - hunters).toLocaleString()],
    ["Hunters", hunters.toLocaleString()],
    ["Species alive", living.length.toLocaleString()],
    ["Species ever", world.species.size.toLocaleString()],
  ];
  $("stats").replaceChildren(...stats.map(([k, v]) => el("div", {}, el("dt", {}, k), el("dd", {}, v))));

  for (const done of challenges.update(world)) showHint(`Challenge complete: ${done.title}!`);

  fame.update(world);
  $("fame").replaceChildren(
    ...fame.list().map((rec) => {
      const label = RECORD_LABELS[rec.kind];
      const alive = world.findCreature(rec.creatureId) !== undefined;
      const row = el(
        "li",
        {},
        el("span", { class: "what" }, label.title),
        ((sp) => (sp ? speciesSwatch(sp) : el("span", { class: "swatch" })))(world.species.get(rec.speciesId)),
        el(
          "span",
          { class: "who", title: `${rec.speciesName} #${rec.creatureId}${alive ? ", alive" : ", died"}` },
          `${alive ? "" : "† "}${rec.speciesName}`,
        ),
        el("span", { class: "value" }, `${rec.value.toLocaleString()} ${label.unit}`),
      );
      if (alive) {
        const follow = el("button", { class: "link", title: "Follow this creature" }, "Follow");
        follow.addEventListener("click", () => {
          selectedId = rec.creatureId;
          camera.follow(rec.creatureId);
          updatePanel();
        });
        row.append(follow);
      }
      return row;
    }),
  );
  $("challenges").replaceChildren(
    ...challenges.status().map(({ challenge: ch, best, progress, doneAt }) => {
      const failed = ch.id === "unaided" && challenges.state.rescued && doneAt === null;
      const fmt = ch.format ?? ((v: number) => Math.round(v).toLocaleString());
      const value =
        doneAt !== null ? `tick ${doneAt.toLocaleString()}` : failed ? "a rescue came" : `${fmt(best)} / ${fmt(ch.target)}`;
      return el(
        "li",
        { class: doneAt !== null ? "done" : failed ? "failed" : "" },
        el("strong", {}, ch.title),
        el("span", { class: "value" }, value),
        el("span", { class: "detail" }, ch.detail),
        el("span", { class: "meter" }, el("span", { style: `width:${Math.round(progress * 100)}%` })),
      );
    }),
  );

  drawPopulationChart($<HTMLCanvasElement>("chart"), world.samples);
  drawTraitChart($<HTMLCanvasElement>("traits"), world.samples, GENES);
  const last = world.samples[world.samples.length - 1];
  const describe = (label: string, m: { size: number; speed: number; sense: number } | null | undefined) =>
    m ? `${label}: size ${m.size.toFixed(2)}, speed ${m.speed.toFixed(2)}, sight ${m.sense.toFixed(0)}` : `${label}: none`;
  $("traits-now").textContent = `${describe("Grazers", last?.grazers)} · ${describe("Hunters", last?.hunters)}`;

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
  const p = renderer.toWorld(camera, ev.clientX - rect.left, ev.clientY - rect.top);
  const { width, height } = world.config;
  // Zoomed in, the view wraps around the world's edges, so every point maps back into it.
  if (camera.zoom > 1) return { x: ((p.x % width) + width) % width, y: ((p.y % height) + height) % height };
  const inside = p.x >= 0 && p.y >= 0 && p.x < width && p.y < height;
  return inside ? p : null;
}

/** Apply the current tool at a world point. Meadow paints; the others act once per click. */
function act(p: { x: number; y: number }): void {
  switch (tool) {
    case "inspect": {
      // A smaller pick radius when zoomed in, so you can pick one creature out of a crowd.
      const hit = world.creatureAt(p.x, p.y, 14 / Math.sqrt(camera.zoom));
      selectedId = hit ? hit.id : null;
      if (hit) camera.follow(hit.id);
      else camera.following = null;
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
    case "plague": {
      const hit = world.plague(p.x, p.y, TOOL_RADIUS.plague);
      if (!hit) {
        showHint("Click on or near a creature: the plague strikes its whole species.");
        updatePanel();
        return;
      }
      break;
    }
    case "drought":
      world.drought();
      break;
  }
  $("hint").hidden = true;
  updatePanel();
}

/** A press with the inspect tool: a click selects, a drag pans the zoomed-in view. */
let press: { x: number; y: number; dragging: boolean } | null = null;
const DRAG_PX = 5;

canvas.addEventListener("pointerdown", (ev) => {
  canvas.setPointerCapture(ev.pointerId);
  if (tool === "inspect") {
    press = { x: ev.clientX, y: ev.clientY, dragging: false };
    return;
  }
  const p = worldPoint(ev);
  if (!p) return;
  painting = tool === "meadow";
  lastPaint = p;
  act(p);
});

canvas.addEventListener("pointermove", (ev) => {
  hover = worldPoint(ev);
  if (press) {
    const dx = ev.clientX - press.x;
    const dy = ev.clientY - press.y;
    if (!press.dragging && Math.hypot(dx, dy) > DRAG_PX && camera.zoom > 1) press.dragging = true;
    if (press.dragging) {
      const dpr = renderer.pixelRatio();
      camera.pan(dx * dpr, dy * dpr, canvas.width, canvas.height);
      press.x = ev.clientX;
      press.y = ev.clientY;
    }
    return;
  }
  if (!painting || !hover || !lastPaint) return;
  // Space out dabs so a drag paints a smooth stroke without redoing the same cells every event.
  if (Math.hypot(hover.x - lastPaint.x, hover.y - lastPaint.y) < TOOL_RADIUS.meadow * 0.5) return;
  lastPaint = hover;
  act(hover);
});

const stopPainting = () => {
  painting = false;
  lastPaint = null;
  press = null;
};
canvas.addEventListener("pointerup", (ev) => {
  if (press && !press.dragging) {
    const p = worldPoint(ev);
    if (p) act(p);
  }
  stopPainting();
});
canvas.addEventListener("pointercancel", stopPainting);

// ------------------------------------------------------------------ camera

/** Zoom around a CSS point on the canvas (its centre by default). */
function zoomBy(factor: number, cssX?: number, cssY?: number): void {
  const dpr = renderer.pixelRatio();
  const sx = cssX === undefined ? canvas.width / 2 : cssX * dpr;
  const sy = cssY === undefined ? canvas.height / 2 : cssY * dpr;
  camera.zoomAt(factor, sx, sy, canvas.width, canvas.height);
}

canvas.addEventListener(
  "wheel",
  (ev) => {
    ev.preventDefault();
    const rect = canvas.getBoundingClientRect();
    // Trackpads send many small deltas and mouse wheels a few big ones; an exponential keeps both smooth.
    zoomBy(Math.exp(-ev.deltaY * 0.0015), ev.clientX - rect.left, ev.clientY - rect.top);
  },
  { passive: false },
);

$("zoom-in").addEventListener("click", () => zoomBy(1.5));
$("zoom-out").addEventListener("click", () => zoomBy(1 / 1.5));
$("zoom-fit").addEventListener("click", () => camera.reset());

function updateZoomButtons(): void {
  $<HTMLButtonElement>("zoom-fit").disabled = camera.zoom <= 1;
  $<HTMLButtonElement>("zoom-out").disabled = camera.zoom <= 1;
  $<HTMLButtonElement>("zoom-in").disabled = camera.zoom >= MAX_ZOOM;
}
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
const seasonsInput = $<HTMLInputElement>("dial-seasons");
const mutationInput = $<HTMLInputElement>("dial-mutation");
const matingInput = $<HTMLSelectElement>("dial-mating");

/** Push the dial values into the current world (also used when a new world starts). */
function applyDials(): void {
  const growthDial = Number(growthInput.value);
  world.food.growth = world.config.plantGrowth * growthDial;
  world.mutationBoost = Number(mutationInput.value);
  world.seasonStrength = Number(seasonsInput.value);
  world.mating = matingInput.value as Mating;
  $("dial-seasons-value").textContent = world.seasonStrength === 0 ? "off" : `±${Math.round(world.seasonStrength * 100)}%`;
  $("dial-growth-value").textContent = `${growthDial}×`;
  $("dial-mutation-value").textContent = `${world.mutationBoost}×`;
}

growthInput.addEventListener("input", applyDials);
seasonsInput.addEventListener("input", applyDials);
mutationInput.addEventListener("input", applyDials);
matingInput.addEventListener("change", applyDials);

$("deselect").addEventListener("click", () => {
  selectedId = null;
  camera.following = null;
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

// ------------------------------------------------------------------ timelapse GIF

const gifButton = $<HTMLButtonElement>("gif");
let recorder: TimelapseRecorder | null = null;

function cancelRecording(): void {
  recorder = null;
  gifButton.textContent = "Record GIF";
  gifButton.classList.remove("active");
}

function finishRecording(): void {
  const rec = recorder;
  recorder = null;
  gifButton.classList.remove("active");
  if (!rec || rec.captured < 2) {
    gifButton.textContent = "Record GIF";
    return;
  }
  gifButton.textContent = "Saving…";
  gifButton.disabled = true;
  // Let the label paint before the encode blocks the thread for a moment.
  setTimeout(() => {
    try {
      const url = URL.createObjectURL(rec.encode());
      const a = document.createElement("a");
      a.href = url;
      a.download = `tidepool-${world.seed}.gif`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      gifButton.textContent = "GIF saved";
    } catch {
      gifButton.textContent = "Couldn't save";
    }
    gifButton.disabled = false;
    setTimeout(() => {
      if (!recorder) gifButton.textContent = "Record GIF";
    }, 2000);
  }, 30);
}

gifButton.addEventListener("click", () => {
  if (recorder) {
    finishRecording(); // stop early and keep what was recorded
    return;
  }
  recorder = new TimelapseRecorder();
  gifButton.classList.add("active");
  gifButton.textContent = `Recording 0/${recorder.opts.frames}`;
  if (!running) setRunning(true);
});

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
  const tools: Tool[] = ["inspect", "meadow", "grazers", "hunters", "meteor", "plague", "drought"];
  if (ev.key === "+" || ev.key === "=") zoomBy(1.5);
  if (ev.key === "-") zoomBy(1 / 1.5);
  if (ev.key === "0") camera.reset();
  if (ev.key === "f" && selectedId !== null) camera.follow(selectedId);
  const n = Number(ev.key);
  if (n >= 1 && n <= tools.length) setTool(tools[n - 1]!);
});

$("legend").replaceChildren(
  ...CHART_LEGEND.map(({ color, label }) => el("li", {}, el("span", { class: "swatch", style: `background:${color}` }), label)),
);

start(seedFromHash(location.hash) ?? randomSeed());
requestAnimationFrame(loop);
