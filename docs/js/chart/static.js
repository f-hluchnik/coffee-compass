/**
 * The static layer of the map: zones, grid, contour lines, labels, clogging zone and axes.
 * It shows the field of the *current brew's* settings; it only changes when those settings change.
 */
import { TARGET, CONTOUR_LEVELS } from '../model.js';
import { G0, G1, T0, T1, layout, tempAt, contourPath, boundary, polygon, clampTemp, clampGrind, fmt } from './geometry.js';

const decimal = (v, digits = 1) => v.toFixed(digits);

export function buildStatic(w, h, { model, base, limit, detail = false, clickUm = 0, shift = 1, mini = false, inClicks = false }) {
  const L = layout(w, h, mini);
  const narrow = L.plotW < 420;
  const clogX = L.x(clampGrind(limit * shift));   // clogging depends on the actual grind, so it moves with `shift`
  return [
    defs(L),
    zones(L, model, base),
    grid(L),
    contours(L, model, base, detail),
    zoneLabels(L, model, base, narrow, clogX),
    cloggingZone(L, clogX, narrow),
    mini ? miniAxes(L, inClicks ? clickUm : 0) : axes(L, narrow, clickUm),
  ].join('');
}

const defs = (L) => `<defs>
  <clipPath id="${L.id('plot-clip')}"><rect x="${fmt(L.x(G0))}" y="${fmt(L.y(T1))}" width="${fmt(L.plotW)}" height="${fmt(L.plotH)}"/></clipPath>
  <pattern id="${L.id('hachure')}" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(40)">
    <line x1="0" y1="0" x2="0" y2="7" class="hachure-line"/>
  </pattern>
</defs>`;

function zones(L, model, base) {
  const low = boundary(L, model, base, TARGET.low);
  const high = boundary(L, model, base, TARGET.high);
  const [xL, xR, top, bottom] = [L.x(G0), L.x(G1), L.y(T1), L.y(T0)];
  return `<g clip-path="url(#${L.id('plot-clip')})">
    <path class="zone-under" d="${polygon([...low, [xR, bottom], [xL, bottom]])}"/>
    <path class="zone-balanced" d="${polygon([...low, ...high.slice().reverse()])}"/>
    <path class="zone-over" d="${polygon([...high, [xR, top], [xL, top]])}"/>
  </g>`;
}

function grid(L) {
  const [xL, xR, top, bottom] = [L.x(G0), L.x(G1), L.y(T1), L.y(T0)];
  let s = '<g class="gridlines">';
  for (let g = 400; g < G1; g += 100) s += `<line x1="${fmt(L.x(g))}" y1="${fmt(top)}" x2="${fmt(L.x(g))}" y2="${fmt(bottom)}"/>`;
  for (let t = 90; t < T1; t += 5) s += `<line x1="${fmt(xL)}" y1="${fmt(L.y(t))}" x2="${fmt(xR)}" y2="${fmt(L.y(t))}"/>`;
  s += '</g><g class="minor-ticks">';
  for (let g = G0; g <= G1; g += 50) s += `<line x1="${fmt(L.x(g))}" y1="${fmt(bottom)}" x2="${fmt(L.x(g))}" y2="${fmt(bottom + (g % 100 === 0 ? 6 : 3))}"/>`;
  for (let t = T0; t <= T1; t += 1) s += `<line x1="${fmt(xL)}" y1="${fmt(L.y(t))}" x2="${fmt(xL - (t % 5 === 0 ? 6 : 3))}" y2="${fmt(L.y(t))}"/>`;
  return `${s}</g>`;
}

/** A grind (near a preferred one) where the contour is well inside the plot, for placing its label. */
function labelPosition(model, base, level, index) {
  const preferred = 520 + (index % 4) * 110;
  for (let d = 0; d <= 400; d += 10) {
    for (const g of [preferred + d, preferred - d]) {
      if (g < 450 || g > 1060) continue;
      const t = tempAt(model, base, g, level);
      if (Number.isFinite(t) && t > T0 + 1.4 && t < T1 - 1.4) return { g, t };
    }
  }
  return null;
}

function contours(L, model, base, detail) {
  let lines = `<g clip-path="url(#${L.id('plot-clip')})">`;
  let labels = '';
  CONTOUR_LEVELS.forEach((level, i) => {
    const d = contourPath(L, model, base, level);
    if (!d) return;
    const edge = level === TARGET.low || level === TARGET.high;
    lines += `<path class="contour${edge ? ' contour-target' : ''}${detail || edge ? '' : ' faint'}" d="${d}"/>`;
    const at = detail && labelPosition(model, base, level, i);
    if (at) labels += `<text class="contour-label${edge ? ' is-target' : ''}" x="${fmt(L.x(at.g))}" y="${fmt(L.y(at.t))}" text-anchor="middle" dominant-baseline="middle">${decimal(level, level % 1 ? 1 : 0)}%</text>`;
  });
  return `${lines}</g>${labels}`;
}

/** First column (scanning from the right, or the left) where a zone is tall enough for its label. */
function labelSpot(topFn, bottomFn, fromRight, minHeight = 24) {
  const columns = [];
  for (let g = 460; g <= 1080; g += 20) columns.push(g);
  if (fromRight) columns.reverse();
  for (const g of columns) {
    const top = topFn(g), bottom = bottomFn(g);
    if (bottom - top >= minHeight) return { g, y: (top + bottom) / 2 };
  }
  return null;
}

function zoneLabels(L, model, base, narrow, clogX) {
  const [xR, top, bottom] = [L.x(G1), L.y(T1), L.y(T0)];
  const yLow = (g) => L.y(clampTemp(tempAt(model, base, g, TARGET.low)));
  const yHigh = (g) => L.y(clampTemp(tempAt(model, base, g, TARGET.high)));
  const label = (spot, text, cls) => {
    if (!spot) return '';
    const half = text.length * 3.4;
    const x = Math.min(xR - half - 6, Math.max(clogX + half + 6, L.x(spot.g)));
    return `<text class="zone-label ${cls}" x="${fmt(x)}" y="${fmt(spot.y)}" text-anchor="middle" dominant-baseline="middle">${text}</text>`;
  };
  return label(labelSpot(yLow, () => bottom, true), narrow ? 'sour' : 'sour · thin', 'zl-under')
    + label(labelSpot(yHigh, yLow, true), 'balanced', 'zl-good')
    + label(labelSpot(() => top, yHigh, false), narrow ? 'bitter' : 'bitter · dry', 'zl-over');
}

function cloggingZone(L, clogX, narrow) {
  const [xL, top, bottom] = [L.x(G0), L.y(T1), L.y(T0)];
  return `<g class="channel">
    <rect x="${fmt(xL)}" y="${fmt(top)}" width="${fmt(Math.max(0, clogX - xL))}" height="${fmt(L.plotH)}" fill="url(#${L.id('hachure')})"/>
    <line x1="${fmt(clogX)}" y1="${fmt(top)}" x2="${fmt(clogX)}" y2="${fmt(bottom)}" class="channel-edge"/>
    <text class="zone-label zl-bad" transform="translate(${fmt((xL + clogX) / 2)},${fmt((top + bottom) / 2)}) rotate(-90)" text-anchor="middle" dominant-baseline="middle">${narrow ? 'clogging' : 'clogging risk'}</text>
  </g>`;
}

function axes(L, narrow, clickUm) {
  const [xL, top, bottom] = [L.x(G0), L.y(T1), L.y(T0)];
  const text = (cls, x, y, anchor, content) => `<text class="${cls}" x="${fmt(x)}" y="${fmt(y)}" text-anchor="${anchor}" dominant-baseline="middle">${content}</text>`;
  let s = `<rect class="plot-frame" x="${fmt(xL)}" y="${fmt(top)}" width="${fmt(L.plotW)}" height="${fmt(L.plotH)}"/>`;

  for (let g = G0; g <= G1; g += narrow ? 200 : 100) s += text('tick', L.x(g), bottom + 20, 'middle', g);
  s += text('tick tick-unit', xL - (L.compact ? 9 : 20), bottom + 20, 'end', 'µm');
  if (clickUm) {
    const every = narrow ? 10 : 5;
    for (let c = Math.ceil(G0 / clickUm / every) * every; c * clickUm <= G1; c += every) {
      s += text('tick tick-click', L.x(c * clickUm), bottom + 36, 'middle', c);
    }
    s += text('tick tick-click tick-unit', xL - (L.compact ? 9 : 20), bottom + 36, 'end', 'clicks');
  }
  for (let t = T0; t <= T1; t += 5) s += text('tick', xL - 10, L.y(t), 'end', `${t}°`);

  const note = clickUm && !narrow ? '  ·  clicks = Comandante C40' : '';
  s += text('axis-title', xL + L.plotW / 2, L.h - 6, 'middle', `grind size: finer ← → coarser${note}`);
  // On a phone the degree signs on the ticks say enough; the rotated title would cost plot width.
  if (!L.compact) s += `<text class="axis-title" transform="translate(13,${fmt(top + L.plotH / 2)}) rotate(-90)" text-anchor="middle">water temperature (°C)</text>`;
  return s;
}

/** Ticks only, with the grind in the unit the sliders use. */
function miniAxes(L, clickUm) {
  const [xL, top, bottom] = [L.x(G0), L.y(T1), L.y(T0)];
  const text = (x, y, anchor, content) => `<text class="tick" x="${fmt(x)}" y="${fmt(y)}" text-anchor="${anchor}" dominant-baseline="middle">${content}</text>`;
  let s = `<rect class="plot-frame" x="${fmt(xL)}" y="${fmt(top)}" width="${fmt(L.plotW)}" height="${fmt(L.plotH)}"/>`;
  if (clickUm) {
    for (let c = Math.ceil(G0 / clickUm / 10) * 10; c * clickUm <= G1; c += 10) s += text(L.x(c * clickUm), bottom + 10, 'middle', `${c} clicks`);
  } else {
    for (let g = 500; g < G1; g += 200) s += text(L.x(g), bottom + 10, 'middle', `${g} µm`);
  }
  for (let t = 90; t <= T1; t += 5) s += text(xL - 5, L.y(t), 'end', `${t}°`);
  return s;
}
