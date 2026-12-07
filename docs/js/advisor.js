/** Turns a goal into concrete recipe changes, and works out what to compensate. Pure functions. */
import { RANGE, TARGET, RETENTION, tds, inRange } from './model.js';
import { INTENSITY, goalTarget } from './goals.js';

export const strengthRel = (model, from, to) =>
  tds(model.ey(to), to.ratio) / tds(model.ey(from), from.ratio);

/** List of what differs between two recipes, for display. */
function describe(base, rec) {
  const changes = [];
  if (Math.abs(rec.ratio - base.ratio) > 0.04) changes.push({ key: 'ratio', from: base.ratio, to: rec.ratio });
  if (Math.abs(rec.grind - base.grind) > 4) changes.push({ key: 'grind', from: base.grind, to: rec.grind });
  if (Math.abs(rec.temp - base.temp) > 0.24) changes.push({ key: 'temp', from: base.temp, to: rec.temp });
  if (rec.pours !== base.pours) changes.push({ key: 'pours', from: base.pours, to: rec.pours });
  if (rec.stir !== base.stir) changes.push({ key: 'stir', from: base.stir, to: rec.stir });
  return changes;
}

/** Round to the control's step, but by at least one step in the wanted direction (so a change never vanishes). */
function snap(v, step, from) {
  let r = Math.round(v / step) * step;
  if (Math.abs(r - from) < step / 2 && Math.abs(v - from) > 1e-9) r = from + Math.sign(v - from) * step;
  return r;
}

/** Why a recipe cannot be used (settings outside the supported ranges). */
function infeasibility(rec) {
  const reasons = [];
  if (!inRange(rec.grind, RANGE.grind)) reasons.push(`grind ${Math.round(rec.grind)} µm is outside the map (${RANGE.grind[0]}–${RANGE.grind[1]} µm)`);
  if (!inRange(rec.temp, RANGE.temp)) reasons.push(`${rec.temp.toFixed(0)} °C is outside ${RANGE.temp[0]}–${RANGE.temp[1]} °C`);
  if (!inRange(rec.ratio, RANGE.ratio)) reasons.push(`a ratio of 1:${rec.ratio} is outside 1:${RANGE.ratio[0]}–1:${RANGE.ratio[1]}`);
  return reasons;
}

/**
 * Options for a goal. Each has a final recipe (rounded to the controls' steps), its extraction,
 * the change in strength, warnings, and whether it is feasible.
 */
export function buildOptions(goal, intensity, base, model, { channelingLimit = 410, grindStep = 10, tempStep = 1 } = {}) {
  const k = INTENSITY[intensity] ?? 1;
  const eyNow = model.ey(base);
  const { dEy, strength } = goalTarget(goal, eyNow, k, tds(eyNow, base.ratio));
  const eyTarget = eyNow + dEy;
  const needsExtraction = Math.abs(dEy) >= 0.05;

  const options = [];
  const add = (lever, recipe) => {
    const reasons = infeasibility(recipe);
    const ey = model.ey(recipe);
    const warn = [];
    if (recipe.grind < channelingLimit && reasons.length === 0) warn.push('below your clogging limit, risk of channeling');
    if (ey < TARGET.low) warn.push('extraction below the target band, risk of thin, sour coffee');
    if (ey > TARGET.high) warn.push('extraction above the target band, risk of bitterness');
    options.push({
      id: lever, lever, recipe, changes: describe(base, recipe), ey, dEy: ey - eyNow,
      strengthRel: strengthRel(model, base, recipe), feasible: reasons.length === 0, reasons, warn,
    });
  };
  const adjust = (recipe, lever, step) => ({ ...recipe, [lever]: snap(model.solve[lever](recipe, eyTarget), step, base[lever]) });

  if (strength != null) {
    // Strength goals change the dose, then restore extraction with grind or temperature.
    const ratio = snap(RETENTION + (base.ratio - RETENTION) * (eyTarget / eyNow) / strength, 0.5, base.ratio);
    const withRatio = { ...base, ratio };
    if (goal === 'stronger' || goal === 'weaker') add('dose', withRatio);
    if (needsExtraction || Math.abs(ratio - base.ratio) >= 0.04) {
      add('grind', adjust(withRatio, 'grind', grindStep));
      add('temp', adjust(withRatio, 'temp', tempStep));
    }
  } else if (needsExtraction) {
    add('grind', adjust(base, 'grind', grindStep));
    add('temp', adjust(base, 'temp', tempStep));
    const technique = techniqueOption(base, model, eyTarget);
    if (technique) add('technique', technique);
  }
  return options;
}

/** Change stirring or the number of pours, whichever lands closer to the target extraction. */
function techniqueOption(base, model, eyTarget) {
  const round = (v, [lo, hi]) => Math.min(hi, Math.max(lo, Math.round(v)));
  const candidates = [
    { ...base, stir: round(model.solve.stir(base, eyTarget), RANGE.stir) },
    { ...base, pours: round(model.solve.pours(base, eyTarget), RANGE.pours) },
  ].filter((r) => r.stir !== base.stir || r.pours !== base.pours);
  candidates.sort((a, b) => Math.abs(model.ey(a) - eyTarget) - Math.abs(model.ey(b) - eyTarget));
  return candidates[0] ?? null;
}

/** What to change in `plan` (grind or temperature) to get the extraction of `base`. */
export function compensate(model, base, plan) {
  const eyBase = model.ey(base);
  const eyPlan = model.ey(plan);
  const grind = model.solve.grind(plan, eyBase);
  const temp = model.solve.temp(plan, eyBase);
  return {
    eyBase, eyPlan, dEy: eyPlan - eyBase,
    grind: { value: grind, ok: inRange(grind, RANGE.grind) },
    temp: { value: temp, ok: inRange(temp, RANGE.temp) },
    strengthRel: strengthRel(model, base, plan),
  };
}

/** Rule of thumb around recipe `r`: how a step in one setting is paid for by the other. */
export function exchangeRates(model, r, dGrind = 50, dTemp = 1) {
  const target = model.ey(r);
  const tempFor = (g) => model.solve.temp({ ...r, grind: g }, target);
  const grindFor = (t) => model.solve.grind({ ...r, temp: t }, target);
  const row = (kind, d, value, ok) => ({ kind, d, value, ok });
  const finer = r.grind - dGrind, coarser = r.grind + dGrind, cooler = r.temp - dTemp, hotter = r.temp + dTemp;
  return [
    row('grind', -dGrind, tempFor(finer) - r.temp, inRange(finer, RANGE.grind) && inRange(tempFor(finer), RANGE.temp)),
    row('grind', +dGrind, tempFor(coarser) - r.temp, inRange(coarser, RANGE.grind) && inRange(tempFor(coarser), RANGE.temp)),
    row('temp', -dTemp, grindFor(cooler) - r.grind, inRange(cooler, RANGE.temp) && inRange(grindFor(cooler), RANGE.grind)),
    row('temp', +dTemp, grindFor(hotter) - r.grind, inRange(hotter, RANGE.temp) && inRange(grindFor(hotter), RANGE.grind)),
  ];
}
