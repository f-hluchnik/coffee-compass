/**
 * store.js: application state, persistence and the rules that change it. No DOM.
 *
 * Words: the *current brew* (`base`) is the recipe the user actually makes; the *plan* is the recipe
 * being explored. The taste belongs to the brew that was tasted; the *anchor* ties the map to it.
 */
import { RANGE, ROASTS, CLICK_UM, DEFAULT_RECIPE, createModel, offsetFor, sameRecipe } from './model.js';
import { TASTE_ANCHORS, tasteEy } from './taste.js';
import { GOALS } from './goals.js';
import { grindUnits } from './units.js';
import { clamp } from './util.js';

export const STORAGE_KEY = 'kompas-v4';
export const WATER_RANGE = [50, 1000];                                  // g
/** Where a new user starts: light roast, 94 °C, 22 Comandante clicks (660 µm), 1:15, 300 g water, 3 pours with a swirl. */
export const START = { ...DEFAULT_RECIPE, grind: 660, temp: 94, ratio: 15 };

const initialState = () => ({
  base: { ...START }, plan: { ...START },
  taste: null,             // how the current brew tastes (id), or null when untasted
  anchor: null,            // { recipe, ey }: the tasted recipe and the extraction the map gives it
  tastePending: false,     // the taste was set since the current brew was last saved
  tf: 1, gf: 1,            // sensitivities to temperature and grind
  limit: 410,              // finest grind (µm) before the filter clogs
  water: 300, clickUm: CLICK_UM, grindUnit: 'clicks',
  goal: null, intensity: 'medium',
  introDone: false, detail: false, editOpen: true,
});

export const state = initialState();

/** Things that are not saved: the hovered option, the option last applied (for undo), and the state before a reset. */
export const session = { preview: null, applied: null, beforeReset: null };

// ── Derived values ───────────────────────────────────────────────────────

export const units = () => grindUnits(state);
export const dose = (ratio) => state.water / ratio;
export const planDiffers = () => !sameRecipe(state.base, state.plan);

/** The map always passes through (tasted recipe → its extraction); an untasted plan does not move it. */
export function currentModel() {
  const factors = { tempFactor: state.tf, grindFactor: state.gf };
  const offset = state.anchor ? offsetFor(state.anchor.recipe, state.anchor.ey, factors) : 0;
  return createModel({ ...factors, offset });
}

// ── Persistence ──────────────────────────────────────────────────────────

function sanitizeRecipe(r, fallback, snapGrind) {
  const ok = r && typeof r === 'object';
  const number = (v, fb) => (ok && Number.isFinite(Number(v)) && v !== null ? Number(v) : fb);
  return {
    grind: snapGrind(clamp(number(r?.grind, fallback.grind), RANGE.grind)),
    temp: Math.round(clamp(number(r?.temp, fallback.temp), RANGE.temp)),
    ratio: Math.round(clamp(number(r?.ratio, fallback.ratio), RANGE.ratio) * 2) / 2,
    pours: Math.round(clamp(number(r?.pours, fallback.pours), RANGE.pours)),
    stir: Math.round(clamp(number(r?.stir, fallback.stir), RANGE.stir)),
    roast: ok && ROASTS[r.roast] ? r.roast : fallback.roast,
  };
}

const defaultStorage = () => { try { return globalThis.localStorage; } catch { return null; } };

export function load(storage = defaultStorage()) {
  let raw;
  try { raw = JSON.parse(storage?.getItem(STORAGE_KEY) ?? 'null'); } catch { return; }
  if (!raw || typeof raw !== 'object') return;

  state.clickUm = clamp(Number(raw.clickUm) || CLICK_UM, [10, 45]);
  state.grindUnit = raw.grindUnit === 'um' ? 'um' : 'clicks';
  const { snap } = units();
  state.base = sanitizeRecipe(raw.base, START, snap);
  state.plan = sanitizeRecipe(raw.plan, START, snap);

  state.taste = TASTE_ANCHORS.some((t) => t.id === raw.taste) ? raw.taste : null;
  state.tastePending = !!raw.tastePending;
  if (raw.anchor && Number.isFinite(Number(raw.anchor.ey))) {
    state.anchor = { recipe: sanitizeRecipe(raw.anchor.recipe, START, snap), ey: Number(raw.anchor.ey) };
  } else if (state.taste) {
    state.anchor = { recipe: { ...state.base }, ey: tasteEy(state.taste) };   // saved by an older version
  }

  state.tf = clamp(Number(raw.tf) || 1, [0.5, 2]);
  state.gf = clamp(Number(raw.gf) || 1, [0.5, 2]);
  state.limit = clamp(Number(raw.limit) || 410, [300, 600]);
  state.water = clamp(Math.round(Number(raw.water)) || 250, WATER_RANGE);
  state.intensity = ['small', 'medium', 'large'].includes(raw.intensity) ? raw.intensity : 'medium';
  state.goal = GOALS[raw.goal] ? raw.goal : null;
  state.introDone = !!raw.introDone;
  state.detail = !!raw.detail;
  state.editOpen = state.introDone ? !!raw.editOpen : true;
}

export function save(storage = defaultStorage()) {
  try { storage?.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* private mode */ }
}

// ── Actions ──────────────────────────────────────────────────────────────

const clearTransient = () => { session.preview = null; session.applied = null; };

/** Change settings of the plan (manual edit). */
export function setPlan(patch) {
  Object.assign(state.plan, patch);
  clearTransient();
}

/** Use an option's recipe as the plan; remember the plan before it so it can be undone. */
export function applyOption(key, recipe) {
  session.applied = { key, prev: session.applied ? session.applied.prev : { ...state.plan } };
  state.plan = { ...recipe };
  session.preview = null;
}

export function undoApplied() {
  if (session.applied) state.plan = { ...session.applied.prev };
  clearTransient();
}

/** Describe the saved brew's taste on the sour–bitter scale (1–5). */
export function setTaste(index) {
  const t = TASTE_ANCHORS[index - 1];
  state.taste = t.id;
  state.tastePending = true;
  state.anchor = { recipe: { ...state.base }, ey: t.ey };
}

export function clearTaste() {
  state.taste = null; state.anchor = null; state.tastePending = false;
}

/**
 * Make the plan the current brew. A taste the user has just given describes this recipe; otherwise
 * the new brew is untasted, so its taste is cleared. Either way the map stays where it is.
 */
export function saveBase() {
  const next = { ...state.plan };
  if (state.tastePending && state.taste) state.anchor = { recipe: next, ey: tasteEy(state.taste) };
  else state.taste = null;
  state.tastePending = false;
  state.base = next;
  state.introDone = true;
  state.editOpen = false;
  clearTransient();
}

export function discardPlan() {
  state.plan = { ...state.base };
  clearTransient();
}

export function setGrindUnit(unit) {
  state.grindUnit = unit;
  snapRecipes();
}

export function setClickUm(um) {
  state.clickUm = um;
  snapRecipes();
}

function snapRecipes() {
  const { snap } = units();
  state.plan.grind = snap(state.plan.grind);
  state.base.grind = snap(state.base.grind);
  session.applied = null;
}

export function setGoal(id) { state.goal = state.goal === id ? null : id; clearTransient(); }
export function setIntensity(level) { state.intensity = level; clearTransient(); }
export function setWater(grams) { if (Number.isFinite(grams)) state.water = clamp(Math.round(grams), WATER_RANGE); }
export function tune(key, value) { state[key] = value; session.applied = null; }
export function toggleDetail() { state.detail = !state.detail; }
export function toggleEdit() { state.editOpen = !state.editOpen; }

/** Everything about the brew: what "reset" brings back to the defaults. */
const BREW_FIELDS = ['base', 'plan', 'taste', 'anchor', 'tastePending', 'water', 'goal', 'intensity', 'introDone', 'editOpen'];
const pick = (source) => Object.fromEntries(BREW_FIELDS.map((key) => [key, source[key]]));

/**
 * Back to the defaults: the brew, the water, the taste and the goal. The fine-tuning (sensitivities,
 * clogging limit, click size, grind unit) and the Details switch are about the user's equipment and
 * preferences, so they stay. The previous state is kept so that the reset can be undone.
 */
export function resetBrew() {
  session.beforeReset = structuredClone(pick(state));
  Object.assign(state, pick(initialState()));
  clearTransient();
}

export function undoReset() {
  if (!session.beforeReset) return;
  Object.assign(state, session.beforeReset);
  session.beforeReset = null;
  clearTransient();
}

/** Fine-tuning back to neutral. */
export function resetTuning() {
  const initial = initialState();
  Object.assign(state, { tf: initial.tf, gf: initial.gf, limit: initial.limit, clickUm: initial.clickUm });
  snapRecipes();
}
