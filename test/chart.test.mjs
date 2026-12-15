import test from 'node:test';
import assert from 'node:assert/strict';
import { buildStatic, buildOverlay, layout } from '../docs/js/chart/index.js';
import { createModel, DEFAULT_RECIPE } from '../docs/js/model.js';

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
  assert.doesNotMatch(o, /iso-tag/);                 // no text on the line through the brew (it would cover the % labels)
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
  assert.doesNotMatch(small, /as brewed/);
});

test('labels on the map never sit on top of each other, on a phone or a desktop', () => {
  // The same width rule the overlay uses to keep labels apart (3.4 px per character).
  const rects = (svg) => [...svg.matchAll(/<text class="map-tag [^"]*" x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]*)<\/text>/g)]
    .map(([, x, y, text]) => ({ text, l: x - text.length * 3.4, r: +x + text.length * 3.4, t: y - 9, b: +y + 3 }));
  let checked = 0;
  const clash = [];
  for (const [w, h] of [[340, 255], [900, 620]]) {
    for (const base of [R, { ...R, grind: 450, temp: 99 }, { ...R, grind: 1000, temp: 86 }]) {
      for (let grind = 300; grind <= 1100; grind += 25) for (let temp = 85; temp <= 100; temp += 1) {
        const tags = rects(buildOverlay(w, h, ctx({ base, plan: { ...base, grind, temp }, compensate: true, grindTag: (um) => `${Math.round(um / 30)} clicks` })));
        checked++;
        for (let i = 0; i < tags.length; i++) for (let j = i + 1; j < tags.length; j++) {
          const a = tags[i], c = tags[j];
          if (a.l < c.r && c.l < a.r && a.t < c.b && c.t < a.b) clash.push(`${w}px ${base.grind}/${base.temp} plan ${grind}/${temp}: "${a.text}" on "${c.text}"`);
        }
      }
    }
  }
  assert.ok(checked > 1500);
  assert.equal(clash.length, 0, `${clash.length} overlaps, e.g. ${clash.slice(0, 3).join('; ')}`);
});
