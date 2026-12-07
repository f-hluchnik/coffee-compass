/** What the user can ask for, and what each goal means in terms of extraction and strength. */
import { TARGET } from './model.js';

/**
 * Two independent dials: strength (weaker/stronger) and extraction (less/more acidic).
 * "Sweeter" sits in the middle of the extraction dial: sweetness peaks mid-band, and a weaker brew is sweeter.
 */
export const GOALS = {
  stronger: { label: 'Stronger', blurb: 'More coffee in the cup, same extraction.' },
  weaker: { label: 'Weaker', blurb: 'A lighter, cleaner cup, same extraction.' },
  sourer: { label: 'More acidic', blurb: 'Lowers extraction: brighter, and less bitter.' },
  lessSour: { label: 'Less acidic', blurb: 'Raises extraction: rounder, and more bitter.' },
  sweeter: { label: 'Sweeter', blurb: 'Moves to the middle of the balanced zone and slightly weaker. Sweetness peaks there.' },
};

export const INTENSITY = { small: 0.5, medium: 1, large: 1.8 };

/** "Sweeter" never weakens a brew below this strength (TDS, %), or repeated use would weaken it forever. */
export const TDS_FLOOR = 1.15;

/**
 * What a goal asks for: `dEy` (shift in extraction, %) and `strength` (factor on brew strength,
 * or null to leave it free). `k` is the intensity, `tdsNow` the current strength.
 */
export function goalTarget(goal, eyNow, k, tdsNow = Infinity) {
  switch (goal) {
    case 'stronger': return { dEy: 0, strength: 1 + 0.08 * k };
    case 'weaker': return { dEy: 0, strength: 1 - 0.08 * k };
    case 'sourer': return { dEy: -0.8 * k, strength: null };
    case 'lessSour': return { dEy: 0.8 * k, strength: null };
    case 'sweeter': {
      const toCenter = TARGET.center - eyNow;
      const move = Math.abs(toCenter) > 0.4 ? Math.sign(toCenter) * Math.min(Math.abs(toCenter), 0.8 * k) : 0;
      const floor = Math.min(1, TDS_FLOOR / tdsNow);
      return { dEy: move, strength: Math.max(1 - 0.06 * k, floor) };
    }
    default: throw new Error(`Unknown goal: ${goal}`);
  }
}
