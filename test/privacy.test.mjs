// The page's promises: credit and disclaimer in the footer, no cookies, no tracking, no outside requests.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const docs = new URL('../docs/', import.meta.url).pathname;
const html = fs.readFileSync(path.join(docs, 'index.html'), 'utf8');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const scripts = walk(path.join(docs, 'js')).filter((f) => f.endsWith('.js')).map((f) => [path.relative(docs, f), fs.readFileSync(f, 'utf8')]);

test('the footer credits the author and carries the disclaimer', () => {
  const footer = /<footer class="foot">([\s\S]*?)<\/footer>/.exec(html)[1];
  assert.match(footer, /Developed by František Hluchník/);
  assert.match(footer, /How much to trust this/);
  assert.match(footer, /nothing on the map is a measurement/);
  assert.match(footer, /No cookies/);
});

test('no cookies are read or written, nothing is sent anywhere', () => {
  for (const [name, code] of scripts) {
    assert.doesNotMatch(code, /document\.cookie/, `${name} touches cookies`);
    assert.doesNotMatch(code, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|new Image\(/, `${name} makes network requests`);
  }
});

test('the only browser storage is localStorage (settings and theme)', () => {
  for (const [name, code] of scripts) {
    assert.doesNotMatch(code, /sessionStorage|indexedDB|caches\./, `${name} uses other storage`);
  }
});

test('the page loads nothing from other servers', () => {
  const references = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  for (const ref of references) assert.doesNotMatch(ref, /^(https?:)?\/\//, `external reference: ${ref}`);
  for (const [name, code] of scripts) assert.doesNotMatch(code, /from 'https?:|import\('https?:/, `${name} imports from outside`);
});

test('HTML is never built from strings in the app code (only the chart builds SVG from numbers)', () => {
  for (const [name, code] of scripts) {
    if (name === 'js/chart/index.js') continue;           // draws SVG strings made of numbers and fixed words
    assert.doesNotMatch(code, /\.(innerHTML|outerHTML)\s*=|insertAdjacentHTML|document\.write/, `${name} builds markup from a string`);
  }
});
