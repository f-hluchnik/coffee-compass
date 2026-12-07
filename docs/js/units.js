/** Grind in the user's unit: Comandante clicks (a click is `clickUm` µm) or microns. */
import { RANGE } from './model.js';
import { clamp, signed } from './util.js';

export function grindUnits({ grindUnit, clickUm }) {
  const inClicks = grindUnit === 'clicks';
  const step = inClicks ? clickUm : 10;                       // µm per slider step
  const clicks = (um) => um / clickUm;

  return {
    inClicks, step, clicks,
    /** Nearest grind on the slider's grid, inside the map. */
    snap: (um) => clamp(Math.round(um / step) * step, [Math.ceil(RANGE.grind[0] / step) * step, Math.floor(RANGE.grind[1] / step) * step]),
    /** Short form: "22 clicks" or "660 µm". */
    tag: (um) => (inClicks ? `${Math.round(clicks(um))} clicks` : `${Math.round(um / 10) * 10} µm`),
    /** Both units: "22 clicks (660 µm)". */
    full: (um) => (inClicks
      ? `${Math.round(clicks(um))} clicks (${Math.round(clicks(um)) * clickUm} µm)`
      : `${Math.round(um / 10) * 10} µm (≈${Math.round(clicks(um))} clicks)`),
    /** A difference between two grinds: "+3 clicks" or "+80 µm". */
    delta: (du, fine = false) => (inClicks ? `${signed(du / clickUm, fine ? 1 : 0)} clicks` : `${signed(du, 0)} µm`),
  };
}
