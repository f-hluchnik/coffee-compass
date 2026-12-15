/**
 * The dynamic layer of the map: your current brew, the plan and what to compensate.
 *
 * The field underneath is the current brew's. A change of ratio, pours, stirring or roast cannot
 * be drawn on a grind × temperature plane, so the plan is shown at its *equivalent grind*:
 * g_eff = grind · k, with k from `model.shift(base, plan)`.
 */
import { sameRecipe } from '../model.js';
import { G0, G1, T0, T1, layout, contourPath, clampGrind, fmt, tag } from './geometry.js';

const microns = (um) => `${Math.round(um / 10) * 10} µm`;

function arrowHead(x, y, angle, size = 9) {
  const a1 = angle + Math.PI * 0.85, a2 = angle - Math.PI * 0.85;
  const point = (a) => `${fmt(x + size * Math.cos(a))},${fmt(y + size * Math.sin(a))}`;
  return `M${fmt(x)},${fmt(y)}L${point(a1)}L${point(a2)}Z`;
}

export function buildOverlay(w, h, { model, base, plan, preview = null, grindTag = microns, compensate = true, limit = 0 }) {
  const L = layout(w, h);
  const [xL, xR, top, bottom] = [L.x(G0), L.x(G1), L.y(T1), L.y(T0)];
  const clampX = (x, half) => Math.min(xR - half - 2, Math.max(xL + half + 2, x));
  const clampY = (y) => Math.min(bottom - 6, Math.max(top + 10, y));
  const halfWidth = (text) => text.length * 3.4;

  const eyBase = model.ey(base);
  const k = model.shift(base, plan);
  const planGrind = plan.grind * k;                       // equivalent grind of the plan
  const [bx, by] = [L.x(base.grind), L.y(base.temp)];
  const [px, py] = [L.x(clampGrind(planGrind)), L.y(plan.temp)];
  let s = '';
  // Labels can run into each other: try a few heights and take the first free one.
  const taken = [];
  const block = (x, y, rx, ry = rx) => taken.push([x - rx, y - ry, x + rx, y + ry]);
  // How much a label at (x, y) would cover of what is already there (0 = free).
  const overlap = (x, y, half) => taken.reduce((sum, [l, t, r, b]) => {
    const w = Math.min(x + half, r) - Math.max(x - half, l), v = Math.min(y + 3, b) - Math.max(y - 9, t);
    return w > 0 && v > 0 ? sum + w * v : sum;
  }, 0);
  const label = (text, x, y, cls, shifts = [0, 14, -14, 28, -28, 42, -42]) => {
    const half = halfWidth(text);
    // Try the heights first, then slide sideways and try them again; keep the first free spot.
    // If nothing is free, take the spot with the least overlap rather than the first one.
    let best = { x, y: clampY(y), cost: Infinity };
    for (const dx of [0, half * 1.4 + 8, -(half * 1.4 + 8), half * 2.8 + 16, -(half * 2.8 + 16)]) {
      const cx = clampX(x + dx, half);
      for (const d of shifts) {
        const cy = clampY(y + d);
        const cost = overlap(cx, cy, half);
        if (cost < best.cost) best = { x: cx, y: cy, cost };
        if (cost === 0) break;
      }
      if (best.cost === 0) break;
    }
    taken.push([best.x - half, best.y - 9, best.x + half, best.y + 3]);
    return tag(text, best.x, best.y, cls);
  };
  block(bx, by, 8);
  block(px, py, 8);
  // Smaller marks on a small map, so they do not hide the field underneath.
  const R = L.compact
    ? { comp: 4, preview: 5, base: 7, halo: 11, plan: 5 }
    : { comp: 5, preview: 7, base: 9, halo: 15, plan: 7 };

  // Same extraction as the current brew.
  s += `<g clip-path="url(#plot-clip)"><path class="iso-keep" d="${contourPath(L, model, base, eyBase)}"/></g>`;

  // What to change in the plan (grind, or temperature) to get back to that extraction.
  if (compensate && !sameRecipe(base, plan)) {
    const lineGrind = model.solve.grind({ ...base, temp: plan.temp }, eyBase);
    if (lineGrind >= G0 && lineGrind <= G1 && lineGrind / k >= limit) {
      const text = `grind ${grindTag(lineGrind / k)}`;
      s += `<path class="comp-link" d="M${fmt(px)},${fmt(py)}L${fmt(L.x(lineGrind))},${fmt(py)}"/>`
        + `<circle class="comp-dot" cx="${fmt(L.x(lineGrind))}" cy="${fmt(py)}" r="${R.comp}"/>`
        + label(text, clampX(L.x(lineGrind), halfWidth(text)), clampY(py + (py < by ? 20 : -12)), 'comp-tag');
    }
    const lineTemp = model.solve.temp({ ...base, grind: planGrind }, eyBase);
    if (lineTemp >= T0 && lineTemp <= T1) {
      const ty = L.y(lineTemp);
      const text = `${Math.round(lineTemp)} °C`;
      s += `<path class="comp-link" d="M${fmt(px)},${fmt(py)}L${fmt(px)},${fmt(ty)}"/>`
        + `<circle class="comp-dot" cx="${fmt(px)}" cy="${fmt(ty)}" r="${R.comp}"/>`
        + label(text, clampX(px + 34, halfWidth(text)), clampY(ty + (ty < py ? -10 : 18)), 'comp-tag');
    }
  }

  // Preview of a hovered option.
  if (preview) {
    const [qx, qy] = [L.x(clampGrind(preview.grind * model.shift(base, preview))), L.y(preview.temp)];
    s += `<path class="preview" d="M${fmt(bx)},${fmt(by)}L${fmt(qx)},${fmt(qy)}"/>`
      + `<path class="preview-head" d="${arrowHead(qx, qy, Math.atan2(qy - by, qx - bx))}"/>`
      + `<circle class="preview-dot" cx="${fmt(qx)}" cy="${fmt(qy)}" r="${R.preview}"/>`;
  }

  // The current brew and the plan.
  s += `<circle class="base-ring" cx="${fmt(bx)}" cy="${fmt(by)}" r="${R.base}"><title>What you brewed</title></circle>`
    + label('brewed', bx, clampY(by + 24), 'base-tag', [0, -38, 14, -52, 28, -66, 42]);
  s += `<circle class="plan-halo" cx="${fmt(px)}" cy="${fmt(py)}" r="${R.halo}"/>`
    + `<circle class="plan-dot" cx="${fmt(px)}" cy="${fmt(py)}" r="${R.plan}"><title>Next cup</title></circle>`;
  if (Math.abs(k - 1) > 0.005) {
    const text = `≈ grind ${grindTag(planGrind)}`;
    s += label(text, clampX(px, halfWidth(text)), clampY(py + 26), 'equiv-tag');
  }
  // The line through the brew has no text of its own: the legend names it and the % labels sit on the other lines.
  return s;
}
