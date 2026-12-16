// A shared fake DOM for the app tests. Deliberately strict: `children` behaves like an HTMLCollection
// (only `length` and indexes), so code that would fail in a browser fails here too.
import fs from 'node:fs';
const HTML = fs.readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');

export class El {
  get children() {
    const o = { length: this._kids.length };
    this._kids.forEach((k, i) => { o[i] = k; });
    return o;
  }
  constructor(id = '') {
    this.id = id; this._kids = []; this.listeners = {}; this.attrs = {}; this.dataset = {};
    this.value = ''; this.textContent = ''; this.innerHTML = ''; this.hidden = false; this.disabled = false; this.className = '';
    this.type = ''; this.style = { setProperty() {} };
  }
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  fire(t, ev = {}) { (this.listeners[t] || []).forEach((f) => f({ preventDefault() {}, ...ev })); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  replaceChildren(...c) { this._kids = c; }
  append(...c) { this._kids.push(...c); }
  focus() { this.focused = true; globalThis.document.activeElement = this; } scrollIntoView() { this.scrolled = true; } setPointerCapture() {}
  getBoundingClientRect() { return { width: 900, height: 620, left: 0, top: 0 }; }
  querySelector(sel) { return (this._q ||= {})[sel] ||= new El(sel); }
  /** All the text inside, like `textContent` in a browser. */
  get allText() { return this.textContent + this._kids.map((k) => (typeof k === 'string' ? k : k.allText)).join(''); }
  get title() { return this._title ?? ''; }
  set title(v) { this._title = v; }
}

/** Sets up the global DOM and starts the app. `seed` = the object stored in localStorage before the start. */
export async function loadApp(seed = null, { hash = '', share = null, storage = 'ok' } = {}) {
  const els = {}; const dataEls = {};
  globalThis.document = {
    getElementById: (id) => {
      if (!HTML.includes(`id="${id}"`)) throw new Error(`index.html has no element with id "${id}"`);
      return (els[id] ||= new El(id));
    },
    createElement: () => new El(),
    querySelectorAll: (sel) => {
      const m = /^\[data-([a-z]+)\]$/.exec(sel);
      if (!m) return [];
      const key = m[1];
      return (dataEls[key] ||= [...HTML.matchAll(new RegExp(`data-${key}="([^"]+)"`, 'g'))].map((x) => { const e = new El(); e.dataset[key] = x[1]; return e; }));
    },
    documentElement: new El('html'),
    activeElement: null,
  };
  const store = new Map();
  if (seed) store.set('kompas-v6', JSON.stringify(seed));
  // storage: 'ok', 'full' (writing throws, like a full or blocked store) or 'none' (the browser has no localStorage)
  globalThis.localStorage = storage === 'none' ? undefined : {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => { if (storage === 'full') throw new Error('QuotaExceededError'); store.set(k, v); },
  };
  const windowListeners = {};
  globalThis.window = { matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener: (t, f) => { (windowListeners[t] ||= []).push(f); } };
  const fireWindow = (t) => (windowListeners[t] || []).forEach((f) => f({}));
  globalThis.matchMedia = window.matchMedia;
  const copied = [];
  const nav = { clipboard: { writeText: async (text) => { copied.push(text); } } };
  if (share) nav.share = share;
  Object.defineProperty(globalThis, 'navigator', { value: nav, configurable: true, writable: true });
  globalThis.location = { hash, href: `https://example.test/coffee/${hash}`, origin: 'https://example.test', pathname: '/coffee/' };
  globalThis.history = { replaceState: (_s, _t, url) => { globalThis.location.href = url; globalThis.location.hash = ''; } };

  await import('../docs/js/main.js');
  const $ = (id) => (id === 'layer-static' || id === 'layer-overlay' ? els.chart.querySelector('#' + id) : els[id]);
  const pick = (key, value) => document.querySelectorAll(`[data-${key}]`).find((b) => b.dataset[key] === value);
  return { $, store, pick, copied, fireWindow };
}
