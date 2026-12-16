// Recipe cards and sharing: the store without any page, and the link format.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../docs/js/store.js';
import { encodeShare, decodeShare } from '../docs/js/share.js';
import { sanitizeNotes, NOTES_MAX } from '../docs/js/recipe.js';
import { START, noFeedback } from '../docs/js/recipe.js';

const memory = (data = {}) => ({ data, getItem: (k) => data[k] ?? null, setItem(k, v) { data[k] = v; } });
const fresh = () => { S.load(memory()); };

test('a new store has one card with the defaults', () => {
  fresh();
  assert.equal(S.state.recipes.length, 1);
  assert.equal(S.cur().name, 'Recipe 1');
  assert.deepEqual(S.cur().brew, { ...START });
});

test('cards keep their own brew and feedback; switching changes what the app reads', () => {
  fresh();
  const first = S.cur().id;
  S.setBrew({ temp: 90 }); S.setFeedback({ taste: 'bitter' });
  S.addRecipe();
  assert.equal(S.cur().name, 'Recipe 2');
  assert.equal(S.cur().brew.temp, START.temp);
  assert.equal(S.cur().feedback.taste, null);
  S.select(first);
  assert.equal(S.cur().brew.temp, 90);
  assert.equal(S.cur().feedback.taste, 'bitter');
  assert.notEqual(S.currentModel().ey(S.cur().brew), S.currentModel().ey({ ...S.cur().brew, temp: 91 }));
});

test('the taste calibrates only its own card', () => {
  fresh();
  S.setFeedback({ taste: 'bitter', degree: 'very' });
  const calibrated = S.currentModel().ey(S.cur().brew);
  S.addRecipe();
  assert.notEqual(S.currentModel().ey(S.cur().brew), calibrated);
});

test('duplicate copies the recipe and its feedback under a new, unique name', () => {
  fresh();
  S.setBrew({ grind: 600 }); S.setFeedback({ taste: 'sour' });
  S.duplicate(); S.duplicate();
  assert.deepEqual(S.state.recipes.map((r) => r.name), ['Recipe 1', 'Recipe 1 (copy)', 'Recipe 1 (copy) (2)']);
  assert.equal(S.cur().brew.grind, 600);
  S.setBrew({ grind: 700 });
  assert.equal(S.state.recipes[0].brew.grind, 600);          // a copy, not the same object
});

test('rename trims, limits the length, keeps names unique and ignores empty names', () => {
  fresh(); S.addRecipe();
  S.rename('  Ethiopia   washed  ');
  assert.equal(S.cur().name, 'Ethiopia washed');
  S.rename('   ');
  assert.equal(S.cur().name, 'Ethiopia washed');
  S.rename('x'.repeat(100));
  assert.equal(S.cur().name.length, 40);
  S.rename('Recipe 1');
  assert.equal(S.cur().name, 'Recipe 1 (2)');
});

test('delete can be undone, and the last card cannot be deleted', () => {
  fresh();
  S.remove();
  assert.equal(S.state.recipes.length, 1);
  S.setBrew({ temp: 91 }); S.addRecipe();
  const second = S.cur().id;
  S.remove();
  assert.equal(S.state.recipes.length, 1);
  assert.equal(S.session.undoText, 'Recipe deleted.');
  S.undo();
  assert.equal(S.state.recipes.length, 2);
  assert.equal(S.state.active, second);
});

test('"brew this next" and reset change only the active card', () => {
  fresh();
  S.setFeedback({ taste: 'bitter' });
  S.addRecipe(); S.setFeedback({ taste: 'sour' });
  S.brewNext();
  assert.equal(S.cur().feedback.taste, null);
  assert.equal(S.state.recipes[0].feedback.taste, 'bitter');
  S.resetRecipe();
  assert.deepEqual(S.cur().brew, { ...START });
  assert.equal(S.state.recipes[0].feedback.taste, 'bitter');
});

test('cards survive a reload; settings are shared', () => {
  const storage = memory();
  S.load(storage);
  S.setBrew({ temp: 90 }); S.rename('Home blend'); S.addRecipe(); S.setSetting('limit', 450);
  S.save(storage);
  S.load(storage);
  assert.deepEqual(S.state.recipes.map((r) => r.name), ['Home blend', 'Recipe 2']);
  assert.equal(S.state.recipes[0].brew.temp, 90);
  assert.equal(S.state.active, S.state.recipes[1].id);
  assert.equal(S.state.limit, 450);
});

test('the single brew saved by the previous version becomes the first card', () => {
  const old = { brew: { grind: 600, temp: 92, ratio: 16, pours: 4, stir: 2, roast: 'dark' }, water: 250,
    feedback: { taste: 'sour', degree: 'very', strength: 'weak', time: '3:10' }, limit: 450 };
  S.load(memory({ 'kompas-v5': JSON.stringify(old) }));
  assert.equal(S.state.recipes.length, 1);
  assert.equal(S.cur().name, 'Recipe 1');
  assert.deepEqual(S.cur().brew, old.brew);
  assert.equal(S.cur().water, 250);
  assert.equal(S.cur().feedback.taste, 'sour');
  assert.equal(S.state.limit, 450);
});

test('damaged storage never breaks the app', () => {
  for (const bad of ['{', 'null', '42', '{"recipes":"x"}', '{"recipes":[null,1,{"brew":"x","name":5}],"active":"nope"}']) {
    S.load(memory({ 'kompas-v6': bad }));
    assert.ok(S.state.recipes.length >= 1);
    assert.ok(S.cur().brew.grind >= 300 && S.cur().brew.grind <= 1100);
    assert.ok(S.cur().name.length > 0);
  }
  const ids = ['{"recipes":[{"id":"a"},{"id":"a"}]}'];
  S.load(memory({ 'kompas-v6': ids[0] }));
  assert.notEqual(S.state.recipes[0].id, S.state.recipes[1].id);
});

test('a shared link round-trips: recipe, water, taste and brew time', () => {
  const recipe = { name: 'Kenya AA', brew: { grind: 510, temp: 93, ratio: 16.5, pours: 3, stir: 1, roast: 'light' }, water: 300,
    feedback: { taste: 'bitter', degree: 'little', strength: 'ok', time: '4:10' }, notes: '' };
  const text = encodeShare(recipe);
  assert.match(text, /^Kenya-AA-([bdfghjklmnprstvz][aeiou]){3}(-([bdfghjklmnprstvz][aeiou]){3}){2}$/);   // the name in plain words, then the code
  assert.equal(text.length, 'Kenya-AA-'.length + 20);
  assert.deepEqual(decodeShare(`#${text}`), recipe);
  assert.deepEqual(decodeShare(text), recipe);
});

test('a link without a name of your own is 20 characters, like kebola-tuminu-radesa', () => {
  const brew = { grind: 510, temp: 93, ratio: 16.5, pours: 3, stir: 1, roast: 'light' };
  const feedback = { taste: 'bitter', degree: 'little', strength: 'ok', time: '4:10' };
  for (const name of ['Recipe 1', 'Recipe 12', 'Recipe 3 copy', 'Recipe 3 (copy)', 'Recipe 3 (copy) (2)']) {
    const text = encodeShare({ name, brew, water: 300, feedback, notes: '' });
    assert.match(text, /^[a-z]{6}-[a-z]{6}-[a-z]{6}$/, name);
    assert.equal(decodeShare(text).name, 'Shared recipe');             // an auto-made name is not worth sending
  }
  assert.equal(decodeShare(encodeShare({ name: 'Kenya', brew, water: 300, feedback, notes: '' })).name, 'Kenya');
});

test('every taste, degree, strength and roast survives the link', () => {
  for (const taste of ['sour', 'bitter', 'good', 'both', null]) for (const degree of ['little', 'very']) {
    for (const strength of ['weak', 'ok', 'strong']) for (const roast of ['light', 'medium', 'dark']) {
      const feedback = { taste, degree: taste === 'sour' || taste === 'bitter' ? degree : 'little', strength, time: taste ? '3:05' : '' };
      const recipe = { name: 'x', brew: { grind: 600, temp: 90, ratio: 15, pours: 2, stir: 0, roast }, water: 250, feedback, notes: '' };
      assert.deepEqual(decodeShare(encodeShare(recipe)), recipe, JSON.stringify(feedback));
    }
  }
});

test('the whole range of every number survives the link', () => {
  for (const [grind, temp, ratio, pours, stir, water] of [[300, 85, 12, 1, 0, 50], [1100, 100, 20, 6, 3, 1000], [667, 91, 16.5, 4, 2, 333]]) {
    const recipe = { name: 'n', brew: { grind, temp, ratio, pours, stir, roast: 'dark' }, water,
      feedback: { taste: 'good', degree: 'little', strength: 'ok', time: '15:00' }, notes: '' };
    assert.deepEqual(decodeShare(encodeShare(recipe)), recipe);
  }
});

test('old-style links still open', () => {
  const old = decodeShare('#g=510&t=93&c=16.5&w=300&p=3&s=1&r=light&ta=bitter&d=little&tm=4:10&n=Kenya');
  assert.equal(old.name, 'Kenya');
  assert.equal(old.brew.grind, 510);
  assert.equal(old.feedback.taste, 'bitter');
  assert.equal(old.feedback.time, '4:10');
  assert.equal(old.notes, '');
});

test('notes travel only when asked, and survive awkward text; one limit everywhere', () => {
  const notes = 'Ethiopia ~ 18 g / 300 g\n100% washed, "fruity" & <b>bright</b> – 日本 ☕';
  const recipe = { name: 'Čaj a káva', brew: { ...START }, water: 300, feedback: noFeedback(), notes };
  assert.equal(decodeShare(encodeShare(recipe)).notes, '');
  assert.equal(decodeShare(encodeShare(recipe)).name, 'Čaj a káva');
  const back = decodeShare(encodeShare(recipe, { withNotes: true }));
  assert.equal(back.notes, notes);
  assert.equal(back.name, 'Čaj a káva');
  const full = sanitizeNotes('x'.repeat(5000));
  assert.equal(full.length, NOTES_MAX);
  assert.equal(decodeShare(encodeShare({ ...recipe, notes: full }, { withNotes: true })).notes, full);   // the box and the link agree
});

test('notes are validated like everything else', () => {
  assert.equal(sanitizeNotes(42), '');
  assert.equal(sanitizeNotes('a\u0000b\r\nc'), 'ab\nc');
  assert.equal(sanitizeNotes('x'.repeat(3000)).length, NOTES_MAX);
});

test('the code is forgiving about how it was typed or pasted', () => {
  const recipe = { name: 'Recipe 1', brew: { ...START }, water: 300, feedback: noFeedback(), notes: '' };
  const code = encodeShare(recipe);
  const want = decodeShare(code);
  for (const variant of [code.toUpperCase(), code.replace(/-/g, ''), code.replace(/-/g, ' '), `#${code}`, ` ${code}\n`]) {
    assert.deepEqual(decodeShare(variant), want, JSON.stringify(variant));
  }
});

test('every syllable code round-trips through the packing (random recipes)', () => {
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
  for (let i = 0; i < 300; i++) {
    const recipe = {
      name: 'x', brew: { grind: 300 + rnd(801), temp: 85 + rnd(16), ratio: 12 + rnd(17) / 2, pours: 1 + rnd(6), stir: rnd(4), roast: ['light', 'medium', 'dark'][rnd(3)] },
      water: 50 + rnd(951), feedback: { taste: ['sour', 'bitter', 'good', 'both', null][rnd(5)], degree: 'little', strength: ['weak', 'ok', 'strong'][rnd(3)], time: '' }, notes: '',
    };
    if (recipe.feedback.taste === 'sour' || recipe.feedback.taste === 'bitter') recipe.feedback.degree = rnd(2) ? 'very' : 'little';
    if (recipe.feedback.taste) recipe.feedback.time = `${rnd(15)}:${String(rnd(60)).padStart(2, '0')}`;
    if (recipe.feedback.time === '0:00') recipe.feedback.time = '';
    assert.deepEqual(decodeShare(encodeShare(recipe)), recipe, JSON.stringify(recipe));
  }
});

test('garbage after the # is not a recipe', () => {
  for (const bad of ['gA', '!!!!', 'g'.repeat(40), 'kebola-tuminu', 'kebola-tuminu-radesx', 'zuzuzu-zuzuzu-zuzuzu', 'kebola-tuminu-radesa.', 'kebola-tuminu-radesa.!!', '.', 'kebola-tuminu-radesa=']) {
    const r = decodeShare(bad);
    assert.ok(r === null || (r.brew.grind >= 300 && r.brew.grind <= 1100), bad);
  }
  const alpha = 'bdfghjklmnprstvz', vow = 'aeiou';
  const code = (bytes, tail = '') => {                          // the syllable code of some bytes, built independently
    let n = bytes.reduce((a, b) => a * 256n + BigInt(b), 1n);
    const sy = [];
    for (; n > 0n; n /= 80n) sy.unshift(alpha[Number(n % 80n) / 5 | 0] + vow[Number(n % 80n) % 5]);
    return sy.join('') + tail;
  };
  assert.equal(decodeShare(code([0, 0, 0, 0, 0, 0, 0])), null);                      // unknown version
  assert.ok(decodeShare(code([0b10000000, 0, 0, 0, 0, 0, 0])));                       // the plain case
  assert.equal(decodeShare(code([0b10100000, 0, 0, 0, 0, 0, 0])), null);              // the reserved bit is set
  assert.equal(decodeShare(code([0b10000000, 0, 0, 0, 0, 0, 0, 65])), null);          // too many bytes
  assert.equal(decodeShare(code([0b10000000, 0, 0, 0, 0, 0, 0], '.QQ')), null);       // notes sent with no flag for them
  assert.equal(decodeShare(code([0b10010000, 0, 0, 0, 0, 0, 0])), null);              // notes promised, none sent
  assert.equal(decodeShare(code([0b10000000, 0, 0, 0, 0, 0])), null);                 // too short
});

test('notes belong to their card: saved, copied by Duplicate, and not leaked to others', () => {
  const storage = memory();
  S.load(storage);
  S.setNotes('18 g, 300 g, 93 °C');
  S.duplicate();
  assert.equal(S.cur().notes, '18 g, 300 g, 93 °C');
  S.addRecipe();
  assert.equal(S.cur().notes, '');
  S.save(storage);
  S.load(storage);
  assert.deepEqual(S.state.recipes.map((r) => r.notes), ['18 g, 300 g, 93 °C', '18 g, 300 g, 93 °C', '']);
});

test('a shared link without feedback leaves the feedback empty', () => {
  const recipe = { name: 'x', brew: { ...START }, water: 250, feedback: noFeedback() };
  assert.deepEqual(decodeShare(encodeShare(recipe)).feedback, noFeedback());
});

test('anything read from a link is validated', () => {
  assert.equal(decodeShare(''), null);
  assert.equal(decodeShare('#top'), null);
  assert.equal(decodeShare('g=abc&t=93&c=15'), null);
  assert.equal(decodeShare('t=93&c=15'), null);
  const wild = decodeShare('g=99999&t=-5&c=1&w=1e9&p=99&s=-3&r=<script>&ta=evil&st=x&tm=99:99&n=%3Cimg%20src=x%20onerror=alert(1)%3E');
  assert.equal(wild.brew.grind, 1100);
  assert.equal(wild.brew.temp, 85);
  assert.equal(wild.brew.ratio, 12);
  assert.equal(wild.water, 1000);
  assert.equal(wild.brew.pours, 6);
  assert.equal(wild.brew.stir, 0);
  assert.equal(wild.brew.roast, START.roast);
  assert.deepEqual(wild.feedback, noFeedback());
  assert.equal(wild.name, '<img src=x onerror=alert(1)>');           // kept as text; the page never uses it as markup
});

test('opening a shared recipe adds a card, keeps the others and can be undone', () => {
  fresh();
  S.setBrew({ temp: 91 });
  const mine = S.cur().id;
  S.importShared(decodeShare('g=510&t=93&c=16.5&w=300&ta=bitter&d=little&tm=4:10&n=Kenya'));
  assert.equal(S.state.recipes.length, 2);
  assert.equal(S.cur().name, 'Kenya');
  assert.equal(S.cur().feedback.taste, 'bitter');
  assert.equal(S.state.recipes[0].brew.temp, 91);
  S.importShared(decodeShare('g=510&t=93&c=16.5&n=Kenya'));
  assert.equal(S.cur().name, 'Kenya (2)');
  S.undo();
  assert.equal(S.state.recipes.length, 2);
  S.select(mine);
  assert.equal(S.cur().brew.temp, 91);
});

test('undo is dropped by later unrelated edits (name, water, settings)', () => {
  for (const edit of [() => S.rename('Mine'), () => S.setWater(500), () => S.setSetting('grindUnit', 'um')]) {
    fresh();
    S.setFeedback({ taste: 'bitter', degree: 'little' });
    S.brewNext();
    assert.ok(S.session.undo, 'undo available after brewNext');
    edit();
    assert.equal(S.session.undo, null);
  }
});

test('unreadable saved data is kept under a backup key, readable data is not', () => {
  for (const bad of ['{oops', '[1,2]', '"text"', '17']) {
    const storage = memory({ 'kompas-v6': bad });
    S.load(storage);
    S.save(storage);                                          // the app saves straight away
    assert.equal(storage.data['kompas-v6-broken'], bad, bad);
    assert.notEqual(storage.data['kompas-v6'], bad);
  }
  const good = memory();
  S.load(good); S.save(good); S.load(good);
  assert.equal('kompas-v6-broken' in good.data, false);
});

test('many cards survive a reload (the cap is only a guard against corrupt data)', () => {
  const storage = memory();
  S.load(storage);
  for (let i = 0; i < 60; i++) S.addRecipe();
  S.save(storage);
  S.load(storage);
  assert.equal(S.state.recipes.length, 61);
});

test('the name is written in front in plain words; punctuation and spacing are not kept', () => {
  const brew = { ...START }, base = { brew, water: 300, feedback: noFeedback(), notes: '' };
  const cases = [['K', 'K'], ['Kenya AA', 'Kenya AA'], ['Ethiopia Guji natural, 2nd try', 'Ethiopia Guji natural 2nd try'],
    ['Čaj a káva ☕', 'Čaj a káva'], ['x'.repeat(40), 'x'.repeat(40)], ['  too   many   spaces ', 'too many spaces'], ['Bebe', 'Bebe'],
    ['bebe bebe bebe', 'bebe bebe bebe']];                                  // a name that looks like syllables is still a name
  for (const [name, back] of cases) {
    const text = encodeShare({ ...base, name });
    assert.match(text, /^[^.~=&?\s]+$/u, name);                           // one piece, nothing to escape in a message
    const got = decodeShare(text);
    assert.equal(got.name, back, name);
    assert.deepEqual(got.brew, brew);
  }
  assert.equal(decodeShare(encodeShare({ ...base, name: '?!' })).name, 'Shared recipe');   // nothing left of the name
  assert.equal(decodeShare(`#${encodeShare({ ...base, name: 'Kenya AA' })}`).name, 'Kenya AA');
  const czech = encodeShare({ ...base, name: 'Brazílie Čerrado' });
  assert.match(czech, /^Brazílie-Čerrado-/);                                  // readable when pasted into a notes app
  assert.equal(decodeShare(czech).name, 'Brazílie Čerrado');
  assert.equal(decodeShare(`#${encodeURI(czech)}`).name, 'Brazílie Čerrado');   // and when the browser has percent-encoded it
});
