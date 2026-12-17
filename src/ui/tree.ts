import type { Species } from "../sim/world";

/** One species drawn as a horizontal line from its birth to its extinction (or now). */
export interface TreeRow {
  id: number;
  name: string;
  row: number;
  /** Row of the nearest shown ancestor, or null for a founder. */
  parentRow: number | null;
  born: number;
  end: number;
  alive: boolean;
  hue: number;
  carnivore: boolean;
  peak: number;
}

/** More rows than this get unreadable in the side panel. */
export const MAX_TREE_ROWS = 32;

/**
 * Lay out the family tree of species. Only species that got established are
 * shown, since tiny offshoots blink in and out constantly. When there are too
 * many, living species and their ancestors are kept first, then the biggest
 * extinct ones. Children sit below their parent, oldest first, so every
 * branch is a contiguous block.
 */
export function layoutTree(species: Iterable<Species>, now: number, maxRows = MAX_TREE_ROWS): TreeRow[] {
  const all = new Map<number, Species>();
  for (const sp of species) all.set(sp.id, sp);
  const established = [...all.values()].filter((sp) => sp.established);

  // Nearest established ancestor, skipping offshoots that never took hold.
  const shownParent = (sp: Species, shown: Set<number>): number | null => {
    let p = sp.parentId;
    while (p !== null) {
      if (shown.has(p)) return p;
      p = all.get(p)?.parentId ?? null;
    }
    return null;
  };

  const keep = new Set<number>();
  const addWithAncestors = (sp: Species) => {
    let cur: Species | undefined = sp;
    while (cur && keep.size < maxRows) {
      if (cur.established) keep.add(cur.id);
      cur = cur.parentId !== null ? all.get(cur.parentId) : undefined;
    }
  };
  const living = established.filter((sp) => sp.population > 0).sort((a, b) => b.population - a.population);
  for (const sp of living) addWithAncestors(sp);
  const extinct = established.filter((sp) => !keep.has(sp.id)).sort((a, b) => b.peak - a.peak);
  for (const sp of extinct) {
    if (keep.size >= maxRows) break;
    keep.add(sp.id);
  }

  const children = new Map<number | null, Species[]>();
  for (const id of keep) {
    const sp = all.get(id)!;
    const p = shownParent(sp, keep);
    const list = children.get(p) ?? [];
    list.push(sp);
    children.set(p, list);
  }
  for (const list of children.values()) list.sort((a, b) => a.bornTick - b.bornTick || a.id - b.id);

  const rows: TreeRow[] = [];
  const visit = (sp: Species, parentRow: number | null) => {
    const row = rows.length;
    rows.push({
      id: sp.id,
      name: sp.name,
      row,
      parentRow,
      born: sp.bornTick,
      end: sp.extinctTick ?? now,
      alive: sp.population > 0,
      hue: sp.founder.hue,
      carnivore: sp.carnivore,
      peak: sp.peak,
    });
    for (const child of children.get(sp.id) ?? []) visit(child, row);
  };
  for (const root of children.get(null) ?? []) visit(root, null);
  return rows;
}

/** Draw the tree: time runs left to right, each species is a line coloured like its creatures. */
export function drawTree(canvas: HTMLCanvasElement, rows: TreeRow[], now: number, highlight: number | null = null): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rowH = 9;
  const pad = 4;
  const width = canvas.getBoundingClientRect().width;
  const height = Math.max(40, rows.length * rowH + pad * 2);
  canvas.style.height = `${height}px`;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (rows.length === 0 || now <= 0) return;

  const x = (t: number) => pad + (t / now) * (width - pad * 2);
  const y = (row: number) => pad + row * rowH + rowH / 2;
  const colour = (r: TreeRow, alpha: number) => `hsla(${r.hue.toFixed(0)}, 75%, ${r.carnivore ? 58 : 62}%, ${alpha})`;

  for (const r of rows) {
    if (r.parentRow === null) continue;
    ctx.strokeStyle = colour(r, 0.45);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x(r.born) + 0.5, y(r.parentRow));
    ctx.lineTo(x(r.born) + 0.5, y(r.row));
    ctx.stroke();
  }
  for (const r of rows) {
    const strong = r.alive || r.id === highlight;
    ctx.strokeStyle = colour(r, strong ? 1 : 0.4);
    ctx.lineWidth = r.id === highlight ? 4 : r.alive ? 3 : 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x(r.born), y(r.row));
    ctx.lineTo(Math.max(x(r.born) + 1, x(r.end)), y(r.row));
    ctx.stroke();
    if (!r.alive) {
      // A small bar marks an extinction.
      ctx.fillStyle = colour(r, 0.6);
      ctx.fillRect(x(r.end) - 0.5, y(r.row) - 3, 1.5, 6);
    }
  }
}

/** The row under a point on the canvas, for hover labels. */
export function rowAt(rows: TreeRow[], offsetY: number): TreeRow | undefined {
  return rows[Math.floor((offsetY - 4) / 9)];
}
