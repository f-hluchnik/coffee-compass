// The whole app in a strict fake DOM: real model, real rendering, real event wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../test-helpers/dom.mjs';

const { $, store, pick } = await loadApp();
const options = () => Array.from($('options').children);
const saved = () => {
  const s = JSON.parse(store.get('kompas-v6'));
  const r = s.recipes.find((x) => x.id === s.active);
  return { ...s, brew: r.brew, feedback: r.feedback, water: r.water };
};

test('advice follows the controls on screen, with nothing to save first', () => {
  assert.equal(options().length, 0);
  $('grind').fire('input', { target: { value: '30' } });
  pick('taste', 'bitter').fire('click');
  assert.match(options()[0].innerHTML, /30 clicks → 3\d clicks/);
});

test('"I\'ll brew this next" adopts the recipe and forgets the old taste; Undo restores', () => {
  $('time').fire('change', { target: { value: '4:30' } });
  $('brew-next').fire('click');
  assert.match($('toast-text').textContent, /^Next cup: Grind 30 clicks → \d+ clicks\.$/);   // says what was planned
  assert.ok(saved().brew.grind > 900);
  assert.equal(saved().feedback.taste, null);
  assert.equal(saved().feedback.time, '');
  $('toast-undo').fire('click');
  assert.equal(saved().brew.grind, 900);
  assert.equal(saved().feedback.taste, 'bitter');
});

test('switching units does not change the stored grind', () => {
  pick('unit', 'um').fire('click');
  $('grind').fire('input', { target: { value: '650' } });
  pick('unit', 'clicks').fire('click');
  assert.equal(saved().brew.grind, 650);
});

test('exploring the map shows its effect and can be left', () => {
  $('chart').fire('keydown', { key: 'ArrowRight' });
  assert.equal($('explore-bar').hidden, false);
  assert.match($('explore-text').textContent, /clicks at \d+ °C/);
  $('explore-clear').fire('click');
  assert.equal($('explore-bar').hidden, true);
  assert.doesNotMatch($('layer-overlay').innerHTML + $('rule').textContent, /NaN|undefined/);
});

test('brew time is one field: any usual way of typing it is shown back normalised', () => {
  for (const typed of ['3:05', '3.05', '3,05', '305']) {
    $('time').fire('change', { target: { value: typed } });
    assert.equal(saved().feedback.time, '3:05', typed);
    assert.equal($('time').value, '3:05');
  }
  assert.match($('time-help').textContent, /In the usual V60 range 2:45–3:30 for 300 g/);
  $('time').fire('change', { target: { value: 'soon' } });          // not understood: kept as typed, with a hint
  assert.equal(saved().feedback.time, '');
  assert.equal($('time').value, 'soon');
  assert.match($('time-help').textContent, /Could not read/);
  $('time').fire('change', { target: { value: '' } });
  assert.equal($('time').value, '');
  assert.match($('time-help').textContent, /Usual for a V60/);
});

test('sliders are filled up to their value and have dots', () => {
  assert.ok($('temp-dots').children.length >= 16);
  assert.ok($('grind-dots').children.length > 20);
});

test('the map labels its extraction lines in percent', () => {
  const labels = $('layer-static').innerHTML.match(/class="contour-label[^"]*"[^>]*>[\d.]+%</g) ?? [];
  assert.ok(labels.length >= 6, `only ${labels.length} labels`);
  assert.match($('layer-static').innerHTML, />18\.5%</);
  assert.match($('layer-static').innerHTML, />21\.5%</);
});

test('screen readers: no live region around the whole advice, a short status instead, and an honest map role', async () => {
  const html = (await import('node:fs')).readFileSync(new URL('../docs/index.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /<section class="card advice"[^>]*aria-live/);
  assert.doesNotMatch(html, /role="application"/);
  assert.match(html, /id="advice-status"[^>]*role="status"/);
  assert.match(html, /id="map-status"[^>]*role="status"/);
});

test('the status line says what the advice is, once, and keyboard focus stays on the option picked', () => {
  pick('taste', 'bitter').fire('click');
  const said = $('advice-status').textContent;
  assert.match(said, /Selected: /);
  const second = options()[1];
  if (second) {
    second.fire('click');
    assert.equal($('options').querySelector(`[data-option="${second.dataset.option}"]`).focused, true);
    assert.notEqual($('advice-status').textContent, said);          // the selection changed, so it is said
  }
});

test('arrow keys on the map are also said through the status line', () => {
  $('chart').fire('keydown', { key: 'ArrowRight', preventDefault() {} });
  assert.match($('map-status').textContent, /°C/);
  assert.equal($('map-status').textContent, $('explore-text').textContent);
});
