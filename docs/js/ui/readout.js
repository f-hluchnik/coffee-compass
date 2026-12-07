/** Under the map: what the plan does, what to compensate, and (with Details) the numbers. */
import { compensate, exchangeRates } from '../advisor.js';
import { profile } from '../taste.js';
import { state, planDiffers, units } from '../store.js';
import { num, signed } from '../util.js';
import { $, h } from './dom.js';

const row = (label, value, className = '') =>
  h('li', { className }, h('span', { text: label }), h('b', { text: value }));

export function renderReadout(model) {
  const { base, plan } = state;
  const u = units();
  const c = compensate(model, base, plan);
  const strength = (c.strengthRel - 1) * 100;

  $('map-note').hidden = Math.abs(model.shift(base, plan) - 1) < 0.005;

  if (!planDiffers()) {
    $('summary').innerHTML = '<p class="verdict">Drag the dot or move a slider to see what to adjust, or pick a goal.</p>';
    $('pin-text').innerHTML = 'Move a slider to see its effect here.';
  } else {
    const extraction = Math.abs(c.dEy) < 0.05 ? 'the <em>same extraction</em>' : `<em>${signed(c.dEy)}% extraction</em>`;
    const brew = Math.abs(strength) < 1 ? 'the same strength' : `a brew about ${Math.abs(strength).toFixed(0)}% ${strength > 0 ? 'stronger' : 'weaker'}`;
    $('summary').innerHTML = `<p class="verdict">This plan gives ${extraction} and ${brew}.</p>${compensationLine(c, plan, u)}`;
    $('pin-text').innerHTML = pinLine(c, extraction, strength, u);
  }

  $('facts').replaceChildren(
    row('Extraction: current → plan', `${num(c.eyBase)} → ${num(c.eyPlan)}%`),
    row('Brew strength', Math.abs(strength) < 0.5 ? 'unchanged' : `${signed(strength, 0)}%`),
  );

  const step = u.inClicks ? state.clickUm : 50;
  const [, coarser, , hotter] = exchangeRates(model, plan, step, 1);
  $('rates').replaceChildren(
    row('1 °C hotter', hotter.ok ? `grind ${u.delta(hotter.value, true)} coarser` : 'off the map', hotter.ok ? '' : 'no'),
    row(`${u.inClicks ? '1 click' : '50 µm'} coarser`, coarser.ok ? `water ${signed(coarser.value)} °C hotter` : 'off the map', coarser.ok ? '' : 'no'),
  );

  const taste = profile(c.eyPlan, c.strengthRel);
  $('profile').innerHTML = `<b>Taste of the plan:</b> ${taste.main} ${taste.side}`;
}

/** "To keep the extraction of your current brew: grind … or water …". */
function compensationLine(c, plan, u) {
  if (Math.abs(c.dEy) < 0.05) return '';
  const grind = c.grind.ok ? `grind <b>${u.tag(c.grind.value)}</b> (${u.delta(c.grind.value - plan.grind)})` : null;
  const temp = c.temp.ok ? `water <b>${Math.round(c.temp.value)} °C</b> (${signed(Math.round(c.temp.value) - plan.temp, 0)})` : null;
  if (!grind && !temp) return '<p class="fix bad">This change cannot be compensated by grind or temperature on this map.</p>';
  return `<p class="fix">To keep the extraction of your current brew: ${[grind, temp].filter(Boolean).join(' <span class="muted">or</span> ')}.</p>`;
}

/** The same verdict, short enough to sit under the pinned map. */
function pinLine(c, extraction, strength, u) {
  const taste = Math.abs(strength) < 1 ? 'same strength' : `${Math.abs(strength).toFixed(0)}% ${strength > 0 ? 'stronger' : 'weaker'}`;
  const fixes = [c.grind.ok && `grind <b>${u.tag(c.grind.value)}</b>`, c.temp.ok && `<b>${Math.round(c.temp.value)} °C</b>`].filter(Boolean);
  const keep = Math.abs(c.dEy) >= 0.05 && fixes.length ? ` · to compensate: ${fixes.join(' or ')}` : '';
  return `${extraction}, ${taste}${keep}`;
}
