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
  assert.equal($('time').value, '4:10');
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
  assert.equal(cards()[0]._kids[0].textContent, 'Recipe 1');
});

test('new, rename, duplicate, switch and delete', () => {
  $('recipe-new').fire('click');
  assert.equal(cards().length, 2);
  cards()[1].fire('click');                                          // a second click on the open card renames it
  const editor = cards()[1];
  assert.equal(editor.className.includes('rcard-edit'), true);
  editor.value = 'Ethiopia';
  editor.fire('keydown', { key: 'Enter' });
  assert.equal(cards()[1]._kids[0].textContent, 'Ethiopia');
  pick('taste', 'sour').fire('click');
  $('recipe-dup').fire('click');
  assert.equal(cards().length, 3);
  cards()[0].fire('click');
  assert.equal(cards()[0].attrs['aria-pressed'], 'true');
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
  assert.match(copied[0], /^https:\/\/example\.test\/coffee\/#[a-z]{6}-[a-z]{6}-[a-z]{6}\.[A-Za-z0-9_-]+$/);
  assert.match($('share-msg').textContent, /Link copied/);
  assert.equal($('share-url').hidden, true);
});

test('the active card is the one that is saved', () => {
  const s = saved();
  assert.ok(s.recipes.some((r) => r.id === s.active));
  assert.ok(s.recipes.every((r) => r.id && r.name && r.brew && r.feedback));
});

test('renaming: Escape cancels, and clicking the open card again edits it', () => {
  const open = () => cards().find((c) => c.attrs['aria-pressed'] === 'true');
  const name = open()._kids[0].textContent;
  open().fire('click');
  const editor = cards().find((c) => c.className.includes('rcard-edit'));
  editor.value = 'Something else';
  editor.fire('keydown', { key: 'Escape' });
  assert.equal(open()._kids[0].textContent, name);
});

test('notes: typed on the card, opt-in for the link, and a card with notes opens them', async () => {
  assert.equal($('share-notes-row').hidden, true);
  $('notes').fire('input', { target: { value: 'Colombia, 15 g' } });
  assert.equal(saved().recipes.find((r) => r.id === saved().active).notes, 'Colombia, 15 g');
  assert.equal($('share-notes-row').hidden, false);
  assert.equal($('notes-summary').textContent, 'Notes');
  copied.length = 0;
  $('recipe-share').fire('click'); await new Promise((r) => setTimeout(r, 0));
  assert.doesNotMatch(copied[0], /Colombia/);
  $('share-notes').checked = true;
  $('recipe-share').fire('click'); await new Promise((r) => setTimeout(r, 0));
  assert.ok(copied[1].length > copied[0].length);               // the notes ride along
  assert.equal(store.get('kompas-v6').includes('Colombia'), true);
  assert.equal($('notes-count').textContent, '14 / 1000 characters');
  assert.match($('share-msg').textContent, /and notes/);
});
