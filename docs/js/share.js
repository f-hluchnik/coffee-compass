/**
 * share.js: a recipe as a link, and back. Pure functions.
 *
 * The recipe travels in the part of the address after "#". Browsers never send that part to a
 * server, so nothing is uploaded: the link is the whole message. It carries the brew, the water, the
 * brew time and the taste, so the other person sees the same map you do. Everything read from a
 * link is validated like stored data.
 */
import { sanitizeRecipe, sanitizeFeedback, sanitizeWater, sanitizeName, sanitizeNotes } from './recipe.js';

export const SHARED_NAME = 'Shared recipe';

/*
 * A link is a short code, meant to be pasted into a message or a notes app, not read:
 *
 *   #AQKWXl0BLAEuAAACAQQBCg…
 *
 * It is the recipe packed into bytes (12 bytes of numbers, then the name, then the notes if they
 * are included), written in URL-safe base64. A recipe without notes is about 30 characters.
 * Older links in the `g=510&t=93&…` form still open.
 *
 *   byte 0      version (1)
 *   bytes 1-2   grind in µm        byte 3  water temperature °C     byte 4  ratio × 2
 *   bytes 5-6   water in g
 *   byte 7      pours (4 bits) · stirring (2 bits) · roast (2 bits)
 *   byte 8      taste (3 bits) · degree (1 bit) · strength (2 bits)
 *   bytes 9-10  brew time in seconds (0 = none)
 *   byte 11     length of the name in bytes, then the name, then the notes up to the end
 */
const VERSION = 1;
const ROASTS = ['light', 'medium', 'dark'];
const TASTES = [null, 'sour', 'bitter', 'good', 'both'];
const STRENGTHS = ['ok', 'weak', 'strong'];
const HEADER = 12;

const bytesToText = (b) => new TextDecoder().decode(b);
const toBase64Url = (bytes) => {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64Url = (text) => {
  if (!/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try { return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)); } catch { return null; }
};

/** `withNotes` adds the card's notes. */
export function encodeShare({ name, brew, water, feedback, notes = '' }, { withNotes = false } = {}) {
  const enc = new TextEncoder();
  const nameBytes = enc.encode(sanitizeName(name, '')).slice(0, 255);
  const noteBytes = withNotes ? enc.encode(sanitizeNotes(notes)) : new Uint8Array(0);
  const time = Math.max(0, Math.min(65535, parseSeconds(feedback.time)));
  const out = new Uint8Array(HEADER + nameBytes.length + noteBytes.length);
  const u16 = (at, v) => { out[at] = v >> 8; out[at + 1] = v & 255; };
  out[0] = VERSION;
  u16(1, Math.round(brew.grind));
  out[3] = brew.temp;
  out[4] = Math.round(brew.ratio * 2);
  u16(5, water);
  out[7] = (brew.pours << 4) | (brew.stir << 2) | Math.max(0, ROASTS.indexOf(brew.roast));
  out[8] = (Math.max(0, TASTES.indexOf(feedback.taste)) << 5) | ((feedback.degree === 'very' ? 1 : 0) << 4)
    | (Math.max(0, STRENGTHS.indexOf(feedback.strength)) << 2);
  u16(9, time);
  out[11] = nameBytes.length;
  out.set(nameBytes, HEADER);
  out.set(noteBytes, HEADER + nameBytes.length);
  return toBase64Url(out);
}

function parseSeconds(t) {
  const m = /^(\d+):(\d\d)$/.exec(t ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

function decodePacked(raw) {
  const b = fromBase64Url(raw);
  if (!b || b.length < HEADER || b[0] !== VERSION) return null;
  const u16 = (at) => (b[at] << 8) | b[at + 1];
  const nameEnd = HEADER + b[11];
  if (nameEnd > b.length) return null;
  const taste = TASTES[b[8] >> 5];
  const seconds = u16(9);
  return {
    name: sanitizeName(bytesToText(b.slice(HEADER, nameEnd)), SHARED_NAME),
    brew: sanitizeRecipe({
      grind: u16(1), temp: b[3], ratio: b[4] / 2, pours: b[7] >> 4, stir: (b[7] >> 2) & 3, roast: ROASTS[b[7] & 3],
    }),
    water: sanitizeWater(u16(5)),
    feedback: sanitizeFeedback({
      taste: taste ?? null, degree: (b[8] >> 4) & 1 ? 'very' : 'little', strength: STRENGTHS[(b[8] >> 2) & 3],
      time: seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '',
    }),
    notes: sanitizeNotes(bytesToText(b.slice(nameEnd))),
  };
}

const finite = (v) => v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v));

function decodeLegacy(raw) {
  const p = new URLSearchParams(raw);
  for (const key of ['g', 't', 'c']) if (!finite(p.get(key))) return null;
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
  return raw.includes('=') ? decodeLegacy(raw) : decodePacked(raw);
}
