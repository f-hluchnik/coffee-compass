/** The extraction map: SVG rendering (pure string builders, testable without a browser) and the DOM glue. */
import { G0, G1, T0, T1, layout, clampGrind } from './geometry.js';
import { buildStatic } from './static.js';
import { buildOverlay } from './overlay.js';

export { layout, buildStatic, buildOverlay };

/**
 * Renders into `svg`. The static layer is rebuilt only when what it depends on changes;
 * the overlay is cheap and rebuilt every time.
 */
export function createChart(svg, host, { layers = ['#layer-static', '#layer-overlay'] } = {}) {
  const [staticLayer, overlayLayer] = layers.map((selector) => svg.querySelector(selector));
  let cacheKey = '';
  let last = null;

  function render(ctx) {
    last = ctx;
    const { width, height } = host.getBoundingClientRect();
    const w = Math.round(width), h = Math.round(height);
    if (!w || !h) return;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);

    const { model, base, plan } = ctx;
    const shift = model.shift(base, plan);
    const f = model.factors;
    const key = [w, h, base.roast, base.ratio, base.pours, base.stir, f.tempFactor, f.grindFactor, f.offset.toFixed(4),
      ctx.limit, shift.toFixed(4), ctx.detail, ctx.clickUm, ctx.inClicks].join('|');
    if (key !== cacheKey) {
      staticLayer.innerHTML = buildStatic(w, h, { ...ctx, shift });
      cacheKey = key;
    }
    overlayLayer.innerHTML = buildOverlay(w, h, ctx);
  }

  /** Grind and temperature under a pointer, snapped to the controls' steps and kept inside the axes. */
  function pick(clientX, clientY, { grindStep = 10, tempStep = 1 } = {}) {
    const r = svg.getBoundingClientRect();
    const L = layout(r.width, r.height);
    const x = Math.max(L.x(G0), Math.min(L.x(G1), clientX - r.left));
    const y = Math.max(L.y(T1), Math.min(L.y(T0), clientY - r.top));
    const grind = Math.round(L.g(x) / grindStep) * grindStep;
    return {
      grind: Math.min(Math.floor(G1 / grindStep) * grindStep, Math.max(Math.ceil(G0 / grindStep) * grindStep, grind)),
      temp: Math.round(L.t(y) / tempStep) * tempStep,
    };
  }

  /** Is the pointer close enough to the plan dot to grab it with a finger? */
  function nearPlan(clientX, clientY, radius = 32) {
    if (!last) return false;
    const r = svg.getBoundingClientRect();
    const L = layout(r.width, r.height);
    const { model, base, plan } = last;
    const x = L.x(clampGrind(plan.grind * model.shift(base, plan)));
    return Math.hypot(clientX - r.left - x, clientY - r.top - L.y(plan.temp)) <= radius;
  }

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => last && render(last)).observe(host);
  return { render, pick, nearPlan };
}
