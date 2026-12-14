/**
 * share.js: a recipe as a link, and back. Pure functions.
 *
 * The recipe travels in the part of the address after "#". Browsers never send that part to a
 * server, so nothing is uploaded: the link is the whole message. It carries the brew, the water, the
 * brew time and the taste, so the other person sees the same map you do. Everything read from a
 * link is validated like stored data.
 */
import { sanitizeRecipe, sanitizeFeedback, sanitizeWater, sanitizeName, sanitizeNotes, SHARED_NOTES_MAX } from './recipe.js';

export const SHARED_NAME = 'Shared recipe';

/*
 * The link is a short, readable list of fields joined by "~":
 *
 *   #1~Kenya~510~93~16.5~300~3~1~L~bl~~4:10
 *    │  │     │   │  │    │   │ │ │ │  │ └ brew time
 *    │  │     │   │  │    │   │ │ │ │  └ strength: w(eak), s(trong), or empty for fine
 *    │  │     │   │  │    │   │ │ │ └ taste: s(our) b(itter) g(ood) x(both), then l(ittle) or v(ery)
 *    │  │     │   │  │    │   │ │ └ roast: L(ight) M(edium) D(ark)
 *    │  │     │   │  │    │   │ └ stirring   └ pours   (then water in g, ratio, °C, grind in µm)
 *    │  └ name   └ version
 *
 * An optional last field carries the notes. Text fields are percent-encoded. Older links in the
 * `g=510&t=93&…` form still open.
 */
const ROAST_CODE = { light: 'L', medium: 'M', dark: 'D' };
const ROAST_NAME = Object.fromEntries(Object.entries(ROAST_CODE).map(([k, v]) => [v, k]));
const TASTE_CODE = { sour: 's', bitter: 'b', good: 'g', both: 'x' };
const TASTE_NAME = Object.fromEntries(Object.entries(TASTE_CODE).map(([k, v]) => [v, k]));
const STRENGTH_CODE = { weak: 'w', strong: 's' };
const STRENGTH_NAME = { w: 'weak', s: 'strong' };

const text = (v) => encodeURIComponent(v).replace(/~/g, '%7E').replace(/%3A/gi, ':');
const untext = (v) => { try { return decodeURIComponent(v); } catch { return ''; } };

/** `notes: true` adds the card's notes (cut at SHARED_NOTES_MAX characters). */
export function encodeShare({ name, brew, water, feedback, notes = '' }, { withNotes = false } = {}) {
  const taste = feedback.taste
    ? TASTE_CODE[feedback.taste] + (feedback.taste === 'sour' || feedback.taste === 'bitter' ? (feedback.degree === 'very' ? 'v' : 'l') : '')
    : '';
  const sent = withNotes ? notes.slice(0, SHARED_NOTES_MAX) : '';
  const fields = [
    '1', text(name ?? ''), Math.round(brew.grind), brew.temp, brew.ratio, water, brew.pours, brew.stir,
    ROAST_CODE[brew.roast] ?? 'L', taste, STRENGTH_CODE[feedback.strength] ?? '', feedback.time ?? '', sent ? text(sent) : '',
  ].map(String);
  while (fields.length > 8 && fields[fields.length - 1] === '') fields.pop();
  return fields.join('~');
}

const finite = (v) => v !== undefined && v !== '' && Number.isFinite(Number(v));

function decodeCompact(raw) {
  const f = raw.split('~');
  if (f[0] !== '1' || f.length < 6) return null;
  const [, name, g, t, c, w, p, s, r, taste = '', strength = '', time = '', notes = ''] = f;
  if (![g, t, c].every(finite)) return null;
  return {
    name: sanitizeName(untext(name), SHARED_NAME),
    brew: sanitizeRecipe({ grind: g, temp: t, ratio: c, pours: p, stir: s, roast: ROAST_NAME[r] }),
    water: sanitizeWater(w),
    feedback: sanitizeFeedback({
      taste: TASTE_NAME[taste[0]], degree: taste[1] === 'v' ? 'very' : 'little', strength: STRENGTH_NAME[strength], time,
    }),
    notes: sanitizeNotes(untext(notes)).slice(0, SHARED_NOTES_MAX),
  };
}

function decodeLegacy(raw) {
  const p = new URLSearchParams(raw);
  for (const key of ['g', 't', 'c']) if (!finite(p.get(key) ?? undefined)) return null;
  return {
    name: sanitizeName(p.get('n'), SHARED_NAME),
    brew: sanitizeRecipe({
      grind: p.get('g'), temp: p.get('t'), ratio: p.get('c'), pours: p.get('p'), stir: p.get('s'), roast: p.get('r'),
    }),
    water: sanitizeWater(p.get('w')),
    feedback: sanitizeFeedback({ taste: p.get('ta'), degree: p.get('d'), strength: p.get('st'), time: p.get('tm') }),
    notes: '',
  };
}

/** `{ name, brew, water, feedback, notes }`, or null when the text is not a shared recipe. */
export function decodeShare(input) {
  const raw = String(input ?? '').replace(/^#/, '');
  if (!raw) return null;
  return raw.startsWith('1~') ? decodeCompact(raw) : decodeLegacy(raw);
}
