/** Map geometry: the plot area, coordinate conversion, and the paths of contour lines. */
import { RANGE } from '../model.js';

export const PAD = { top: 14, right: 18, bottom: 62, left: 52 };
/** On a phone every pixel of margin is taken from the data. */
export const PAD_COMPACT = { top: 10, right: 14, bottom: 56, left: 46 };
/** The pinned map has room for a few ticks and nothing else. */
export const PAD_MINI = { top: 8, right: 14, bottom: 18, left: 34 };
export const isCompact = (w) => w < 520;
export const [G0, G1] = RANGE.grind;
export const [T0, T1] = RANGE.temp;

export const clampGrind = (g) => Math.min(G1, Math.max(G0, g));
export const clampTemp = (t) => (t >= T1 ? T1 : t <= T0 ? T0 : t);       // Infinity → T1
export const fmt = (v) => (Number.isFinite(v) ? v.toFixed(1) : '0');

/** Pixel ↔ data conversion for a map of the given size. */
export function layout(w, h, mini = false) {
  const compact = mini || isCompact(w);
  const pad = mini ? PAD_MINI : compact ? PAD_COMPACT : PAD;
  const plotW = Math.max(10, w - pad.left - pad.right);
  const plotH = Math.max(10, h - pad.top - pad.bottom);
  return {
    w, h, plotW, plotH, compact, mini,
    id: (name) => (mini ? `${name}-mini` : name),     // SVG ids are global: the two maps must not share them
    x: (g) => pad.left + ((g - G0) / (G1 - G0)) * plotW,
    y: (t) => pad.top + ((T1 - t) / (T1 - T0)) * plotH,
    g: (px) => G0 + ((px - pad.left) / plotW) * (G1 - G0),
    t: (py) => T1 - ((py - pad.top) / plotH) * (T1 - T0),
  };
}

/** Temperature at which grind `g` (other settings from `recipe`) gives extraction `ey`. */
export const tempAt = (model, recipe, g, ey) => model.solve.temp({ ...recipe, grind: g }, ey);

const grindSamples = (step = 4) => {
  const out = [];
  for (let g = G0; g <= G1 + 1e-9; g += step) out.push(g);
  return out;
};

/** SVG path of one contour line. Parts outside the axes are broken off (the clip path hides the rest). */
export function contourPath(L, model, recipe, ey) {
  let d = '';
  let pen = false;
  for (const g of grindSamples()) {
    const t = tempAt(model, recipe, g, ey);
    if (Number.isFinite(t) && t > T0 - 4 && t < T1 + 4) {
      d += `${pen ? 'L' : 'M'}${fmt(L.x(g))},${fmt(L.y(t))}`;
      pen = true;
    } else pen = false;
  }
  return d;
}

/** Points of a contour, clamped to the axes: edge of a zone polygon. */
export const boundary = (L, model, recipe, ey) =>
  grindSamples().map((g) => [L.x(g), L.y(clampTemp(tempAt(model, recipe, g, ey)))]);

export const polygon = (pts) => 'M' + pts.map(([x, y]) => `${fmt(x)},${fmt(y)}`).join('L') + 'Z';

/** A text label with a halo, centred on (x, y). */
export const tag = (text, x, y, cls = '') =>
  `<text class="map-tag ${cls}" x="${fmt(x)}" y="${fmt(y)}" text-anchor="middle">${text}</text>`;
