/** Light / dark mode: follows the system until the user picks one. */
import { $ } from './dom.js';

const KEY = 'kompas-theme';
const root = () => document.documentElement;
const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)').matches;
const isDark = () => (root().dataset.theme ? root().dataset.theme === 'dark' : systemDark());

function paint() {
  const label = isDark() ? 'Switch to light mode' : 'Switch to dark mode';
  $('theme').dataset.mode = isDark() ? 'dark' : 'light';        // CSS shows the sun in dark mode, the moon in light
  $('theme').setAttribute('aria-label', label);
  $('theme').title = label;
}

export function initTheme() {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') root().dataset.theme = saved;
  } catch { /* private mode */ }
  $('theme').addEventListener('click', () => {
    root().dataset.theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem(KEY, root().dataset.theme); } catch { /* private mode */ }
    paint();
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
  paint();
}
