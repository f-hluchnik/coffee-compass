/**
 * model.js: kinetic model of extraction yield (EY, %). Pure math, no DOM.
 *
 *   θ  = θ0 + b·(T − 93) − s·ln(d / 620) + c_r·(ratio − 16) + c_p·(pours − 3) + c_s·(stirring − 1) + roast
 *   EY = 28 · (1 − exp(−exp θ))
 *
 * The directions of all effects are widely accepted (finer grind, hotter water, more water per gram,
 * more pours, more stirring and darker roast all raise extraction). The sizes are estimates that the
 * user can tune (sensitivities, taste anchor). There is no asymptote at 100 °C: EY only approaches
 * its ceiling, so the same change adds less the higher extraction already is.
 *
 * Every term except grind and temperature is additive in θ. That makes a change of those terms
 * equivalent to rescaling the grind axis (see `shift`), which the map uses to show them.
 */

export const EY_MAX = 28;
export const RANGE = { grind: [300, 1100], temp: [85, 100], ratio: [12, 20], pours: [1, 6], stir: [0, 3] };
export const TARGET = { low: 18.5, high: 21.5, center: 20 };            // balanced band, % extraction
export const CONTOUR_LEVELS = [16, 17, 18, 18.5, 19, 20, 21, 21.5, 22, 23];
export const RETENTION = 2.0;                                            // g of water kept by 1 g of coffee

export const ROASTS = {
  light: { label: 'Light', shift: 0 },
  medium: { label: 'Medium', shift: 0.14 },
  dark: { label: 'Dark', shift: 0.29 },
};

/** Stirring levels, with examples. Pours are a separate count (RANGE.pours). */
export const STIR_LEVELS = [
  { name: 'None', desc: 'no stirring or swirling' },
  { name: 'Swirl', desc: 'swirl the brewer once or twice' },
  { name: 'Stir', desc: 'stir the bloom, plus a swirl at the end' },
  { name: 'Vigorous', desc: 'stir after every pour' },
];

/** Comandante C40: about 30 µm per click (15 with Red Clix). Zero is fully closed. */
export const CLICK_UM = 30;

export const DEFAULT_RECIPE = Object.freeze({ grind: 620, temp: 93, roast: 'light', ratio: 16, pours: 3, stir: 1 });
export const RECIPE_KEYS = ['grind', 'temp', 'ratio', 'pours', 'stir', 'roast'];

const P = {
  theta0: Math.log(-Math.log(1 - 19.8 / EY_MAX)),   // EY(default recipe) = 19.8 %
  b: 0.04,    // per °C
  s: 0.65,    // grind exponent (specific surface ~ 1/d)
  cr: 0.05,   // per unit of ratio
  cp: 0.02,   // per pour
  cs: 0.06,   // per stirring level
};

const thetaStar = (ey) => Math.log(-Math.log(1 - ey / EY_MAX));

export const sameRecipe = (a, b) => RECIPE_KEYS.every((k) => a[k] === b[k]);
export const inRange = (v, [lo, hi]) => Number.isFinite(v) && v >= lo && v <= hi;
/** Brew strength (TDS, %) from extraction and ratio. Only differences between recipes are meaningful. */
export const tds = (ey, ratio) => ey / (ratio - RETENTION);

/** Model with the user's tuning: `offset` is the taste anchor, `*Factor` are sensitivities. */
export function createModel({ tempFactor = 1, grindFactor = 1, offset = 0 } = {}) {
  const b = P.b * tempFactor;
  const s = P.s * grindFactor;

  const theta = (r) =>
    P.theta0 + offset + b * (r.temp - 93) - s * Math.log(r.grind / 620) +
    P.cr * (r.ratio - 16) + P.cp * (r.pours - 3) + P.cs * (r.stir - 1) + ROASTS[r.roast].shift;

  const ey = (r) => EY_MAX * (1 - Math.exp(-Math.exp(theta(r))));

  /** The value of one setting that gives extraction `target` when everything else is as in `r`. */
  const solve = {
    temp: (r, t) => r.temp + (thetaStar(t) - theta(r)) / b,
    grind: (r, t) => r.grind * Math.exp((theta(r) - thetaStar(t)) / s),
    ratio: (r, t) => r.ratio + (thetaStar(t) - theta(r)) / P.cr,
    pours: (r, t) => r.pours + (thetaStar(t) - theta(r)) / P.cp,
    stir: (r, t) => r.stir + (thetaStar(t) - theta(r)) / P.cs,
  };

  /**
   * Factor k such that recipe `to` at grind g extracts like recipe `from`'s settings at grind g·k.
   * A change of ratio, pours, stirring or roast is therefore the same as a grind move: g_eff = g·k.
   */
  const shift = (from, to) => {
    const sameOthers = { ...to, roast: from.roast, ratio: from.ratio, pours: from.pours, stir: from.stir };
    return Math.exp(-(theta(to) - theta(sameOthers)) / s);
  };

  return { ey, theta, solve, shift, factors: { tempFactor, grindFactor, offset } };
}

/** The θ offset that makes the model give recipe `r` exactly `anchorEy` (taste anchor). */
export function offsetFor(r, anchorEy, factors = {}) {
  const raw = createModel({ ...factors, offset: 0 });
  return thetaStar(anchorEy) - raw.theta(r);
}
