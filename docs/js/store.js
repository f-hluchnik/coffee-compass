/**
 * store.js: state, persistence and the rules that change it. No DOM.
 *
 * `brew` is what the user just brewed; `feedback` is how that cup went. Feedback always belongs to
 * the brew on screen: when the brew is replaced by the advised one, the feedback is cleared.
 */
import { RANGE, ROASTS, CLICK_UM, DEFAULT_RECIPE, createModel, offsetFor } from './model.js';
import { advise, tastedEy, timeWindow, timeStatus, parseTime } from './advice.js';
import { grindUnits } from './units.js';
import { clamp } from './util.js';

export const STORAGE_KEY = 'kompas-v5';
const OLD_KEY = 'kompas-v4';
export const WATER_RANGE = [50, 1000];
export const START = Object.freeze({ ...DEFAULT_RECIPE, grind: 660, temp: 94, ratio: 15 });

const noFeedback = () => ({ taste: null, degree: 'little', strength: 'ok', time: '' });
const initialState = () => ({
  brew: { ...START }, water: 300, feedback: noFeedback(),
  tf: 1, gf: 1, limit: 410, clickUm: CLICK_UM, grindUnit: 'clicks', target: '',
});

export const state = initialState();
/** Not saved: the chosen advice option, a plan dragged on the map, and the state to undo to. */
export const session = { choice: null, explore: null, undo: null };

export const units = () => grindUnits(state);
export const dose = (ratio = state.brew.ratio) => state.water / ratio;
export const window_ = () => timeWindow(dose(), parseTime(state.target));
export const status = () => timeStatus(parseTime(state.feedback.time), window_());

/** The map is anchored so that the tasted brew sits where its taste says. */
export function currentModel() {
  const factors = { tempFactor: state.tf, grindFactor: state.gf };
  const { taste, degree } = state.feedback;
  const offset = taste === 'sour' || taste === 'bitter' || taste === 'good'
    ? offsetFor(state.brew, tastedEy(taste, degree), factors) : 0;
  return createModel({ ...factors, offset });
}

/** The brew as the controls show it (a whole number of clicks). The stored grind is not touched. */
export const shownBrew = () => ({ ...state.brew, grind: units().snap(state.brew.grind) });

export const advice = () => advise({
  model: currentModel(), brew: shownBrew(), ...state.feedback, time: status(),
  grindStep: units().step, limit: state.limit,
});

/** The option shown on the map and used by "Brew this next". */
export const chosen = (a = advice()) => a?.options.find((o) => o.id === session.choice) ?? a?.options[0] ?? null;

const reset = () => { session.choice = null; session.explore = null; };

export function setBrew(patch) { Object.assign(state.brew, patch); reset(); session.undo = null; }
export function setFeedback(patch) { Object.assign(state.feedback, patch); reset(); session.undo = null; }
export function setWater(grams) { if (Number.isFinite(grams)) state.water = clamp(Math.round(grams), WATER_RANGE); reset(); }
export function setSetting(key, value) { state[key] = value; reset(); }
export function choose(id) { session.choice = id; session.explore = null; }
export function explore(patch) { session.explore = patch && { ...(session.explore ?? chosen()?.recipe ?? shownBrew()), ...patch }; }

const snapshot = () => structuredClone(state);

export function brewNext() {
  const option = chosen();
  if (!option) return;
  session.undo = snapshot();
  state.brew = { ...option.recipe };
  state.feedback = noFeedback();
  reset();
}

export function resetAll() {
  const before = snapshot();
  const { brew, water, feedback } = initialState();
  Object.assign(state, { brew, water, feedback });
  reset();
  session.undo = before;
}

export function undo() {
  if (!session.undo) return;
  Object.assign(state, session.undo);
  session.undo = null;
  reset();
}

function sanitizeRecipe(r) {
  const number = (v, fallback) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : fallback);
  return {
    grind: clamp(number(r?.grind, START.grind), RANGE.grind),
    temp: Math.round(clamp(number(r?.temp, START.temp), RANGE.temp)),
    ratio: Math.round(clamp(number(r?.ratio, START.ratio), RANGE.ratio) * 2) / 2,
    pours: Math.round(clamp(number(r?.pours, START.pours), RANGE.pours)),
    stir: Math.round(clamp(number(r?.stir, START.stir), RANGE.stir)),
    roast: ROASTS[r?.roast] ? r.roast : START.roast,
  };
}

const defaultStorage = () => { try { return globalThis.localStorage; } catch { return null; } };

export function load(storage = defaultStorage()) {
  const read = (key) => { try { return JSON.parse(storage?.getItem(key) ?? 'null'); } catch { return null; } };
  const old = read(OLD_KEY);
  const raw = read(STORAGE_KEY) ?? (old && { ...old, brew: old.base });   // keep settings from the previous version
  Object.assign(state, initialState());
  reset();
  session.undo = null;
  if (!raw || typeof raw !== 'object') return;
  state.brew = sanitizeRecipe(raw.brew);
  state.water = clamp(Math.round(Number(raw.water)) || 300, WATER_RANGE);
  state.tf = clamp(Number(raw.tf) || 1, [0.5, 2]);
  state.gf = clamp(Number(raw.gf) || 1, [0.5, 2]);
  state.limit = clamp(Number(raw.limit) || 410, [300, 600]);
  state.clickUm = clamp(Number(raw.clickUm) || CLICK_UM, [10, 45]);
  state.grindUnit = raw.grindUnit === 'um' ? 'um' : 'clicks';
  state.target = typeof raw.target === 'string' ? raw.target : '';
  const f = raw.feedback ?? {};
  state.feedback = {
    taste: ['sour', 'good', 'bitter', 'both'].includes(f.taste) ? f.taste : null,
    degree: f.degree === 'very' ? 'very' : 'little',
    strength: ['weak', 'ok', 'strong'].includes(f.strength) ? f.strength : 'ok',
    time: typeof f.time === 'string' ? f.time : '',
  };
}

export function save(storage = defaultStorage()) {
  try { storage?.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
}
