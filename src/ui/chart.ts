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
