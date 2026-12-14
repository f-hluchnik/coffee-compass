/**
 * recipe.js: what a recipe card holds, and the one place that validates it. Used for what comes
 * out of localStorage and for what comes in through a shared link: both are untrusted input.
 */
import { RANGE, ROASTS, DEFAULT_RECIPE } from './model.js';
import { parseTime, formatTime } from './advice.js';
import { clamp } from './util.js';

export const START = Object.freeze({ ...DEFAULT_RECIPE, grind: 660, temp: 94, ratio: 15 });
export const WATER_RANGE = [50, 1000];
export const WATER_DEFAULT = 300;
export const NAME_MAX = 40;
export const NOTES_MAX = 2000;
export const SHARED_NOTES_MAX = 1000;     // what one link may carry
export const MAX_RECIPES = 500;          // only a guard against a corrupt store, not a limit for people

export const noFeedback = () => ({ taste: null, degree: 'little', strength: 'ok', time: '' });

const number = (v, fallback) => (v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : fallback);

export function sanitizeRecipe(r) {
  return {
    grind: clamp(number(r?.grind, START.grind), RANGE.grind),
    temp: Math.round(clamp(number(r?.temp, START.temp), RANGE.temp)),
    ratio: Math.round(clamp(number(r?.ratio, START.ratio), RANGE.ratio) * 2) / 2,
    pours: Math.round(clamp(number(r?.pours, START.pours), RANGE.pours)),
    stir: Math.round(clamp(number(r?.stir, START.stir), RANGE.stir)),
    roast: ROASTS[r?.roast] ? r.roast : START.roast,
  };
}

export function sanitizeFeedback(f) {
  const seconds = parseTime(typeof f?.time === 'string' ? f.time : '');
  return {
    taste: ['sour', 'good', 'bitter', 'both'].includes(f?.taste) ? f.taste : null,
    degree: f?.degree === 'very' ? 'very' : 'little',
    strength: ['weak', 'ok', 'strong'].includes(f?.strength) ? f.strength : 'ok',
    time: seconds ? formatTime(seconds) : '',
  };
}

export const sanitizeWater = (v) => clamp(Math.round(number(v, WATER_DEFAULT)), WATER_RANGE);

/** Notes are free text, shown as text only. Line breaks stay; control characters go. */
export function sanitizeNotes(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, NOTES_MAX);
}

/** Names are shown as text only, never as markup. */
export function sanitizeName(v, fallback) {
  const name = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, NAME_MAX) : '';
  return name || fallback;
}

let counter = 0;
export const newId = () => `r${Date.now().toString(36)}${(counter++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export const newRecipe = (name, over = {}) => ({
  id: newId(), name, brew: { ...START }, water: WATER_DEFAULT, feedback: noFeedback(), notes: '', ...over,
});
