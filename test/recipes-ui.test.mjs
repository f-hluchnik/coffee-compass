// Recipe cards and sharing through the real page code, in the strict fake DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../test-helpers/dom.mjs';

const hash = '#g=510&t=93&c=16.5&w=300&p=3&s=1&r=light&ta=bitter&d=little&tm=4:10&n=Kenya';
const { $, store, pick, copied } = await loadApp(null, { hash });
const cards = () => Array.from($('recipe-cards').children);
const saved = () => JSON.parse(store.get('kompas-v6'));

test('a link opens as a new card with its taste and time, and the address is cleaned', () => {
  assert.equal(cards().length, 2);
  assert.equal(saved().recipes[1].name, 'Kenya');
  assert.equal(saved().active, saved().recipes[1].id);
  assert.equal($('recipe-name').value, 'Kenya');
  assert.equal($('time-min').value, 4);
  assert.equal($('time-sec').value, '10');
  assert.match($('advice-title').textContent, /less/i);
  assert.equal(globalThis.location.hash, '');
  assert.equal($('toast').hidden, false);
  assert.match($('toast-text').textContent, /shared recipe/);
});

test('cards show name and summary, and the active one is pressed', () => {
  assert.equal(cards()[0].attrs['aria-pressed'], 'false');
  assert.equal(cards()[1].attrs['aria-pressed'], 'true');
  assert.match(cards()[1]._kids[1].textContent, /17 clicks · 93 °C · 1:16\.5 · bitter/);
});

test('the toast undo removes the opened card; switching back returns to my own brew', () => {
  $('toast-undo').fire('click');
  assert.equal(cards().length, 1);
  assert.equal($('recipe-name').value, 'Recipe 1');
});

test('new, rename, duplicate, switch and delete', () => {
  $('recipe-new').fire('click');
  assert.equal(cards().length, 2);
  $('recipe-name').fire('change', { target: { value: 'Ethiopia' } });
  assert.equal(cards()[1]._kids[0].textContent, 'Ethiopia');
  pick('taste', 'sour').fire('click');
  $('recipe-dup').fire('click');
  assert.equal(cards().length, 3);
  cards()[0].fire('click');
  assert.equal($('recipe-name').value, 'Recipe 1');
  assert.equal(pick('taste', 'sour').attrs['aria-pressed'], 'false');       // the first card was never tasted
  cards()[1].fire('click');
  assert.equal(pick('taste', 'sour').attrs['aria-pressed'], 'true');
  $('recipe-del').fire('click');
  assert.equal(cards().length, 2);
  assert.equal($('recipe-del').disabled, false);
  assert.match($('toast-text').textContent, /deleted/);
});

test('share copies a link that opens as the same recipe', async () => {
  $('recipe-share').fire('click');
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(copied.length, 1);
  assert.match(copied[0], /^https:\/\/example\.test\/coffee\/#g=\d+&t=\d+&c=[\d.]+&w=\d+/);
  assert.match($('share-msg').textContent, /Link copied/);
  assert.equal($('share-url').hidden, true);
});

test('the active card is the one that is saved', () => {
  const s = saved();
  assert.ok(s.recipes.some((r) => r.id === s.active));
  assert.ok(s.recipes.every((r) => r.id && r.name && r.brew && r.feedback));
});
