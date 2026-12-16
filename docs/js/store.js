/**
 * store.js: state, persistence and the rules that change it. No DOM.
 *
 * The app holds a list of recipe cards, one of them active. A card is { id, name, brew, water,
 * feedback }: `brew` is what the user just brewed, `feedback` how that cup went. Feedback always
 * belongs to the brew on screen: when the brew is replaced by the advised one, it is cleared.
 * Settings for the grinder and the water are shared by all cards.
 */
import { CLICK_UM, createModel, offsetFor } from './model.js';
import { advise, tastedEy, timeWindow, timeStatus, parseTime } from './advice.js';
import { grindUnits } from './units.js';
import { clamp } from './util.js';
import {
  START, WATER_RANGE, WATER_DEFAULT, MAX_RECIPES, noFeedback, newId, newRecipe,
  sanitizeRecipe, sanitizeFeedback, sanitizeWater, sanitizeName, sanitizeNotes,
} from './recipe.js';

export { START, WATER_RANGE };
export const STORAGE_KEY = 'kompas-v6';
export const BROKEN_KEY = 'kompas-v6-broken';
const OLD_KEYS = ['kompas-v5', 'kompas-v4'];

const initialState = () => {
  const first = newRecipe('Recipe 1');
  return { recipes: [first], active: first.id, tf: 1, gf: 1, limit: 410, clickUm: CLICK_UM, grindUnit: 'clicks', target: '' };
};

export const state = initialState();
/** Not saved: the chosen advice option, a plan dragged on the map, and the state to undo to. */
export const session = { choice: null, explore: null, undo: null, undoText: '' };

export const cur = () => state.recipes.find((r) => r.id === state.active) ?? state.recipes[0];
export const units = () => grindUnits(state);
export const dose = (ratio = cur().brew.ratio) => cur().water / ratio;
export const timeRange = () => timeWindow(parseTime(state.target), cur().water);
export const status = () => timeStatus(parseTime(cur().feedback.time), timeRange());

/** The map is anchored so that the tasted brew sits where its taste says. */
export function currentModel() {
  const factors = { tempFactor: state.tf, grindFactor: state.gf };
  const { taste, degree } = cur().feedback;
  const offset = taste === 'sour' || taste === 'bitter' || taste === 'good'
    ? offsetFor(cur().brew, tastedEy(taste, degree), factors) : 0;
  return createModel({ ...factors, offset });
}

/** The brew as the controls show it (a whole number of clicks). The stored grind is not touched. */
export const shownBrew = () => ({ ...cur().brew, grind: units().snap(cur().brew.grind) });

export const advice = () => advise({
  model: currentModel(), brew: shownBrew(), ...cur().feedback, time: status(),
  grindStep: units().step, limit: state.limit,
});

/** The option shown on the map and used by "Brew this next". */
export const chosen = (a = advice()) => a?.options.find((o) => o.id === session.choice) ?? a?.options[0] ?? null;

const reset = () => { session.choice = null; session.explore = null; };
const remember = (text) => { session.undo = structuredClone(state); session.undoText = text; };
const forget = () => { session.undo = null; };

export function setBrew(patch) { Object.assign(cur().brew, patch); reset(); forget(); }
export function setFeedback(patch) { Object.assign(cur().feedback, patch); reset(); forget(); }
export function setWater(grams) { if (Number.isFinite(grams)) cur().water = clamp(Math.round(grams), WATER_RANGE); reset(); forget(); }
const SETTINGS = ['grindUnit', 'clickUm', 'tf', 'gf', 'limit', 'target'];
export function setSetting(key, value) {
  if (!SETTINGS.includes(key)) return;               // only the settings the app has
  state[key] = value; reset(); forget();
}
export function choose(id) { session.choice = id; session.explore = null; }
export function explore(patch) { session.explore = patch && { ...(session.explore ?? chosen()?.recipe ?? shownBrew()), ...patch }; }

export function brewNext(text = 'Brew updated.') {
  const option = chosen();
  if (!option) return;
  remember(text);
  cur().brew = { ...option.recipe };
  cur().feedback = noFeedback();
  reset();
}

/** The active card goes back to the defaults; its name stays. */
export function resetRecipe() {
  remember('Recipe reset.');
  Object.assign(cur(), { brew: { ...START }, water: WATER_DEFAULT, feedback: noFeedback() });
  reset();
}

export function undo() {
  if (!session.undo) return;
  const before = session.undo;
  forget();
  Object.assign(state, before);
  reset();
}

// ── Recipe cards ─────────────────────────────────────────────────────────

/** `name`, or `name (2)`, `name (3)`… when another card already has it. */
function unique(name) {
  const taken = (n) => state.recipes.some((r) => r.name === n);
  for (let i = 1; ; i++) {
    const candidate = i === 1 ? name : `${name} (${i})`;
    if (!taken(candidate)) return candidate;
  }
}
const nextName = () => {
  let i = state.recipes.length + 1;
  while (state.recipes.some((r) => r.name === `Recipe ${i}`)) i++;
  return `Recipe ${i}`;
};
const open = (recipe) => { state.recipes.push(recipe); state.active = recipe.id; reset(); };

export function addRecipe() { open(newRecipe(nextName())); forget(); }

export function duplicate() {
  const from = cur();
  const base = from.name.replace(/ (\(copy\)|copy)( \(\d+\))?$/, '');   // a copy of a copy is another copy of the original
  open(newRecipe(unique(sanitizeName(`${base} (copy)`, 'Copy')), {
    brew: { ...from.brew }, water: from.water, feedback: { ...from.feedback }, notes: from.notes,
  }));
  forget();
}

/** The undo offer has run out (the toast went away). */
export function dismissUndo() { forget(); }

export function setNotes(text) { cur().notes = sanitizeNotes(text); forget(); }

export function select(id) {
  if (!state.recipes.some((r) => r.id === id)) return;
  state.active = id;
  reset();
  forget();
}

export function remove() {
  if (state.recipes.length < 2) return;
  remember('Recipe deleted.');
  const index = state.recipes.findIndex((r) => r.id === state.active);
  state.recipes.splice(index, 1);
  state.active = state.recipes[Math.min(index, state.recipes.length - 1)].id;
  reset();
}

export function rename(name) {
  const clean = sanitizeName(name, cur().name);
  if (clean === cur().name) return;
  cur().name = state.recipes.some((r) => r !== cur() && r.name === clean) ? unique(clean) : clean;
  forget();
}

/** A recipe that came in through a link becomes a new card; the user's own cards are not touched. */
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

export function importShared({ name, brew, water, feedback, notes = '' }) {
  // The same link opened twice (or your own link back): go to the card you already have.
  const known = state.recipes.find((r) => same(r.brew, brew) && r.water === water && same(r.feedback, feedback) && r.notes === notes);
  if (known) {
    remember('You already have this recipe, so it was opened.');
    state.active = known.id;
    reset();
    return;
  }
  remember('Opened a shared recipe as a new card.');
  open(newRecipe(unique(name), { brew, water, feedback, notes }));
}

// ── Persistence ──────────────────────────────────────────────────────────

const defaultStorage = () => { try { return globalThis.localStorage; } catch { return null; } };

function storedRecipe(r, index, ids) {
  const id = typeof r.id === 'string' && /^[\w-]{1,30}$/.test(r.id) && !ids.has(r.id) ? r.id : newId();
  ids.add(id);
  return {
    id,
    name: sanitizeName(r.name, `Recipe ${index + 1}`),
    brew: sanitizeRecipe(r.brew),
    water: sanitizeWater(r.water),
    feedback: sanitizeFeedback(r.feedback),
    notes: sanitizeNotes(r.notes),
  };
}

/** Saved data that cannot be read is kept under another key, so the next save cannot destroy the only copy. */
function keepUnreadable(storage) {
  try {
    const text = storage?.getItem(STORAGE_KEY);
    if (text == null) return;
    let ok = false;
    try { const v = JSON.parse(text); ok = Boolean(v) && typeof v === 'object' && !Array.isArray(v); } catch { /* unreadable */ }
    if (!ok) storage.setItem(BROKEN_KEY, text);
  } catch { /* storage unavailable or full */ }
}

export function load(storage = defaultStorage()) {
  keepUnreadable(storage);
  const read = (key) => { try { return JSON.parse(storage?.getItem(key) ?? 'null'); } catch { return null; } };
  // Earlier versions kept one brew; it becomes the first card.
  const migrate = (old) => old && typeof old === 'object'
    && { ...old, recipes: [{ name: 'Recipe 1', brew: old.brew ?? old.base, water: old.water, feedback: old.feedback }] };
  const raw = read(STORAGE_KEY) ?? OLD_KEYS.map((k) => migrate(read(k))).find(Boolean);
  Object.assign(state, initialState());
  reset();
  forget();
  if (!raw || typeof raw !== 'object') return;
  state.tf = clamp(Number(raw.tf) || 1, [0.5, 2]);
  state.gf = clamp(Number(raw.gf) || 1, [0.5, 2]);
  state.limit = clamp(Number(raw.limit) || 410, [300, 600]);
  state.clickUm = clamp(Number(raw.clickUm) || CLICK_UM, [10, 45]);
  state.grindUnit = raw.grindUnit === 'um' ? 'um' : 'clicks';
  state.target = typeof raw.target === 'string' ? raw.target : '';
  const ids = new Set();
  const recipes = (Array.isArray(raw.recipes) ? raw.recipes : []).slice(0, MAX_RECIPES)
    .filter((r) => r && typeof r === 'object').map((r, i) => storedRecipe(r, i, ids));
  if (recipes.length) {
    state.recipes = recipes;
    state.active = recipes.some((r) => r.id === raw.active) ? raw.active : recipes[0].id;
  }
}

/** True when the recipes were written; false when the browser would not take them (private mode, full, blocked). */
export function save(storage = defaultStorage()) {
  try {
    if (!storage) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch { return false; }
}
