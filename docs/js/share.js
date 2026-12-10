/**
 * share.js: a recipe as a link, and back. Pure functions.
 *
 * The recipe travels in the part of the address after "#". Browsers never send that part to a
 * server, so nothing is uploaded: the link is the whole message. It carries the brew, the water, the
 * brew time and the taste, so the other person sees the same map you do. Everything read from a
 * link is validated like stored data.
 */
import { sanitizeRecipe, sanitizeFeedback, sanitizeWater, sanitizeName } from './recipe.js';

export const SHARED_NAME = 'Shared recipe';

export function encodeShare({ name, brew, water, feedback }) {
  const p = new URLSearchParams();
  p.set('g', String(Math.round(brew.grind)));      // grind in µm, so another grinder setting is not assumed
  p.set('t', String(brew.temp));
  p.set('c', String(brew.ratio));
  p.set('w', String(water));
  p.set('p', String(brew.pours));
  p.set('s', String(brew.stir));
  p.set('r', brew.roast);
  if (feedback.taste) {
    p.set('ta', feedback.taste);
    if (feedback.taste === 'sour' || feedback.taste === 'bitter') p.set('d', feedback.degree);
  }
  if (feedback.strength !== 'ok') p.set('st', feedback.strength);
  if (feedback.time) p.set('tm', feedback.time);
  if (name) p.set('n', name);
  return p.toString().replace('%3A', ':');
}

/** `{ name, brew, water, feedback }`, or null when the text is not a shared recipe. */
export function decodeShare(text) {
  const raw = String(text ?? '').replace(/^#/, '');
  if (!raw) return null;
  const p = new URLSearchParams(raw);
  for (const key of ['g', 't', 'c']) if (!Number.isFinite(Number(p.get(key))) || p.get(key) === null || p.get(key) === '') return null;
  return {
    name: sanitizeName(p.get('n'), SHARED_NAME),
    brew: sanitizeRecipe({
      grind: p.get('g'), temp: p.get('t'), ratio: p.get('c'), pours: p.get('p'), stir: p.get('s'), roast: p.get('r'),
    }),
    water: sanitizeWater(p.get('w')),
    feedback: sanitizeFeedback({ taste: p.get('ta'), degree: p.get('d'), strength: p.get('st'), time: p.get('tm') }),
  };
}
