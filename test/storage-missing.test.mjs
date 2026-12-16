import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../test-helpers/dom.mjs';

test('no localStorage at all: the app starts, works, and warns that nothing is kept', async () => {
  const { $, pick } = await loadApp(null, { storage: 'none' });
  assert.equal($('save-warning').hidden, false);
  pick('taste', 'sour').fire('click');
  assert.ok($('options').children.length > 0);
});
