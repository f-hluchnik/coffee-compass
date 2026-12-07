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

export function buildOverlay(w, h, { model, base, plan, preview = null, grindTag = microns }) {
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

  // Same extraction as the current brew.
  s += `<g clip-path="url(#plot-clip)"><path class="iso-keep" d="${contourPath(L, model, base, eyBase)}"/></g>`;
  for (let g = 960; g >= 520; g -= 20) {
    const t = model.solve.temp({ ...base, grind: g }, eyBase);
    if (t > T0 + 2 && t < T1 - 2) {
      const text = 'same extraction as current';
      s += tag(text, clampX(L.x(g), halfWidth(text)), L.y(t) - 9, 'iso-tag');
      break;
    }
  }

  // What to change in the plan (grind, or temperature) to get back to that extraction.
  if (!sameRecipe(base, plan)) {
    const lineGrind = model.solve.grind({ ...base, temp: plan.temp }, eyBase);
    if (lineGrind >= G0 && lineGrind <= G1) {
      const text = `grind ${grindTag(lineGrind / k)}`;
      s += `<path class="comp-link" d="M${fmt(px)},${fmt(py)}L${fmt(L.x(lineGrind))},${fmt(py)}"/>`
        + `<circle class="comp-dot" cx="${fmt(L.x(lineGrind))}" cy="${fmt(py)}" r="5"/>`
        + tag(text, clampX(L.x(lineGrind), halfWidth(text)), clampY(py + (py < by ? 20 : -12)), 'comp-tag');
    }
    const lineTemp = model.solve.temp({ ...base, grind: planGrind }, eyBase);
    if (lineTemp >= T0 && lineTemp <= T1) {
      const ty = L.y(lineTemp);
      const text = `${Math.round(lineTemp)} °C`;
      s += `<path class="comp-link" d="M${fmt(px)},${fmt(py)}L${fmt(px)},${fmt(ty)}"/>`
        + `<circle class="comp-dot" cx="${fmt(px)}" cy="${fmt(ty)}" r="5"/>`
        + tag(text, clampX(px + 34, halfWidth(text)), clampY(ty + (ty < py ? -10 : 18)), 'comp-tag');
    }
  }

  // Preview of a hovered option.
  if (preview) {
    const [qx, qy] = [L.x(clampGrind(preview.grind * model.shift(base, preview))), L.y(preview.temp)];
    s += `<path class="preview" d="M${fmt(bx)},${fmt(by)}L${fmt(qx)},${fmt(qy)}"/>`
      + `<path class="preview-head" d="${arrowHead(qx, qy, Math.atan2(qy - by, qx - bx))}"/>`
      + `<circle class="preview-dot" cx="${fmt(qx)}" cy="${fmt(qy)}" r="7"/>`;
  }

  // The current brew and the plan.
  s += `<circle class="base-ring" cx="${fmt(bx)}" cy="${fmt(by)}" r="9"><title>Your current brew</title></circle>`
    + tag('current', bx, clampY(by + 24), 'base-tag');
  s += `<circle class="plan-halo" cx="${fmt(px)}" cy="${fmt(py)}" r="15"/>`
    + `<circle class="plan-dot" cx="${fmt(px)}" cy="${fmt(py)}" r="7"><title>Plan</title></circle>`;
  if (Math.abs(k - 1) > 0.005) {
    const text = `≈ grind ${grindTag(planGrind)}`;
    s += tag(text, clampX(px, halfWidth(text)), clampY(py + 26), 'equiv-tag');
  }
  return s;
}
