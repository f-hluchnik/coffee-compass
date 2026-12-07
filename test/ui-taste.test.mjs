// Regression: a taste belongs to the brew that was tasted. Adopting an untasted plan must not move the map.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../test-helpers/dom.mjs';

const { $, store, goalBtn } = await loadApp();
const eyPair = () => /^([\d.]+) → ([\d.]+)%$/.exec($('facts').children[0].children[1].textContent).slice(1).map(Number);

test('first setup: a taste given before saving belongs to the saved recipe', () => {
  $('detail').fire('click');
  $('taste').fire('input', { target: { value: '4' } });            // rather bitter
  $('save-base').fire('click');
  assert.equal($('taste-o').textContent, 'Rather bitter');
  assert.equal($('brew-taste').textContent, 'Tastes rather bitter');
  assert.deepEqual(eyPair(), [22, 22]);
});

test('"Make it my current brew" clears the taste and the map does not move', () => {
  goalBtn('sourer').fire('click');
  $('options').children[0].children[0].fire('click');
  const [now, plan] = eyPair();
  assert.equal(now, 22);
  assert.ok(plan < 22 - 0.3);
  $('save-plan').fire('click');
  assert.equal($('taste-o').textContent, 'Not set');
  assert.equal($('brew-taste').hidden, true);
  assert.match($('taste-help').textContent, /Not tasted yet/);
  assert.equal($('taste-clear').hidden, false);
  assert.deepEqual(eyPair(), [plan, plan]);
  const saved = JSON.parse(store.get('kompas-v4'));
  assert.equal(saved.taste, null);
  assert.equal(saved.anchor.ey, 22);
});

test('tasting the new brew re-anchors; Clear removes the anchor', () => {
  $('taste').fire('input', { target: { value: '3' } });
  assert.deepEqual(eyPair(), [20, 20]);
  $('taste-clear').fire('click');
  assert.equal($('taste-clear').hidden, true);
  assert.equal(JSON.parse(store.get('kompas-v4')).anchor, null);
});
