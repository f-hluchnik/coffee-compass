// Guards for layout bugs that only show in a browser: a line that cannot wrap makes the page scroll sideways.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../docs/css/style.css', import.meta.url), 'utf8');
const rule = (selector) => {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `no rule for ${selector}`);
  return css.slice(start, css.indexOf('}', start));
};

test('the collapsed brew line can wrap between items', () => {
  assert.match(rule('.brew-line'), /display: flex/);
  assert.match(rule('.brew-line'), /flex-wrap: wrap/);
});

test('grid children may shrink, so a wide child never widens the page', () => {
  assert.match(rule('.layout > *'), /min-width: 0/);
});

test('items are kept whole, but only because the line wraps between them', () => {
  assert.match(rule('.brew-line .item'), /white-space: nowrap/);
});

test('no rule makes the page itself wider than the screen', () => {
  const declarations = css.split('\n').filter((line) => !line.includes('@media')).join('\n');   // media queries may use min-width
  assert.doesNotMatch(declarations, /min-width:\s*\d{3,}px/);
});
