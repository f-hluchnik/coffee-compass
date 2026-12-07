// The whole app in a strict fake DOM (test-helpers/dom.mjs): real model, real rendering, real event wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../test-helpers/dom.mjs';

const { $, store, goalBtn } = await loadApp();
const bad = /NaN|Infinity|undefined/;
const cx = (svg, cls) => Number(new RegExp(`class="${cls}" cx="([\\d.]+)"`).exec(svg)[1]);
const items = () => Array.from($('brew-line').children).filter((c) => c.className.startsWith('item'));

test('first render: calm view, clicks, recipe, dots', () => {
  assert.match($('layer-static').innerHTML, /contour/);
  assert.match($('layer-overlay').innerHTML, /plan-dot/);
  assert.doesNotMatch($('layer-static').innerHTML + $('layer-overlay').innerHTML + $('summary').innerHTML + $('profile').innerHTML, bad);
  assert.equal($('more').hidden, true);
  assert.equal($('key').hidden, true);
  assert.equal($('plan-bar').hidden, true);
  assert.equal($('goals').children.length, 2);                   // two dials
  assert.equal(Array.from($('goals').children).flatMap((g) => Array.from(g.children)).length, 5);
  assert.match($('goal-hint').textContent, /change a setting yourself/);
  assert.equal($('theme').dataset.mode, 'light');
  assert.equal($('grind-o').textContent, '22 clicks (660 µm)');
  assert.match($('recipe-line').innerHTML, /= <b>20\.0 g<\/b> coffee/);          // 300 g at 1:15
  assert.equal($('ratio-o').textContent, '1 : 15.0');
  assert.equal($('temp-o').textContent, '94 °C');
  assert.match($('grind-help').textContent, /Comandante C40 clicks/);
  assert.equal($('water').value, 300);
  assert.equal($('pours-o').textContent, '3 pours');
  assert.equal($('stir-o').textContent, 'Swirl');
  assert.match($('technique-sum').textContent, /3 pours, swirl/);
  assert.equal($('taste-o').textContent, 'Not set');
  assert.equal($('temp-dots').children.length, 16 + 4);
  assert.equal($('ratio-dots').children.length, 17 + 9);
  assert.equal($('brew-edit').hidden, false);                    // expanded on the first visit
  assert.equal($('intro').hidden, false);
});

test('temperature slider: the plan differs and the plan bar offers real buttons', () => {
  $('temp').fire('input', { target: { value: '90' } });
  assert.match($('summary').innerHTML, /To keep the extraction of your current brew: grind <b>\d+ clicks<\/b>/);
  assert.match($('layer-overlay').innerHTML, /comp-dot/);
  assert.equal($('temp-d').textContent, '−4 °C');
  assert.equal($('plan-bar').hidden, false);
  $('back-now').fire('click');                                   // Discard plan
  assert.equal($('plan-bar').hidden, true);
  assert.equal($('temp').value, 94);
});

test('"More acidic": three options, apply, undo', () => {
  goalBtn('sourer').fire('click');
  assert.equal($('goal-hint').textContent, 'Lowers extraction: brighter, and less bitter.');
  assert.equal($('options').children.length, 3);                 // grind, temperature, technique
  assert.doesNotMatch(Array.from($('options').children).map((c) => c.innerHTML).join(), bad);
  const card = $('options').children[0];
  assert.match(card.innerHTML, /Change grind/);
  card.children[0].fire('click');                                // Use in plan
  assert.equal($('grind').value, 25);
  assert.match($('grind-d').textContent, /\+3 clicks/);
  const applied = $('options').children[0];
  assert.match(applied.innerHTML, /applied/);
  assert.equal(applied.children[0].textContent, 'Undo');
  applied.children[0].fire('click');
  assert.equal($('grind').value, 22);
  assert.equal($('plan-bar').hidden, true);
});

test('a manual edit after applying an option clears "applied"', () => {
  $('options').children[0].children[0].fire('click');
  $('temp').fire('input', { target: { value: '91' } });
  assert.doesNotMatch($('options').children[0].innerHTML, /applied/);
  $('to-base').fire('click');
});

test('hovering an option previews it on the map', () => {
  const card = $('options').children[1];
  card.fire('pointerenter');
  assert.match($('layer-overlay').innerHTML, /preview-dot/);
  card.fire('pointerleave');
  assert.doesNotMatch($('layer-overlay').innerHTML, /preview-dot/);
});

test('a technique option visibly moves the plan on the map (the stirring bug)', () => {
  const technique = $('options').children[2];
  assert.match(technique.innerHTML, /Change stirring|Change the number of pours/);
  const before = cx($('layer-overlay').innerHTML, 'plan-dot');
  technique.children[0].fire('click');
  const overlay = $('layer-overlay').innerHTML;
  assert.ok(cx(overlay, 'plan-dot') > before, 'the plan dot did not move');   // less stirring = like a coarser grind
  assert.match(overlay, /equiv-tag/);
  assert.equal($('map-note').hidden, false);
  assert.match($('summary').innerHTML, /extraction/);
});

test('dragging while the plan has a technique change maps back to the plan\'s own grind', () => {
  // The current brew sits at 22 clicks (660 µm). With less stirring k > 1, so grabbing that same spot
  // means a *finer* actual grind (660 / k), not 660.
  const x = 52 + ((660 - 300) / 800) * (900 - 52 - 18);          // chart geometry: PAD.left = 52, PAD.right = 18
  $('chart').fire('pointerdown', { clientX: x, clientY: 200, pointerId: 1 });
  $('chart').fire('pointerup', {});
  assert.ok(Number($('grind').value) < 22, `grind is ${$('grind').value}`);
  $('to-base').fire('click');
});

test('"Stronger": first the dose alone, with the water amount', () => {
  goalBtn('stronger').fire('click');
  assert.match($('options').children[0].innerHTML, /Change the dose/);
  assert.match($('options').children[0].innerHTML, /per 300 g water/);
});

test('water: any amount, − and + buttons in 10 g, limits, nonsense ignored', () => {
  $('water').fire('change', { target: { value: '333' } });
  assert.equal($('water').value, 333);
  $('water-plus').fire('click');
  assert.equal($('water').value, 343);
  $('water-minus').fire('click'); $('water-minus').fire('click');
  assert.equal($('water').value, 323);
  $('water').fire('change', { target: { value: '99999' } });
  assert.equal($('water').value, 1000);
  $('water').fire('change', { target: { value: 'abc' } });
  assert.equal($('water').value, 1000);
  $('water').fire('change', { target: { value: '300' } });
});

test('pouring technique: separate sliders for pours and stirring', () => {
  $('pours').fire('input', { target: { value: '5' } });
  assert.equal($('pours-o').textContent, '5 pours');
  assert.equal($('pours-d').textContent, '+2');
  $('stir').fire('input', { target: { value: '3' } });
  assert.equal($('stir-o').textContent, 'Vigorous');
  assert.match($('stir-help').textContent, /Stir after every pour/);
  $('to-base').fire('click');
  assert.equal($('pours-d').textContent, '');
});

test('roast, unit and intensity buttons are wired', () => {
  const roast = document.querySelectorAll('[data-roast]');
  roast[1].fire('click');
  assert.match($('roast-l').textContent, /current: light/);
  roast[0].fire('click');
  const unit = document.querySelectorAll('[data-unit]');
  unit[1].fire('click');
  assert.match($('grind-o').textContent, /^660 µm/);
  unit[0].fire('click');
  assert.equal($('grind-o').textContent, '22 clicks (660 µm)');
  const intensity = document.querySelectorAll('[data-int]');
  intensity[2].fire('click');
  assert.equal(intensity[2].attrs['aria-pressed'], 'true');
  intensity[1].fire('click');
});

test('saving collapses "Your brew" to one line; Edit opens it again', () => {
  $('save-base').fire('click');
  assert.equal($('intro').hidden, true);
  assert.ok(store.get('kompas-v4'));
  assert.equal($('brew-edit').hidden, true);
  assert.equal($('brew-summary').hidden, false);
  assert.deepEqual(items().map((c) => c.textContent), ['Light', '94 °C', '22 clicks', '1:15.0', '300 g', '3 pours, swirl']);
  assert.match($('brew-card').className, /collapsed/);
  assert.equal($('edit').textContent, 'Edit');
  $('edit').fire('click');
  assert.equal($('brew-edit').hidden, false);
  $('edit').fire('click');
});

test('the collapsed line highlights what the plan changes, and the plan can be saved from the plan bar', () => {
  $('temp').fire('input', { target: { value: '91' } });
  assert.ok(items().some((c) => c.className.includes('chg') && c.textContent === '91 °C'));
  $('save-plan').fire('click');
  assert.equal($('temp-d').textContent, '');
});

test('Details switch and the taste slider', () => {
  $('taste').fire('input', { target: { value: '4' } });
  assert.equal($('taste-o').textContent, 'Rather bitter');
  assert.equal($('brew-taste').hidden, false);                    // taste is on its own row, not part of the dotted line
  assert.equal($('brew-taste').textContent, 'Tastes rather bitter');
  assert.ok(!items().some((c) => /tastes/i.test(c.textContent)));
  $('detail').fire('click');
  assert.equal($('detail').attrs['aria-checked'], 'true');
  assert.equal($('more').hidden, false);
  assert.equal($('key').hidden, false);
  assert.equal($('rates').children.length, 2);
  assert.match($('rates').children[0].children[1].textContent, /clicks coarser/);
  $('taste-clear').fire('click');
  assert.equal($('brew-taste').hidden, true);
  $('detail').fire('click');
  assert.equal($('more').hidden, true);
});

test('keyboard moves the plan by one click or one degree; dragging shows the grabbing cursor', () => {
  const grind = Number($('grind').value), temp = Number($('temp').value);
  $('chart').fire('keydown', { key: 'ArrowRight', shiftKey: false });
  assert.equal(Number($('grind').value), grind + 1);
  $('chart').fire('keydown', { key: 'ArrowUp', shiftKey: false });
  assert.equal(Number($('temp').value), temp + 1);
  $('chart').fire('pointerdown', { clientX: 400, clientY: 300, pointerId: 1 });
  assert.equal($('chart').attrs['data-drag'], 'true');
  $('chart').fire('pointermove', { clientX: 420, clientY: 310 });
  $('chart').fire('pointerup', {});
  assert.equal($('chart').attrs['data-drag'], 'false');
  assert.doesNotMatch($('layer-overlay').innerHTML, bad);
});

test('the theme button is an icon and toggles the mode', () => {
  $('theme').fire('click');
  assert.equal($('theme').dataset.mode, 'dark');
  assert.equal($('theme').title, 'Switch to light mode');
  $('theme').fire('click');
  assert.equal($('theme').dataset.mode, 'light');
});

test('Reset button and the page title both reset to the defaults, with an Undo toast', () => {
  for (const trigger of ['reset', 'title-reset']) {
    $('temp').fire('input', { target: { value: '88' } });
    $('ratio').fire('input', { target: { value: '17' } });
    $('water').fire('change', { target: { value: '450' } });
    $('save-base').fire('click');
    assert.equal($('temp').value, 88);
    $(trigger).fire('click');
    assert.equal($('temp').value, 94);
    assert.equal($('ratio').value, 15);
    assert.equal($('water').value, 300);
    assert.equal($('grind-o').textContent, '22 clicks (660 µm)');
    assert.equal($('brew-edit').hidden, false);                  // starts over, expanded
    assert.equal($('toast').hidden, false);
    $('toast-undo').fire('click');                               // Undo brings the saved brew back
    assert.equal($('temp').value, 88);
    assert.equal($('water').value, 450);
    assert.equal($('toast').hidden, true);
    $(trigger).fire('click');
    assert.equal($('temp').value, 94);
  }
});

test('Reset fine-tuning leaves the brew alone', () => {
  $('tf').fire('input', { target: { value: '1.6' } });
  assert.equal($('tf-o').textContent, '×1.6');
  $('temp').fire('input', { target: { value: '91' } });
  $('reset-tuning').fire('click');
  assert.equal($('tf-o').textContent, '×1.0');
  assert.equal($('temp').value, 91);
});
