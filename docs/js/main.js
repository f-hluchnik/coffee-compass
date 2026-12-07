/** Entry point: renders the app and wires user input to the store's actions. */
import { RANGE } from './model.js';
import {
  state, session, currentModel, units, load, save,
  setPlan, applyOption, undoApplied, setTaste, clearTaste, saveBase, discardPlan,
  setGrindUnit, setClickUm, setGoal, setIntensity, setWater, tune, toggleDetail, toggleEdit, resetBrew, undoReset, resetTuning,
} from './store.js';
import { createChart } from './chart/index.js';
import { $ } from './ui/dom.js';
import { renderControls } from './ui/controls.js';
import { renderGoals, renderOptions } from './ui/options.js';
import { renderReadout } from './ui/readout.js';
import { initTheme } from './ui/theme.js';
import { initPin } from './ui/pin.js';

const chart = createChart($('chart'), $('chart-host'));
const pinned = createChart($('pin-chart'), $('pin-host'), { layers: ['#pin-static', '#pin-overlay'] });

// ── Rendering ────────────────────────────────────────────────────────────

function renderChart() {
  const ctx = {
    model: currentModel(), base: state.base, plan: state.plan, limit: state.limit, preview: session.preview,
    detail: state.detail, clickUm: state.clickUm, grindTag: units().tag, inClicks: units().inClicks,
  };
  chart.render(ctx);
  pinned.render({ ...ctx, detail: false, mini: true });
}

const optionHandlers = {
  onApply: (key, recipe) => { applyOption(key, recipe); renderAll(); },
  onUndo: () => { undoApplied(); renderAll(); },
  onPreview: (recipe) => { session.preview = recipe; renderChart(); },
};

/** Everything. */
function renderAll() {
  const model = currentModel();
  renderControls();
  renderGoals({ onPick: (id) => { setGoal(id); renderAll(); } });
  renderOptions(model, optionHandlers);
  renderReadout(model);
  renderChart();
  save();
}

/** After a change to the plan only: the options depend on the current brew, not the plan. */
function renderPlan() {
  renderControls();
  renderReadout(currentModel());
  renderChart();
  save();
}

/** A manual edit. If an option was applied, its card has to flip back from "Undo", so redraw the options too. */
function edit(patch) {
  const hadApplied = Boolean(session.applied);
  setPlan(patch);
  if (hadApplied) renderAll(); else renderPlan();
}

// ── Controls ─────────────────────────────────────────────────────────────

const listen = (id, event, handler) => $(id).addEventListener(event, handler);
const onClick = (selector, handler) => document.querySelectorAll(selector).forEach((el) => el.addEventListener('click', () => handler(el)));
const int = (e) => parseInt(e.target.value, 10);

listen('temp', 'input', (e) => edit({ temp: int(e) }));
listen('grind', 'input', (e) => {
  const value = parseFloat(e.target.value);
  edit({ grind: units().inClicks ? Math.round(value) * state.clickUm : value });
});
listen('ratio', 'input', (e) => edit({ ratio: parseFloat(e.target.value) }));
listen('pours', 'input', (e) => edit({ pours: int(e) }));
listen('stir', 'input', (e) => edit({ stir: int(e) }));
onClick('[data-roast]', (el) => edit({ roast: el.dataset.roast }));
onClick('[data-unit]', (el) => { setGrindUnit(el.dataset.unit); renderAll(); });

const changeWater = (grams) => { setWater(grams); renderAll(); };
listen('water', 'change', (e) => changeWater(parseFloat(e.target.value)));
listen('water-minus', 'click', () => changeWater(state.water - 10));
listen('water-plus', 'click', () => changeWater(state.water + 10));

listen('taste', 'input', (e) => { setTaste(int(e)); renderAll(); });
listen('taste-clear', 'click', () => { clearTaste(); renderAll(); });

onClick('[data-int]', (el) => { setIntensity(el.dataset.int); renderAll(); });
listen('detail', 'click', () => { toggleDetail(); renderAll(); });
listen('edit', 'click', () => { toggleEdit(); renderControls(); save(); });

for (const id of ['save-base', 'save-plan']) listen(id, 'click', () => { saveBase(); renderAll(); });
for (const id of ['to-base', 'back-now']) listen(id, 'click', () => { discardPlan(); renderAll(); });
listen('reset-tuning', 'click', () => { resetTuning(); renderAll(); });

// Reset to the defaults: the Reset button and the page title do the same. A toast offers Undo, since the title is easy to hit by accident.
let toastTimer;
function hideToast() { $('toast').hidden = true; clearTimeout(toastTimer); }
function resetToDefaults() {
  resetBrew();
  renderAll();
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 8000);
  toastTimer?.unref?.();                                  // (Node only: lets the tests exit)
}
for (const id of ['reset', 'title-reset']) listen(id, 'click', resetToDefaults);
listen('toast-undo', 'click', () => { undoReset(); hideToast(); renderAll(); });

for (const [id, key] of [['tf', 'tf'], ['gf', 'gf'], ['limit', 'limit']]) {
  listen(id, 'input', (e) => { tune(key, parseFloat(e.target.value)); renderAll(); });
}
listen('clickum', 'input', (e) => { setClickUm(int(e)); renderAll(); });

// ── The map: drag the plan (pointer events cover mouse, touch and pen), or use the arrow keys ──

const svg = $('chart');
let dragging = false;

function dragTo(e) {
  // The dot sits at the plan's equivalent grind (grind · k); invert that to get the plan's own grind.
  const k = currentModel().shift(state.base, state.plan);
  const { grind, temp } = chart.pick(e.clientX, e.clientY, { grindStep: 1, tempStep: 1 });
  edit({ grind: units().snap(grind / k), temp });
}
// A finger has to be able to scroll the page across the map. So touch drags only when it starts on the
// plan dot; anywhere else, a tap moves the plan and a swipe scrolls. The mouse drags from anywhere.
let tap = null;
function startDrag(e) {
  dragging = true;
  svg.setAttribute('data-drag', 'true');
  svg.setPointerCapture(e.pointerId);
  if (e.pointerType !== 'touch') svg.focus({ preventScroll: true });   // no keyboard on a phone, so no focus ring
}
function endDrag() { dragging = false; tap = null; svg.setAttribute('data-drag', 'false'); }

svg.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.pointerType === 'pen') {
    if (chart.nearPlan(e.clientX, e.clientY)) startDrag(e);       // grabbing the dot does not move it yet
    else tap = { id: e.pointerId, x: e.clientX, y: e.clientY };
    return;
  }
  startDrag(e);
  dragTo(e);
});
svg.addEventListener('pointermove', (e) => { if (dragging) dragTo(e); });
svg.addEventListener('pointerup', (e) => {
  if (tap && tap.id === e.pointerId && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 10) dragTo(e);
  endDrag();
});
svg.addEventListener('pointercancel', endDrag);                   // the browser took the gesture to scroll
svg.addEventListener('touchstart', (e) => {
  const [t] = e.touches;
  if (e.touches.length === 1 && chart.nearPlan(t.clientX, t.clientY)) e.preventDefault();
}, { passive: false });
svg.addEventListener('touchmove', (e) => { if (dragging) e.preventDefault(); }, { passive: false });
svg.addEventListener('keydown', (e) => {
  const big = e.shiftKey ? 5 : 1;
  const { plan } = state;
  const u = units();
  const move = {
    ArrowLeft: { grind: u.snap(plan.grind - u.step * big) },
    ArrowRight: { grind: u.snap(plan.grind + u.step * big) },
    ArrowUp: { temp: Math.min(RANGE.temp[1], plan.temp + big) },
    ArrowDown: { temp: Math.max(RANGE.temp[0], plan.temp - big) },
  }[e.key];
  if (!move) return;
  e.preventDefault();
  edit(move);
});

// ── Start ────────────────────────────────────────────────────────────────

load();
initTheme();
renderAll();
initPin();
