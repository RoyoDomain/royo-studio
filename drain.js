// Roof gutters and downpipes: where they are, what roof drains to each pipe, and a pipe size read from IS 2527.
import { area as ringArea } from './geo.js';

export const PIPE_DIA = [50, 65, 75, 90, 100, 110, 160];
export const SPACING = 6; // IS 2527:1984 clause 5.3.4 calls about 6 m a reasonable distance between pipes
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (v, k = 1000) => Math.round(v * k) / k;

export function cleanDrain(d) {
  d = d && typeof d === 'object' ? d : {};
  const pipes = {};
  for (const [k, list] of Object.entries(d.pipes && typeof d.pipes === 'object' ? d.pipes : {}).slice(0, 300)) {
    if (!Array.isArray(list) || k.length > 60 || k === '__proto__') continue;
    pipes[k] = list.map(Number).filter(Number.isFinite).slice(0, 60).map(t => round(clamp(t, 0, 1), 10000)).sort((a, b) => a - b);
  }
  const rain = Math.round(clamp(parseFloat(d.rain) || 0, 0, 500));
  const dia = PIPE_DIA.includes(+d.dia) ? +d.dia : 0;
  const ok = d.ok && typeof d.ok === 'object' && d.ok.by && d.ok.sig ? { by: String(d.ok.by).slice(0, 60), sig: String(d.ok.sig).slice(0, 40) } : null;
  return { rain, dia, pipes, ok };
}

// one gutter: a → b runs from the end nearer the back / left of the building, so distances read the same way everywhere
export function gutter(id, a, b, extra) {
  const swap = a[2] > b[2] + 1e-6 || (Math.abs(a[2] - b[2]) <= 1e-6 && a[0] > b[0]);
  if (swap) { [a, b] = [b, a]; if (extra.pa) [extra.pa, extra.pb] = [extra.pb, extra.pa]; }
  return { id, a, b, len: Math.hypot(b[0] - a[0], b[2] - a[2]), area: 0, ...extra, pa: extra.pa || a, pb: extra.pb || b };
}
export const along = (g, t, line = false) => { const a = line ? g.a : g.pa, b = line ? g.b : g.pb; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
export const withPipes = (g, d, auto) => { const own = d && Object.hasOwn(d.pipes, g.id) ? d.pipes[g.id] : null; return Object.assign(g, { ts: own ? [...own] : auto, custom: !!own }); };

// Gutters of the main steel building, from its eaves. Plan area is split by which way each slope falls.
export function mainGutters(s, g) {
  const d = s.drain, W = s.W, L = s.L, flat = s.roof === 'flat';
  const list = g.eaves.map(([p, q], i) => {
    const acrossZ = Math.abs(p[0] - q[0]) < 1e-6, edge = !g.hipped && Math.abs(Math.abs(p[0]) - W / 2) < 1e-6;
    const ox = edge ? Math.sign(p[0]) * (flat ? .18 : .5) : g.hipped && acrossZ ? Math.sign(p[0]) * .5 : 0, oz = g.hipped && !acrossZ ? Math.sign(p[2]) * .5 : 0;
    const drop = ox || oz ? (g.hipped ? -.14 : 0) : .04;
    return gutter(`m:${s.roof}:${i}`, [p[0] + ox, p[1] + drop, p[2] + oz], [q[0] + ox, q[1] + drop, q[2] + oz], { main: true, level: g.levels ? g.levels.length - 1 : 0, eaveY: p[1], x: p[0] });
  });
  if (g.hipped) {
    // faces come in sets of four: front, back, right, left; eaves are left, right, front, back
    g.faces.forEach((f, k) => { const to = list[[2, 3, 1, 0][k % 4]]; if (to) to.area += ringArea(f.map(p => ({ x: p[0], y: p[2] }))); });
  } else if (g.profile) {
    const p = g.profile, near = x => list.reduce((best, q) => !best || Math.abs(q.x - x) < Math.abs(best.x - x) ? q : best, null);
    let k = 0;
    for (let i = 0; i + 1 < p.length; i++) {
      if (Math.abs(p[i + 1][0] - p[i][0]) < 1e-9) continue; // a vertical step carries no plan area
      const f = g.faces[k++]; if (!f) break;
      const area = Math.abs(f[1][0] - f[0][0]) * Math.abs(f[f.length - 1][2] - f[0][2]);
      const dy = p[i + 1][1] - p[i][1];
      const walk = (j, step) => { while (p[j + step] && p[j + step][1] <= p[j][1] + 1e-9) j += step; return p[j][0]; };
      if (Math.abs(dy) < 1e-9) { for (const x of [walk(i, -1), walk(i + 1, 1)]) { const to = near(x); if (to) to.area += area / 2; } continue; }
      const to = near(dy > 0 ? walk(i, -1) : walk(i + 1, 1)); if (to) to.area += area;
    }
  }
  return list.map((q, i) => {
    // starting positions match earlier versions: pipes at both ends, or one at each corner of a hipped roof
    const end = Math.min(.1 / (q.len || 1), .4), auto = g.hipped ? [[end], [1 - end], [end], [1 - end]][i] || [end] : [end, 1 - end];
    return withPipes(q, d, auto);
  });
}

// Pipes in the drawing order of one gutter, each with the roof area that reaches it (halfway to its neighbours).
export function shares(g, ts = g.ts) {
  const list = [...ts].sort((a, b) => a - b);
  return list.map((t, i) => {
    const from = i ? (list[i - 1] + t) / 2 : 0, to = i < list.length - 1 ? (list[i + 1] + t) / 2 : 1;
    return { t, at: t * g.len, area: g.area * (to - from) };
  });
}

export const spaced = (len, gap = SPACING) => { const n = Math.max(1, Math.ceil(len / gap - 1e-6)); return Array.from({ length: n }, (_, k) => round((k + .5) / n, 10000)); };
// the middle of the widest stretch without a pipe
export function widestGap(g, ts = g.ts) {
  const l = [0, ...[...ts].sort((a, b) => a - b), 1]; let best = [0, .5];
  for (let i = 0; i + 1 < l.length; i++) { const ends = i === 0 || i === l.length - 2, w = (l[i + 1] - l[i]) * (ends && ts.length ? 2 : 1); if (w > best[0]) best = [w, i === 0 && ts.length ? 0 : i === l.length - 2 && ts.length ? 1 : (l[i] + l[i + 1]) / 2]; }
  const end = Math.min(.1 / (g.len || 1), .4); return round(clamp(best[1], end, 1 - end), 10000);
}

// IS 2527:1984 Table 3: roof area in sq m that one rainwater pipe drains, by pipe bore (mm) and rainfall (mm per hour).
// Read from an online scan of the standard, so every size stays "Not checked" until an engineer confirms it against the printed copy.
// Rows above 100 mm could not be read reliably and are left out.
export const TABLE3 = { rain: [50, 75, 100, 125, 150, 200], rows: [[50, [13.4, 8.7, 6.6, 5.3, 4.4, 3.3]], [65, [24.1, 16.0, 12.0, 9.6, 8.0, 6.0]], [75, [40.8, 27.0, 20.4, 16.3, 13.6, 10.2]], [100, [85.4, 57.0, 42.7, 34.2, 28.5, 21.3]]] };
// { dia } from the table (next higher rainfall column), or { why } when the table gives no answer
export function pipeSize(area, rain) {
  if (!rain) return { why: 'rain' };
  const col = TABLE3.rain.findIndex(r => r >= rain);
  if (col < 0) return { why: 'storm' };
  const row = TABLE3.rows.find(r => r[1][col] >= area - 1e-9), most = TABLE3.rows[TABLE3.rows.length - 1][1][col];
  return row ? { dia: row[0], column: TABLE3.rain[col], carries: row[1][col] } : { why: 'big', column: TABLE3.rain[col], most };
}
// what a chosen pipe is taken to carry: the largest table row not bigger than it
export function carries(dia, rain) {
  const col = TABLE3.rain.findIndex(r => r >= rain); if (!rain || col < 0) return null;
  const row = [...TABLE3.rows].reverse().find(r => r[0] <= dia); return row ? row[1][col] : null;
}

// The whole roof: every gutter with its pipes, sizes and warnings.
export function analyse(list, d, sq = v => `${v.toFixed(v < 100 ? 1 : 0)} sq m`) {
  const gutters = list.map((g, i) => {
    const pipes = shares(g).map(p => ({ ...p, size: pipeSize(p.area, d.rain) }));
    const worst = pipes.reduce((a, p) => Math.max(a, p.area), 0);
    const size = pipes.length ? pipeSize(worst, d.rain) : { why: 'none' };
    const warn = [];
    if (!pipes.length && g.area > .5) warn.push('No downpipe on this gutter.');
    if (size.why === 'big') warn.push(`One pipe gets ${sq(worst)}, but a 100 mm pipe is read as ${sq(size.most)}. At least ${Math.ceil(g.area / size.most - 1e-9)} evenly placed 100 mm pipes would be needed, or ask the engineer for a larger size.`);
    if (size.why === 'storm') warn.push('This rainfall is above the table. The engineer must size the pipes.');
    if (d.dia && d.rain && pipes.length) { const c = carries(d.dia, d.rain); if (c !== null && worst > c + 1e-9) warn.push(`The chosen ${d.dia} mm pipe is read as ${sq(c)} here, less than the ${sq(worst)} reaching one pipe.`); }
    return { ...g, name: `G${i + 1}`, pipes, worst, size, flow: d.rain ? g.area * d.rain / 60 : 0, warn };
  });
  const text = JSON.stringify([d.rain, d.dia, gutters.map(g => [g.id, Math.round(g.area * 10), Math.round(g.len * 100), g.ts])]);
  let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  const sig = (h >>> 0).toString(36) + '.' + text.length;
  return { gutters, sig, checked: d.ok && d.ok.sig === sig ? d.ok.by : '', rain: d.rain, dia: d.dia };
}
