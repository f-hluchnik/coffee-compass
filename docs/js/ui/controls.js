/** "Your brew": sliders, outputs, change markers, taste, and the collapsed one-line summary. */
import { RANGE, ROASTS, STIR_LEVELS } from '../model.js';
import { TASTE_ANCHORS } from '../taste.js';
import { state, dose, planDiffers, units } from '../store.js';
import { num, signed } from '../util.js';
import { $, h } from './dom.js';

const poursText = (n) => `${n} ${n === 1 ? 'pour' : 'pours'}`;
const technique = (r) => `${poursText(r.pours)}, ${STIR_LEVELS[r.stir].name.toLowerCase()}`;
const sentence = (text) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;

// ── Dots under the sliders mark the values a slider can take ────────────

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
function renderDots({ inClicks }) {
  const key = `${inClicks}|${state.clickUm}`;
  if (key === dotsKey) return;                       // only the grind dots depend on the unit
  dotsKey = key;
  dots('temp-dots', { min: 85, max: 100, step: 1, labelEvery: 5, format: (v) => `${v}°` });
  dots('ratio-dots', { min: 12, max: 20, step: 0.5, labelEvery: 2, format: (v) => `1:${v}` });
  dots('pours-dots', { min: 1, max: 6, step: 1, labelEvery: 1 });
  dots('stir-dots', { min: 0, max: 3, step: 1 });
  dots('taste-dots', { min: 1, max: 5, step: 1 });
  if (inClicks) {
    dots('grind-dots', { min: Math.ceil(RANGE.grind[0] / state.clickUm), max: Math.floor(RANGE.grind[1] / state.clickUm), step: 1, labelEvery: 5 });
  } else {
    dots('grind-dots', { min: 300, max: 1100, step: 50, labelEvery: 4 });
  }
}

/** Colour the slider's track up to its value (CSS reads --f). */
function fillTrack(input) {
  const [lo, hi, v] = [Number(input.min), Number(input.max), Number(input.value)];
  if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo && Number.isFinite(v)) {
    input.style.setProperty('--f', ((v - lo) / (hi - lo)).toFixed(4));
  }
}

// ── Rendering ────────────────────────────────────────────────────────────

export function renderControls() {
  const { plan, base } = state;
  const u = units();
  renderDots(u);

  $('temp').value = plan.temp;
  if (u.inClicks) {
    Object.assign($('grind'), { min: Math.ceil(RANGE.grind[0] / state.clickUm), max: Math.floor(RANGE.grind[1] / state.clickUm), step: 1 });
    $('grind').value = Math.round(u.clicks(plan.grind));
  } else {
    Object.assign($('grind'), { min: 300, max: 1100, step: 10 });
    $('grind').value = plan.grind;
  }
  $('ratio').value = plan.ratio;
  $('pours').value = plan.pours;
  $('stir').value = plan.stir;
  $('water').value = state.water;

  $('temp-o').textContent = `${plan.temp} °C`;
  $('grind-o').textContent = u.full(plan.grind);
  $('ratio-o').textContent = `1 : ${num(plan.ratio)}`;
  $('pours-o').textContent = poursText(plan.pours);
  $('stir-o').textContent = STIR_LEVELS[plan.stir].name;
  $('stir-help').textContent = sentence(STIR_LEVELS[plan.stir].desc);
  $('technique-sum').textContent = `· ${technique(plan)}`;
  $('recipe-line').innerHTML = `= <b>${num(dose(plan.ratio))} g</b> coffee`
    + (plan.ratio !== base.ratio ? ` <span class="muted">(was ${num(dose(base.ratio))} g)</span>` : '');
  $('grind-help').textContent = `Clicks are Comandante C40 clicks, about ${state.clickUm} µm each.`;

  const change = (id, diff, text) => { $(id).textContent = Math.abs(diff) < 1e-9 ? '' : text; };
  change('temp-d', plan.temp - base.temp, `${signed(plan.temp - base.temp, 0)} °C`);
  change('grind-d', plan.grind - base.grind, u.delta(plan.grind - base.grind));
  change('ratio-d', dose(plan.ratio) - dose(base.ratio), `${signed(dose(plan.ratio) - dose(base.ratio))} g`);
  change('pours-d', plan.pours - base.pours, signed(plan.pours - base.pours, 0));
  change('stir-d', plan.stir - base.stir, `${signed(plan.stir - base.stir, 0)} level`);
  $('roast-l').textContent = plan.roast === base.roast ? 'Roast' : `Roast (current: ${ROASTS[base.roast].label.toLowerCase()})`;
  document.querySelectorAll('[data-roast]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.roast === plan.roast)));
  document.querySelectorAll('[data-unit]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.unit === state.grindUnit)));

  renderTaste();

  $('tf').value = state.tf; $('tf-o').textContent = `×${num(state.tf)}`;
  $('gf').value = state.gf; $('gf-o').textContent = `×${num(state.gf)}`;
  $('limit').value = state.limit; $('limit-o').textContent = u.full(state.limit);
  $('clickum').value = state.clickUm; $('clickum-o').textContent = `${state.clickUm} µm`;

  $('intro').hidden = state.introDone;
  $('to-base').disabled = !planDiffers();
  $('plan-bar').hidden = !planDiffers();
  $('detail').setAttribute('aria-checked', String(state.detail));
  $('key').hidden = !state.detail;
  $('more').hidden = !state.detail;

  $('edit').textContent = state.editOpen ? 'Done' : 'Edit';
  $('edit').setAttribute('aria-expanded', String(state.editOpen));
  $('brew-edit').hidden = !state.editOpen;
  $('brew-summary').hidden = state.editOpen;
  $('brew-card').className = `card brew${state.editOpen ? '' : ' collapsed'}`;
  renderBrewSummary();

  ['temp', 'grind', 'ratio', 'pours', 'stir', 'taste', 'tf', 'gf', 'limit', 'clickum'].forEach((id) => fillTrack($(id)));
}

function renderTaste() {
  const index = TASTE_ANCHORS.findIndex((t) => t.id === state.taste);
  $('taste').value = index >= 0 ? index + 1 : 3;
  $('taste').className = index >= 0 ? '' : 'unset';
  $('taste-o').textContent = index >= 0 ? TASTE_ANCHORS[index].label : 'Not set';
  $('taste-clear').hidden = index < 0 && !state.anchor;
  $('taste-help').textContent = index < 0 && state.anchor
    ? 'Not tasted yet. The map stays anchored to your earlier tasting.'
    : 'Anchors the map to your palate. No measuring needed.';
}

/** Collapsed card: one line of settings (changed ones in the accent colour) and, below it, the taste. */
function renderBrewSummary() {
  const { plan, base } = state;
  const u = units();
  const items = [
    [ROASTS[plan.roast].label, plan.roast !== base.roast, ROASTS[base.roast].label],
    [`${plan.temp} °C`, plan.temp !== base.temp, `${base.temp} °C`],
    [u.tag(plan.grind), plan.grind !== base.grind, u.tag(base.grind)],
    [`1:${num(plan.ratio)}`, plan.ratio !== base.ratio, `1:${num(base.ratio)}`],
    [`${state.water} g`, false, ''],
    [technique(plan), plan.pours !== base.pours || plan.stir !== base.stir, technique(base)],
  ];
  const nodes = [];
  items.forEach(([text, changed, was], i) => {
    if (i) nodes.push(h('span', { className: 'sep', text: '·' }));
    nodes.push(h('span', { className: `item${changed ? ' chg' : ''}`, text, title: changed ? `was ${was}` : '' }));
  });
  $('brew-line').replaceChildren(...nodes);

  const taste = TASTE_ANCHORS.find((t) => t.id === state.taste);
  $('brew-taste').hidden = !taste;
  $('brew-taste').textContent = taste ? `Tastes ${taste.label.toLowerCase()}` : '';
}
