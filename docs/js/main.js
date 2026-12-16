/** Entry point: renders the app and wires user input to the store. */
import { RANGE, STIR_LEVELS } from './model.js';
import { compensate, formatTime, parseTime } from './advice.js';
import * as store from './store.js';
import { createChart } from './chart/index.js';
import { $, h } from './ui/dom.js';
import { initTheme } from './ui/theme.js';
import { signed } from './util.js';
import { encodeShare, decodeShare } from './share.js';
import { NOTES_MAX } from './recipe.js';

const { state, session, units, dose, cur } = store;
const chart = createChart($('chart'), $('chart-host'));

/** Dots under a slider mark the values it can take; the track is filled up to the value (CSS reads --f). */
function dots(id, { min, max, step, labelEvery = 0, format = String }) {
  const nodes = [];
  const count = Math.round((max - min) / step);
  for (let i = 0; i <= count; i++) {
    const value = min + i * step;
    const at = ((value - min) / (max - min)).toFixed(4);
    const dot = h('i'); dot.style.setProperty('--f', at); nodes.push(dot);
    if (labelEvery && i % labelEvery === 0) {
      const label = h('b', { text: format(value) }); label.style.setProperty('--f', at); nodes.push(label);
    }
  }
  $(id).replaceChildren(...nodes);
}
let dotsKey = '';
function renderDots() {
  const key = `${units().inClicks}|${state.clickUm}`;
  if (key === dotsKey) return;                      // only the grind dots depend on the unit
  dotsKey = key;
  dots('temp-dots', { min: 85, max: 100, step: 1, labelEvery: 5, format: (v) => `${v}°` });
  dots('ratio-dots', { min: 12, max: 20, step: 0.5, labelEvery: 2, format: (v) => `1:${v}` });
  if (units().inClicks) dots('grind-dots', { min: Math.ceil(RANGE.grind[0] / state.clickUm), max: Math.floor(RANGE.grind[1] / state.clickUm), step: 1, labelEvery: 5 });
  else dots('grind-dots', { min: RANGE.grind[0], max: RANGE.grind[1], step: 50, labelEvery: 4 });
}
function fillTrack(input) {
  const [lo, hi, v] = [Number(input.min), Number(input.max), Number(input.value)];
  if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo && Number.isFinite(v)) input.style.setProperty('--f', ((v - lo) / (hi - lo)).toFixed(4));
}

const clicks = (n) => `${n} ${Math.abs(n) === 1 ? 'click' : 'clicks'}`;
const grindText = (um) => (units().inClicks ? clicks(Math.round(units().clicks(um))) : `${Math.round(um)} µm`);

/** What differs between what was brewed and an option, as `{ label, change, note }` lines (plain text, no markup). */
function changes(brew, to) {
  const lines = [];
  if (to.ratio !== brew.ratio) lines.push({ label: 'Coffee', change: `${dose(brew.ratio).toFixed(1)} → ${dose(to.ratio).toFixed(1)} g`, note: `water stays ${cur().water} g` });
  if (to.grind !== brew.grind) {
    const d = units().inClicks ? Math.round((to.grind - brew.grind) / state.clickUm) : Math.round(to.grind - brew.grind);
    const size = units().inClicks ? clicks(Math.abs(d)) : `${Math.abs(d)} µm`;
    lines.push({ label: 'Grind', change: `${grindText(brew.grind)} → ${grindText(to.grind)}`, note: `${size} ${d > 0 ? 'coarser' : 'finer'}` });
  }
  if (to.temp !== brew.temp) lines.push({ label: 'Water', change: `${brew.temp} → ${to.temp} °C` });
  if (to.stir !== brew.stir) lines.push({ label: 'Stirring', change: `${STIR_LEVELS[brew.stir].name} → ${STIR_LEVELS[to.stir].name}` });
  if (to.pours !== brew.pours) lines.push({ label: 'Pours', change: `${brew.pours} → ${to.pours}` });
  return lines;
}

const TASTE_WORD = { sour: 'sour', good: 'good', bitter: 'bitter', both: 'sour + bitter' };
const summary = (r) => [grindText(r.brew.grind), `${r.brew.temp} °C`, `1:${r.brew.ratio}`, TASTE_WORD[r.feedback.taste]].filter(Boolean).join(' · ');

let cardsKey = '';
let editingId = null;                               // the card whose name is being typed
function renderRecipes() {
  const active = cur();
  const key = JSON.stringify([active.id, editingId, units().inClicks, state.clickUm, state.recipes.map((r) => [r.id, r.name, summary(r)])]);
  if (key !== cardsKey) {                           // the cards show a summary of each recipe, so they follow it; focus is put back after a click
    cardsKey = key;
    $('recipe-cards').replaceChildren(...state.recipes.map((r) => {
      if (r.id === editingId) return nameEditor(r);
      const card = h('button', { className: 'rcard', type: 'button', aria: { pressed: r.id === active.id } },
        h('span', { className: 'rcard-name', text: r.name }), h('span', { className: 'rcard-sub', text: summary(r) }));
      if (r.id === active.id) card.title = 'Click to rename';
      card.addEventListener('click', () => {
        if (r.id === active.id) editingId = r.id;      // a second click on the open card renames it
        else { store.select(r.id); timeText = ''; }
        render();
        const next = $('recipe-cards').querySelector(r.id === editingId ? 'input' : '[aria-pressed="true"]');
        next?.focus();
        if (r.id === editingId) next?.select?.();                 // typing replaces the old name
      });
      return card;
    }));
  }
  renderNotes(active);
  $('recipe-del').disabled = state.recipes.length < 2;
  $('recipe-del').title = state.recipes.length < 2 ? 'Keep at least one recipe' : 'Delete this recipe (you can undo)';
}

let notesFor = null;
function renderNotes(active) {
  const box = $('notes');
  if (document.activeElement !== box) box.value = active.notes;
  if (notesFor !== active.id) { notesFor = active.id; $('notes-box').open = Boolean(active.notes); }   // a card with notes opens them
  $('notes-count').textContent = `${active.notes.length} / ${NOTES_MAX} characters`;
  $('notes-summary').textContent = active.notes ? 'Notes' : 'Add notes';
  $('share-notes-row').hidden = !active.notes;
}

/** The open card turned into a text field: Enter or leaving it saves, Escape cancels. */
function nameEditor(r) {
  const input = h('input', { className: 'text-input rcard rcard-edit', type: 'text' });
  input.value = r.name;
  input.maxLength = 40;
  input.setAttribute('aria-label', 'Recipe name');
  let done = false;
  const finish = (save) => {
    if (done) return;
    done = true;
    editingId = null;
    if (save) store.rename(input.value);
    render();
    $('recipe-cards').querySelector('[aria-pressed="true"]')?.focus();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault?.(); finish(true); }
    if (e.key === 'Escape') finish(false);
  });
  input.addEventListener('blur', () => finish(true));
  return input;
}

function renderControls() {
  const { brew, feedback } = cur();
  const u = units();
  renderDots();
  Object.assign($('grind'), u.inClicks
    ? { min: Math.ceil(RANGE.grind[0] / state.clickUm), max: Math.floor(RANGE.grind[1] / state.clickUm), step: 1 }
    : { min: RANGE.grind[0], max: RANGE.grind[1], step: 10 });
  $('grind').value = u.inClicks ? Math.round(u.clicks(brew.grind)) : brew.grind;
  $('temp').value = brew.temp;
  $('ratio').value = brew.ratio;
  $('grind-o').textContent = grindText(brew.grind);
  $('temp-o').textContent = `${brew.temp} °C`;
  $('ratio-o').textContent = `1 : ${brew.ratio}`;
  $('water').value = cur().water;
  $('recipe-line').textContent = `= ${dose().toFixed(1)} g coffee`;
  $('stir-help').textContent = STIR_LEVELS[brew.stir].desc;

  const press = (key, value) => document.querySelectorAll(`[data-${key}]`)
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset[key] === String(value))));
  press('roast', brew.roast);
  press('pours', brew.pours);
  press('stir', brew.stir);
  press('unit', state.grindUnit);
  press('taste', feedback.taste);
  press('degree', feedback.degree);
  press('strength', feedback.strength);
  $('degree-field').hidden = feedback.taste !== 'sour' && feedback.taste !== 'bitter';

  const seconds = parseTime(feedback.time);
  if (document.activeElement !== $('time') || !timeText) $('time').value = timeText || (seconds === null ? '' : formatTime(seconds));
  const [lo, hi] = store.timeRange();
  const status = store.status();
  const range = `${formatTime(lo)}–${formatTime(hi)}`;
  $('time-help').textContent = timeText ? 'Could not read that. Type minutes and seconds, like 3:15 or 315.' : status === 'unknown' ? `From first pour to last drip. Usual for a V60 with ${cur().water} g: ${range}.`
      : `${status === 'ok' ? 'In' : status === 'fast' ? 'Faster than' : 'Slower than'} the ${state.target ? 'target' : 'usual V60'} range ${range}${state.target ? '' : ` for ${cur().water} g`}.`;

  $('target').value = state.target;
  for (const id of ['tf', 'gf', 'limit', 'clickum']) $(id).value = id === 'clickum' ? state.clickUm : state[id];
  $('tf-o').textContent = `×${state.tf.toFixed(1)}`;
  $('gf-o').textContent = `×${state.gf.toFixed(1)}`;
  $('limit-o').textContent = grindText(state.limit);
  $('clickum-o').textContent = `${state.clickUm} µm`;
  $('toast').hidden = !session.undo;
  $('toast-text').textContent = session.undoText;
  watchToast();
  ['temp', 'grind', 'ratio', 'tf', 'gf', 'limit', 'clickum'].forEach((id) => fillTrack($(id)));
}

let timeText = '';                                   // a brew time that could not be read, shown back as typed

/** The undo offer stays for a few seconds, then goes away (and Undo with it). */
const TOAST_MS = 5000;
let toastFor = null;
let toastTimer = null;
function watchToast() {
  if (session.undo === toastFor) return;
  toastFor = session.undo;
  clearTimeout(toastTimer);
  if (!toastFor) return;
  const expire = () => {
    if (session.undo !== toastFor) return;
    if ($('toast').contains?.(document.activeElement)) { toastTimer = setTimeout(expire, TOAST_MS); toastTimer?.unref?.(); return; }   // someone is on Undo: wait
    store.dismissUndo(); render();
  };
  toastTimer = setTimeout(expire, TOAST_MS);
  toastTimer?.unref?.();
}

/** Updates a live region only when the text really changes, so a screen reader is not told the same thing again. */
const announced = {};
function announce(id, text) {
  if (announced[id] === text) return;
  announced[id] = text;
  $(id).textContent = text;
}

/** A rebuilt list loses keyboard focus: put it back on the same item. */
function refocus(selector, within) {
  within.querySelector?.(selector)?.focus();
}

function renderAdvice(a) {
  const box = $('options');
  const brew = store.shownBrew();
  $('advice-title').textContent = a ? a.headline : 'Your next cup';
  $('advice-why').textContent = a ? a.why : 'Pick how it tasted, and your next step shows up here.';
  $('advice-notes').textContent = a ? a.notes.join(' ') : '';
  $('brew-next').hidden = !a?.options.length;
  const selected = store.chosen(a);
  announce('advice-status', a ? `${a.headline}. ${a.why}${selected ? ` Selected: ${selected.title}.` : ''}` : '');
  box.replaceChildren(...(a?.options ?? []).map((option, i) => {
    const strength = Math.round((option.strengthRel - 1) * 100);
    const button = h('button', { className: 'choice', type: 'button', aria: { pressed: option.id === selected?.id }, dataset: { option: option.id } },
      h('span', { className: 'rank', text: i ? 'Alternative' : 'Recommended' }),
      h('span', { className: 'choice-title', text: option.title }),
      ...changes(brew, option.recipe).map((line) => h('span', {}, `${line.label} `, h('b', { text: line.change }), line.note ? ` (${line.note})` : '')),
      ...(Math.abs(strength) >= 2 ? [h('span', { className: 'fx', text: `About ${Math.abs(strength)}% ${strength > 0 ? 'stronger' : 'weaker'}` })] : []));
    button.addEventListener('click', () => { store.choose(option.id); render(); refocus(`[data-option="${option.id}"]`, box); });
    return button;
  }));
  $('one-only').hidden = (a?.options.length ?? 0) < 2;
}

function renderMap(a) {
  const model = store.currentModel();
  const base = store.shownBrew();
  const plan = session.explore ?? store.chosen(a)?.recipe ?? base;
  chart.render({
    model, base, plan, limit: state.limit, clickUm: state.clickUm, inClicks: units().inClicks,
    grindTag: grindText, compensate: Boolean(session.explore), detail: true,
  });

  const rate = model.solve.grind({ ...base, temp: base.temp + 1 }, model.ey(base)) - base.grind;
  const amount = units().inClicks ? `${(rate / state.clickUm).toFixed(1)} clicks` : `${Math.round(rate)} µm`;
  $('rule').textContent = `Same extraction, different grind: 1 °C hotter goes with about ${amount} coarser.`;

  $('explore-bar').hidden = !session.explore;
  if (!session.explore) { $('explore-text').textContent = ''; announce('map-status', ''); return; }
  const c = compensate(model, base, plan, { grindStep: units().step, limit: state.limit });
  const fixes = [c.grind !== null && `grind ${grindText(c.grind)}`, c.temp !== null && `water ${c.temp} °C`].filter(Boolean);
  const effect = Math.abs(c.dEy) < 0.25 ? 'about the same extraction' : `${signed(c.dEy)} points of extraction (${c.dEy > 0 ? 'toward bitter' : 'toward sour'})`;
  $('explore-text').textContent = `${grindText(plan.grind)} at ${plan.temp} °C: ${effect}.`
    + (Math.abs(c.dEy) >= 0.25 && fixes.length ? ` To cancel that, use ${fixes.join(' or ')}.` : '');
  announce('map-status', $('explore-text').textContent);
}

function render() {
  renderRecipes();
  renderControls();
  const a = store.advice();
  renderAdvice(a);
  renderMap(a);
  $('save-warning').hidden = store.save();
}

// ── Input ────────────────────────────────────────────────────────────────

const listen = (id, event, handler) => $(id).addEventListener(event, (e) => { handler(e); render(); });
const buttons = (key, handler) => document.querySelectorAll(`[data-${key}]`)
  .forEach((el) => el.addEventListener('click', () => { handler(el.dataset[key]); render(); }));
const value = (e) => parseFloat(e.target.value);

listen('temp', 'input', (e) => store.setBrew({ temp: value(e) }));
listen('grind', 'input', (e) => store.setBrew({ grind: units().inClicks ? value(e) * state.clickUm : value(e) }));
listen('ratio', 'input', (e) => store.setBrew({ ratio: value(e) }));
buttons('roast', (v) => store.setBrew({ roast: v }));
buttons('pours', (v) => store.setBrew({ pours: Number(v) }));
buttons('stir', (v) => store.setBrew({ stir: Number(v) }));
buttons('unit', (v) => store.setSetting('grindUnit', v));
buttons('taste', (v) => store.setFeedback({ taste: v }));
buttons('degree', (v) => store.setFeedback({ degree: v }));
buttons('strength', (v) => store.setFeedback({ strength: v }));
/** One field: "3:15", "3.15" or "315" all mean 3 minutes 15 seconds (the phone's number pad shows a "." or ","). */
function setTime(e) {
  const text = e.target.value.trim();
  const seconds = parseTime(text);
  timeText = text && seconds === null ? text : '';          // keep what was typed, and say it was not understood
  store.setFeedback({ time: seconds === null ? '' : formatTime(seconds) });
}
listen('time', 'change', setTime);
listen('target', 'change', (e) => store.setSetting('target', e.target.value.trim()));
listen('water', 'change', (e) => store.setWater(value(e)));
listen('water-minus', 'click', () => store.setWater(cur().water - 10));
listen('water-plus', 'click', () => store.setWater(cur().water + 10));
for (const id of ['tf', 'gf', 'limit']) listen(id, 'input', (e) => store.setSetting(id, value(e)));
listen('clickum', 'input', (e) => store.setSetting('clickUm', value(e)));
listen('brew-next', 'click', () => {
  const option = store.chosen(store.advice());
  const plain = option ? changes(store.shownBrew(), option.recipe).map((l) => `${l.label} ${l.change}`) : [];
  store.brewNext(plain.length ? `Next cup: ${plain.join(', ')}.` : undefined);
});
listen('recipe-new', 'click', () => store.addRecipe());
listen('recipe-dup', 'click', () => store.duplicate());
listen('recipe-del', 'click', () => store.remove());
listen('recipe-share', 'click', () => { shareRecipe(); });
listen('reset', 'click', () => store.resetRecipe());
listen('notes', 'input', (e) => store.setNotes(e.target.value));
listen('toast-undo', 'click', () => {
  store.undo();
  // the Undo button is about to disappear: keep keyboard focus somewhere sensible
  queueMicrotask(() => $('recipe-cards').querySelector('[aria-pressed="true"]')?.focus());
});
listen('explore-clear', 'click', () => store.explore(null));

// ── The map: drag the dot, tap, or use the arrow keys to explore ─────────

const svg = $('chart');
let dragging = false;
let tap = null;

function moveTo(e) {
  const from = session.explore ?? store.chosen()?.recipe ?? store.shownBrew();
  // The dot sits at the plan's equivalent grind (grind · k); invert that to get the real grind.
  const k = store.currentModel().shift(store.shownBrew(), from);
  const { grind, temp } = chart.pick(e.clientX, e.clientY, { grindStep: 1, tempStep: 1 });
  store.explore({ grind: units().snap(grind / k), temp });
  render();
}
const endDrag = () => { dragging = false; tap = null; svg.setAttribute('data-drag', 'false'); };
const startDrag = (e) => { dragging = true; svg.setAttribute('data-drag', 'true'); svg.setPointerCapture(e.pointerId); };

// Touch must still be able to scroll: it drags only from the dot; elsewhere a tap moves and a swipe scrolls.
svg.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.pointerType === 'pen') {
    if (chart.nearPlan(e.clientX, e.clientY)) startDrag(e);
    else tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
    return;
  }
  startDrag(e);
  moveTo(e);
});
svg.addEventListener('pointermove', (e) => { if (dragging) moveTo(e); });
svg.addEventListener('pointerup', (e) => {
  if (tap && tap.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10) moveTo(e);
  endDrag();
});
svg.addEventListener('pointercancel', endDrag);
svg.addEventListener('touchstart', (e) => {
  const [t] = e.touches;
  if (e.touches.length === 1 && chart.nearPlan(t.clientX, t.clientY)) e.preventDefault();
}, { passive: false });
svg.addEventListener('touchmove', (e) => { if (dragging) e.preventDefault(); }, { passive: false });
svg.addEventListener('keydown', (e) => {
  const plan = session.explore ?? store.chosen()?.recipe ?? store.shownBrew();
  const u = units();
  const move = {
    ArrowLeft: { grind: u.snap(plan.grind - u.step) },
    ArrowRight: { grind: u.snap(plan.grind + u.step) },
    ArrowUp: { temp: Math.min(RANGE.temp[1], plan.temp + 1) },
    ArrowDown: { temp: Math.max(RANGE.temp[0], plan.temp - 1) },
  }[e.key];
  if (!move) return;
  e.preventDefault();
  store.explore(move);
  render();
});

// ── Sharing: the recipe travels in the link (after the "#"), never to a server ─────────────────

const pageUrl = () => (typeof location === 'undefined' ? '' : location.href.split('#')[0]);

async function shareRecipe() {
  const recipe = cur();
  const withNotes = Boolean(recipe.notes) && $('share-notes').checked;
  const url = `${pageUrl()}#${encodeShare(recipe, { withNotes })}`;
  const note = $('share-msg');
  const box = $('share-url');
  box.hidden = true;
  note.textContent = '';
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title: `Coffee recipe: ${recipe.name}`, url });
      return;
    }
    await navigator.clipboard.writeText(url);
    note.textContent = `Link copied. Whoever opens it gets this recipe, with your taste and brew time${withNotes ? ' and notes' : ''}, as a new card.`;
    return;
  } catch (error) {
    if (error?.name === 'AbortError') return;       // the person closed the share sheet
  }
  box.value = url;
  box.hidden = false;
  note.textContent = 'Copy this link:';
  box.select?.();
}

/** A link with a recipe in it opens as a new card; the address is then cleaned so a reload does not add it again. */
function openShared() {
  if (typeof location === 'undefined') return false;
  const shared = decodeShare(location.hash);
  if (!shared) return false;
  store.importShared(shared);
  try { history.replaceState(null, '', pageUrl()); } catch { /* ignore */ }
  return true;
}

store.load();
openShared();
initTheme();
render();
window.addEventListener?.('hashchange', () => { if (openShared()) render(); });
