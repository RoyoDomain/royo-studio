// Vector charts for the PDF documents. Each draws on a PdfPage with its top left corner at (x, y).
import { textWidth } from './cad.js';

export const INK = '#14181f', ACCENT = '#d71921', SOFT = '#5d6672', RULE = '#d9dde3', PANEL = '#f3f4f6';
export const SERIES = ['#14181f', '#d71921', '#3f5d78', '#8a9bac', '#b98336', '#4f8069', '#7a4f6d', '#c5ccd4'];

// text shortened to a width
export function clip(t, width, size, bold) {
  let v = String(t); if (textWidth(v, size, bold) <= width) return v;
  while (v.length > 1 && textWidth(v + '...', size, bold) > width) v = v.slice(0, -1);
  return v.trimEnd() + '...';
}
const sector = (cx, cy, r0, r1, a0, a1) => {
  const steps = Math.max(2, Math.ceil((a1 - a0) / .06)), at = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)], pts = [];
  for (let i = 0; i <= steps; i++) pts.push(at(r1, a0 + (a1 - a0) * i / steps));
  for (let i = steps; i >= 0; i--) pts.push(at(r0, a0 + (a1 - a0) * i / steps));
  return pts;
};

// Key figures in a row of panels. items: [label, value, note]
export function tiles(p, x, y, w, items, h = 62) {
  const gap = 7, each = (w - gap * (items.length - 1)) / items.length;
  items.forEach(([label, value, note], i) => {
    const left = x + i * (each + gap);
    p.rect(left, y, each, h, { stroke: null, fill: i ? PANEL : INK }); p.rect(left, y, 3, h, { stroke: null, fill: ACCENT });
    const on = i ? INK : '#ffffff', dim = i ? SOFT : '#b9c0ca';
    p.text(left + 11, y + 15, clip(label.toUpperCase(), each - 16, 6.5, true), { size: 6.5, bold: true, color: dim });
    let size = 17; while (size > 9 && textWidth(value, size, true) > each - 18) size -= .5;
    p.text(left + 11, y + 36, value, { size, bold: true, color: on });
    if (note) p.text(left + 11, y + h - 10, clip(note, each - 16, 7, false), { size: 7, color: dim });
  });
  return h;
}

// Share of a whole, with its key beside it. data: [label, value, text]
export function donut(p, x, y, w, data, { centre = '', caption = '', r = 66 } = {}) {
  const rows = data.filter(d => d[1] > 0), total = rows.reduce((a, d) => a + d[1], 0); if (!total) return 0;
  const h = Math.max(r * 2 + 6, rows.length * 19 + 8), cx = x + r + 4, cy = y + h / 2;
  let a = 0; rows.forEach((d, i) => { const b = a + d[1] / total * Math.PI * 2; p.path(sector(cx, cy, r * .6, r, a, b), true, { stroke: '#ffffff', fill: SERIES[i % SERIES.length], w: 1 }); a = b; });
  if (centre) { let size = 15; while (size > 8 && textWidth(centre, size, true) > r * 1.1) size -= .5; p.text(cx, cy + (caption ? 1 : 5), centre, { size, bold: true, align: 'center', color: INK }); }
  if (caption) p.text(cx, cy + 13, caption, { size: 7, align: 'center', color: SOFT });
  const left = cx + r + 22, right = x + w; let top = y + (h - rows.length * 19) / 2;
  rows.forEach((d, i) => {
    p.rect(left, top + 5, 9, 9, { stroke: null, fill: SERIES[i % SERIES.length] });
    const share = `${(d[1] / total * 100).toFixed(1)}%`, figure = d[2] || '';
    p.text(right, top + 13, share, { size: 8.5, bold: true, align: 'right', color: INK });
    if (figure) p.text(right - 40, top + 13, figure, { size: 8.5, align: 'right', color: SOFT });
    p.text(left + 15, top + 13, clip(d[0], right - 40 - textWidth(figure, 8.5, false) - left - 24, 8.5, false), { size: 8.5, color: INK });
    p.line(left, top + 19, right, top + 19, { stroke: RULE, w: .4 });
    top += 19;
  });
  return h;
}

// Horizontal bars. data: [label, value, text]
export function bars(p, x, y, w, data, { colour = INK, label = .34, row = 18 } = {}) {
  const max = Math.max(...data.map(d => d[1]), 1e-9), lw = w * label, room = w - lw - 70;
  data.forEach((d, i) => {
    const top = y + i * row, len = Math.max(1, d[1] / max * room);
    p.text(x, top + row / 2 + 3, clip(d[0], lw - 8, 8.2, false), { size: 8.2, color: INK });
    p.rect(x + lw, top + 4, room, row - 8, { stroke: null, fill: PANEL });
    p.rect(x + lw, top + 4, len, row - 8, { stroke: null, fill: i ? colour : ACCENT });
    p.text(x + w, top + row / 2 + 3, d[2] ?? String(d[1]), { size: 8.2, bold: true, align: 'right', color: INK });
  });
  return data.length * row;
}

// Upright columns, for a handful of values such as area by floor. data: [label, value, text]
export function columns(p, x, y, w, h, data) {
  const max = Math.max(...data.map(d => d[1]), 1e-9), slot = w / data.length, bw = Math.min(54, slot * .58), base = y + h - 16;
  for (let i = 1; i <= 4; i++) p.line(x, base - (h - 34) * i / 4, x + w, base - (h - 34) * i / 4, { stroke: RULE, w: .35 });
  data.forEach((d, i) => {
    const cx = x + slot * (i + .5), tall = Math.max(1, d[1] / max * (h - 34));
    p.rect(cx - bw / 2, base - tall, bw, tall, { stroke: null, fill: i % 2 ? '#3f5d78' : INK });
    p.text(cx, base - tall - 4, d[2] ?? String(d[1]), { size: 7.8, bold: true, align: 'center', color: INK });
    p.text(cx, base + 12, clip(d[0], slot - 4, 7.5, false), { size: 7.5, align: 'center', color: SOFT });
  });
  p.line(x, base, x + w, base, { stroke: INK, w: .8 });
  return h;
}

// A programme as bars on a week scale. rows: [{ name, start, weeks, phase }]
export function gantt(p, x, y, w, rows, weeks, { row = 19, label = .4, colours = {} } = {}) {
  const lw = w * label, room = w - lw - 6, wk = room / weeks, step = Math.max(1, Math.ceil(weeks / 12));
  const h = rows.length * row + 18;
  for (let n = 0; n <= weeks; n += step) { const at = x + lw + n * wk; p.line(at, y + 13, at, y + h, { stroke: RULE, w: .4 }); p.text(at, y + 9, `W${n}`, { size: 6.8, align: 'center', color: SOFT }); }
  rows.forEach((r, i) => {
    const top = y + 18 + i * row, from = x + lw + r.start * wk, len = Math.max(2, r.weeks * wk);
    if (i % 2 === 0) p.rect(x, top, lw - 4, row, { stroke: null, fill: PANEL });
    p.text(x + 4, top + row / 2 + 3, clip(r.name, lw - 14, 8, false), { size: 8, color: INK });
    p.rect(from, top + 4, len, row - 8, { stroke: null, fill: colours[r.phase] || INK });
    const t = `${r.weeks} wk`, after = from + len + 4, fits = after + textWidth(t, 7, false) < x + w;
    p.text(fits ? after : from - 4, top + row / 2 + 2.5, t, { size: 7, align: fits ? 'left' : 'right', color: SOFT });
  });
  return h;
}

// A score out of 100 as a half dial.
export function gauge(p, cx, y, r, score, caption) {
  const cy = y + r, k = Math.max(0, Math.min(100, score)) / 100, a0 = -Math.PI / 2;
  p.path(sector(cx, cy, r * .68, r, a0, Math.PI / 2), true, { stroke: null, fill: RULE });
  if (k > 0) p.path(sector(cx, cy, r * .68, r, a0, a0 + Math.PI * k), true, { stroke: null, fill: k >= .75 ? '#2f7d57' : k >= .5 ? '#b98336' : ACCENT });
  p.text(cx, cy - 6, String(Math.round(score)), { size: r * .42, bold: true, align: 'center', color: INK });
  if (caption) p.text(cx, cy + 12, caption, { size: 8, align: 'center', color: SOFT });
  return r + 20;
}
