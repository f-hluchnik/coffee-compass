import test from 'node:test';
import assert from 'node:assert/strict';
import { createModel, offsetFor, RANGE, TARGET } from '../docs/js/model.js';
import { MAX_CLICKS, MAX_TEMP_STEP, DARK_MAX_TEMP, MAX_ADVISED_TEMP, advise, compensate, parseTime, tastedEy, timeStatus, timeWindow } from '../docs/js/advice.js';

const brew = { grind: 660, temp: 94, ratio: 15, pours: 3, stir: 1, roast: 'light' };
const modelFor = (taste, degree, r = brew) => createModel({ offset: offsetFor(r, tastedEy(taste, degree)) });
const run = (taste, extra = {}) => {
  const r = extra.brew ?? brew;
  return advise({ model: modelFor(taste, extra.degree ?? 'little', r), brew: r, taste, ...extra });
};
const first = (a) => a.options[0].recipe;

test('bitter: coarser, or cooler; one lever at a time', () => {
  const [grind, temp] = run('bitter').options;
  assert.ok(grind.recipe.grind > brew.grind && grind.recipe.temp === brew.temp);
  assert.ok(temp.recipe.temp < brew.temp && temp.recipe.grind === brew.grind);
});

test('sour: finer first; "very" moves at least as far as "a little"', () => {
  assert.ok(first(run('sour')).grind < brew.grind);
  assert.ok(first(run('sour', { degree: 'very' })).grind <= first(run('sour')).grind);
});

test('sour but slow: do not grind finer', () => {
  const a = run('sour', { time: 'slow' });
  assert.ok(a.options.every((o) => o.recipe.grind >= brew.grind));
  assert.equal(a.options[0].id, 'paired');                 // the move that also fixes the flow comes first
  assert.ok(a.options.some((o) => o.id === 'temp' && o.recipe.temp > brew.temp));
  const paired = a.options.find((o) => o.id === 'paired').recipe;
  assert.ok(paired.grind > brew.grind && paired.temp > brew.temp);
});

test('bitter but fast: temperature first', () => {
  assert.ok(first(run('bitter', { time: 'fast' })).temp < brew.temp);
});

test('sour and bitter: coarser or gentler, never finer', () => {
  const [grind, gentle] = run('both').options;
  assert.equal(grind.recipe.grind, brew.grind + 60);
  assert.equal(gentle.recipe.stir, 0);
});

test('good: keep it; off time offers grind and temperature in the same direction of flow', () => {
  assert.equal(run('good', { time: 'ok' }).options.length, 0);
  for (const [time, sign] of [['slow', 1], ['fast', -1]]) {
    const o = run('good', { time }).options[0];
    assert.equal(Math.sign(o.recipe.grind - brew.grind), sign);
    assert.equal(Math.sign(o.recipe.temp - brew.temp), sign);        // coarser goes with hotter
    assert.ok(Math.abs(o.ey - TARGET.center) < 0.25);
  }
});

test('strength changes the dose and keeps extraction in place', () => {
  const o = run('good', { strength: 'weak' }).options[0];
  assert.equal(o.recipe.ratio, 14);
  assert.ok(Math.abs(o.ey - TARGET.center) < 0.25);
  assert.ok(o.strengthRel > 1.04);
});

test('never advises a finer grind inside the clogging zone, or anything off the scales', () => {
  const fine = { ...brew, grind: 420, temp: 100 };
  const a = run('sour', { brew: fine });
  assert.ok(a.options.every((o) => o.recipe.grind >= 410 && o.recipe.temp <= RANGE.temp[1]));
  assert.ok(a.options.length || a.notes.length);
});

test('compensate leaves out changes of zero and grinds below the limit', () => {
  const m = createModel();
  assert.equal(compensate(m, brew, { ...brew, pours: 4 }).temp, null);
  assert.equal(compensate(m, { ...brew, grind: 450, temp: 85 }, { ...brew, grind: 450, temp: 83 + 2, ratio: 12 }, { limit: 440 }).grind, null);
});

test('brew time: parsing and windows', () => {
  assert.deepEqual(['3:15', '315', '3.15', '3', 'abc', '3:99', ''].map(parseTime), [195, 195, 195, 180, null, null, null]);
  assert.deepEqual(timeWindow(), [165, 210]);              // V60: 2:45 to 3:30
  assert.deepEqual(timeWindow(200), [180, 220]);
  assert.equal(timeStatus(150, [165, 210]), 'fast');
  assert.equal(timeStatus(null, [165, 210]), 'unknown');
});

test('dark roast: warns about hot water, only when the cup is not already good', () => {
  const dark = { ...brew, roast: 'dark', temp: 95 };
  assert.match(run('bitter', { brew: dark }).notes.join(' '), /Dark roasts/);
  assert.doesNotMatch(run('good', { brew: dark }).notes.join(' '), /Dark roasts/);
  assert.doesNotMatch(run('bitter', { brew }).notes.join(' '), /Dark roasts/);
});

test('dark roast: never advises water hotter than the ceiling it warns about', () => {
  const dark = { ...brew, roast: 'dark', temp: 90 };
  for (const degree of ['little', 'very']) for (const time of ['unknown', 'slow']) {
    const a = run('sour', { brew: dark, degree, time });
    assert.ok(a.options.every((o) => o.recipe.temp <= DARK_MAX_TEMP), `${degree}/${time}`);
    assert.ok(a.options.length, 'still has something to offer');
  }
  // an already-too-hot brew may still be told to cool down
  assert.ok(run('bitter', { brew: { ...dark, temp: 95 } }).options.some((o) => o.recipe.temp < 95));
  // and no roast is sent past the general ceiling
  const hot = { ...brew, temp: 96 };
  assert.ok(run('sour', { brew: hot, degree: 'very' }).options.every((o) => o.recipe.temp <= MAX_ADVISED_TEMP));
});

test('one recommendation moves at most a few clicks and degrees; taste again, then repeat', () => {
  for (const base of [brew, { ...brew, grind: 510, temp: 93 }, { ...brew, grind: 780, temp: 88 }]) {
    for (const taste of ['sour', 'bitter', 'both']) for (const degree of ['little', 'very']) for (const time of ['unknown', 'slow', 'fast']) {
      for (const strength of ['ok', 'weak', 'strong']) {
        for (const o of run(taste, { brew: base, degree, time, strength }).options) {
          assert.ok(Math.abs(o.recipe.grind - base.grind) <= MAX_CLICKS * 30, `${taste}/${degree}/${time}/${strength} ${o.id} grind`);
          assert.ok(Math.abs(o.recipe.temp - base.temp) <= MAX_TEMP_STEP, `${taste}/${degree}/${time}/${strength} ${o.id} temp`);
        }
      }
    }
  }
});

test('flat, sour cup: stir more (then pour more) is offered, but not when it ran slow', () => {
  const stir = run('sour').options.find((o) => o.id === 'agitate');
  assert.equal(stir.recipe.stir, 2);
  assert.equal(stir.title, 'Stir a bit more');
  const pours = run('sour', { brew: { ...brew, stir: 3 } }).options.find((o) => o.id === 'agitate');
  assert.equal(pours.recipe.pours, 4);
  assert.equal(run('sour', { time: 'slow' }).options.some((o) => o.id === 'agitate'), false);
  assert.equal(run('bitter').options.some((o) => o.id === 'agitate'), false);
});

test('a sour or bitter cup lies outside the balanced band, and the advice brings it closer (a little: inside)', () => {
  for (const taste of ['sour', 'bitter']) for (const degree of ['little', 'very']) {
    const model = modelFor(taste, degree);
    const ey = model.ey(brew);
    assert.ok(ey < TARGET.low || ey > TARGET.high, `${taste}/${degree} at ${ey}`);
    for (const o of run(taste, { degree }).options.filter((x) => x.id !== 'agitate' && x.id !== 'gentle')) {
      if (degree === 'little') assert.ok(o.ey >= TARGET.low && o.ey <= TARGET.high, `${taste}/${degree} ${o.id} lands at ${o.ey}`);
      else assert.ok(Math.abs(o.ey - TARGET.center) < Math.abs(ey - TARGET.center), `${taste}/${degree} ${o.id} moves toward the band`);
    }
  }
});

test('"very" never asks for a smaller change than "a little"', () => {
  assert.ok(first(run('bitter', { degree: 'very' })).grind >= first(run('bitter')).grind);
});

test('the usual brew-time window follows the amount of water', () => {
  assert.deepEqual(timeWindow(null, 300), [165, 210]);
  assert.deepEqual(timeWindow(null), [165, 210]);
  const small = timeWindow(null, 200), big = timeWindow(null, 500);
  assert.ok(small[1] < 210 && big[0] > 165);
  assert.deepEqual(timeWindow(null, 5000), timeWindow(null, 600 + 300));   // shift is capped at ±90 s
  assert.deepEqual(timeWindow(200, 500), [180, 220]);                       // a target always wins
});

test('weak or strong is held back while a taste problem is being fixed', () => {
  const a = run('sour', { strength: 'weak' });
  assert.ok(a.options.every((o) => o.recipe.ratio === brew.ratio));
  assert.match(a.notes.join(' '), /also weak/);
  assert.ok(run('good', { strength: 'weak' }).options.every((o) => o.recipe.ratio < brew.ratio));
});

test('a good but weak cup keeps the grind first', () => {
  const [first, second] = run('good', { strength: 'weak' }).options;
  assert.equal(first.recipe.grind, brew.grind);
  assert.notEqual(second.recipe.grind, brew.grind);
});

test('"less agitation" options are named for what changes', () => {
  const stirred = run('both', { brew: { ...brew, stir: 1, pours: 3 } }).options.find((o) => o.id === 'gentle');
  assert.equal(stirred.title, 'Skip the swirl');
  const poured = run('both', { brew: { ...brew, stir: 0, pours: 3 } }).options.find((o) => o.id === 'gentle');
  assert.equal(poured.title, 'One pour fewer');
});

test('says why the temperature lever is missing at its limits', () => {
  assert.match(run('sour', { brew: { ...brew, temp: 97 } }).notes.join(' '), /as hot as this app advises/);
  assert.match(run('bitter', { brew: { ...brew, temp: RANGE.temp[0] } }).notes.join(' '), /coolest this app covers/);
});

test('an optional speed-up for a good cup is never just one click', () => {
  const a = run('good', { time: 'slow' }).options.find((o) => o.id === 'paired');
  assert.ok(Math.abs(a.recipe.grind - brew.grind) >= 2 * 30);
});
