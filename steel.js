// The steel frame: section library, editable grid, columns and every member. No DOM here.
// Model coordinates are metres: x across, z toward the front, y up from the main floor.
import { pointIn } from './geo.js';

const SLAB = .15, TOPGAP = .09; // gap from the roof surface down to the top of a rafter
const r1 = v => +v.toFixed(1), r4 = v => +v.toFixed(4);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- sections (dimensions in mm, mass in kg/m) ----------
// name: [depth, flange width, web, flange, mass]
const ISMB = { 100: [100, 75, 4, 7.2, 11.5], 125: [125, 75, 4.4, 7.6, 13], 150: [150, 80, 4.8, 7.6, 14.9], 175: [175, 90, 5.5, 8.6, 19.3], 200: [200, 100, 5.7, 10.8, 25.4], 225: [225, 110, 6.5, 11.8, 31.2], 250: [250, 125, 6.9, 12.5, 37.3], 300: [300, 140, 7.5, 12.4, 44.2], 350: [350, 140, 8.1, 14.2, 52.4], 400: [400, 140, 8.9, 16, 61.6], 450: [450, 150, 9.4, 17.4, 72.4], 500: [500, 180, 10.2, 17.2, 86.9], 550: [550, 190, 11.2, 19.3, 104], 600: [600, 210, 12, 20.8, 123] };
const ISMC = { 75: [75, 40, 4.4, 7.3, 6.8], 100: [100, 50, 4.7, 7.5, 9.2], 125: [125, 65, 5, 8.1, 12.7], 150: [150, 75, 5.4, 9, 16.4], 200: [200, 75, 6.1, 11.4, 22.1], 250: [250, 80, 7.1, 14.1, 30.4], 300: [300, 90, 7.6, 13.6, 35.8] };

export const SEC_SHAPES = { ISMB: 'I-beam (ISMB)', PEB: 'Built-up I (PEB)', TAP: 'Tapered I (PEB)', ISMC: 'Channel (ISMC)', SHS: 'Square tube', RHS: 'Rectangular tube', CHS: 'Round pipe', Z: 'Z purlin', ISA: 'Angle', ROD: 'Round rod' };
// fields for a size typed by hand
export const SHAPE_FIELDS = {
  PEB: [['Depth', 400], ['Flange width', 180], ['Flange thickness', 10], ['Web thickness', 6]],
  TAP: [['Depth at start', 250], ['Depth at end', 500], ['Flange width', 180], ['Flange thickness', 10], ['Web thickness', 6]],
  SHS: [['Side', 100], ['Thickness', 4]], RHS: [['Depth', 150], ['Width', 100], ['Thickness', 5]], CHS: [['Outer diameter', 114], ['Thickness', 4.5]],
  Z: [['Depth', 150], ['Flange', 60], ['Lip', 20], ['Thickness', 2]], ISA: [['Leg', 75], ['Other leg', 75], ['Thickness', 6]], ROD: [['Diameter', 20]],
};
export const composeSec = (shape, v) => shape === 'PEB' ? `PEB ${v.join('x')}` : shape === 'TAP' ? `TAP ${v[0]}-${v[1]}x${v[2]}x${v[3]}x${v[4]}` : shape === 'SHS' ? `SHS ${v[0]}x${v[0]}x${v[1]}` : `${shape} ${v.join('x')}`;
export const STOCK = {
  ISMB: Object.keys(ISMB).map(k => `ISMB ${k}`), ISMC: Object.keys(ISMC).map(k => `ISMC ${k}`),
  PEB: ['PEB 300x150x8x5', 'PEB 400x180x10x6', 'PEB 500x200x10x6', 'PEB 600x200x12x6', 'PEB 750x220x12x8'],
  TAP: ['TAP 200-400x150x8x5', 'TAP 250-500x180x10x6', 'TAP 300-650x200x12x6'],
  SHS: ['SHS 40x40x2.6', 'SHS 50x50x3', 'SHS 60x60x3.2', 'SHS 72x72x4', 'SHS 80x80x4', 'SHS 91x91x4.5', 'SHS 100x100x4', 'SHS 113x113x5', 'SHS 132x132x5', 'SHS 150x150x6', 'SHS 200x200x8'],
  RHS: ['RHS 80x40x3', 'RHS 100x50x4', 'RHS 122x61x4.5', 'RHS 145x82x5', 'RHS 172x92x5', 'RHS 200x100x6', 'RHS 250x150x6'],
  CHS: ['CHS 48x3.2', 'CHS 60x3.6', 'CHS 76x3.6', 'CHS 89x4', 'CHS 114x4.5', 'CHS 140x5', 'CHS 168x5.4', 'CHS 219x6'],
  Z: ['Z 100x50x20x2', 'Z 125x50x20x2', 'Z 150x60x20x2', 'Z 175x60x20x2', 'Z 200x60x20x2', 'Z 200x75x20x2.5', 'Z 250x75x20x2.5'],
  ISA: ['ISA 50x50x5', 'ISA 65x65x6', 'ISA 75x75x6', 'ISA 90x90x8', 'ISA 100x100x8'],
  ROD: ['ROD 12', 'ROD 16', 'ROD 20', 'ROD 25', 'ROD 32'],
};
const cache = new Map();
export function parseSec(code) {
  if (typeof code !== 'string') return null;
  if (cache.has(code)) return cache.get(code);
  const m = /^(ISMB|ISMC|PEB|TAP|SHS|RHS|CHS|Z|ISA|ROD) ([0-9.x-]{1,40})$/.exec(code); let out = null;
  if (m) {
    const kind = m[1], v = m[2].split(/[x-]/).map(Number), ok = (n, max = 2000) => v.length === n && v.every(q => Number.isFinite(q) && q > 0 && q <= max);
    if (kind === 'ISMB' || kind === 'ISMC') { const t = (kind === 'ISMB' ? ISMB : ISMC)[m[2]]; if (t) out = { shape: kind === 'ISMB' ? 'I' : 'C', d: t[0], b: t[1], tw: t[2], tf: t[3], kgm: t[4] }; }
    else if (kind === 'PEB' && ok(4)) { const [d, b, tf, tw] = v; if (d > tf * 2 + 10) out = { shape: 'I', d, b, tf, tw, kgm: (2 * b * tf + (d - 2 * tf) * tw) * .00785 }; }
    else if (kind === 'TAP' && ok(5)) { const [d0, d1, b, tf, tw] = v; if (Math.min(d0, d1) > tf * 2 + 10) { const d = (d0 + d1) / 2; out = { shape: 'I', d, d0, d1, b, tf, tw, kgm: (2 * b * tf + (d - 2 * tf) * tw) * .00785 }; } }
    else if ((kind === 'SHS' || kind === 'RHS') && ok(3)) { const [d, b, t] = v; if (t * 2 < Math.min(d, b)) out = { shape: 'BOX', d, b, t, kgm: 2 * t * (d + b - 2 * t) * .96 * .00785 }; }
    else if (kind === 'CHS' && ok(2)) { const [d, t] = v; if (t * 2 < d) out = { shape: 'PIPE', d, b: d, t, kgm: .02466 * (d - t) * t }; }
    else if (kind === 'Z' && ok(4)) { const [d, b, lip, t] = v; out = { shape: 'Z', d, b, lip, t, kgm: t * (d + 2 * b + 2 * lip - 4 * t) * .00785 }; }
    else if (kind === 'ISA' && ok(3)) { const [d, b, t] = v; out = { shape: 'L', d, b, t, kgm: t * (d + b - t) * .00785 }; }
    else if (kind === 'ROD' && ok(1, 100)) { const d = v[0]; out = { shape: 'ROD', d, b: d, kgm: d * d / 162.2 }; }
    if (out) { out.code = code; out.kind = kind; out.kgm = r1(out.kgm * 10) / 10; }
  }
  if (cache.size < 500) cache.set(code, out);
  return out;
}

// preliminary sizes by clear span, a starting point for the engineer
const byLimit = (v, table) => (table.find(([lim]) => v <= lim + 1e-6) || table[table.length - 1])[1];
const ladder = Object.keys(ISMB).map(Number);
const nearestI = kgm => `ISMB ${ladder.find(k => ISMB[k][4] >= kgm * .97) || 600}`;
const rafterKg = span => byLimit(span, [[6, 12], [10, 19], [14, 26], [18, 37], [24, 46], [30, 62], [38, 87], [999, 104]]);
export function autoSec(role, c = {}) {
  const span = c.span || 6, H = c.H || 4, floors = c.floors || 1;
  if (role === 'rafter') return nearestI(rafterKg(span));
  if (role === 'column') return nearestI(rafterKg(span) * (1 + Math.max(0, H - 4) * .08) * (1 + .2 * (floors - 1)));
  if (role === 'floorColumn') return nearestI(19 * (1 + .2 * (floors - 1)));
  if (role === 'post') return H > 8 ? 'ISMB 200' : 'ISMB 150';
  if (role === 'hip') return nearestI(rafterKg(span));
  if (role === 'chord') return byLimit(span, [[10, 'SHS 60x60x3.2'], [14, 'SHS 72x72x4'], [18, 'SHS 91x91x4.5'], [24, 'SHS 113x113x5'], [32, 'SHS 132x132x5'], [999, 'SHS 150x150x6']]);
  if (role === 'web') return byLimit(span, [[12, 'SHS 40x40x2.6'], [20, 'SHS 50x50x3'], [30, 'SHS 60x60x3.2'], [999, 'SHS 72x72x4']]);
  if (role === 'purlin') return byLimit(c.bay || 5, [[4, 'Z 125x50x20x2'], [6, 'Z 150x60x20x2'], [7.5, 'Z 200x60x20x2'], [999, 'Z 250x75x20x2.5']]);
  if (role === 'girt') return 'Z 125x50x20x2';
  if (role === 'eave') return byLimit(c.bay || 5, [[6, 'SHS 100x100x4'], [7.5, 'ISMB 150'], [999, 'ISMB 200']]);
  if (role === 'transfer') return byLimit(span, [[6, 'ISMB 250'], [9, 'ISMB 350'], [12, 'ISMB 450'], [999, 'ISMB 600']]);
  if (role === 'primary') return byLimit(span, [[4, 'ISMB 200'], [5, 'ISMB 225'], [6, 'ISMB 250'], [7.5, 'ISMB 300'], [9, 'ISMB 400'], [999, 'ISMB 500']]);
  if (role === 'secondary') return byLimit(c.bay || 5, [[4, 'ISMB 125'], [6, 'ISMB 175'], [7.5, 'ISMB 225'], [999, 'ISMB 300']]);
  if (role === 'brace') return c.type === 'k' || c.type === 'v' ? 'ISA 65x65x6' : c.type === 'knee' || c.type === 'portal' ? 'SHS 80x80x4' : 'ROD 20';
  if (role === 'canopy') return 'SHS 100x100x4';
  if (role === 'canopyBeam') return 'RHS 100x50x4';
  return 'SHS 100x100x4';
}

export const FRAME_TYPES = { portal: 'Portal frame (solid rafter)', pratt: 'Pratt truss', howe: 'Howe truss', fink: 'Fink truss', warren: 'Warren truss' };
export const BRACE_TYPES = { x: 'Cross (X)', diag: 'Single diagonal', k: 'K brace', v: 'Inverted V', knee: 'Knee braces', portal: 'Portal brace', none: 'No bracing' };
export const BAY_MODES = { ends: 'End bays', all: 'Every bay', alt: 'Alternate bays', pick: 'Chosen bays' };
export const SIDES = { left: 'Left side', right: 'Right side', front: 'Front end', back: 'Back end' };
export const ROLES = { column: 'Main columns', post: 'Gable wind posts', rafter: 'Rafters', hip: 'Hip rafters', chord: 'Truss chords', web: 'Truss webs', purlin: 'Roof purlins', girt: 'Wall girts', eave: 'Eave and tie beams', transfer: 'Transfer beams', brace: 'Bracing', floorColumn: 'Floor columns', primary: 'Floor main beams', secondary: 'Floor joists', canopy: 'Canopy posts', canopyBeam: 'Canopy beams' };
// which section families suit each role
export const ROLE_SHAPES = { column: ['ISMB', 'PEB', 'TAP', 'SHS', 'RHS', 'CHS'], post: ['ISMB', 'SHS', 'RHS', 'CHS'], rafter: ['ISMB', 'PEB', 'TAP', 'RHS'], hip: ['ISMB', 'PEB', 'RHS'], chord: ['SHS', 'RHS', 'CHS', 'ISA', 'ISMC'], web: ['SHS', 'RHS', 'CHS', 'ISA'], purlin: ['Z', 'ISMC', 'RHS', 'SHS'], girt: ['Z', 'ISMC', 'RHS', 'SHS'], eave: ['SHS', 'RHS', 'ISMB', 'ISMC', 'CHS'], transfer: ['ISMB', 'PEB'], brace: ['ROD', 'ISA', 'SHS', 'CHS'], floorColumn: ['ISMB', 'SHS', 'RHS', 'CHS'], primary: ['ISMB', 'PEB'], secondary: ['ISMB', 'ISMC', 'RHS'], canopy: ['SHS', 'RHS', 'CHS', 'ISMB'], canopyBeam: ['RHS', 'SHS', 'ISMB', 'ISMC'], custom: ['SHS', 'RHS', 'CHS', 'ISMB', 'ISMC', 'ISA', 'ROD'] };

export function steelDefaults() {
  return { type: 'portal', heel: .15, panel: 1.5, purlinGap: 1.2, girtGap: 1.5, haunch: true, roofBrace: true, secs: {}, brace: { left: { type: 'x', mode: 'ends', pick: [] }, right: { type: 'x', mode: 'ends', pick: [] }, front: { type: 'none', mode: 'ends', pick: [] }, back: { type: 'none', mode: 'ends', pick: [] } }, frames: null, lines: null, posts: { front: 'auto', back: 'auto' }, cols: {}, extra: [], custom: [] };
}
const num = (v, a, b, d) => Number.isFinite(+v) && v !== '' && v !== null ? clamp(+v, a, b) : d;
const r6 = v => +v.toFixed(6);
const fracs = (a, max) => { if (!Array.isArray(a)) return null; const list = [...new Set(a.map(v => r6(num(v, 0, 1, 0))))].filter(v => v > 0 && v < 1).sort((p, q) => p - q).slice(0, max); return [0, ...list, 1]; };
export function cleanSteel(x) {
  const D = steelDefaults(), s = x && typeof x === 'object' ? x : {};
  D.type = Object.hasOwn(FRAME_TYPES, s.type) ? s.type : 'portal';
  D.heel = num(s.heel, .1, 3, .15); D.panel = num(s.panel, .6, 4, 1.5); D.purlinGap = num(s.purlinGap, .6, 2.5, 1.2); D.girtGap = num(s.girtGap, .6, 3, 1.5);
  D.haunch = s.haunch !== false; D.roofBrace = s.roofBrace !== false;
  for (const k of Object.keys(ROLES)) if (parseSec(s.secs?.[k])) D.secs[k] = s.secs[k];
  for (const side of Object.keys(SIDES)) { const b = s.brace?.[side]; if (!b) continue; D.brace[side] = { type: Object.hasOwn(BRACE_TYPES, b.type) ? b.type : D.brace[side].type, mode: Object.hasOwn(BAY_MODES, b.mode) ? b.mode : 'ends', pick: Array.isArray(b.pick) ? [...new Set(b.pick.map(v => Math.round(num(v, 0, 99, 0))))].slice(0, 100) : [] }; }
  D.frames = fracs(s.frames, 60); D.lines = fracs(s.lines, 30);
  for (const k of ['front', 'back']) { const v = s.posts?.[k]; D.posts[k] = v === 'none' ? 'none' : Number.isInteger(v) && v >= 0 && v <= 30 ? v : 'auto'; }
  for (const [key, c] of Object.entries(s.cols && typeof s.cols === 'object' ? s.cols : {}).slice(0, 500)) {
    if (!/^(c\d{1,2}\.\d{1,2}|p[fb]\.\d{1,2}|k\d{1,2}|f\d{1,2}\.\d{1,2})$/.test(key) || !c || typeof c !== 'object') continue;
    const o = {}; if (c.off) o.off = true; if (Number.isFinite(c.fx) && Number.isFinite(c.fz)) { o.fx = r4(clamp(c.fx, -.5, .5)); o.fz = r4(clamp(c.fz, -.5, 1)); } if (parseSec(c.sec)) o.sec = c.sec;
    if (Object.keys(o).length) D.cols[key] = o;
  }
  const seen = new Set();
  for (const c of Array.isArray(s.extra) ? s.extra.slice(0, 100) : []) { const id = String(c?.id || ''); if (!/^[\w-]{1,24}$/.test(id) || seen.has(id)) continue; seen.add(id); D.extra.push({ id, fx: r4(num(c.fx, -.5, .5, 0)), fz: r4(num(c.fz, -.5, 1, 0)), sec: parseSec(c.sec) ? c.sec : 'auto' }); }
  for (const c of Array.isArray(s.custom) ? s.custom.slice(0, 150) : []) { const id = String(c?.id || ''); const p = q => Array.isArray(q) && q.length === 3 && q.every(v => Number.isFinite(v)) ? [r4(clamp(q[0], -.6, .6)), r4(clamp(q[1], -5, 40)), r4(clamp(q[2], -.6, 1))] : null; const a = p(c?.a), b = p(c?.b); if (!/^[\w-]{1,24}$/.test(id) || seen.has(id) || !a || !b) continue; seen.add(id); D.custom.push({ id, a, b, sec: parseSec(c.sec) ? c.sec : 'auto' }); }
  return D;
}

// The grid: frame positions along the length, column lines across the width and posts on the end walls.
export function steelGrid(s) {
  const st = s.steel || steelDefaults(), W = s.W, L = s.L;
  const nbAuto = Math.max(1, Math.ceil(L / s.bay - 1e-6));
  const zs = (st.frames || Array.from({ length: nbAuto + 1 }, (_, i) => i / nbAuto)).map(f => -L / 2 + f * L);
  const cols = (st.lines || Array.from({ length: s.spans + 1 }, (_, i) => i / s.spans)).map(f => -W / 2 + f * W);
  const gaps = a => a.slice(1).map((v, i) => v - a[i]);
  const endPosts = {};
  for (const k of ['front', 'back']) {
    const rule = st.posts[k], list = [], open = s[k] === 'open' || s[k] === 'half';
    if (Number.isInteger(rule)) for (let i = 1; i <= rule; i++) { const x = -W / 2 + i * W / (rule + 1); if (!cols.some(c => Math.abs(c - x) < .3)) list.push(x); }
    else if (rule === 'auto' && !open) for (let i = 0; i < cols.length - 1; i++) { const a = cols[i], b = cols[i + 1], div = Math.ceil((b - a) / 6.5 - 1e-6); for (let j = 1; j < div; j++) list.push(a + j * (b - a) / div); }
    endPosts[k] = list;
  }
  return { zs, cols, nb: zs.length - 1, sp: Math.max(...gaps(zs)), spMin: Math.min(...gaps(zs)), span: Math.max(...gaps(cols)), endPosts };
}

export const bayList = (b, n) => b.type === 'none' ? [] : b.mode === 'all' ? Array.from({ length: n }, (_, i) => i) : b.mode === 'alt' ? Array.from({ length: n }, (_, i) => i).filter(i => i % 2 === 0) : b.mode === 'pick' ? b.pick.filter(i => i < n) : n > 1 ? [0, n - 1] : [0];

// ---------- the frame itself ----------
export function buildSteel(s, g, { levels, nMain, holes = [], openings = [] }) {
  const st = s.steel || steelDefaults(), W = s.W, L = s.L, w2 = W / 2, l2 = L / 2, { zs, cols } = g;
  const main = levels.slice(0, nMain), floors = nMain, eave = g.eave, truss = st.type !== 'portal';
  const columns = [], members = [], warnings = [], removed = [];
  const edge = (v, half) => clamp(v, -half + .12, half - .12);
  const H = (x, z) => g.H(clamp(x, -w2, w2), clamp(z, -l2, l2));
  const pick = (role, ctx) => st.secs[role] || autoSec(role, ctx);
  const dims = code => parseSec(code);
  const add = (kind, role, sec, a, b, extra = {}) => { if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) < .05) return; members.push({ kind, role, sec, a, b, ...extra }); };

  // column positions, with the designer's moves applied
  const place = (key, x, z, kind, extra) => {
    const o = st.cols[key];
    if (o?.off) { removed.push({ key, x, z, kind, ...extra }); return; }
    const moved = o && o.fx !== undefined;
    columns.push({ key, kind, x: moved ? edge(o.fx * W, w2) : x, z: moved ? (kind === 'canopy' ? o.fz * L : edge(o.fz * L, l2)) : z, home: [x, z], moved, own: o?.sec, ...extra });
  };
  zs.forEach((z, i) => cols.forEach((x, j) => place(`c${i}.${j}`, edge(x, w2), edge(z, l2), 'main', { i, j })));
  for (const k of ['front', 'back']) g.endPosts[k].forEach((x, n) => place(`p${k[0]}.${n}`, x, edge(k === 'front' ? l2 : -l2, l2), 'post', { end: k }));
  for (const c of st.extra) columns.push({ key: 'x' + c.id, id2: c.id, kind: 'extra', x: edge(c.fx * W, w2), z: c.fz > .5 ? c.fz * L : edge(c.fz * L, l2), own: c.sec === 'auto' ? undefined : c.sec, moved: true });
  if (s.canopy > 0) cols.forEach((x, n) => place(`k${n}`, clamp(x, -w2 + .08, w2 - .08), l2 + s.canopy, 'canopy', { j: n }));
  // intermediate columns that carry the upper floors
  const mids = [];
  for (let i = 0; i < cols.length - 1; i++) { const a = cols[i], b = cols[i + 1], div = Math.max(1, Math.ceil((b - a) / 6.5 - 1e-6)); for (let j = 1; j < div; j++) mids.push(a + j * (b - a) / div); }
  const holed = (lv, x, z) => (holes[lv] || []).some(h => pointIn(h.map(([a, b]) => ({ x: a, y: b })), x, z));
  if (floors > 1) zs.forEach((z, i) => mids.forEach((x, n) => { if (!holes.some((_, lv) => holed(lv, x, z))) place(`f${i}.${n}`, x, edge(z, l2), 'floor', { i }); }));

  // the supports under each frame, and so its clear spans
  const frameOf = z => zs.findIndex(q => Math.abs(edge(q, l2) - z) < .35);
  const roofSupport = c => c.kind === 'main' || c.kind === 'extra' && c.z <= l2;
  const supports = zs.map((z, i) => {
    const xs = columns.filter(c => roofSupport(c) && frameOf(c.z) === i).map(c => c.x).filter(x => Math.abs(x) < w2 - .45);
    return [-w2, ...[...new Set(xs.map(r4))].sort((a, b) => a - b), w2];
  });
  const spans = supports.map(a => Math.max(...a.slice(1).map((v, i) => v - a[i])));
  const span = Math.max(...spans);
  const bay = g.sp;

  // section outline of one frame between two positions, following the roof
  const outline = (z, x0, x1, step) => {
    const prof = g.section(z), xs = [x0, x1];
    for (const [x] of prof) if (x > x0 + .02 && x < x1 - .02) xs.push(x);
    if (step) { let n = Math.max(2, Math.ceil((x1 - x0) / step - 1e-6)); if (n % 2) n++; for (let k = 1; k < n; k++) { const x = x0 + (x1 - x0) * k / n; if (!xs.some(q => Math.abs(q - x) < step * .3)) xs.push(x); } }
    return [...new Set(xs.map(r4))].sort((a, b) => a - b);
  };
  const yb = []; // bottom chord level of each frame
  const rafterSec = zs.map((z, i) => pick('rafter', { span: spans[i] }));
  const chordSec = pick('chord', { span }), webSec = pick('web', { span });
  const under = (i) => TOPGAP + (dims(truss ? chordSec : rafterSec[i])?.d || 200) / 2000;

  zs.forEach((zf, i) => {
    const z = edge(zf, l2), sup = supports[i];
    if (!truss) {
      const sec = rafterSec[i], d = dims(sec).d / 1000, off = TOPGAP + d / 2;
      // every break in the roof, and the verticals of a monitor, are followed
      const prof = g.hipped ? g.section(zf) : g.profile;
      for (let k = 0; k < prof.length - 1; k++) add('rafter', 'rafter', sec, [prof[k][0], prof[k][1] - off, z], [prof[k + 1][0], prof[k + 1][1] - off, z], { frame: i });
      if (st.haunch) for (let k = 0; k < sup.length; k++) for (const dir of [-1, 1]) {
        const x = sup[k], len = Math.min(2.4, spans[i] / 9), x2 = x + dir * len; if (x2 < -w2 - .01 || x2 > w2 + .01 || len < .5) continue;
        const D = dims(sec), deep = Math.round(D.d * .9), drop = d / 2 + deep / 2000;
        add('haunch', 'rafter', `TAP ${deep}-60x${D.b}x${D.tf}x${D.tw}`, [x, H(x, zf) - off - drop + .02, z], [x2, H(x2, zf) - off - d / 2 - .02, z], { frame: i });
      }
    } else {
      const off = under(i), level = g.section(zf).map(([, y]) => y), lo = Math.min(...level) - off, hi = Math.max(...level) - off;
      let bottom = lo - st.heel; if (hi - bottom < spans[i] / 16) bottom = hi - Math.max(.5, spans[i] / 12);
      yb[i] = bottom;
      for (let q = 0; q < sup.length - 1; q++) {
        const a = sup[q], b = sup[q + 1], len = b - a;
        let nodes = outline(zf, a, b, st.type === 'fink' ? len / 4 : st.panel);
        const T = x => [x, H(x, zf) - off, z], B = x => [x, bottom, z];
        for (let k = 0; k < nodes.length - 1; k++) add('chordT', 'chord', chordSec, T(nodes[k]), T(nodes[k + 1]), { frame: i });
        add('chordB', 'chord', chordSec, B(a), B(b), { frame: i });
        const web = (p, r) => add('web', 'web', webSec, p, r, { frame: i });
        web(B(a), T(a)); web(B(b), T(b));
        if (st.type === 'fink') {
          const x = f => a + len * f;
          web(T(x(.25)), B(x(1 / 3))); web(B(x(1 / 3)), T(x(.5))); web(T(x(.5)), B(x(2 / 3))); web(B(x(2 / 3)), T(x(.75)));
          if (len > 14) { web(T(x(.125)), B(x(1 / 6))); web(B(x(1 / 6)), T(x(.25))); web(T(x(.875)), B(x(5 / 6))); web(B(x(5 / 6)), T(x(.75))); }
        } else {
          const mid = (a + b) / 2;
          for (let k = 0; k < nodes.length - 1; k++) {
            const p = nodes[k], r = nodes[k + 1], left = (p + r) / 2 < mid;
            if (st.type === 'warren') k % 2 ? web(T(p), B(r)) : web(B(p), T(r));
            else { if (k) web(B(p), T(p)); const falls = st.type === 'pratt' ? left : !left; falls ? web(T(p), B(r)) : web(B(p), T(r)); }
          }
        }
      }
    }
  });

  // column heights and sizes
  const mainSec = pick('column', { span, H: eave, floors });
  for (const c of columns) {
    c.y0 = 0;
    const i = frameOf(c.z);
    if (c.kind === 'canopy') c.y1 = g.canopyY - .05;
    else if (c.kind === 'floor') c.y1 = main[floors - 1].y - SLAB;
    else if (c.kind === 'post') c.y1 = H(c.x, c.z) - TOPGAP - .1;
    else if (c.z > l2) c.y1 = g.canopyY - .05;
    else if (truss) { const k = i >= 0 ? i : zs.reduce((b, q, j) => Math.abs(q - c.z) < Math.abs(zs[b] - c.z) ? j : b, 0); c.y1 = Math.abs(c.x) > w2 - .45 ? H(c.x, c.z) - under(k) : yb[k]; }
    else c.y1 = H(c.x, c.z) - TOPGAP - (dims(rafterSec[Math.max(0, i)])?.d || 200) / 1000 + .03;
    const role = c.kind === 'main' || c.kind === 'extra' ? 'column' : c.kind === 'floor' ? 'floorColumn' : c.kind;
    c.role = role;
    c.sec = c.own || (role === 'column' ? mainSec : pick(role, { H: c.y1, floors }));
    const D = dims(c.sec); c.w = Math.max(.08, (D.d1 || D.d) / 1000); c.d = Math.max(.08, D.b / 1000);
  }

  // purlins
  const purlin = pick('purlin', { bay }), pd = dims(purlin).d / 1000, py = pd / 2 - TOPGAP;
  const runs = zs.slice(1).map((z, i) => [i === 0 ? -l2 - (s.roof === 'flat' ? 0 : .2) : zs[i], i === zs.length - 2 ? l2 + (s.roof === 'flat' ? 0 : .2) : z, i]);
  if (g.hipped) {
    for (const f of g.faces) { const [a, b, c, d] = f, n = Math.max(1, Math.ceil(Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / st.purlinGap)); for (let i = 0; i <= n; i++) { const k = i / n, mix = (p, q) => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k + py - .02, p[2] + (q[2] - p[2]) * k], u = mix(a, d), v = mix(b, c); if (Math.hypot(u[0] - v[0], u[2] - v[2]) > .15) add('purlin', 'purlin', purlin, u, v); } }
    for (const [p, q] of g.hips) add('hip', 'hip', pick('hip', { span }), [p[0], p[1] - TOPGAP - .1, p[2]], [q[0], q[1] - TOPGAP - .1, q[2]]);
  } else {
    const P = g.profile; let run = [];
    const flush = () => {
      if (run.length < 2) { run = []; return; }
      const len = run.slice(1).map((p, k) => Math.hypot(p[0] - run[k][0], p[1] - run[k][1])), total = len.reduce((a, b) => a + b, 0), n = Math.max(1, Math.ceil(total / st.purlinGap - 1e-6));
      for (let i = 0; i <= n; i++) {
        let at = Math.min(total - 1e-6, Math.max(i === 0 ? .06 : 0, total * i / n - (i === n ? .06 : 0))), k = 0; while (at > len[k] && k < len.length - 1) at -= len[k++];
        const f = len[k] ? at / len[k] : 0, x = run[k][0] + (run[k + 1][0] - run[k][0]) * f, y = run[k][1] + (run[k + 1][1] - run[k][1]) * f + py;
        const ang = Math.atan2(run[k + 1][1] - run[k][1], run[k + 1][0] - run[k][0]);
        for (const [z0, z1] of runs) add('purlin', 'purlin', purlin, [x, y, z0], [x, y, z1], { roll: ang });
      }
      run = [];
    };
    let dir = null;
    for (let k = 0; k < P.length - 1; k++) {
      const a = P[k], b = P[k + 1];
      if (Math.abs(b[0] - a[0]) < 1e-6) { flush(); dir = null; continue; }
      const d = s.roof === 'curved' ? 1 : Math.sign(b[1] - a[1]);
      if (dir !== null && d !== dir) flush();
      if (!run.length) run.push(a); run.push(b); dir = d;
    }
    flush();
  }

  // beams along the length at the column lines
  const eaveSec = pick('eave', { bay });
  const lineY = (x, i) => truss && Math.abs(x) < w2 - .01 ? yb[i] : H(x, zs[i]) - TOPGAP - dims(eaveSec).d / 2000 - (truss ? under(i) - TOPGAP : 0);
  cols.forEach((cx) => { const x = edge(cx, w2); for (let i = 0; i < zs.length - 1; i++) { const y0 = g.hipped ? eave - .2 : lineY(x, i), y1 = g.hipped ? eave - .2 : lineY(x, i + 1); add('eave', 'eave', eaveSec, [x, y0, edge(zs[i], l2)], [x, y1, edge(zs[i + 1], l2)], { bay: i }); } });
  if (g.hipped) for (const z of [-l2 + .12, l2 - .12]) add('eave', 'eave', eaveSec, [-w2 + .12, eave - .2, z], [w2 - .12, eave - .2, z]);

  // beams that pick up a frame where its side column was taken out or moved away, and under added columns
  const done = new Set();
  const transfer = (x, z, why) => {
    const on = columns.filter(c => roofSupport(c) && Math.abs(c.x - x) < .45).map(c => frameOf(c.z)).filter(i => i >= 0);
    const before = Math.max(-1, ...on.filter(i => edge(zs[i], l2) < z - .3)), afterL = on.filter(i => edge(zs[i], l2) > z + .3), after = afterL.length ? Math.min(...afterL) : -1;
    if (before < 0 || after < 0) { if (why === 'removed') warnings.push('A corner or end column has been removed, so that part of the frame has no support. Add a column or a cantilever designed for it.'); return; }
    const key = `${r4(x)}|${before}|${after}`; if (done.has(key)) return; done.add(key);
    const a = edge(zs[before], l2), b = edge(zs[after], l2), y = Math.min(H(x, a), H(x, b)) - TOPGAP - .45;
    add('transfer', 'transfer', pick('transfer', { span: b - a }), [x, y, a], [x, y, b]);
  };
  for (const c of removed) if (c.kind === 'main' && (c.j === 0 || c.j === cols.length - 1)) transfer(c.x, c.z, 'removed');
  for (const c of columns) {
    if (c.kind === 'main' && c.moved && frameOf(c.z) !== c.i && (c.j === 0 || c.j === cols.length - 1)) transfer(c.home[0], c.home[1], 'removed');
    if (roofSupport(c) && c.moved && frameOf(c.z) < 0) transfer(c.x, c.z, 'added');
  }

  // wall girts, stopped at doors and windows
  const SHEETED = ['sheet', 'board', 'glass', 'timber', 'acp', 'louvre'];
  const girt = pick('girt', {});
  const sides = { front: { at: u => [u, l2 - .06], along: c => c.x, near: c => Math.abs(c.z - l2) < .35, edge: 0, ua: p => p + w2, len: W }, right: { at: u => [w2 - .06, u], along: c => c.z, near: c => Math.abs(c.x - w2) < .35, edge: 1, ua: p => l2 - p, len: L }, back: { at: u => [u, -l2 + .06], along: c => c.x, near: c => Math.abs(c.z + l2) < .35, edge: 2, ua: p => w2 - p, len: W }, left: { at: u => [-w2 + .06, u], along: c => c.z, near: c => Math.abs(c.x + w2) < .35, edge: 3, ua: p => p + l2, len: L } };
  const sideCols = side => [...new Set(columns.filter(c => (c.kind === 'main' || c.kind === 'post' || c.kind === 'extra') && sides[side].near(c)).map(c => r4(sides[side].along(c))))].sort((a, b) => a - b);
  for (const [side, q] of Object.entries(sides)) {
    const type = s[side], sheeted = SHEETED.includes(type), solid = ['jaali', 'stone', 'brick'].includes(type); if (!sheeted && !solid) continue;
    const ht = side === 'front' || side === 'back' ? eave : g.sideH[side];
    const n = Math.max(1, Math.ceil(ht / st.girtGap - 1e-6)), ys = sheeted ? Array.from({ length: n }, (_, k) => Math.min(ht - .35, (k + 1) * ht / n)) : ht > 2.8 ? [2.45] : [];
    const along = sideCols(side), holesHere = openings.filter(o => o.host === 'main' && o.edge === q.edge && !o.loose);
    for (const y of ys) for (let i = 0; i < along.length - 1; i++) {
      let free = [[along[i], along[i + 1]]];
      for (const o of holesHere) {
        const yy = o.wall.y; if (y < yy + o.y0 - .03 || y > yy + o.y1 + .03) continue;
        const c = side === 'front' || side === 'back' ? o.at[0] : o.at[1], lo = c - o.width / 2, hi = c + o.width / 2;
        free = free.flatMap(([u, v]) => hi <= u || lo >= v ? [[u, v]] : [[u, Math.min(v, lo)], [Math.max(u, hi), v]].filter(([m, k]) => k - m > .1));
      }
      for (const [u, v] of free) { const a = q.at(u), b = q.at(v); add('girt', 'girt', girt, [a[0], y, a[1]], [b[0], y, b[1]], { side }); }
    }
  }

  // wall bracing
  const bays = {};
  for (const [side, q] of Object.entries(sides)) {
    const along = side === 'left' || side === 'right' ? zs.map(z => edge(z, l2)) : sideCols(side);
    bays[side] = along.slice(1).map((v, i) => [along[i], v]);
    const rule = st.brace[side]; if (rule.type === 'none' || !bays[side].length) continue;
    const sec = st.secs.brace || autoSec('brace', { type: rule.type });
    const inset = side === 'left' ? [-w2 + .12, null] : side === 'right' ? [w2 - .12, null] : side === 'front' ? [null, l2 - .12] : [null, -l2 + .12];
    for (const i of bayList(rule, bays[side].length)) {
      const [a, b] = bays[side][i], m = (a + b) / 2;
      const P = (u, y) => inset[0] === null ? [u, y, inset[1]] : [inset[0], y, u];
      for (const lv of main) {
        const top = u => lv.top ? H(...(inset[0] === null ? [u, inset[1]] : [inset[0], u])) - TOPGAP - .15 : lv.y + lv.h - .25;
        const y0 = lv.y + .05, ya = top(a), yb2 = top(b), brace = (p, r) => add('brace', 'brace', sec, p, r, { side, bay: i, type: rule.type });
        const kn = Math.min(1.2, (b - a) / 4, (Math.min(ya, yb2) - y0) / 3);
        if (rule.type === 'x') { brace(P(a, y0), P(b, yb2)); brace(P(b, y0), P(a, ya)); }
        else if (rule.type === 'diag') brace(P(a, y0), P(b, yb2));
        else if (rule.type === 'k') { const ym = (y0 + yb2) / 2; brace(P(a, y0), P(b, ym)); brace(P(a, ya), P(b, ym)); }
        else if (rule.type === 'v') { const yt = Math.min(ya, yb2); brace(P(a, y0), P(m, yt)); brace(P(b, y0), P(m, yt)); brace(P(a, yt), P(b, yt)); }
        else if (rule.type === 'knee') { const yt = Math.min(ya, yb2); brace(P(a, yt), P(b, yt)); brace(P(a, yt - kn), P(a + kn, yt)); brace(P(b, yt - kn), P(b - kn, yt)); }
        else { const yt = Math.min(ya, yb2) - .35; brace(P(a, yt), P(b, yt)); brace(P(a, yt - kn), P(a + kn, yt)); brace(P(b, yt - kn), P(b - kn, yt)); brace(P(a, yt), P(a + kn / 2, yt + .35)); brace(P(b, yt), P(b - kn / 2, yt + .35)); }
      }
    }
  }
  // roof bracing in the same bays as the long walls
  if (st.roofBrace) {
    const run = zs.length - 1, chosen = [...new Set([...bayList(st.brace.left, run), ...bayList(st.brace.right, run)])];
    const list = chosen.length ? chosen : run > 1 ? [0, run - 1] : [0];
    const xs = [...new Set([...cols.map(x => r4(edge(x, w2))), ...(g.hipped || s.roof === 'curved' ? [] : g.profile.map(p => r4(edge(p[0], w2))))])].sort((a, b) => a - b);
    const sec = st.secs.brace && dims(st.secs.brace).shape === 'ROD' ? st.secs.brace : 'ROD 16';
    if (!g.hipped) for (const i of list) { const z0 = edge(zs[i], l2), z1 = edge(zs[i + 1], l2); for (let k = 0; k < xs.length - 1; k++) { const a = xs[k], b = xs[k + 1]; if (b - a < 1) continue; add('rbrace', 'brace', sec, [a, H(a, z0) - TOPGAP - .02, z0], [b, H(b, z1) - TOPGAP - .02, z1], { bay: i }); add('rbrace', 'brace', sec, [b, H(b, z0) - TOPGAP - .02, z0], [a, H(a, z1) - TOPGAP - .02, z1], { bay: i }); } }
  }

  // front canopy
  if (s.canopy > 0) {
    const sec = pick('canopyBeam', {}), y = g.canopyY, z = l2 + s.canopy;
    for (const x of cols) { const px = clamp(x, -w2 + .08, w2 - .08); add('canopyB', 'canopyBeam', sec, [px, y, l2], [px, y, z]); }
    for (const zz of [l2 + s.canopy / 2, z]) add('canopyB', 'canopyBeam', sec, [-w2, y, zz], [w2, y, zz]);
  }

  // floor beams
  const beams = [];
  if (floors > 1) {
    const lines = [...new Set([...cols, ...mids].map(r4))].sort((a, b) => a - b);
    for (let lv = 1; lv < floors; lv++) {
      const y = main[lv].y - SLAB - .17;
      zs.forEach((zf, i) => {
        const z = edge(zf, l2), here = columns.filter(c => c.kind !== 'canopy' && c.kind !== 'post' && frameOf(c.z) === i && c.y1 >= y - .5).map(c => c.x);
        const stops = [-w2 + .12, ...here.filter(x => Math.abs(x) < w2 - .45).sort((a, b) => a - b), w2 - .12];
        for (let q = 0; q < stops.length - 1; q++) {
          const a = stops[q], b = stops[q + 1], sec = pick('primary', { span: b - a }), cut = [a, ...lines.filter(x => x > a + .3 && x < b - .3), b];
          for (let k = 0; k < cut.length - 1; k++) if (!holed(lv, (cut[k] + cut[k + 1]) / 2, z)) beams.push({ level: lv, a: [cut[k], y, z], b: [cut[k + 1], y, z], kind: 'primary', role: 'primary', sec, span: b - a });
        }
      });
      const n = Math.max(1, Math.ceil(W / 2.4 - 1e-6)), sec = pick('secondary', { bay });
      for (let j = 0; j <= n; j++) { const x = edge(-w2 + j * W / n, w2); for (let q = 0; q < zs.length - 1; q++) if (!holed(lv, x, (zs[q] + zs[q + 1]) / 2)) beams.push({ level: lv, a: [x, y + .05, zs[q]], b: [x, y + .05, zs[q + 1]], kind: 'secondary', role: 'secondary', sec }); }
    }
  }
  // members the designer joined by hand
  for (const c of st.custom) { const p = ([fx, y, fz]) => [fx * W, y, fz * L]; add('custom', 'custom', c.sec === 'auto' ? 'SHS 80x80x4' : c.sec, p(c.a), p(c.b), { id: c.id }); }

  // plain-language warnings for the designer
  if (span > 30) warnings.push(`A clear span of ${span.toFixed(1)} m needs a full structural design before sizes can be relied on.`);
  if (zs.length > 1 && st.brace.left.type === 'none' && st.brace.right.type === 'none') warnings.push('Neither long wall is braced. The frame needs bracing or rigid joints along its length.');
  const lighter = new Set();
  for (const c of columns) if (c.own && (c.role === 'column') && dims(c.own).kgm < dims(mainSec).kgm * .75) lighter.add(`${c.own} columns`);
  if (st.secs.column && dims(st.secs.column).kgm < dims(autoSec('column', { span, H: eave, floors })).kgm * .75) lighter.add(`${st.secs.column} columns`);
  if (st.secs.rafter && !truss && dims(st.secs.rafter).kgm < dims(autoSec('rafter', { span })).kgm * .75) lighter.add(`${st.secs.rafter} rafters`);
  if (st.secs.chord && truss && dims(st.secs.chord).kgm < dims(autoSec('chord', { span })).kgm * .75) lighter.add(`${st.secs.chord} chords`);
  if (lighter.size) warnings.push(`${[...lighter].join(', ')}: well below the preliminary size for this span. Have it checked.`);
  if (removed.some(c => c.kind === 'main')) warnings.push(`${removed.filter(c => c.kind === 'main').length} main column(s) removed. Largest clear span is now ${span.toFixed(1)} m.`);
  if (st.cols && removed.some(c => c.kind === 'canopy')) warnings.push('A canopy post is removed, so that canopy beam must cantilever.');
  return { columns, members, beams, removed, warnings: [...new Set(warnings)], span, spans, supports, bays, type: st.type };
}

const NAMES = { main: 'Main columns', extra: 'Added columns', post: 'Gable wind posts', floor: 'Intermediate floor columns', canopy: 'Canopy posts', placed: 'Placed posts', rafter: 'Rafters', haunch: 'Haunches', chordT: 'Truss top chords', chordB: 'Truss bottom chords', web: 'Truss web members', hip: 'Hip rafters', purlin: 'Roof purlins', girt: 'Wall girts and ties', eave: 'Eave and tie beams', transfer: 'Transfer beams', brace: 'Wall bracing', rbrace: 'Roof bracing', canopyB: 'Canopy beams', primary: 'Floor primary beams', secondary: 'Floor secondary beams', custom: 'Added members' };
export const memberName = kind => NAMES[kind] || kind;
export const lengthOf = m => Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1], m.b[2] - m.a[2]);
// Quantities of every member, grouped by use and section.
export function steelTakeoff(M, plinth) {
  const rows = new Map();
  const add = (kind, sec, len, factor = 1) => { const D = parseSec(sec); if (!D || len <= 0) return; const name = NAMES[kind], key = name + '|' + (kind === 'haunch' ? '' : sec); let r = rows.get(key); if (!r) rows.set(key, r = { kind, name, sec: kind === 'haunch' ? 'Cut from rafter section' : sec, nos: 0, total: 0, kg: 0 }); r.nos++; r.total += len; r.kg += len * D.kgm * factor; };
  for (const c of M.columns) add(c.kind, c.sec || 'SHS 100x100x4', c.y1 - c.y0 + (c.y0 < .01 ? plinth : 0));
  for (const m of [...M.members, ...M.beams]) add(m.kind, m.sec, lengthOf(m), m.kind === 'haunch' ? .75 : 1);
  const order = Object.keys(NAMES);
  const list = [...rows.values()].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.sec.localeCompare(b.sec, undefined, { numeric: true })).map(r => ({ ...r, kgm: r.kg / r.total }));
  return list;
}

// Frame spacing in words, whether the bays are equal or not.
export function gridText(g, len) {
  const bays = g.zs.slice(1).map((v, i) => v - g.zs[i]), same = Math.max(...bays) - Math.min(...bays) < .02;
  return same ? `${g.nb} bay${g.nb > 1 ? 's' : ''} at ${len(bays[0])}` : `${g.nb} bays (${bays.map(len).join(', ')})`;
}

// ---------- editing, each returns a new steel object ----------
const copy = s => structuredClone(s.steel || steelDefaults());
const newId = () => Math.random().toString(36).slice(2, 9);
export const steelOps = {
  set(s, change) { return { ...copy(s), ...change }; },
  // move a column to a point of the building (metres)
  moveColumn(s, key, x, z) {
    const st = copy(s), fx = r6(clamp(x / s.W, -.5, .5)), fz = r6(clamp(z / s.L, -.5, key[0] === 'k' || key[0] === 'x' ? 1 : .5));
    if (key[0] === 'x') st.extra = st.extra.map(c => 'x' + c.id === key ? { ...c, fx, fz } : c);
    else st.cols[key] = { ...st.cols[key], fx, fz };
    return st;
  },
  removeColumn(s, key) { const st = copy(s); if (key[0] === 'x') st.extra = st.extra.filter(c => 'x' + c.id !== key); else st.cols[key] = { ...st.cols[key], off: true }; return st; },
  restoreColumn(s, key) { const st = copy(s); delete st.cols[key]; return st; },
  // back to its grid position, keeping a size chosen for it
  homeColumn(s, key) { const st = copy(s), o = st.cols[key]; if (o) { delete o.fx; delete o.fz; delete o.off; if (!Object.keys(o).length) delete st.cols[key]; } return st; },
  addColumn(s, x, z) { const st = copy(s), id = newId(); st.extra.push({ id, fx: r4(clamp(x / s.W, -.5, .5)), fz: r4(clamp(z / s.L, -.5, 1)), sec: 'auto' }); return { steel: st, key: 'x' + id }; },
  columnSection(s, key, sec) { const st = copy(s); if (key[0] === 'x') st.extra = st.extra.map(c => 'x' + c.id === key ? { ...c, sec } : c); else { const o = { ...st.cols[key] }; if (sec === 'auto') delete o.sec; else o.sec = sec; if (Object.keys(o).length) st.cols[key] = o; else delete st.cols[key]; } return st; },
  section(s, role, sec) { const st = copy(s); if (sec === 'auto') delete st.secs[role]; else st.secs[role] = sec; return st; },
  addMember(s, a, b, sec = 'auto') { const st = copy(s), id = newId(), f = ([x, y, z]) => [r4(x / s.W), r4(y), r4(z / s.L)]; st.custom.push({ id, a: f(a), b: f(b), sec }); return st; },
  removeMember(s, id) { const st = copy(s); st.custom = st.custom.filter(c => c.id !== id); return st; },
  memberSection(s, id, sec) { const st = copy(s); st.custom = st.custom.map(c => c.id === id ? { ...c, sec } : c); return st; },
  brace(s, side, change) { const st = copy(s); st.brace[side] = { ...st.brace[side], ...change }; return st; },
  toggleBay(s, g, side, bay, count) { const st = copy(s), rule = st.brace[side], list = new Set(bayList(rule, count)); list.has(bay) ? list.delete(bay) : list.add(bay); st.brace[side] = { type: rule.type === 'none' ? 'x' : rule.type, mode: 'pick', pick: [...list].sort((a, b) => a - b) }; return st; },
  // grid lines: axis 'frames' (along the length) or 'lines' (across the width); positions in metres from the back or left
  grid(s, g, axis, metres) {
    const st = copy(s), size = axis === 'frames' ? s.L : s.W;
    const next = fracs(metres.map(v => v / size), axis === 'frames' ? 60 : 30), old = (axis === 'frames' ? g.zs : g.cols).map(v => r4((v + size / 2) / size));
    // keep column changes with the grid line they belong to
    const map = old.map(f => { let best = -1, d = .02; next.forEach((v, i) => { if (Math.abs(v - f) < d) { d = Math.abs(v - f); best = i; } }); return best; });
    if (next.length === old.length) old.forEach((_, i) => { map[i] = i; });
    const cols = {};
    for (const [key, v] of Object.entries(st.cols)) {
      const m = /^c(\d+)\.(\d+)$/.exec(key), f = /^f(\d+)\.(\d+)$/.exec(key);
      if (m) { const i = axis === 'frames' ? map[+m[1]] : +m[1], j = axis === 'lines' ? map[+m[2]] : +m[2]; if (i >= 0 && j >= 0) cols[`c${i}.${j}`] = v; }
      else if (f) { if (axis === 'frames' && map[+f[1]] >= 0) cols[`f${map[+f[1]]}.${f[2]}`] = v; }
      else if (key[0] === 'k') { if (axis === 'frames') cols[key] = v; else if (map[+key.slice(1)] >= 0) cols['k' + map[+key.slice(1)]] = v; }
      else cols[key] = v;
    }
    st.cols = cols; st[axis] = next;
    return st;
  },
  reset(s) { const st = copy(s); st.frames = st.lines = null; st.posts = { front: 'auto', back: 'auto' }; st.cols = {}; st.extra = []; st.custom = []; return st; },
};
