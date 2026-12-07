// The rules of the app, without a DOM: state, taste/anchor semantics, undo, persistence.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  state, session, START, STORAGE_KEY, load, save, currentModel, planDiffers, units,
  setPlan, applyOption, undoApplied, setTaste, clearTaste, saveBase, discardPlan,
  setGrindUnit, setClickUm, setWater, resetBrew, undoReset, resetTuning, setGoal, tune,
} from '../docs/js/store.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const memory = (initial) => {
  const data = new Map(initial === undefined ? [] : [[STORAGE_KEY, typeof initial === 'string' ? initial : JSON.stringify(initial)]]);
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), data };
};
const fresh = () => { resetBrew(); resetTuning(); session.beforeReset = null; setGrindUnit('clicks'); };

test('start: plan equals the current brew, map is unanchored', () => {
  fresh();
  assert.deepEqual(state.plan, START);
  assert.equal(planDiffers(), false);
  near(currentModel().ey(START), currentModel().ey({ ...START }));
  assert.equal(state.anchor, null);
});

test('manual edit changes the plan and clears the applied option', () => {
  fresh();
  applyOption('goal:grind', { ...START, grind: 750 });
  setPlan({ temp: 91 });
  assert.equal(session.applied, null);
  assert.equal(state.plan.temp, 91);
});

test('apply and undo; a second apply still undoes to the plan before the first', () => {
  fresh();
  applyOption('a', { ...START, grind: 750 });
  applyOption('b', { ...START, temp: 90 });
  assert.equal(state.plan.temp, 90);
  undoApplied();
  assert.deepEqual(state.plan, START);
  assert.equal(session.applied, null);
});

test('discard plan returns to the current brew', () => {
  fresh();
  setPlan({ ratio: 18 });
  assert.equal(planDiffers(), true);
  discardPlan();
  assert.equal(planDiffers(), false);
});

test('taste: describing a brew anchors the map to it', () => {
  fresh();
  setTaste(4);                                              // rather bitter
  assert.equal(state.taste, 'bitter');
  near(currentModel().ey(state.base), 22.0, 1e-9);
});

test('taste set before saving belongs to the recipe being saved', () => {
  fresh();
  setPlan({ grind: 600, temp: 94 });
  setTaste(4);
  saveBase();
  assert.equal(state.taste, 'bitter');
  near(currentModel().ey(state.base), 22.0, 1e-9);          // the saved recipe is the anchored one
});

test('adopting an untasted plan clears the taste but does not move the map', () => {
  fresh();
  setTaste(4);
  saveBase();
  setPlan({ grind: 750 });                                  // a more acidic plan
  const planEy = currentModel().ey(state.plan);
  assert.ok(planEy < 22 - 0.3);
  saveBase();                                               // "Make it my current brew"
  assert.equal(state.taste, null);
  assert.ok(state.anchor);
  near(currentModel().ey(state.base), planEy, 1e-9);        // the map did not shift (this was the bug)
});

test('tasting the new brew re-anchors; clearing removes the anchor', () => {
  fresh();
  setTaste(4); saveBase(); setPlan({ grind: 750 }); saveBase();
  setTaste(3);
  near(currentModel().ey(state.base), 20.0, 1e-9);
  clearTaste();
  assert.equal(state.anchor, null);
  assert.equal(state.taste, null);
});

test('changing the unit or the click size snaps the recipes to the new grid', () => {
  fresh();
  setPlan({ grind: 655 });
  setGrindUnit('clicks');
  assert.equal(state.plan.grind % 30, 0);
  setClickUm(25);
  assert.equal(state.plan.grind % 25, 0);
  assert.equal(units().step, 25);
  setGrindUnit('um');
  assert.equal(units().step, 10);
});

test('water: any amount in range, nonsense ignored', () => {
  fresh();
  setWater(333); assert.equal(state.water, 333);
  setWater(99999); assert.equal(state.water, 1000);
  setWater(10); assert.equal(state.water, 50);
  setWater(NaN); assert.equal(state.water, 50);
});

test('persistence round-trips', () => {
  fresh();
  setPlan({ stir: 0, pours: 5, ratio: 17.5 });
  setTaste(2); saveBase();
  const storage = memory();
  save(storage);
  const saved = JSON.parse(storage.data.get(STORAGE_KEY));
  fresh();
  load(storage);
  assert.deepEqual(state.base, saved.base);
  assert.equal(state.base.stir, 0);                          // zero is a valid value, not "missing"
  assert.equal(state.taste, 'sour');
  assert.equal(state.editOpen, false);
});

test('loading sanitises: ranges, unknown values, garbage', () => {
  fresh();
  load(memory({ base: { grind: 99999, temp: 5, ratio: 99, pours: 100, stir: -4, roast: 'toasted' }, goal: 'nope', water: 'lots', clickUm: 9999 }));
  assert.deepEqual(state.base, { grind: 1080, temp: 85, ratio: 20, pours: 6, stir: 0, roast: START.roast });
  assert.equal(state.goal, null);
  assert.equal(state.water, 250);
  assert.equal(state.clickUm, 45);
  fresh();
  load(memory('{not json'));
  assert.deepEqual(state.base, START);
});

test('loading an older save (taste without anchor) anchors the saved brew', () => {
  fresh();
  load(memory({ base: START, plan: START, taste: 'bitter', introDone: true }));
  assert.ok(state.anchor);
  near(currentModel().ey(state.base), 22.0, 1e-9);
});

test('the defaults are the ones asked for', () => {
  fresh();
  assert.deepEqual(START, { grind: 660, temp: 94, roast: 'light', ratio: 15, pours: 3, stir: 1 });   // 22 clicks, swirl
  assert.equal(state.water, 300);
  assert.equal(units().clicks(START.grind), 22);
});

test('reset brings back the brew, the water, the taste and the goal', () => {
  fresh();
  setPlan({ grind: 750, temp: 90, ratio: 17, stir: 3, roast: 'dark' });
  setTaste(4); saveBase();
  setWater(500); setGoal('sourer');
  resetBrew();
  assert.deepEqual(state.base, START);
  assert.deepEqual(state.plan, START);
  assert.equal(state.water, 300);
  assert.equal(state.taste, null);
  assert.equal(state.anchor, null);
  assert.equal(state.goal, null);
  assert.equal(state.introDone, false);
  assert.equal(state.editOpen, true);
});

test('reset keeps the fine-tuning and the unit: those describe your equipment, not the brew', () => {
  fresh();
  tune('tf', 1.5); tune('gf', 0.8); tune('limit', 450); setClickUm(25); setGrindUnit('um');
  resetBrew();
  assert.deepEqual([state.tf, state.gf, state.limit, state.clickUm, state.grindUnit], [1.5, 0.8, 450, 25, 'um']);
  resetTuning();
  assert.deepEqual([state.tf, state.gf, state.limit, state.clickUm], [1, 1, 410, 30]);
});

test('a reset can be undone', () => {
  fresh();
  setPlan({ temp: 90 }); setTaste(2); saveBase(); setWater(450);
  const before = structuredClone({ base: state.base, taste: state.taste, anchor: state.anchor, water: state.water });
  resetBrew();
  assert.equal(state.water, 300);
  undoReset();
  assert.deepEqual({ base: state.base, taste: state.taste, anchor: state.anchor, water: state.water }, before);
  assert.equal(session.beforeReset, null);
  undoReset();                                                     // nothing left to undo: harmless
});
