// Opening shared links while the page is open (hashchange), and the same link twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../test-helpers/dom.mjs';
import { encodeShare } from '../docs/js/share.js';
import { START, noFeedback } from '../docs/js/recipe.js';

const { $, store, fireWindow } = await loadApp();
const cards = () => Array.from($('recipe-cards').children);
const link = (over = {}) => encodeShare({ name: 'Kenya AA', brew: { ...START, grind: 540, temp: 92 }, water: 280, feedback: noFeedback(), notes: '', ...over });
const open = (hash) => { globalThis.location.hash = `#${hash}`; fireWindow('hashchange'); };

test('a link opened while the page is open (hashchange) adds a card, selects it and cleans the address', () => {
  assert.equal(cards().length, 1);
  open(link());
  assert.equal(cards().length, 2);
  assert.equal(cards()[1].allText.includes('Kenya AA'), true);
  assert.equal(cards()[1].attrs['aria-pressed'], 'true');
  assert.equal(globalThis.location.hash, '');
  assert.match($('toast-text').textContent, /new card/);
});

test('the same link again opens the card you already have, instead of "Kenya AA (2)"', () => {
  $('recipe-cards').children[0] && cards()[0].fire('click');                    // look at the other card first
  assert.equal(cards()[0].attrs['aria-pressed'], 'true');
  open(link());
  assert.equal(cards().length, 2);
  assert.equal(cards()[1].attrs['aria-pressed'], 'true');
  assert.match($('toast-text').textContent, /already have this recipe/);
});

test('a different recipe with the same name is still a new card', () => {
  open(link({ water: 300 }));
  assert.equal(cards().length, 3);
  assert.match(cards()[2].allText, /Kenya AA \(2\)/);
});

test('something in the address that is not a recipe changes nothing', () => {
  open('top');
  open('kebola-tuminu');
  assert.equal(cards().length, 3);
});
