/** How a brew tastes: anchors for the model and the plain-language profile of an extraction level. */
import { TARGET } from './model.js';

/** Sour ↔ bitter scale. `ey` is the extraction the map assigns to a brew the user describes this way. */
export const TASTE_ANCHORS = [
  { id: 'very-sour', label: 'Very sour, thin', ey: 16.5 },
  { id: 'sour', label: 'Rather sour', ey: 18.0 },
  { id: 'balanced', label: 'Balanced', ey: 20.0 },
  { id: 'bitter', label: 'Rather bitter', ey: 22.0 },
  { id: 'very-bitter', label: 'Bitter, harsh', ey: 23.5 },
];

export const tasteEy = (id) => TASTE_ANCHORS.find((t) => t.id === id)?.ey;

/** Taste of an extraction level and of a change in strength (UC Davis: Frost, Batali). */
export function profile(ey, strength = 1) {
  let main;
  if (ey < 17.5) main = 'Strongly under-extracted: sharp sourness, thin body, no sweetness.';
  else if (ey < TARGET.low) main = 'Slightly under-extracted: bright to sharp acidity, little sweetness.';
  else if (ey < 19.5) main = 'Lower half of the target band: fruity acidity, lighter body, sweetness developing.';
  else if (ey <= 20.5) main = 'Middle of the band: balanced acidity and sweetness.';
  else if (ey <= TARGET.high) main = 'Upper half of the band: fuller body and sweetness, bitterness starts to show.';
  else if (ey <= 23) main = 'Over-extracted: bitterness and dryness cover the fruit.';
  else main = 'Heavily over-extracted: bitter, harsh, woody.';

  let side = '';
  if (strength > 1.03) side = 'A stronger brew amplifies acidity and bitterness and takes away sweetness.';
  else if (strength < 0.97) side = 'A weaker brew tends to be sweeter and lighter, but less intense.';
  return { main, side };
}
