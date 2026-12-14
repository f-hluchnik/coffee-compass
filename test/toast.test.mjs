// The undo offer goes away by itself, and Undo with it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../test-helpers/dom.mjs';

test('the undo toast disappears after a few seconds', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { $, store } = await loadApp();
  $('recipe-new').fire('click');
  $('recipe-del').fire('click');
  assert.equal($('toast').hidden, false);
  t.mock.timers.tick(4900);
  assert.equal($('toast').hidden, false);
  t.mock.timers.tick(200);
  assert.equal($('toast').hidden, true);
  assert.equal(JSON.parse(store.get('kompas-v6')).recipes.length, 1);
});
