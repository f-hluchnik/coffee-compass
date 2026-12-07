import test from 'node:test';
import assert from 'node:assert/strict';
import { createModel, offsetFor, DEFAULT_RECIPE, RANGE, tds, sameRecipe } from '../docs/js/model.js';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const R = { ...DEFAULT_RECIPE };
const M = createModel();

test('matches the verified Python model (reference values from kava/model.py)', () => {
  near(M.ey(R), 19.8, 1e-9);
  near(M.ey({ ...R, grind: 300 }), 24.089587713509452, 1e-9);
  near(M.ey({ ...R, grind: 900 }), 17.320450810214922, 1e-9);
  near(M.ey({ grind: 450, temp: 100, roast: 'dark', ratio: 15, pours: 3, stir: 1 }), 25.800630101042735, 1e-9);
  near(M.solve.temp({ grind: 500, temp: 0, roast: 'medium', ratio: 17, pours: 3, stir: 1 }, 21.0), 87.78419355153142, 1e-9);
  near(M.solve.grind({ grind: 1, temp: 90, roast: 'dark', ratio: 15, pours: 3, stir: 1 }, 20.0), 723.2161544265596, 1e-6);
});

test('extraction rises with temperature (even next to 100 °C) and falls with a coarser grind', () => {
  let previous = -Infinity;
  for (let T = 85; T <= 100; T += 0.5) { const v = M.ey({ ...R, temp: T }); assert.ok(v > previous); previous = v; }
  previous = Infinity;
  for (let g = 300; g <= 1100; g += 10) { const v = M.ey({ ...R, grind: g }); assert.ok(v < previous); previous = v; }
});

test('ratio, roast, pours and stirring all raise extraction', () => {
  const e0 = M.ey(R);
  assert.ok(M.ey({ ...R, ratio: 18 }) > e0 && M.ey({ ...R, ratio: 14 }) < e0);
  assert.ok(M.ey({ ...R, roast: 'dark' }) > M.ey({ ...R, roast: 'medium' }) && M.ey({ ...R, roast: 'medium' }) > e0);
  assert.ok(M.ey({ ...R, pours: 6 }) > e0 && M.ey({ ...R, pours: 1 }) < e0);
  assert.ok(M.ey({ ...R, stir: 3 }) > e0 && M.ey({ ...R, stir: 0 }) < e0);
});

test('stirring and pours are separate: many pours without stirring differs from one pour stirred hard', () => {
  assert.ok(Math.abs(M.ey({ ...R, pours: 5, stir: 0 }) - M.ey({ ...R, pours: 1, stir: 3 })) > 0.3);
  assert.ok(M.ey({ ...R, stir: 3 }) - M.ey(R) > M.ey({ ...R, pours: 4 }) - M.ey(R));   // one stirring level outweighs one pour
});

test('every solver is an exact inverse', () => {
  near(M.solve.temp(R, M.ey({ ...R, temp: 90 })), 90, 1e-9);
  near(M.solve.grind(R, M.ey({ ...R, grind: 800 })), 800, 1e-6);
  near(M.solve.ratio(R, M.ey({ ...R, ratio: 18 })), 18, 1e-9);
  near(M.solve.pours(R, M.ey({ ...R, pours: 5 })), 5, 1e-9);
  near(M.solve.stir(R, M.ey({ ...R, stir: 3 })), 3, 1e-9);
});

test('a change of ratio, pours, stirring or roast is the same as a grind move (shift)', () => {
  for (const change of [{ ratio: 18 }, { pours: 5 }, { stir: 0 }, { roast: 'dark' }, { ratio: 14, stir: 3, roast: 'medium' }]) {
    const plan = { ...R, ...change };
    const k = M.shift(R, plan);
    for (const [grind, temp] of [[400, 88], [660, 93], [900, 99]]) {
      near(M.ey({ ...plan, grind, temp }), M.ey({ ...R, grind: grind * k, temp }), 1e-9);
    }
  }
  near(M.shift(R, R), 1, 1e-12);
});

test('the shift has the right direction: less extraction reads as a coarser grind', () => {
  assert.ok(M.shift(R, { ...R, stir: 0 }) > 1);
  assert.ok(M.shift(R, { ...R, ratio: 18 }) < 1);
});

test('taste anchor: the model gives the anchored recipe exactly the anchored extraction', () => {
  near(createModel({ offset: offsetFor(R, 22.0) }).ey(R), 22.0, 1e-9);
});

test('helpers', () => {
  near(tds(20, 16), 20 / 14);
  assert.deepEqual(RANGE.ratio, [12, 20]);
  assert.ok(sameRecipe(R, { ...R }) && !sameRecipe(R, { ...R, stir: 2 }));
});
