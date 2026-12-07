import test from 'node:test';
import assert from 'node:assert/strict';
import { createModel, DEFAULT_RECIPE } from '../docs/js/model.js';
import { buildOptions, compensate, exchangeRates } from '../docs/js/advisor.js';
import { GOALS, INTENSITY, goalTarget } from '../docs/js/goals.js';
import { profile } from '../docs/js/taste.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const R = { ...DEFAULT_RECIPE };
const M = createModel();
const levers = (options) => options.map((o) => o.lever);

test('compensation keeps the extraction and flags what is out of reach', () => {
  const c = compensate(M, R, { ...R, temp: 90 });
  near(M.ey({ ...R, temp: 90, grind: c.grind.value }), c.eyBase, 1e-9);
  near(M.ey({ ...R, temp: c.temp.value }), c.eyBase, 1e-9);
  assert.ok(c.grind.value < R.grind);                                     // cooler water needs a finer grind
  assert.equal(compensate(M, { ...R, grind: 800, temp: 99.5 }, { ...R, grind: 900, temp: 99.5 }).temp.ok, false);
});

test('rule of thumb: signs and equal extraction', () => {
  const rows = exchangeRates(M, R);
  assert.ok(rows[0].value < 0 && rows[1].value > 0 && rows[2].value < 0 && rows[3].value > 0);
  assert.ok(rows.every((r) => r.ok));
});

test('every goal: options reach the wanted extraction and strength', () => {
  const eyNow = M.ey(R);
  for (const goal of Object.keys(GOALS)) {
    for (const intensity of Object.keys(INTENSITY)) {
      const options = buildOptions(goal, intensity, R, M, { grindStep: 30 });
      assert.ok(options.length >= 1, `${goal}/${intensity} has no options`);
      const { dEy, strength } = goalTarget(goal, eyNow, INTENSITY[intensity]);
      for (const o of options.filter((x) => ['grind', 'temp'].includes(x.lever))) {
        near(o.dEy, dEy, 0.3);                                            // rounding to the controls' steps
        if (strength != null) near(o.strengthRel, strength, 0.045);
      }
    }
  }
});

test('directions: more acidic = coarser/cooler, stronger = more coffee, less acidic = finer', () => {
  const sour = buildOptions('sourer', 'medium', R, M);
  assert.ok(sour.find((o) => o.lever === 'grind').recipe.grind > R.grind);
  assert.ok(sour.find((o) => o.lever === 'temp').recipe.temp < R.temp);
  const strong = buildOptions('stronger', 'medium', R, M)[0];
  assert.equal(strong.lever, 'dose');
  assert.ok(strong.recipe.ratio < R.ratio && strong.strengthRel > 1.03);
  assert.ok(buildOptions('lessSour', 'medium', R, M).find((o) => o.lever === 'grind').recipe.grind < R.grind);
});

test('options are rounded to clicks and whole degrees; technique comes last', () => {
  const options = buildOptions('sourer', 'medium', { ...R, grind: 660 }, M, { grindStep: 30 });
  assert.equal(options.find((o) => o.lever === 'grind').recipe.grind % 30, 0);
  assert.deepEqual(levers(options), ['grind', 'temp', 'technique']);
  assert.ok(options.every((o) => o.recipe.temp === Math.round(o.recipe.temp)));
});

test('a change never vanishes in rounding', () => {
  const o = buildOptions('sourer', 'small', { ...R, grind: 660 }, M, { grindStep: 30 }).find((x) => x.lever === 'grind');
  assert.notEqual(o.recipe.grind, 660);
});

test('technique option changes stirring or pours, not both, and moves extraction the right way', () => {
  const down = buildOptions('sourer', 'medium', R, M).find((o) => o.lever === 'technique');
  assert.equal(down.changes.length, 1);
  assert.ok(down.dEy < 0);
  const up = buildOptions('lessSour', 'medium', R, M).find((o) => o.lever === 'technique');
  assert.ok(up.dEy > 0);
});

test('there is no roast option and no more than three options', () => {
  for (const goal of Object.keys(GOALS)) {
    const options = buildOptions(goal, 'medium', R, M);
    assert.ok(options.length <= 3);
    assert.ok(options.every((o) => !o.changes.some((c) => c.key === 'roast')));
  }
});

test('goals are five: two dials, with Sweeter on the extraction dial', () => {
  assert.deepEqual(Object.keys(GOALS), ['stronger', 'weaker', 'sourer', 'lessSour', 'sweeter']);
});

test('settings outside the supported ranges make an option infeasible, with a readable reason', () => {
  const hot = buildOptions('lessSour', 'large', { ...R, temp: 99.5 }, M).find((o) => o.lever === 'temp');
  assert.equal(hot.feasible, false);
  const weak = buildOptions('weaker', 'large', { ...R, ratio: 20 }, M).find((o) => !o.feasible);
  assert.match(weak.reasons.join(' '), /outside 1:12–1:20/);
});

test('Sweeter does not weaken forever: a weak brew in the middle of the band has nothing to improve', () => {
  const weak = { ...R, ratio: 19.5 };
  const middle = { ...weak, grind: M.solve.grind(weak, 20) };
  assert.deepEqual(buildOptions('sweeter', 'medium', middle, M), []);
  const off = buildOptions('sweeter', 'medium', { ...middle, grind: middle.grind * 1.1 }, M);
  assert.ok(off.length >= 1 && off.every((o) => o.strengthRel > 0.995));
});

test('repeated Sweeter converges', () => {
  let base = { ...R };
  let steps = 0;
  for (; steps < 12; steps++) {
    const next = buildOptions('sweeter', 'medium', base, M).find((o) => o.feasible);
    if (!next) break;
    base = next.recipe;
  }
  assert.ok(steps < 12 && base.ratio <= 20);
});

test('profile: bands and the effect of strength', () => {
  assert.match(profile(16).main, /under-extracted/i);
  assert.match(profile(20).main, /Middle of the band/);
  assert.match(profile(23.5).main, /over-extracted/i);
  assert.match(profile(20, 1.1).side, /stronger brew/i);
});
