/**
 * advice.js: from "this is what I brewed and how it went" to "change this next". Pure functions.
 *
 * Taste says which way extraction has to move (the cup is placed just outside the balanced band,
 * and the advice aims for the inside of it). Brew time is the second clue: it says whether grind
 * is the right lever (it agrees with the taste) or whether the water probably ran unevenly (it
 * contradicts the taste). Strength is a separate question, answered with the dose.
 */
import { RANGE, TARGET, tds, inRange } from './model.js';

/**
 * How far outside the balanced band (% points of extraction) a cup that is "a little" or "very"
 * sour or bitter sits. "Too bitter" means the cup is over the edge, so the map must show it there.
 */
export const OUTSIDE = { little: 0.3, very: 1.0 };
/** The next cup aims this far from the centre of the band, away from the complaint (inside the band, not at its edge). */
export const AIM = 0.8;
export const RATIO_STEP = 1;
export const DARK_MAX_TEMP = 92;
/** Hottest water the advice will ask for (any roast). */
export const MAX_ADVISED_TEMP = 97;
/** One recommendation moves the grind at most this many clicks and the water this many °C; taste again, then repeat. */
export const MAX_CLICKS = 3;
export const MAX_TEMP_STEP = 3;

/**
 * Usual total brew time (s) for a V60, from first pour to last drip: 2:45 to 3:30.
 * Other brewers differ, so the user can set their own target (the window is then ±20 s around it).
 */
export const V60_WINDOW = [165, 210];
/** The usual window suits about 300 g of water; every 100 g more or less moves it about 30 s (at most ±90 s). */
export const WATER_BASE = 300;
export const timeWindow = (target = null, water = WATER_BASE) => {
  if (target) return [target - 20, target + 20];
  const shift = Math.round(Math.max(-90, Math.min(90, (water - WATER_BASE) * 0.3)) / 5) * 5;
  return [V60_WINDOW[0] + shift, V60_WINDOW[1] + shift];
};

export const timeStatus = (seconds, [lo, hi]) =>
  (!seconds ? 'unknown' : seconds < lo ? 'fast' : seconds > hi ? 'slow' : 'ok');

/** "3:15", "3.15", "315" → 195 seconds; plain small numbers are minutes. Anything else → null. */
export function parseTime(text) {
  const m = /^\s*(\d{1,2})\s*[:.,]\s*([0-5]\d)\s*$/.exec(text) ?? /^\s*(\d)([0-5]\d)\s*$/.exec(text);
  const seconds = m ? Number(m[1]) * 60 + Number(m[2]) : /^\s*\d\s*$/.test(text) ? Number(text) * 60 : 0;
  return seconds > 0 && seconds <= 900 ? seconds : null;
}
export const formatTime = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/** Where the tasted cup sits on the map: sour and bitter cups lie outside the balanced band. */
export function tastedEy(taste, degree) {
  if (taste === 'sour') return TARGET.low - OUTSIDE[degree];
  if (taste === 'bitter') return TARGET.high + OUTSIDE[degree];
  return TARGET.center;
}

/** One step less agitation: stirring first, then pours (never below bloom + one pour). */
export function gentler(r) {
  if (r.stir > 0) return { ...r, stir: r.stir - 1 };
  if (r.pours > 2) return { ...r, pours: r.pours - 1 };
  return null;
}

/** What `gentler` actually does, in the words a person would use. */
export const gentlerTitle = (from, to) => (to.stir < from.stir ? (to.stir === 0 ? 'Skip the swirl' : 'Stir less') : 'One pour fewer');

/** One step more agitation: stirring first, then pours (never above the slider limits). */
export function livelier(r) {
  if (r.stir < RANGE.stir[1]) return { ...r, stir: r.stir + 1 };
  if (r.pours < RANGE.pours[1]) return { ...r, pours: r.pours + 1 };
  return null;
}

/**
 * Advice for the next cup.
 * `model` must be anchored so that `brew` sits at `tastedEy`. `grindStep` is one click (or 10 µm).
 * Returns { headline, why, options: [{ id, title, recipe, ey, strengthRel }], notes }.
 */
export function advise({ model, brew, taste, degree = 'little', strength = 'ok', time = 'unknown', grindStep = 30, limit = 410 }) {
  if (!taste) return null;
  const eyNow = model.ey(brew);
  // One thing at a time: a taste problem is fixed first, and strength waits for the next cup.
  const strengthFirst = taste === 'good';
  const wanted = brew.ratio + (strength === 'weak' ? -RATIO_STEP : strength === 'strong' ? RATIO_STEP : 0);
  const ratio = strengthFirst ? Math.min(RANGE.ratio[1], Math.max(RANGE.ratio[0], wanted)) : brew.ratio;
  const dosed = { ...brew, ratio };
  const doseChanged = ratio !== brew.ratio;
  const notes = [];
  if (strength !== 'ok' && !strengthFirst) notes.push(`The cup was also ${strength === 'weak' ? 'weak' : 'strong'}. Fix the taste first, then change the dose on the cup after.`);
  if (strengthFirst && strength !== 'ok' && !doseChanged) notes.push(`Already at the ${strength === 'weak' ? 'strongest' : 'weakest'} ratio this app covers (1:${brew.ratio}).`);
  const options = [];

  const usable = (r) => r && inRange(r.temp, RANGE.temp) && inRange(r.grind, RANGE.grind)
    // never advise going (further) into the clogging zone
    && !(r.grind < limit && r.grind < brew.grind)
    // never advise hotter water than the app itself calls harsh or sensible
    && !(r.temp > brew.temp && r.temp > (r.roast === 'dark' ? DARK_MAX_TEMP : MAX_ADVISED_TEMP));
  const add = (id, title, recipe) => {
    if (!usable(recipe) || options.some((o) => o.id === id)) return;
    const ey = model.ey(recipe);
    options.push({ id, title, recipe, ey, strengthRel: tds(ey, recipe.ratio) / tds(eyNow, brew.ratio) });
  };

  /** Grind (whole steps) that gives `target`; with `force`, at least one step in that direction. */
  const grindTo = (r, target, force = 0) => {
    let n = Math.round((model.solve.grind(r, target) - r.grind) / grindStep);
    if (force && Math.sign(n) !== force) n = force;
    n = Math.max(-MAX_CLICKS, Math.min(MAX_CLICKS, n));
    return { ...r, grind: r.grind + n * grindStep };
  };
  const tempTo = (r, target, force = 0) => {
    let t = Math.round(model.solve.temp(r, target));
    if (force && Math.sign(t - r.temp) !== force) t = r.temp + force;
    t = Math.max(r.temp - MAX_TEMP_STEP, Math.min(r.temp + MAX_TEMP_STEP, t));
    return { ...r, temp: t };
  };
  /** Coarser (+1) or finer (−1) with temperature making up for it: the same extraction, another flow. */
  const paired = (r, direction, target = TARGET.center, fewest = 1) => {
    const tries = [1, 2, 3].filter((n) => n >= fewest).map((n) => tempTo({ ...r, grind: r.grind + direction * n * grindStep }, target))
      .filter(usable);
    tries.sort((a, b) => Math.abs(model.ey(a) - target) - Math.abs(model.ey(b) - target));
    return tries[0];
  };

  /** Less agitation, named for what changes (stirring first, then a pour). */
  const gentle = () => { const soft = gentler(dosed); if (soft) add('gentle', gentlerTitle(dosed, soft), soft); };

  let headline, why;
  if (taste === 'sour' || taste === 'bitter') {
    const sour = taste === 'sour';
    const target = sour ? TARGET.center - AIM : TARGET.center + AIM;
    const grindDir = sour ? -1 : 1;          // finer for sour, coarser for bitter
    const tempDir = sour ? 1 : -1;
    const grind = () => add('grind', sour ? 'Grind finer' : 'Grind coarser', grindTo(dosed, target, grindDir));
    const temp = () => add('temp', sour ? 'Use hotter water' : 'Use cooler water', tempTo(dosed, target, tempDir));
    const contradicts = (sour && time === 'slow') || (!sour && time === 'fast');

    headline = sour ? 'Extract a bit more' : 'Extract a bit less';
    why = sour ? 'Sourness usually means too little was extracted from the coffee.'
      : 'Bitterness and dryness usually mean too much was extracted.';
    if (contradicts) {
      if (sour) {
        add('paired', 'Grind coarser and use hotter water', paired(dosed, 1, target));
        temp();
        notes.push('Sour but slow often means the bed clogged and water found shortcuts. Grinding finer would likely make that worse, so use heat for extraction. A coarser grind with hotter water fixes the flow and keeps extraction.');
      } else {
        temp();
        gentle();
        notes.push('Bitter but fast often means water ran through channels. Pour low and slow in small circles, keep the water off the paper, and check that the bed ends up flat.');
        grind();
      }
    } else {
      grind();
      temp();
      // A flat, sour cup can also get more contact: stir more, or pour in one more stage.
      if (sour && time !== 'slow') {
        const more = livelier(dosed);
        add('agitate', more && more.stir !== dosed.stir ? 'Stir a bit more' : 'Pour in one more stage', more);
      }
      if (time === (sour ? 'fast' : 'slow')) notes.push(`Your brew time agrees: it ran ${time}, so grind is the first thing to change.`);
    }
  } else if (taste === 'both') {
    headline = 'Even out the extraction';
    why = 'Sour and bitter together (or a drying finish) usually means some grounds gave too much and others too little.';
    const coarser = { ...dosed, grind: dosed.grind + 2 * grindStep };
    if (time === 'fast') {
      gentle();
      notes.push('It also ran fast: pour in slow circles, keep off the paper and level the bed.');
    } else {
      add('grind', 'Grind a bit coarser', coarser);
      gentle();
    }
    if (!options.length) notes.push('Pour low and slow, wet all the grounds in the bloom and finish with a flat bed.');
  } else {
    headline = doseChanged ? 'Same taste, different strength' : 'Keep this recipe';
    why = doseChanged ? 'Only the dose needs to change. Grind makes up for what the new ratio does to extraction.'
      : 'It tasted good. That beats any brew time.';
    // Keeping the grind is the safer first move (a finer grind with more coffee can stall the drain).
    if (doseChanged) add('temp', 'Change the dose, keep the grind', tempTo(dosed, TARGET.center));
    if (doseChanged) add('grind', 'Change the dose and the grind', grindTo(dosed, TARGET.center));
    if (time === 'slow' || time === 'fast') {
      const slow = time === 'slow';
      add('paired', slow ? 'Optional: drain faster, same extraction' : 'Optional: drain slower, same extraction',
        paired(dosed, slow ? 1 : -1, TARGET.center, 2));
      notes.push(`It ran ${time}. Change that only if it bothers you: grind and temperature move together so the cup stays similar. Brew time also varies from cup to cup with how you pour, so one click would not show.`);
    }
  }

  if (doseChanged) notes.push(strength === 'weak' ? 'The extra coffee is for the weak cup.' : 'The smaller dose is for the strong cup.');
  // Nothing fits inside the limits: the dose and technique are what is left.
  if (!options.length && taste !== 'good') {
    gentle();
    if (!options.length) notes.push('Grind and temperature are at their limits here. Try a different filter or coffee.');
  }
  // Say why the temperature lever is missing instead of leaving a gap.
  if ((taste === 'sour' || taste === 'bitter') && !options.some((o) => o.id === 'temp')) {
    const ceiling = brew.roast === 'dark' ? DARK_MAX_TEMP : MAX_ADVISED_TEMP;
    if (taste === 'sour' && brew.temp >= ceiling) notes.push(`Already at ${brew.temp} °C, as hot as this app advises${brew.roast === 'dark' ? ' for dark roasts' : ''}, so the grind is the lever.`);
    if (taste === 'bitter' && brew.temp <= RANGE.temp[0]) notes.push(`Already at ${brew.temp} °C, the coolest this app covers, so the grind is the lever.`);
  }
  if (brew.roast === 'dark' && taste !== 'good' && (brew.temp > DARK_MAX_TEMP || options.some((o) => o.recipe.temp > DARK_MAX_TEMP))) {
    notes.push(`Dark roasts turn harsh and ashy above about ${DARK_MAX_TEMP} °C. Try ${DARK_MAX_TEMP - 4}–${DARK_MAX_TEMP} °C before anything else.`);
  }
  return { headline, why, options, notes };
}

/** For exploring the map: what brings `plan` back to the extraction of `brew`. */
export function compensate(model, brew, plan, { grindStep = 30, limit = 410 } = {}) {
  const target = model.ey(brew);
  const dEy = model.ey(plan) - target;
  const grind = plan.grind + Math.round((model.solve.grind(plan, target) - plan.grind) / grindStep) * grindStep;
  const temp = Math.round(model.solve.temp(plan, target));
  return {
    dEy,
    grind: grind !== plan.grind && inRange(grind, RANGE.grind) && !(grind < limit) ? grind : null,
    temp: temp !== plan.temp && inRange(temp, RANGE.temp) ? temp : null,
  };
}
