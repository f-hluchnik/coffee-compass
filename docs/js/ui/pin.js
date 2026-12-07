/**
 * The pinned map (phones): the controls sit far below the map, so once it has scrolled away
 * a small copy stays at the top of the screen and shows what a change does. CSS limits it to phones.
 */
import { $ } from './dom.js';

/** Show it when most of the full map is gone and there are still controls to see under the pinned one. */
export const shouldPin = (mapBottom, controlsBottom, pinHeight) => mapBottom < pinHeight * 0.75 && controlsBottom > pinHeight + 60;

export function initPin() {
  if (!window.addEventListener || !window.requestAnimationFrame) return;      // not a browser (tests)
  const pin = $('pin'), map = $('chart-host'), controls = $('notes');
  let queued = false;
  const update = () => {
    queued = false;
    const on = shouldPin(map.getBoundingClientRect().bottom, controls.getBoundingClientRect().bottom, pin.offsetHeight);
    pin.classList.toggle('is-on', on);
  };
  const schedule = () => {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(update);
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(schedule).observe(controls);
  pin.addEventListener('click', () => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  });
  update();
}
