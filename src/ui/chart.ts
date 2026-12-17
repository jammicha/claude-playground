import type { StatSample } from "../sim/world";

interface Series {
  key: keyof StatSample;
  color: string;
  label: string;
}

const SERIES: Series[] = [
  { key: "plants", color: "#8be07a", label: "Plant cover" },
  { key: "herbivores", color: "#5ec8e5", label: "Grazers" },
  { key: "carnivores", color: "#ff6b6b", label: "Hunters" },
];

/** Population over the whole run. Each series gets its own scale so hunters stay visible next to grazers. */
export function drawPopulationChart(canvas: HTMLCanvasElement, samples: StatSample[]): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = rect.width;
  const h = rect.height;
  ctx.clearRect(0, 0, w, h);
  if (samples.length < 2) return;

  const pad = 4;
  for (const s of SERIES) {
    let max = 1;
    for (const p of samples) max = Math.max(max, p[s.key] as number);
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    samples.forEach((p, i) => {
      const x = pad + (i / (samples.length - 1)) * (w - pad * 2);
      const y = h - pad - ((p[s.key] as number) / max) * (h - pad * 2);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }
}

export const CHART_LEGEND = SERIES.map(({ color, label }) => ({ color, label }));

export const TRAITS = [
  { key: "size", gene: "size", label: "Size" },
  { key: "speed", gene: "speed", label: "Speed" },
  { key: "sense", gene: "sense", label: "Sight" },
] as const;

const GROUPS = [
  { key: "grazers", color: "#5ec8e5" },
  { key: "hunters", color: "#ff6b6b" },
] as const;

/**
 * How grazers' and hunters' average size, speed and sight drift over the run:
 * one strip per trait, each scaled to the gene's full range so drift reads as
 * real evolution, not noise blown up to fill the box. Gaps show where a
 * group had died out.
 */
export function drawTraitChart(canvas: HTMLCanvasElement, samples: StatSample[], bounds: Record<string, { min: number; max: number }>): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = rect.width;
  const h = rect.height;
  ctx.clearRect(0, 0, w, h);

  const labelW = 42;
  const pad = 3;
  const strip = h / TRAITS.length;
  ctx.font = "11px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  TRAITS.forEach((t, row) => {
    const top = row * strip;
    ctx.fillStyle = "#7d8fa5";
    ctx.fillText(t.label, 4, top + strip / 2);
    if (row > 0) {
      ctx.fillStyle = "#1b2a3d";
      ctx.fillRect(labelW, top, w - labelW, 1);
    }
    if (samples.length < 2) return;
    const { min, max } = bounds[t.gene]!;
    for (const g of GROUPS) {
      ctx.strokeStyle = g.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let pen = false;
      samples.forEach((p, i) => {
        const m = p[g.key];
        if (!m) {
          pen = false;
          return;
        }
        const x = labelW + pad + (i / (samples.length - 1)) * (w - labelW - pad * 2);
        const y = top + strip - pad - ((m[t.key] - min) / (max - min)) * (strip - pad * 2);
        if (pen) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        pen = true;
      });
      ctx.stroke();
    }
  });
}
