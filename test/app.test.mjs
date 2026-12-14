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
  $('time-min').value = '4'; $('time-sec').value = '30';
  $('time-min').fire('change', {});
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

test('brew time is typed as minutes and seconds, and shown back normalised', () => {
  $('time-min').value = '3'; $('time-sec').value = '5';
  $('time-sec').fire('change', {});
  assert.equal(saved().feedback.time, '3:05');
  assert.equal($('time-sec').value, '05');
  assert.match($('time-help').textContent, /In the usual V60 range 2:45–3:30/);
  $('time-min').value = ''; $('time-sec').value = '';
  $('time-min').fire('change', {});
  assert.equal(saved().feedback.time, '');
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

test('a button jumps to the advice once there is advice, and moves focus there', () => {
  pick('taste', 'bitter').fire('click');
  assert.equal($('jump-advice').hidden, false);
  $('jump-advice').fire('click');
  assert.equal($('advice').scrolled, true);
  assert.equal($('advice').focused, true);
});
