// A browser that will not store anything: the app keeps working and says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from '../test-helpers/dom.mjs';

test('storage that refuses writes (full, blocked): the recipe still works, and a warning is shown', async () => {
  const { $, pick } = await loadApp(null, { storage: 'full' });
  assert.equal($('save-warning').hidden, false);
  pick('taste', 'bitter').fire('click');
  assert.ok($('options').children.length > 0, 'advice still works');
  $('notes').fire('input', { target: { value: 'still typing' } });
  assert.equal($('save-warning').hidden, false);
});
