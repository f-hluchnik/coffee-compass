import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatic, buildOverlay, layout } from '../docs/js/chart/index.js';
import { createModel, DEFAULT_RECIPE } from '../docs/js/model.js';
import { shouldPin } from '../docs/js/ui/pin.js';

const bad = /NaN|Infinity|undefined/;
const R = { ...DEFAULT_RECIPE };
const M = createModel();
const ctx = (extra = {}) => ({ model: M, base: R, plan: R, limit: 410, preview: null, detail: false, clickUm: 30, grindTag: (um) => `${Math.round(um / 30)} clicks`, shift: 1, ...extra });
const cx = (svg, cls) => Number(new RegExp(`class="${cls}" cx="([\\d.]+)"`).exec(svg)[1]);

test('no NaN/Infinity/undefined across many states', () => {
  for (const roast of ['light', 'medium', 'dark'])
    for (const ratio of [12, 16, 20])
      for (const [pours, stir] of [[1, 0], [3, 1], [6, 3]])
        for (const [w, h] of [[340, 255], [900, 620]]) {
          const base = { ...R, roast, ratio, pours, stir };
          assert.doesNotMatch(buildStatic(w, h, ctx({ base, detail: true })), bad);
          for (const [grind, temp] of [[300, 85], [300, 100], [410, 93], [620, 93], [1100, 85], [1100, 100], [850, 99.5]]) {
            assert.doesNotMatch(buildOverlay(w, h, ctx({ base, plan: { ...base, grind, temp, stir: 3 }, preview: { ...base, grind: 700, temp: 91 } })), bad);
          }
        }
});

test('static layer: band edges, clogging zone, no contour labels unless Details', () => {
  const s = buildStatic(900, 620, ctx());
  assert.equal((s.match(/contour-target/g) || []).length, 2);
  assert.match(s, /clogging/);
  assert.doesNotMatch(s, /contour-label/);
  assert.match(buildStatic(900, 620, ctx({ detail: true })), /contour-label/);
});

test('axes: a clicks row only when the click size is known', () => {
  assert.match(buildStatic(900, 620, ctx()), /tick-click/);
  assert.doesNotMatch(buildStatic(900, 620, ctx({ clickUm: 0 })), /tick-click/);
});

test('the clogging boundary moves with the shift (it depends on the actual grind)', () => {
  const edge = (shift) => /x1="([\d.]+)" y1="[\d.]+" x2="[\d.]+" y2="[\d.]+" class="channel-edge"/.exec(buildStatic(900, 620, ctx({ shift })))[1];
  assert.ok(Number(edge(1.1)) > Number(edge(1)));
});

test('the overlay marks the current brew and the plan, and no longer has an "Extraction" badge or step arrows', () => {
  const o = buildOverlay(900, 620, ctx({ plan: { ...R, temp: 90 } }));
  assert.match(o, /base-ring/);
  assert.match(o, /plan-dot/);
  assert.match(o, /same extraction as current/);
  assert.doesNotMatch(o, /Extraction \d|class="step/);
});

test('compensation markers appear only when the plan differs', () => {
  assert.doesNotMatch(buildOverlay(900, 620, ctx()), /comp-dot/);
  assert.match(buildOverlay(900, 620, ctx({ plan: { ...R, temp: 90 } })), /comp-dot/);
});

test('a stirring change moves the plan dot on the map (equivalent grind)', () => {
  const same = buildOverlay(900, 620, ctx({ plan: { ...R, stir: 1 } }));
  const quieter = buildOverlay(900, 620, ctx({ plan: { ...R, stir: 0 } }));
  assert.equal(cx(same, 'plan-dot'), cx(same, 'base-ring'));
  assert.ok(cx(quieter, 'plan-dot') > cx(quieter, 'base-ring'));          // less stirring = like a coarser grind
  assert.match(quieter, /equiv-tag/);
  assert.doesNotMatch(same, /equiv-tag/);
});

test('an unreachable compensation is not drawn', () => {
  assert.doesNotMatch(buildOverlay(900, 620, ctx({ base: { ...R, grind: 800, temp: 99.5 }, plan: { ...R, grind: 900, temp: 99.5 } })), /NaN/);
});

test('pixel ↔ data conversion round-trips', () => {
  const L = layout(900, 620);
  assert.ok(Math.abs(L.g(L.x(620)) - 620) < 1e-9 && Math.abs(L.t(L.y(93.5)) - 93.5) < 1e-9);
});

test('a phone-sized map gives the plot more room and uses smaller marks and shorter labels', () => {
  assert.ok(layout(372, 372).plotW / 372 > 0.8);
  assert.doesNotMatch(buildStatic(372, 372, ctx()), /water temperature/);
  const small = buildOverlay(372, 372, ctx()), big = buildOverlay(900, 620, ctx());
  const radius = (svg) => Number(/class="plan-dot" [^>]*r="(\d+)"/.exec(svg)[1]);
  assert.ok(radius(small) < radius(big));
  assert.doesNotMatch(small, /as current/);
});

test('the pinned map has its own SVG ids and no text labels on the overlay', () => {
  const plan = { ...R, temp: 90 };
  const s = buildStatic(390, 180, ctx({ mini: true, inClicks: true }));
  const o = buildOverlay(390, 180, ctx({ mini: true, plan }));
  assert.match(s, /id="plot-clip-mini"/);
  assert.match(s, /id="hachure-mini"/);
  assert.doesNotMatch(s + o, /url\(#(plot-clip|hachure)\)|axis-title/);
  assert.match(o, /plan-dot/);
  assert.doesNotMatch(o, /map-tag/);
  assert.doesNotMatch(s + o, bad);
});

test('the map is pinned only once the full one is gone and controls remain', () => {
  assert.equal(shouldPin(500, 2000, 220), false);
  assert.equal(shouldPin(-100, 2000, 220), true);
  assert.equal(shouldPin(-900, 100, 220), false);
});
