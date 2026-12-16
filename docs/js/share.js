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
 * A link is a short code, meant to be pasted into a message or a notes app:
 *
 *   #kebola-tuminu-radesa             a recipe
 *   #Kenya-AA-kebola-tuminu-radesa    the same, with a name
 *
 * The brew, water, taste and time are packed into 56 bits (7 bytes) and written as nine
 * pronounceable syllables (16 consonants x 5 vowels, 80 per syllable), in groups of three. The name
 * is not encoded at all: it is written in front, as words joined by hyphens (so punctuation and
 * double spaces do not survive, and the other person gets "Kenya AA"; letters with accents are
 * kept as they are, a browser percent-encodes them in the address bar and we decode them). The code is always the last
 * nine syllables. Letters only, case in the code does not matter, hyphens in the code are optional.
 * Notes, if you ticked the box, follow after a "." in URL-safe base64. Nothing is looked up
 * anywhere: the code is the recipe. (A shorter code would need a server that remembers recipes, and
 * this app sends nothing anywhere.) Older links in the `g=510&t=93&…` form still open.
 *
 *   2 bits version (0b10) · 1 bit reserved (0) · 1 bit has-notes
 *   10 grind µm − 300 · 10 water g − 50 · 4 temp − 85 · 5 (ratio − 12) × 2 · 3 pours − 1 · 2 stirring · 2 roast
 *   3 taste · 1 degree · 2 strength · 10 brew time in seconds
 */
const VERSION = 0b10;
const ROASTS = ['light', 'medium', 'dark'];
const TASTES = [null, 'sour', 'bitter', 'good', 'both'];
const STRENGTHS = ['ok', 'weak', 'strong'];
const FIELDS = 56;                                 // bits of numbers
const CONSONANTS = 'bdfghjklmnprstvz';
const VOWELS = 'aeiou';
const MIN_SYLLABLES = 9;                           // 80^9 > 2^56
const SYLLABLE = '[bdfghjklmnprstvz][aeiou]';
const CODE_AT_END = new RegExp(`(?:^|-)((?:${SYLLABLE}-?){9})$`, 'i');   // the code is always the last nine syllables
const AUTO_NAME = /^Recipe \d+( (\(copy\)|copy)( \(\d+\))?)?$/;      // names the app made up are not worth sending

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

/** Bytes as syllables like "kebola-tuminu-radesa" (a leading 1 keeps the length), and back (null when it is not such a code). */
function toSyllables(bytes) {
  let n = 1n;
  for (const b of bytes) n = (n << 8n) | BigInt(b);
  const out = [];
  for (; n > 0n; n /= 80n) {
    const d = Number(n % 80n);
    out.unshift(CONSONANTS[Math.floor(d / 5)] + VOWELS[d % 5]);
  }
  return out.join('').match(/.{1,6}/g).join('-');
}
function fromSyllables(text) {
  const letters = text.toLowerCase().replace(/[-\s]/g, '');
  if (!/^([bdfghjklmnprstvz][aeiou])+$/.test(letters) || letters.length < MIN_SYLLABLES * 2) return null;
  let n = 0n;
  for (let i = 0; i < letters.length; i += 2) n = n * 80n + BigInt(CONSONANTS.indexOf(letters[i]) * 5 + VOWELS.indexOf(letters[i + 1]));
  const bytes = [];
  for (; n > 1n; n >>= 8n) bytes.unshift(Number(n & 255n));
  return n === 1n ? Uint8Array.from(bytes) : null;
}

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
  const slug = own && !AUTO_NAME.test(own) ? own.split(/[^\p{L}\p{N}]+/u).filter(Boolean).join('-') : '';
  const noteBytes = withNotes ? enc.encode(sanitizeNotes(notes)) : new Uint8Array(0);
  const w = bitsWriter();
  w.put(VERSION, 2);
  w.put(0, 1);                                   // reserved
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
  return (slug ? `${slug}-` : '') + toSyllables(head) + (noteBytes.length ? `.${toBase64Url(noteBytes)}` : '');
}

function parseSeconds(t) {
  const m = /^(\d+):(\d\d)$/.exec(t ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

function decodePacked(raw) {
  const dot = raw.indexOf('.');
  const front = dot < 0 ? raw : raw.slice(0, dot);
  const found = CODE_AT_END.exec(front);
  if (!found) return null;
  const slug = front.slice(0, found.index);
  const b = fromSyllables(found[1]);
  const noteBytes = dot < 0 ? new Uint8Array(0) : fromBase64Url(raw.slice(dot + 1));
  const head = FIELDS / 8;
  if (!b || !noteBytes || b.length !== head) return null;
  const r = bitsReader(b);
  if (r.get(2) !== VERSION) return null;
  const reserved = r.get(1), hasNotes = r.get(1);
  if (reserved) return null;
  const grind = r.get(10) + 300, water = r.get(10) + 50, temp = r.get(4) + 85, ratio = r.get(5) / 2 + 12;
  const pours = r.get(3) + 1, stir = r.get(2), roast = ROASTS[r.get(2)];
  const taste = TASTES[r.get(3)], very = r.get(1), strength = STRENGTHS[r.get(2)], seconds = r.get(10);
  if (hasNotes !== (noteBytes.length ? 1 : 0)) return null;
  let name = '';
  try { name = decodeURIComponent(slug).replace(/-+/g, ' ').trim(); } catch { /* a damaged name is just left out */ }
  return {
    name: sanitizeName(name, SHARED_NAME),
    brew: sanitizeRecipe({ grind, temp, ratio, pours, stir, roast }),
    water: sanitizeWater(water),
    feedback: sanitizeFeedback({
      taste: taste ?? null, degree: very ? 'very' : 'little', strength,
      time: seconds ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}` : '',
    }),
    notes: sanitizeNotes(bytesToText(noteBytes)),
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
  return raw.includes('=') ? decodeLegacy(raw) : decodePacked(raw.trim().replace(/\s+/g, '-'));
}
