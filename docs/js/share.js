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
 *   #kq3vTn_8aQ
 *
 * The brew, water, taste and time are packed into 56 bits (7 bytes) and written in URL-safe
 * base64, which is 10 characters. A name is added only when you gave the card one of your own, and
 * notes only when you ticked the box. Nothing is looked up anywhere: the code is the recipe. (A
 * shorter code than this would need a server that remembers recipes, and this app sends nothing
 * anywhere.) Older links in the `g=510&t=93&…` form still open.
 *
 *   2 bits version (0b10) · 1 bit has-name · 1 bit has-notes
 *   10 grind µm − 300 · 10 water g − 50 · 4 temp − 85 · 5 (ratio − 12) × 2 · 3 pours − 1 · 2 stirring · 2 roast
 *   3 taste · 1 degree · 2 strength · 10 brew time in seconds
 *   then, if flagged: 1 byte name length + the name, then the notes up to the end (UTF-8)
 */
const VERSION = 0b10;
const ROASTS = ['light', 'medium', 'dark'];
const TASTES = [null, 'sour', 'bitter', 'good', 'both'];
const STRENGTHS = ['ok', 'weak', 'strong'];
const FIELDS = 56;                                 // bits of numbers
const AUTO_NAME = /^Recipe \d+( copy( \(\d+\))?)?$/;      // names the app made up are not worth sending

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

/** Writes and reads fields of a given number of bits, most significant bit first. */
function bitsWriter() {
  const bits = [];
  return {
    put(value, size) { for (let i = size - 1; i >= 0; i--) bits.push((Math.max(0, value) >> i) & 1); },
    bytes() {
      const out = new Uint8Array(bits.length / 8);
      bits.forEach((bit, i) => { out[i >> 3] |= bit << (7 - (i & 7)); });
      return out;
    },
  };
}
function bitsReader(bytes) {
  let at = 0;
  return { get(size) { let v = 0; for (let i = 0; i < size; i++, at++) v = (v << 1) | ((bytes[at >> 3] >> (7 - (at & 7))) & 1); return v; } };
}

const upTo = (v, max) => Math.min(max, Math.max(0, Math.round(v)));

/** `withNotes` adds the card's notes. */
export function encodeShare({ name, brew, water, feedback, notes = '' }, { withNotes = false } = {}) {
  const enc = new TextEncoder();
  const own = sanitizeName(name, '');
  const nameBytes = own && !AUTO_NAME.test(own) ? enc.encode(own).slice(0, 255) : new Uint8Array(0);
  const noteBytes = withNotes ? enc.encode(sanitizeNotes(notes)) : new Uint8Array(0);
  const w = bitsWriter();
  w.put(VERSION, 2);
  w.put(nameBytes.length ? 1 : 0, 1);
  w.put(noteBytes.length ? 1 : 0, 1);
  w.put(upTo(brew.grind - 300, 1023), 10);
  w.put(upTo(water - 50, 1023), 10);
  w.put(upTo(brew.temp - 85, 15), 4);
  w.put(upTo((brew.ratio - 12) * 2, 31), 5);
  w.put(upTo(brew.pours - 1, 7), 3);
  w.put(upTo(brew.stir, 3), 2);
  w.put(Math.max(0, ROASTS.indexOf(brew.roast)), 2);
  w.put(Math.max(0, TASTES.indexOf(feedback.taste)), 3);
  w.put(feedback.degree === 'very' ? 1 : 0, 1);
  w.put(Math.max(0, STRENGTHS.indexOf(feedback.strength)), 2);
  w.put(upTo(parseSeconds(feedback.time), 1023), 10);
  const head = w.bytes();
  const out = new Uint8Array(head.length + (nameBytes.length ? 1 + nameBytes.length : 0) + noteBytes.length);
  out.set(head);
  let at = head.length;
  if (nameBytes.length) { out[at++] = nameBytes.length; out.set(nameBytes, at); at += nameBytes.length; }
  out.set(noteBytes, at);
  return toBase64Url(out);
}

function parseSeconds(t) {
  const m = /^(\d+):(\d\d)$/.exec(t ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

function decodePacked(raw) {
  const b = fromBase64Url(raw);
  const head = FIELDS / 8;
  if (!b || b.length < head) return null;
  const r = bitsReader(b);
  if (r.get(2) !== VERSION) return null;
  const hasName = r.get(1), hasNotes = r.get(1);
  const grind = r.get(10) + 300, water = r.get(10) + 50, temp = r.get(4) + 85, ratio = r.get(5) / 2 + 12;
  const pours = r.get(3) + 1, stir = r.get(2), roast = ROASTS[r.get(2)];
  const taste = TASTES[r.get(3)], very = r.get(1), strength = STRENGTHS[r.get(2)], seconds = r.get(10);
  let at = head;
  let name = '';
  if (hasName) {
    const length = b[at++];
    if (!length || at + length > b.length) return null;
    name = bytesToText(b.slice(at, at + length));
    at += length;
  }
  if (!hasNotes && at !== b.length) return null;
  return {
    name: sanitizeName(name, SHARED_NAME),
    brew: sanitizeRecipe({ grind, temp, ratio, pours, stir, roast }),
    water: sanitizeWater(water),
    feedback: sanitizeFeedback({
      taste: taste ?? null, degree: very ? 'very' : 'little', strength,
      time: seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '',
    }),
    notes: hasNotes ? sanitizeNotes(bytesToText(b.slice(at))) : '',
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
