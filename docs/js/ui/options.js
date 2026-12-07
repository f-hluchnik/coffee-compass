/** "What do you want to change?": the goal dials, and the options for the chosen goal. */
import { ROASTS, STIR_LEVELS } from '../model.js';
import { GOALS } from '../goals.js';
import { buildOptions } from '../advisor.js';
import { state, session, dose, units } from '../store.js';
import { num, signed } from '../util.js';
import { $, h } from './dom.js';

// Strength and extraction are two dials; "Sweeter" is the middle of the extraction dial.
const GOAL_GROUPS = [['weaker', 'stronger'], ['lessSour', 'sweeter', 'sourer']];
const DEFAULT_HINT = 'Or change a setting yourself under Your brew. The map shows what to compensate.';

export function renderGoals({ onPick }) {
  $('goals').replaceChildren(...GOAL_GROUPS.map((ids) => {
    const group = h('div', { className: 'pair' });
    group.setAttribute('role', 'group');
    for (const id of ids) {
      const button = h('button', { type: 'button', text: GOALS[id].label, dataset: { goal: id }, aria: { pressed: state.goal === id } });
      button.addEventListener('click', () => onPick(id));
      group.append(button);
    }
    return group;
  }));
  $('goal-hint').textContent = state.goal ? GOALS[state.goal].blurb : DEFAULT_HINT;
  document.querySelectorAll('[data-int]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.int === state.intensity)));
  $('int-field').hidden = !state.goal;
}

/** A line describing one change of an option. */
function changeLine(change) {
  const u = units();
  switch (change.key) {
    case 'ratio':
      return `Dose ${num(dose(change.from))} → ${num(dose(change.to))} g per ${state.water} g water`
        + (state.detail ? ` <span class="muted">(1:${num(change.from)} → 1:${num(change.to)})</span>` : '');
    case 'grind': {
      const [a, b] = [Math.round(u.clicks(change.from)), Math.round(u.clicks(change.to))];
      return u.inClicks
        ? `Grind ${a} → ${b} clicks (${signed(b - a, 0)}) <span class="muted">${Math.round(change.from)} → ${Math.round(change.to)} µm</span>`
        : `Grind ${Math.round(change.from)} → ${Math.round(change.to)} µm (${signed(change.to - change.from, 0)}) <span class="muted">≈${a} → ${b} clicks</span>`;
    }
    case 'temp': return `Temperature ${Math.round(change.from)} → ${Math.round(change.to)} °C (${signed(change.to - change.from, 0)})`;
    case 'pours': return `Pours ${change.from} → ${change.to}`;
    case 'stir': return `Stirring ${STIR_LEVELS[change.from].name} → ${STIR_LEVELS[change.to].name}`;
    case 'roast': return `Roast ${ROASTS[change.from].label} → ${ROASTS[change.to].label}`;
    default: return '';
  }
}

function titleOf(option) {
  const withDose = option.changes.some((c) => c.key === 'ratio');
  switch (option.lever) {
    case 'dose': return 'Change the dose';
    case 'technique': return option.changes.some((c) => c.key === 'stir') ? 'Change stirring' : 'Change the number of pours';
    case 'grind': return withDose ? 'Adjust dose and grind' : 'Change grind';
    default: return withDose ? 'Adjust dose and temperature' : 'Change temperature';
  }
}

function optionCard(option, { onApply, onUndo, onPreview }) {
  const key = `${state.goal}:${option.id}`;
  const applied = session.applied?.key === key;
  const strength = (option.strengthRel - 1) * 100;
  const effects = [];
  if (Math.abs(strength) >= 1) effects.push(`${strength > 0 ? 'Stronger' : 'Weaker'} by ${Math.abs(strength).toFixed(0)}%`);
  if (state.detail) effects.push(`extraction ${signed(option.dEy)}%`);

  const card = h('article', { className: `option${option.feasible ? '' : ' is-off'}${applied ? ' is-applied' : ''}` });
  card.innerHTML = `<div class="opt-main">
    <h3>${titleOf(option)}${applied ? ' <span class="badge">applied</span>' : ''}</h3>
    <ul>${option.changes.map((c) => `<li>${changeLine(c)}</li>`).join('')}</ul>
    ${effects.length ? `<p class="fx">${effects.join(' · ')}</p>` : ''}
    ${option.feasible ? '' : `<p class="warn">Not possible: ${option.reasons.join('; ')}.</p>`}
    ${option.warn.map((w) => `<p class="warn">${w[0].toUpperCase() + w.slice(1)}.</p>`).join('')}</div>`;

  if (option.feasible) {
    const button = h('button', { type: 'button', className: applied ? 'ghost go' : 'primary go', text: applied ? 'Undo' : 'Use in plan' });
    button.addEventListener('click', () => (applied ? onUndo() : onApply(key, option.recipe)));
    card.append(button);
    card.addEventListener('pointerenter', () => onPreview(option.recipe));
    card.addEventListener('pointerleave', () => onPreview(null));
    card.addEventListener('focusin', () => onPreview(option.recipe));
    card.addEventListener('focusout', () => onPreview(null));
  }
  return card;
}

export function renderOptions(model, handlers) {
  const box = $('options');
  if (!state.goal) { box.replaceChildren(); return; }
  const options = buildOptions(state.goal, state.intensity, state.base, model,
    { channelingLimit: state.limit, grindStep: units().step, tempStep: 1 });
  if (!options.length) {
    box.replaceChildren(h('p', {
      className: 'empty',
      text: state.goal === 'sweeter'
        ? 'Already near the sweet spot: balanced extraction and a fairly light strength. Nothing to improve here.'
        : 'Nothing to change here.',
    }));
    return;
  }
  box.replaceChildren(...options.map((o) => optionCard(o, handlers)));
}
