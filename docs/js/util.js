/** Small shared helpers. */

export const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
export const num = (v, digits = 1) => v.toFixed(digits);
export const signed = (v, digits = 1) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(digits);
