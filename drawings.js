// Drawing sheets built from the building model.
import { Drawing } from './cad.js';
import { OPENINGS, FURN, isDoor, floorsText, PIPES } from './elements.js';
import { memberName } from './steel.js';
import { roomFrameTotals } from './rframe.js';
import { topAt, polyAreaXZ, inPoly, frameBox, boxCorners, SLAB } from './model.js';
import { AREAS, labelPoint } from './blocks.js';
import { contours } from './terrain.js';
import { plotFacing } from './site.js';
import { dirOf, DIRNAME } from './vastu.js';
import { MEP, POINTS, RUNS, tally, mark, note, pointsFor } from './mep.js';
import { analyse, along } from './drain.js';
import { gridLines, facadeParts, sideFrame, cutName, cutAt, stairSteps } from './arch.js';
import { axes, shape, edgeSides, gradient, isRoad } from './surround.js';
import { SQFT, WALLS } from './catalog.js';

const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k];
// drawings carry both systems: the project's own unit first, the other in brackets
export const makeFmt = unit => ({
  len: v => unit === 'ft' ? `${feet(v)} [${v.toFixed(2)}]` : `${v.toFixed(2)} [${feet(v)}]`,
  area: v => unit === 'ft' ? `${Math.round(v * SQFT).toLocaleString('en-IN')} sq ft` : `${v.toFixed(1)} sq m`,
});
export function feet(v) { let inch = Math.round(v / .0254); const f = Math.floor(inch / 12); inch -= f * 12; return `${f}'-${inch}"`; }

// Door and window marks: one mark for every type and size.
export function openingMarks(M) {
  const list = [], key = o => `${o.type}|${o.width.toFixed(2)}|${(o.y1 - o.y0).toFixed(2)}`;
  const count = { D: 0, W: 0, V: 0, O: 0 };
  for (const o of M.openings) {
    if (o.loose) continue;
    let r = list.find(q => q.key === key(o));
    if (!r) { const p = o.type === 'vent' ? 'V' : o.type === 'opening' || o.type === 'arch' ? 'O' : o.door ? 'D' : 'W'; list.push(r = { key: key(o), mark: p + ++count[p], type: o.type, name: OPENINGS[o.type][0], w: o.width, h: o.y1 - o.y0, sill: o.y0, qty: 0, levels: {} }); }
    r.qty++; r.levels[o.level] = (r.levels[o.level] || 0) + 1;
  }
  list.sort((a, b) => a.mark.localeCompare(b.mark, undefined, { numeric: true }));
  return { list, of: o => list.find(q => q.key === key(o))?.mark || '' };
}

// ---------- furniture symbols ----------
export function symbol(D, f, soft = 'faint') {
  const c = Math.cos(f.rot * Math.PI / 180), s = Math.sin(f.rot * Math.PI / 180), P = (u, v) => [f.x + c * u * f.w - s * v * f.d, f.z - s * u * f.w - c * v * f.d]; // u,v in -0.5..0.5; v toward back
  const box = (u0, v0, u1, v1, o = {}) => D.poly('FURN', [P(u0, v0), P(u1, v0), P(u1, v1), P(u0, v1)], { stroke: 'soft', w: .6, ...o });
  const dot = (u, v, r, o = {}) => D.circle('FURN', ...P(u, v), r, { stroke: 'soft', w: .6, ...o });
  const small = Math.min(f.w, f.d);
  switch (f.type) {
    case 'table2': box(-.22, -.5, .22, .5); for (const u of [-.37, .37]) box(u - .12, -.3, u + .12, .3, { stroke: soft }); break;
    case 'table4': case 'table6': { box(-.32, -.26, .32, .26); const n = f.type === 'table6' ? 3 : 2; for (let i = 0; i < n; i++) { const u = -.32 + .64 * (i + .5) / n; for (const v of [-.4, .4]) box(u - .1, v - .1, u + .1, v + .1, { stroke: soft }); } break; }
    case 'ttable': box(-.5, -.5, .5, .5); D.line('FURN', ...P(-.6, 0), ...P(.6, 0), { stroke: 'soft', w: .9 }); D.line('FURN', ...P(0, -.5), ...P(0, .5), { stroke: soft, w: .4 }); break;
    case 'round': dot(0, 0, small * .3); for (let i = 0; i < 6; i++) dot(Math.cos(i * Math.PI / 3) * .4, Math.sin(i * Math.PI / 3) * .4, small * .1, { stroke: soft }); break;
    case 'chairs': case 'stool': { const n = Math.max(2, Math.round(f.w / .6)); for (let i = 0; i < n; i++) box(-.5 + i / n + .04 / n, -.4, -.5 + (i + 1) / n - .1 / n, .4); break; }
    case 'bed': case 'bed1': box(-.5, -.5, .5, .5); box(-.5, -.5, .5, .15, { stroke: soft }); for (const u of f.type === 'bed' ? [-.25, .25] : [0]) box(u - .18, .26, u + .18, .43); break;
    case 'sofa': case 'armchair': box(-.5, -.5, .5, .5); box(-.5, .18, .5, .5); box(-.5, -.5, -.36, .18); box(.36, -.5, .5, .18); break;
    case 'desk': box(-.5, -.1, .5, .5); box(-.18, -.45, .18, -.18); break;
    case 'conference': box(-.36, -.28, .36, .28); for (let i = 0; i < 4; i++) for (const v of [-.42, .42]) dot(-.27 + i * .18, v, small * .09, { stroke: soft }); break;
    case 'wc': box(-.5, .2, .5, .5); dot(0, -.12, small * .42); break;
    case 'basin': box(-.5, -.5, .5, .5); dot(0, -.05, small * .3); break;
    case 'urinal': dot(0, 0, small * .45); break;
    case 'shower': box(-.5, -.5, .5, .5); D.line('FURN', ...P(-.5, -.5), ...P(.5, .5), { stroke: soft, w: .5 }); D.line('FURN', ...P(.5, -.5), ...P(-.5, .5), { stroke: soft, w: .5 }); break;
    case 'stove': case 'dum': box(-.5, -.5, .5, .5); for (const u of f.type === 'dum' ? [0] : [-.28, 0, .28]) dot(u, 0, small * .17); break;
    case 'sink': box(-.5, -.5, .5, .5); box(-.35, -.3, .35, .3, { stroke: soft }); break;
    case 'rack': case 'shelf': case 'gondola': box(-.5, -.5, .5, .5); for (let i = 1; i < 4; i++) D.line('FURN', ...P(-.5 + i / 4, -.5), ...P(-.5 + i / 4, .5), { stroke: soft, w: .5 }); break;
    case 'machine': case 'pallet': case 'fridge': case 'hood': box(-.5, -.5, .5, .5, { dash: f.type === 'hood' ? [5, 3] : null }); D.line('FURN', ...P(-.5, -.5), ...P(.5, .5), { stroke: soft, w: .5 }); break;
    case 'car': box(-.45, -.48, .45, .48); box(-.36, -.2, .36, .22, { stroke: soft }); D.line('FURN', ...P(-.36, .28), ...P(.36, .28), { stroke: soft, w: .5 }); break;
    case 'bike': box(-.18, -.48, .18, .48); D.line('FURN', ...P(-.5, .3), ...P(.5, .3), { stroke: 'soft', w: .8 }); break;
    case 'plant': case 'tree': dot(0, 0, small * .5, { stroke: 'greenline', fill: 'green' }); dot(0, 0, small * .15, { stroke: 'greenline' }); break;
    case 'mannequin': case 'person': dot(0, 0, small * .4); break;
    case 'stage': box(-.5, -.5, .5, .5, { w: 1 }); break;
    case 'mat': for (let i = 0; i < 4; i++) box(-.48 + i * .25, -.45, -.3 + i * .25, .45, { stroke: soft }); break;
    case 'rug': box(-.5, -.5, .5, .5, { dash: [4, 3] }); break;
    case 'wc_in': box(-.5, -.5, .5, .5); box(-.16, -.36, .16, .28, { stroke: soft }); dot(0, .28, small * .16); for (const u of [-.32, .32]) box(u - .1, -.2, u + .1, .2, { stroke: soft }); break;
    case 'cubicle': box(-.5, -.5, .5, .5, { w: 1.2 }); box(-.25, .28, .25, .46, { stroke: soft }); dot(0, .13, small * .17); D.line('FURN', ...P(-.28, -.5), ...P(.28, -.28), { stroke: soft, w: .5 }); break;
    case 'basin_ct': case 'trough': case 'sink3': { box(-.5, -.5, .5, .5); const k = f.type === 'sink3' ? 3 : Math.max(2, Math.round(f.w / .75)); for (let i = 0; i < k; i++) { const u = -.5 + (i + .5) / k; if (f.type === 'sink3') box(u - .12, -.3, u + .12, .3, { stroke: soft }); else dot(u, -.04, Math.min(f.d * .3, f.w / k * .3)); } break; }
    case 'trap': case 'tap': dot(0, 0, small * .5); D.line('FURN', ...P(-.35, -.35), ...P(.35, .35), { stroke: soft, w: .5 }); break;
    case 'oh_tank': case 'soakpit': dot(0, 0, small * .5); dot(0, 0, small * (f.type === 'soakpit' ? .32 : .12), { stroke: soft }); break;
    case 'tank_stand': box(-.5, -.5, .5, .5, { dash: [4, 3] }); dot(0, 0, small * .42); break;
    case 'sump': case 'septic': case 'grease': case 'chamber': case 'rainpit': box(-.5, -.5, .5, .5, { dash: [5, 3] }); box(-.3, -.3, .3, .3, { stroke: soft }); D.text('FURN', f.x, f.z + D.u * 2.5, { sump: 'SUMP', septic: 'ST', grease: 'GT', chamber: 'IC', rainpit: 'RHP' }[f.type], { size: 6.5, fill: 'soft' }); break;
    case 'draingrate': box(-.5, -.5, .5, .5); for (let i = 1; i < 8; i++) D.line('FURN', ...P(-.5 + i / 8, -.5), ...P(-.5 + i / 8, .5), { stroke: soft, w: .5 }); break;
    case 'downpipe': case 'hopper': case 'pole': case 'bollard': dot(0, 0, small * .5, { fill: 'soft' }); break;
    case 'turbo': dot(0, 0, small * .5, { dash: [3, 2] }); for (let i = 0; i < 4; i++) D.line('FURN', ...P(0, 0), ...P(Math.cos(i * Math.PI / 2 + .5) * .45, Math.sin(i * Math.PI / 2 + .5) * .45), { stroke: soft, w: .5 }); break;
    case 'cfan': dot(0, 0, small * .08); for (let i = 0; i < 3; i++) D.line('FURN', ...P(0, 0), ...P(Math.cos(i * 2.094 + 1.57) * .48, Math.sin(i * 2.094 + 1.57) * .48), { stroke: soft, w: 1 }); break;
    case 'tandoor': box(-.5, -.5, .5, .5); dot(0, 0, small * .36); dot(0, 0, small * .18, { stroke: soft }); break;
    case 'chimney': case 'coldroom': case 'freezer': case 'dg': case 'ro': case 'geyser': case 'dboard': case 'grinder': case 'pump': box(-.5, -.5, .5, .5); D.line('FURN', ...P(-.5, -.5), ...P(.5, .5), { stroke: soft, w: .5 }); break;
    case 'lpg': for (let i = 0; i < 4; i++) dot(-.375 + i * .25, 0, Math.min(f.d * .48, f.w * .11)); break;
    default: box(-.5, -.5, .5, .5);
  }
}

export function wallPoly(w, u0, u1) {
  const a = add(w.a, [w.ux, w.uz], u0), b = add(w.a, [w.ux, w.uz], u1), n = w.inward || [-w.uz, w.ux], o0 = w.off - w.t / 2, o1 = w.off + w.t / 2;
  return [add(a, n, o0), add(b, n, o0), add(b, n, o1), add(a, n, o1)];
}
export const WALLFILL = { brick: 'wall', stone: 'soft', half: 'soft', board: 'soft', sheet: 'wall', timber: 'timber', acp: 'soft', glass: 'glass', jaali: 'brick', louvre: 'soft', aacpuf: 'soft' };

export function planOpening(D, w, o) {
  const u = D.u, n = w.inward || [-w.uz, w.ux], dir = [w.ux, w.uz], mid = w.off;
  const A = add(add(w.a, dir, o.u0), n, mid), B = add(add(w.a, dir, o.u1), n, mid), width = o.u1 - o.u0;
  const jamb = at => D.line('WALL', ...add(at, n, -w.t / 2), ...add(at, n, w.t / 2), { w: 1 });
  jamb(A); jamb(B);
  if (!o.door) { for (const k of o.type === 'vent' ? [0] : [-.32, .32]) D.line('WINDOW', ...add(A, n, k * w.t), ...add(B, n, k * w.t), { w: .8 }); if (o.type === 'win_arched') D.line('WINDOW', ...A, ...B, { w: .5, stroke: 'soft' }); return; }
  const leaf = (hinge, along, len) => { const tip = add(hinge, n, len); D.line('DOOR', ...hinge, ...tip, { w: 1.3 });
    const a0 = Math.atan2(n[1], n[0]), a1 = Math.atan2(along[1], along[0]); let d = a1 - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; D.arc('DOOR', hinge[0], hinge[1], len, a0, a0 + d, { w: .5, stroke: 'soft' }); };
  if (o.type === 'door') leaf(A, dir, width);
  else if (o.type === 'double' || o.type === 'main') { leaf(A, dir, width / 2); leaf(B, [-dir[0], -dir[1]], width / 2); }
  else if (o.type === 'sliding') { const m = add(A, dir, width * .55), m2 = add(A, dir, width * .45); D.line('DOOR', ...add(A, n, -.03), ...add(m, n, -.03), { w: 1.4 }); D.line('DOOR', ...add(m2, n, .06), ...add(B, n, .06), { w: 1.4 }); }
  else if (o.type === 'shutter') D.line('DOOR', ...A, ...B, { w: 1.4, dash: [6, 3] });
  else D.line('DOOR', ...A, ...B, { w: .6, stroke: 'soft', dash: [4, 3] });
  void u;
}

export function planStair(D, st, up, down) {
  const c = st.corners, P = (u, v) => { const l = add(c[0], [c[1][0] - c[0][0], c[1][1] - c[0][1]], u), r = add(c[3], [c[2][0] - c[3][0], c[2][1] - c[3][1]], u); return add(l, [r[0] - l[0], r[1] - l[1]], v); };
  const word = up && down ? 'UP/DN' : up ? 'UP' : 'DN';
  const head = (p, q) => { const d = dist(p, q) || 1, t = [(q[0] - p[0]) / d, (q[1] - p[1]) / d], s = 6 * D.u; D.poly('STAIR', [q, add(add(q, t, -s), [-t[1], t[0]], s * .5), add(add(q, t, -s), [t[1], -t[0]], s * .5)], { fill: 'accent', stroke: null }); };
  if (st.kind === 'spiral') {
    const r = Math.min(st.w, st.d) / 2, [x, z] = P(.5, .5), n = stairSteps('spiral', st.rise, st.w, st.d).n;
    D.circle('STAIR', x, z, r, { w: 1, fill: 'paper' }); D.circle('STAIR', x, z, Math.min(.14, r * .15), { fill: 'ink', stroke: null });
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; D.line('STAIR', x + Math.cos(a) * r * .12, z + Math.sin(a) * r * .12, x + Math.cos(a) * r, z + Math.sin(a) * r, { w: .5 }); }
    const arc = Array.from({ length: 19 }, (_, i) => { const a = (up ? i : 18 - i) / 24 * Math.PI * 2; return [x + Math.cos(a) * r * .6, z + Math.sin(a) * r * .6]; });
    D.poly('STAIR', arc, { closed: false, w: .9, stroke: 'accent' }); head(arc[17], arc[18]); D.text('STAIR', x, z + r + 11 * D.u, word, { size: 9, bold: true, halo: true }); return;
  }
  D.poly('STAIR', c, { w: 1, fill: 'paper' });
  if (st.kind === 'straight' || st.kind === 'escalator') {
    const esc = st.kind === 'escalator', n = esc ? Math.round(st.d / .4) : stairSteps('straight', st.rise, st.w, st.d).n, edge = esc ? .14 : 0;
    for (let i = 0; i <= n; i++) D.line('STAIR', ...P(edge, i / n), ...P(1 - edge, i / n), { w: esc ? .35 : .5 });
    if (esc) for (const u of [edge, 1 - edge]) D.line('STAIR', ...P(u, 0), ...P(u, 1), { w: 1.4 });
    const a = P(.5, up ? .04 : .96), b = P(.5, up ? .96 : .04); D.line('STAIR', ...a, ...b, { w: .9, stroke: 'accent' }); head(a, b);
    D.text('STAIR', ...P(.5, .14), esc ? `ESC ${word}` : word, { size: 9, bold: true, halo: true }); return;
  }
  const treads = Math.max(5, Math.round(st.rise / .17 / 2)), start = 0, land = Math.min(.32, 1.1 / st.d), end = 1 - land;
  for (let i = 0; i <= treads; i++) { const v = start + (end - start) * i / treads; D.line('STAIR', ...P(0, v), ...P(1, v), { w: .5 }); }
  D.line('STAIR', ...P(.5, 0), ...P(.5, end), { w: 1 });
  const path = [P(.25, .03), P(.25, end + land / 2), P(.75, end + land / 2), P(.75, .03)];
  D.poly('STAIR', up ? path : [...path].reverse(), { closed: false, w: .9, stroke: 'accent' });
  const [p, q] = up ? path.slice(-2) : [path[1], path[0]], d = dist(p, q) || 1, t = [(q[0] - p[0]) / d, (q[1] - p[1]) / d], s = 6 * D.u;
  D.poly('STAIR', [q, add(add(q, t, -s), [-t[1], t[0]], s * .5), add(add(q, t, -s), [t[1], -t[0]], s * .5)], { fill: 'accent', stroke: null });
  const lab = P(.25, .12); D.text('STAIR', lab[0], lab[1], up && down ? 'UP/DN' : up ? 'UP' : 'DN', { size: 9, bold: true, halo: true });
}

function northArrow(D, x, y, bearingOfUp) {
  // bearingOfUp: compass bearing that points up the page
  const r = 20 * D.u, a = -bearingOfUp * Math.PI / 180, n = [Math.sin(a), -Math.cos(a)], t = [-n[1], n[0]];
  D.circle('TITLE', x, y, r, { w: .8 });
  D.poly('TITLE', [add([x, y], n, r * .88), add([x, y], t, r * .3), add([x, y], t, -r * .3)], { fill: 'accent', stroke: 'accent', w: .5 });
  D.poly('TITLE', [add([x, y], n, -r * .88), add([x, y], t, r * .3), add([x, y], t, -r * .3)], { w: .5 });
  const p = add([x, y], n, r * 1.42); D.text('TITLE', p[0], p[1] + 4 * D.u, 'N', { size: 11, bold: true });
}
function scaleBar(D, x, y, unit, span) {
  y -= 6 * D.u;
  const step = unit === 'ft' ? [5, 10, 20, 50, 100].find(v => v * .3048 > span / 8) || 100 : [1, 2, 5, 10, 20, 50].find(v => v > span / 8) || 50, L = unit === 'ft' ? step * .3048 : step, h = 4 * D.u;
  for (let i = 0; i < 4; i++) D.rect('TITLE', x + i * L / 2, y, L / 2, h, { fill: i % 2 ? 'paper' : 'ink', w: .6 });
  for (let i = 0; i <= 2; i++) { D.text('TITLE', x + i * L, y - 4 * D.u, `${i * step}${unit === 'ft' ? "'" : ' m'}`, { size: 9 }); D.text('TITLE', x + i * L, y + h + 10 * D.u, unit === 'ft' ? `${(i * L).toFixed(1)} m` : `${Math.round(i * L / .3048)}'`, { size: 8 }); }
}
// bearing that points up the page in a building drawing (front at the bottom)
export const bearingUp = e => { const F = e.M.frame, [x, z] = F.toward(0); return ((-Math.atan2(x, -z) * 180 / Math.PI) % 360 + 360) % 360; };

const grow = (P, k) => { const cx = P.reduce((a, p) => a + p[0], 0) / P.length, cz = P.reduce((a, p) => a + p[1], 0) / P.length; return P.map(([x, z]) => { const d = Math.hypot(x - cx, z - cz) || 1; return [x + (x - cx) / d * k, z + (z - cz) / d * k]; }); };
// outside rooms that do not touch the main building
export function farRooms(s, M) {
  const out = new Map(); if (!M.main) return out;
  for (const r of M.rooms) if (r.outside && !r.pts.some(([x, z]) => Math.abs(x) < s.W / 2 + 3 && Math.abs(z) < s.L / 2 + 3)) out.set(r.id, r);
  return out;
}
export function floorPlan(s, e, level, opt = {}) {
  const M = e.M, g = e.g, F = makeFmt(opt.unit || 'ft'), L0 = M.levels[level], main = opt.only !== 'blocks' && M.main && level < M.nMain;
  // buildings standing well away from the main shed get their own sheet
  const far = farRooms(s, M), apart = opt.only === 'blocks', keep = id => apart ? far.has(id) : !far.has(id);
  const rooms = M.rooms.filter(r => r.level === level && (apart ? far.has(r.id) : !far.has(r.id))), walls = M.walls.filter(w => w.level === level && (apart ? w.block && keep(w.block) : !w.block || keep(w.block)));
  const away = (x, z) => [...far.values()].some(r => r.level === level && inPoly(grow(r.pts, .35), x, z));
  const visible = (x, z) => apart ? away(x, z) : !away(x, z);
  const xs = [...(main ? [-s.W / 2, s.W / 2] : []), ...rooms.flatMap(r => r.pts.map(p => p[0])), ...walls.flatMap(w => [w.a[0], w.b[0]])], zs = [...(main ? [-s.L / 2, s.L / 2] : []), ...rooms.flatMap(r => r.pts.map(p => p[1])), ...walls.flatMap(w => [w.a[1], w.b[1]])];
  if (!xs.length) { xs.push(-5, 5); zs.push(-5, 5); }
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), ext = Math.max(x1 - x0, z1 - z0) + 5;
  const title = opt.only === 'blocks' ? `Separate buildings, ${L0.name.toLowerCase()}` : `${L0.name} plan`, D = new Drawing(title, ext, { kind: 'plan', level }), u = D.u, marks = openingMarks(M);
  // slabs and floor areas
  for (const q of M.slabs.filter(q => q.level === level && (q.main ? main : !q.block || keep(q.block)))) D.poly('HATCH', q.pts, { stroke: null, fill: q.ground && !q.main ? 'fill' : 'paper' });
  if (opt.tint !== false) for (const r of rooms) if (!r.zone) D.poly('HATCH', r.pts, { stroke: null, fill: r.kind === 'toilet' || r.kind === 'wash' ? 'glass' : r.kind === 'parking' || r.kind === 'stair' ? 'paper' : 'fill', alpha: .8 });
  for (const p of M.paths.filter(p => p.level === level && visible(...p.pts[0]))) for (let i = 0; i < p.pts.length - 1; i++) { const a = p.pts[i], b = p.pts[i + 1], d = dist(a, b) || 1, n = [-(b[1] - a[1]) / d * p.w / 2, (b[0] - a[0]) / d * p.w / 2];
    D.poly('SITE', [add(a, n), add(b, n), add(b, n, -1), add(a, n, -1)], { stroke: 'faint', fill: 'paving', w: .6, alpha: .85 }); }
  for (const r of M.runs.filter(r => r.level === level && visible(...r.pts[0]))) {
    const [, colour, , , , tag] = PIPES[r.use]; D.poly(r.use === 'cable' ? 'ELEC' : 'PLUMB', r.pts, { closed: false, stroke: colour, w: r.use === 'gutter' ? 2 : 1.3, dash: r.h < 0 ? [6, 3] : null });
    for (const p of [r.pts[0], r.pts[r.pts.length - 1]]) D.circle('PLUMB', ...p, D.u * 1.8, { stroke: colour, fill: colour, w: .5 });
    let best = 0; r.pts.forEach((p, i) => { if (i && dist(r.pts[i - 1], p) > dist(r.pts[best], r.pts[best + 1])) best = i - 1; });
    const a = r.pts[best], b = r.pts[best + 1]; D.text('PLUMB', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - D.u * 3, `${tag} ${r.use === 'cable' || r.use === 'gutter' ? '' : 'Ø' + r.dia}`.trim(), { size: 7, fill: colour });
  }
  // grid lines: your own project grid if one is set, otherwise the steel grid
  const own = opt.grid !== false && !apart ? gridLines(s) : null;
  if (own) {
    const far = 36 * u, mark = (x, z, t) => { D.circle('GRID', x, z, 10 * u, { stroke: 'soft', w: .7, fill: 'paper' }); D.text('GRID', x, z + 4 * u, t, { size: 10 }); };
    for (const l of own.xs) { D.line('GRID', l.at, own.z0 - far - 18 * u, l.at, own.z1 + 14 * u, { stroke: 'soft', w: .5, dash: [10, 3, 2, 3] }); mark(l.at, own.z0 - far - 28 * u, l.name); }
    for (const l of own.zs) { D.line('GRID', own.x0 - 14 * u, l.at, own.x1 + far + 18 * u, l.at, { stroke: 'soft', w: .5, dash: [10, 3, 2, 3] }); mark(own.x1 + far + 28 * u, l.at, l.name); }
    for (let i = 1; i < own.xs.length; i++) D.dim(own.xs[i - 1].at, own.z0 - far + 14 * u, own.xs[i].at, own.z0 - far + 14 * u, 4 * u, F.len(own.xs[i].at - own.xs[i - 1].at));
    for (let i = 1; i < own.zs.length; i++) D.dim(own.x1 + far - 14 * u, own.zs[i].at, own.x1 + far - 14 * u, own.zs[i - 1].at, 4 * u, F.len(own.zs[i - 1].at - own.zs[i].at));
  }
  if (main && opt.grid !== false && !own) {
    const zl = [...g.zs].reverse(), lines = [...new Set([...g.cols, ...M.columns.filter(c => c.kind === 'floor').map(c => +c.x.toFixed(3))])].sort((a, b) => a - b);
    lines.forEach((x, i) => { D.line('GRID', x, -s.L / 2 - 52 * u, x, s.L / 2 + s.canopy + 14 * u, { stroke: 'faint', w: .5, dash: [10, 3, 2, 3] }); D.circle('GRID', x, -s.L / 2 - 62 * u, 10 * u, { stroke: 'soft', w: .7, fill: 'paper' }); D.text('GRID', x, -s.L / 2 - 58 * u, String.fromCharCode(65 + i % 26), { size: 10 }); });
    zl.forEach((z, i) => { D.line('GRID', -s.W / 2 - 14 * u, z, s.W / 2 + 52 * u, z, { stroke: 'faint', w: .5, dash: [10, 3, 2, 3] }); D.circle('GRID', s.W / 2 + 62 * u, z, 10 * u, { stroke: 'soft', w: .7, fill: 'paper' }); D.text('GRID', s.W / 2 + 62 * u, z + 4 * u, i + 1, { size: 10 }); });
  }
  // zones drawn as dashed bands
  for (const r of rooms) if (r.zone) D.poly('ROOM', r.pts, { stroke: 'faint', dash: [6, 4], w: .6 });
  for (const f of M.furniture.filter(f => f.level === level && visible(f.x, f.z))) if (opt.furniture !== false) symbol(D, f);
  for (const v of M.voids.filter(v => v.level === level && visible(v.x, v.z))) { const c = v.corners, k = v.round ? v.square.map(p => [v.x + (p[0] - v.x) * .7, v.z + (p[1] - v.z) * .7]) : c; D.poly('STAIR', c, { w: .9, fill: level ? 'paper' : null, dash: level ? null : [6, 4] }); D.line('STAIR', ...k[0], ...k[2], { w: .5, stroke: 'soft', dash: [6, 4] }); D.line('STAIR', ...k[1], ...k[3], { w: .5, stroke: 'soft', dash: [6, 4] }); D.text('ROOM', v.x, v.z + 4 * u, level ? 'OPEN TO BELOW' : 'ATRIUM', { size: 10, halo: true }); }
  for (const r of M.ramps.filter(r => r.level === level && visible(r.x, r.z))) { D.poly('STAIR', r.corners, { fill: 'paper' }); const a = r.corners; for (let i = 1; i < 10; i++) D.line('STAIR', ...add(a[0], [a[3][0] - a[0][0], a[3][1] - a[0][1]], i / 10), ...add(a[1], [a[2][0] - a[1][0], a[2][1] - a[1][1]], i / 10), { stroke: 'faint', w: .5 }); D.text('STAIR', r.x, r.z, 'RAMP UP', { size: 9, halo: true }); }
  const stairs = M.stairs.filter(q => q.level === level && visible(q.x, q.z)), below = M.stairs.filter(q => q.level === level - 1 && visible(q.x, q.z));
  for (const st of stairs) planStair(D, st, true, below.some(b => b.id === st.id));
  for (const st of below) if (!stairs.some(q => q.id === st.id)) planStair(D, st, false, false);
  for (const l of M.lifts.filter(l => l.from <= level && l.to >= level && visible(l.x, l.z))) { const c = l.corners; D.poly('STAIR', c, { fill: 'paper', w: 1.6 }); D.line('STAIR', ...c[0], ...c[2], { w: .7 }); D.line('STAIR', ...c[1], ...c[3], { w: .7 }); D.text('ROOM', l.x, l.z + 4 * u, 'LIFT', { size: 9, bold: true, halo: true }); }
  for (const r of M.rails.filter(r => r.level === level && !r.auto && visible(...r.pts[0]))) D.poly('STAIR', r.pts, { closed: false, w: 1.4, stroke: 'soft', dash: [2, 2] });
  // walls, broken at openings
  for (const w of walls) {
    let at = 0; const pieces = [];
    for (const o of w.openings) { if (o.type === 'vent') continue; if (o.u0 > at + .01) pieces.push([at, o.u0]); at = Math.max(at, o.u1); }
    if (w.len > at + .01) pieces.push([at, w.len]);
    for (const [a, b] of pieces) D.poly('WALL', wallPoly(w, a, b), { fill: WALLFILL[w.mat] || 'soft', w: w.mat === 'glass' ? .8 : .9 });
    for (const o of w.openings) planOpening(D, w, o);
  }
  for (const c of M.columns) { const on = c.kind === 'placed' || c.kind === 'room' ? c.level === level && visible(c.x, c.z) : main && !(c.kind === 'floor' && level >= M.nMain - 1); if (on) D.rect('COLUMN', c.x - c.w / 2, c.z - c.d / 2, c.w, c.d, { fill: 'ink', w: .5 }); }
  if (opt.marks !== false) for (const o of M.openings.filter(o => o.level === level && !o.loose && o.wall && walls.includes(o.wall))) { if (o.type === 'vent') continue; const w = o.wall, n = w.inward || [-w.uz, w.ux], p = add(o.at, n, (w.off - w.t / 2) - (w.ext ? 12 : -12) * u); const m = marks.of(o); D.text('TEXT', p[0], p[1] + 3.5 * u, m, { size: 8.5, fill: 'soft', halo: true }); }
  // canopy
  if (main && s.canopy > 0 && level === 0) { D.rect('ROOF', -s.W / 2, s.L / 2, s.W, s.canopy, { stroke: 'soft', dash: [8, 5], w: .8 }); D.text('TEXT', 0, s.L / 2 + s.canopy - 5 * u, `Canopy ${F.len(s.canopy)}`, { size: 9, fill: 'soft' }); }
  // room names
  for (const r of rooms) {
    if (r.id === 'stilt' && M.furniture.some(f => f.level === level)) { D.text('ROOM', r.c[0], r.c[1], 'STILT PARKING', { size: 13, bold: true, halo: true }); continue; }
    const bb = frameBox(r.pts), size = Math.max(7.5, Math.min(12.5, bb.w / u / Math.max(6, r.name.length) * 1.5));
    D.text('ROOM', r.c[0], r.c[1] - 2 * u, r.name.toUpperCase(), { size, bold: true, halo: true });
    if (bb.d / u > 30) D.text('ROOM', r.c[0], r.c[1] + 11 * u, F.area(r.area), { size: size * .82, fill: 'soft', halo: true });
  }
  if (main) {
    const bottom = s.L / 2 + (level === 0 ? s.canopy : 0), xl = -s.W / 2;
    D.dim(-s.W / 2, bottom, s.W / 2, bottom, 40 * u, F.len(s.W)); D.dim(xl, -s.L / 2, xl, s.L / 2, 46 * u, F.len(s.L));
    for (let i = 0; i < g.nb; i++) D.dim(xl, g.zs[i], xl, g.zs[i + 1], 20 * u, F.len(g.zs[i + 1] - g.zs[i]));
    if (g.cols.length > 2) for (let i = 0; i < g.cols.length - 1; i++) D.dim(g.cols[i], bottom, g.cols[i + 1], bottom, 18 * u, F.len(g.cols[i + 1] - g.cols[i]));
  } else roomDims(D, rooms, F);
  const b = D.bounds(0), total = main ? s.W * s.L : rooms.reduce((a, r) => a + r.area, 0);
  northArrow(D, b.x + b.w + 22 * u, b.y + 30 * u, bearingUp(e));
  scaleBar(D, b.x, b.y + b.h + 28 * u, opt.unit || 'ft', ext);
  D.text('TITLE', (b.x + b.x + b.w) / 2, b.y + b.h + 60 * u, title.toUpperCase(), { size: 16, bold: true });
  D.text('TITLE', (b.x + b.x + b.w) / 2, b.y + b.h + 77 * u, `${F.area(total)}${M.levels.length > 1 ? `  ·  floor level +${F.len(L0.y + s.plinth)}` : ''}`, { size: 10, fill: 'soft' });
  return D;
}

// Room sizes on a plan with no main building: dimension lines only on the open sides, a shared wall gets one small figure.
function roomDims(D, rooms, F) {
  const u = D.u, done = new Set(), solid = rooms.filter(r => !r.zone);
  for (const r of solid.length ? solid : rooms) r.pts.forEach((p, i) => {
    const q = r.pts[(i + 1) % r.pts.length], d = dist(p, q); if (d / u <= 50) return;
    let nx = -(q[1] - p[1]) / d, nz = (q[0] - p[0]) / d; const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    if (inPoly(r.pts, mx + nx * .05, mz + nz * .05)) { nx = -nx; nz = -nz; } // now pointing out of the room
    const near = [.2, .5, .8].some(t => solid.some(o => o !== r && inPoly(o.pts, p[0] + (q[0] - p[0]) * t + nx * .3, p[1] + (q[1] - p[1]) * t + nz * .3)));
    if (!near) { const left = [-(q[1] - p[1]) / d, (q[0] - p[0]) / d], sign = left[0] * nx + left[1] * nz > 0 ? 1 : -1; D.dim(p[0], p[1], q[0], q[1], sign * 32 * u, F.len(d)); return; }
    const key = [p, q].map(v => v.map(n => n.toFixed(1)).join(',')).sort().join('|'); if (done.has(key)) return; done.add(key);
    let ang = Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI; if (ang > 90.01) ang -= 180; if (ang < -90.01) ang += 180;
    const a = ang * Math.PI / 180, below = -Math.sin(a) * -nx + Math.cos(a) * -nz > 0, gap = (below ? 13 : 7) * u;
    D.text('DIM', mx - nx * gap, mz - nz * gap, F.len(d), { size: 8, rot: ang, fill: 'soft', halo: true });
  });
}

// ---------- elevations ----------
const VIEWS = { front: { sx: p => p[0], depth: p => p[2], n: [0, 1] }, back: { sx: p => -p[0], depth: p => -p[2], n: [0, -1] }, right: { sx: p => -p[2], depth: p => p[0], n: [1, 0] }, left: { sx: p => p[2], depth: p => -p[0], n: [-1, 0] } };
const FILL = { glass: 'glass', sheet: 'sheet', board: 'board', brick: 'brick', stone: 'stone', half: 'brick', timber: 'timber', acp: 'acp', jaali: 'brick', louvre: 'board', aacpuf: 'board' };
export function elevation(s, e, side, opt = {}) {
  const M = e.M, g = e.g, F = makeFmt(opt.unit || 'ft'), V = VIEWS[side], main = M.main;
  const tops = [main ? g.top + (s.roof === 'flat' ? .8 : 0) : 0, ...M.roofs.flatMap(r => r.heights), ...M.walls.map(w => w.y + Math.max(...w.top.map(p => p[1])))];
  const top = Math.max(3, ...tops), ext = Math.max(side === 'front' || side === 'back' ? s.W : s.L + s.canopy, top * 1.4) + 6;
  const D = new Drawing(`${side[0].toUpperCase() + side.slice(1)} elevation`, ext, { kind: 'elevation' }), u = D.u, P = (x, y, z) => [V.sx([x, y, z]), -y];
  const shapes = []; // {depth, draw}
  const poly = (pts3, layer, o, bias = 0) => shapes.push({ depth: pts3.reduce((a, p) => a + V.depth(p), 0) / pts3.length + bias, draw: () => D.poly(layer, pts3.map(p => P(...p)), o) });
  if (main) {
    const x = s.W / 2, z = s.L / 2;
    for (const f of g.faces) poly(f, 'ROOF', { fill: s.roofColor, stroke: 'ink', w: 1.1 });
    for (const f of g.glaze) poly(f, 'WINDOW', { fill: 'glass', w: .8 });
    for (const q of M.slabs) if (q.main && q.level) { const y1 = q.y, y0 = q.y - .32; for (const [a, b] of [[[-x, z], [x, z]], [[x, z], [x, -z]], [[x, -z], [-x, -z]], [[-x, -z], [-x, z]]]) { const n = [(b[1] - a[1]), -(b[0] - a[0])]; if (n[0] * V.n[0] + n[1] * V.n[1] < 0) continue; }
        poly([[-x, y0, z], [x, y0, z], [x, y1, z], [-x, y1, z]], 'SECTION', { fill: 'fill', w: .7 }, side === 'front' ? -.05 : 0); poly([[x, y0, z], [x, y0, -z], [x, y1, -z], [x, y1, z]], 'SECTION', { fill: 'fill', w: .7 }, side === 'right' ? -.05 : 0); poly([[-x, y0, -z], [x, y0, -z], [x, y1, -z], [-x, y1, -z]], 'SECTION', { fill: 'fill', w: .7 }); poly([[-x, y0, z], [-x, y0, -z], [-x, y1, -z], [-x, y1, z]], 'SECTION', { fill: 'fill', w: .7 }); }
    const flank = side === 'left' || side === 'right';
    for (const c of M.columns) if (c.kind !== 'floor' && c.kind !== 'canopy' && c.kind !== 'placed') { const h = (flank ? c.d : c.w) / 2; poly([[-h, 0], [h, 0], [h, c.y1], [-h, c.y1]].map(([k, py]) => flank ? [c.x, py, c.z + k] : [c.x + k, py, c.z]), 'STEEL', { fill: 'steel', stroke: null }, -.2); }
    if (s.canopy > 0) { const cy = g.canopyY, zf = z + s.canopy; poly([[-x, cy, zf], [x, cy, zf], [x, cy + .16, zf], [-x, cy + .16, zf]], 'ROOF', { fill: 'steel' }); poly([[x, cy + .06, z], [x, cy, zf], [x, cy + .16, zf], [x, cy + .22, z]], 'ROOF', { fill: 'steel' }, side === 'right' ? .01 : 0); poly([[-x, cy + .06, z], [-x, cy, zf], [-x, cy + .16, zf], [-x, cy + .22, z]], 'ROOF', { fill: 'steel' }, side === 'left' ? .01 : 0);
      for (const c of M.columns) if (c.kind === 'canopy') { const h = .06; poly([[-h, -s.plinth], [h, -s.plinth], [h, c.y1], [-h, c.y1]].map(([k, py]) => flank ? [c.x, py, c.z + k] : [c.x + k, py, c.z]), 'STEEL', { fill: 'steel', stroke: null }); } }
    if (s.roof === 'flat') for (const [a, b] of [[[-x, z], [x, z]], [[x, z], [x, -z]], [[x, -z], [-x, -z]], [[-x, -z], [-x, z]]]) { const n = [-(b[1] - a[1]), b[0] - a[0]]; void n; poly([[a[0], g.eave, a[1]], [b[0], g.eave, b[1]], [b[0], g.eave + .8, b[1]], [a[0], g.eave + .8, a[1]]], 'ROOF', { fill: 'board', w: .8 }, .02); }
    if (s.plinth > 0) poly([[-x, -s.plinth, z], [x, -s.plinth, z], [x, 0, z], [-x, 0, z]].map(([px, py, pz]) => side === 'right' ? [x, py, -px * s.L / s.W] : side === 'left' ? [-x, py, px * s.L / s.W] : side === 'back' ? [px, py, -z] : [px, py, pz]), 'GROUND', { fill: 'stone', w: .8 }, .03);
  }
  for (const w of M.walls) {
    if (!w.ext) continue;
    const out = w.inward ? [-w.inward[0], -w.inward[1]] : [0, 0], facing = out[0] * V.n[0] + out[1] * V.n[1]; if (facing < .05) continue;
    const at = (uu, y) => [w.a[0] + w.ux * uu, w.y + y, w.a[1] + w.uz * uu];
    const outline = [at(0, 0), at(w.len, 0), ...[...w.top].reverse().map(([uu, h]) => at(uu, h))];
    poly(outline, 'WALL', { fill: FILL[w.mat] || 'board', w: 1.1, alpha: w.mat === 'glass' ? .85 : undefined }, .05);
    const step = { sheet: .45, timber: .3, acp: 1.2, jaali: .35, glass: 1.2, louvre: 0, brick: 0 }[w.mat];
    if (step) for (let q = step; q < w.len - .05; q += step) if (!w.openings.some(o => q > o.u0 && q < o.u1)) poly([at(q, 0), at(q, topAt(w.top, q))], 'HATCH', { stroke: 'faint', w: .4, closed: false }, .06);
    if (w.mat === 'louvre' || w.mat === 'jaali') for (let y = .35; y < Math.min(...w.top.map(p => p[1])); y += .35) poly([at(0, y), at(w.len, y)], 'HATCH', { stroke: 'faint', w: .4, closed: false }, .065);
    if (w.mat === 'brick' || w.mat === 'stone') for (let y = .6; y < Math.min(...w.top.map(p => p[1])); y += .6) poly([at(0, y), at(w.len, y)], 'HATCH', { stroke: 'faint', w: .25, closed: false, alpha: .6 }, .064);
    for (const o of w.openings) {
      const rect = (u0, u1, y0, y1, o2, bias = .08, layer = o.door ? 'DOOR' : 'WINDOW') => poly([at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1)], layer, o2, bias);
      if (o.type === 'arch' || o.type === 'win_arched') { const r = (o.u1 - o.u0) / 2, spring = Math.max(o.y0, o.y1 - r), pts = [at(o.u0, o.y0), at(o.u1, o.y0)]; for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10; pts.push(at(o.u0 + r + r * Math.cos(a), spring + Math.sin(a) * (o.y1 - spring))); } poly(pts, o.door ? 'DOOR' : 'WINDOW', { fill: o.type === 'arch' ? 'paper' : 'glass', w: 1 }, .08); continue; }
      rect(o.u0, o.u1, o.y0, o.y1, { fill: o.type === 'opening' ? 'paper' : o.type === 'door' || o.type === 'double' ? 'wood' : o.type === 'shutter' ? 'sheet' : 'glass', w: 1 });
      if (o.type === 'shutter') for (let y = o.y0 + .15; y < o.y1; y += .15) rect(o.u0, o.u1, y, y, { stroke: 'soft', w: .4, closed: false }, .09);
      const panes = o.type === 'double' || o.type === 'sliding' ? 2 : o.type === 'main' ? 4 : o.door ? 1 : Math.max(1, Math.round((o.u1 - o.u0) / .7));
      for (let i = 1; i < panes; i++) { const q = o.u0 + (o.u1 - o.u0) * i / panes; poly([at(q, o.y0), at(q, o.y1)], 'WINDOW', { stroke: 'soft', w: .7, closed: false }, .09); }
    }
  }
  // facade treatment on the face we are looking at, and its edges seen from the sides
  if (main) for (const p of facadeParts(s, M.levels.slice(0, M.nMain).map(l => l.y), g.eave).parts) {
    const f = sideFrame(s, p.side), facing = f.n[0] * V.n[0] + f.n[1] * V.n[1]; if (facing < -.5) continue;
    const at = (uu, y, out) => [f.o[0] + f.t[0] * uu + f.n[0] * out, y, f.o[1] + f.t[1] * uu + f.n[1] * out], thin = Math.min(p.u1 - p.u0, p.y1 - p.y0) < .3, look = p.fill === 'glass' ? { fill: 'glass', alpha: .55, w: .5 } : { fill: s.facade.colour, stroke: thin ? s.facade.colour : 'ink', w: thin ? .7 : .5 };
    if (facing > .5) poly([at(p.u0, p.y0, p.out + p.deep), at(p.u1, p.y0, p.out + p.deep), at(p.u1, p.y1, p.out + p.deep), at(p.u0, p.y1, p.out + p.deep)], 'WINDOW', look, .2);
    else for (const uu of [p.u0 < .01 ? p.u0 : null, p.u1 > (p.side === 'front' || p.side === 'back' ? s.W : s.L) - .01 ? p.u1 : null]) if (uu !== null) poly([at(uu, p.y0, p.out), at(uu, p.y0, p.out + p.deep), at(uu, p.y1, p.out + p.deep), at(uu, p.y1, p.out)], 'WINDOW', look, .2);
  }
  // room floors above ground, and the room frame where no wall hides it
  for (const r of M.rooms) if (r.outside && !r.zone && r.level === 0 && r.y > -s.plinth + .02) r.pts.forEach((p, i) => { const q = r.pts[(i + 1) % r.pts.length]; poly([[p[0], -s.plinth, p[1]], [q[0], -s.plinth, q[1]], [q[0], r.y, q[1]], [p[0], r.y, p[1]]], 'GROUND', { fill: 'stone', w: .7 }, .03); });
  const flankV = side === 'left' || side === 'right';
  for (const c of M.columns) if (c.kind === 'room' || (!main && c.kind === 'placed')) { const h = (flankV ? c.d : c.w) / 2, y0 = c.y0 ?? -s.plinth; poly([[-h, y0], [h, y0], [h, c.y1], [-h, c.y1]].map(([k, py]) => flankV ? [c.x, py, c.z + k] : [c.x + k, py, c.z]), 'STEEL', { fill: 'steel', stroke: null }); }
  for (const m of [...(M.rframe?.beams || []), ...(M.rframe?.members || []).filter(m => m.kind !== 'pur')]) poly([m.a, m.b], 'STEEL', { stroke: 'steel', w: 1.2, closed: false });
  for (const r of M.roofs) for (const face of r.faces) poly(face, 'ROOF', { fill: r.colour, w: 1 }, .1);
  for (const r of M.rails) if (r.level > 0 && !r.auto) for (let i = 0; i < r.pts.length - 1; i++) { const [a, b] = [r.pts[i], r.pts[i + 1]]; poly([[a[0], r.y, a[1]], [b[0], r.y, b[1]], [b[0], r.y + 1, b[1]], [a[0], r.y + 1, a[1]]], 'STEEL', { stroke: 'steel', w: .8 }, .1); }
  shapes.sort((a, b) => a.depth - b.depth).forEach(q => q.draw());
  const bx = [...D.box], left = bx[0], right = bx[2], gy = s.plinth;
  D.line('GROUND', left - 40 * u, gy, right + 40 * u, gy, { w: 2.4 });
  for (let x = left - 40 * u; x < right + 36 * u; x += 12 * u) D.line('GROUND', x + 8 * u, gy, x, gy + 8 * u, { stroke: 'faint', w: .5 });
  if (opt.people !== false) for (const x of [left + (right - left) * .12, left + (right - left) * .17]) { D.circle('FURN', x, gy - 1.55, .13, { fill: 'soft', stroke: null }); D.poly('FURN', [[x - .2, gy], [x - .14, gy - 1.38], [x + .14, gy - 1.38], [x + .2, gy]], { fill: 'soft', stroke: null }); }
  // level marks
  if (main) {
    const marks = [...M.levels.slice(0, M.nMain).map(l => [l.y, l.name]), [g.eave, 'Eave'], [g.top, 'Top']], xm = right + 18 * u; let last = Infinity;
    for (const [y, name] of marks) { D.line('DIM', right + 6 * u, -y, xm + 6 * u, -y, { stroke: 'accent', w: .8 }); D.poly('DIM', [[xm + 6 * u, -y], [xm + 2 * u, -y - 5 * u], [xm + 10 * u, -y - 5 * u]], { fill: 'accent', stroke: null }); if (last - y > 13 * u || y > last) { D.text('DIM', xm + 15 * u, -y + 3 * u, `${name} +${F.len(y + s.plinth)}`, { size: 9.5, anchor: 'start' }); } last = y; }
    const w = side === 'front' || side === 'back' ? s.W : s.L, c = side === 'right' ? 0 : 0;
    D.dim(c - w / 2, gy, c + w / 2, gy, 34 * u, F.len(w)); D.dim(left, gy, left, -(g.top), -26 * u, F.len(g.top + s.plinth));
  }
  if (!main && M.roofs.length) { const xs = M.roofs.flatMap(r => r.pts.map(([x, z]) => V.sx([x, 0, z]))); roomLevels(D, s, M, F, left, right, gy, Math.min(...xs), Math.max(...xs)); }
  const b = D.bounds(0);
  D.text('TITLE', b.x + b.w / 2, b.y + b.h + 26 * u, D.title.toUpperCase(), { size: 16, bold: true });
  if (!main && M.roofs.length) D.text('TITLE', b.x + b.w / 2, b.y + b.h + 43 * u, 'Heights are measured from ground level', { size: 10, fill: 'soft' });
  return D;
}

// Height marks beside an elevation that has only room roofs: floor, then every eave and top, named.
function roomLevels(D, s, M, F, left, right, gy, a, b) {
  const u = D.u, at = new Map(), put = (y, kind, name) => { const k = y.toFixed(2); if (!at.has(k)) at.set(k, { y, names: new Map() }); const n = at.get(k).names; if (!n.has(kind)) n.set(kind, new Set()); if (name) n.get(kind).add(name); };
  for (const r of M.rooms) if (!r.zone && !r.inside) put(r.y, 'Floor', r.name);
  for (const r of M.roofs) { const name = r.group ? r.name : r.b.name; if (r.kind === 'flat') put(r.eave, 'Flat roof', name); else { put(r.eave, 'Eave', name); put(r.top, 'Top', name); } }
  const marks = [...at.values()].sort((a, b) => b.y - a.y), xm = right + 18 * u; let free = -Infinity;
  for (const m of marks) {
    let text = [...m.names].map(([kind, set]) => set.size ? `${kind}: ${[...set].join(', ')}` : kind).join('  ·  '); if (text.length > 46) text = text.slice(0, 45) + '…';
    const y = -m.y, ty = Math.max(y, free); free = ty + 13 * u;
    D.line('DIM', right + 6 * u, y, xm + 6 * u, y, { stroke: 'accent', w: .8 }); D.line('DIM', xm + 6 * u, y, xm + 18 * u, ty, { stroke: 'accent', w: .5 });
    D.poly('DIM', [[xm + 6 * u, y], [xm + 2 * u, y - 5 * u], [xm + 10 * u, y - 5 * u]], { fill: 'accent', stroke: null });
    D.text('DIM', xm + 22 * u, ty + 3 * u, `+${F.len(m.y + s.plinth)}  ${text}`, { size: 9.5, anchor: 'start' });
  }
  if (b - a > .5) D.dim(a, gy, b, gy, 34 * u, F.len(b - a));
  const top = Math.max(...M.roofs.map(r => r.top)); D.dim(left, gy, left, -top, -26 * u, F.len(top + s.plinth));
}

// ---------- section ----------
// plane z = at, seen from the front
export function sectionAt(s, e) { const M = e.M, v = M.voids.find(v => v.level > 0) || null; if (v) return v.z; const st = M.stairs[0]; if (st) return st.z; return 0; }
function spans(pts, z) { const xs = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if ((a[1] > z) !== (b[1] > z)) xs.push(a[0] + (z - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); } xs.sort((a, b) => a - b); const out = []; for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]); return out; }
const subtract = (list, cuts) => cuts.reduce((l, [c, d]) => l.flatMap(([a, b]) => d <= a || c >= b ? [[a, b]] : [[a, Math.min(b, c)], [Math.max(a, d), b]].filter(([p, q]) => q - p > .01)), list);
export function section(s, e, opt = {}) {
  const M = e.M, g = e.g, F = makeFmt(opt.unit || 'ft'), z = (opt.at ?? sectionAt(s, e)) + .013, main = M.main;
  const top = Math.max(3, main ? g.top : 0, ...M.roofs.flatMap(r => r.heights));
  const name = opt.name || 'A-A', D = new Drawing(`Section ${name}`, Math.max(s.W, top * 1.5) + 6, { kind: 'section', at: z }), u = D.u, gy = s.plinth;
  // things beyond the cut, drawn light
  for (const w of M.walls) { const zm = (w.a[1] + w.b[1]) / 2; if (Math.abs(w.uz) > .5 || zm > z) continue; const X = uu => w.a[0] + w.ux * uu;
    D.poly('HATCH', [[X(0), -w.y], [X(w.len), -w.y], ...[...w.top].reverse().map(([uu, h]) => [X(uu), -(w.y + h)])], { stroke: 'faint', fill: 'fill', w: .5, alpha: .75 });
    for (const o of w.openings) D.poly('HATCH', [[X(o.u0), -(w.y + o.y0)], [X(o.u1), -(w.y + o.y0)], [X(o.u1), -(w.y + o.y1)], [X(o.u0), -(w.y + o.y1)]], { stroke: 'faint', fill: o.door ? 'paper' : 'glass', w: .5 }); }
  for (const c of M.columns) if (c.z <= z) D.rect('STEEL', c.x - c.w / 2, -c.y1, c.w, c.y1 - c.y0, { stroke: 'faint', fill: 'sheet', w: .5 });
  for (const st of M.stairs) { const xs = st.corners.map(c => c[0]), zs = st.corners.map(c => c[1]); if (Math.min(...zs) > z) continue; const a = Math.min(...xs), b = Math.max(...xs), cut = Math.max(...zs) >= z, steps = Math.round(st.rise / .17);
    if (st.kind === 'spiral') { const m = (a + b) / 2, r = (b - a) / 2, n = stairSteps('spiral', st.rise, st.w, st.d).n, ink = { stroke: cut ? 'ink' : 'soft', w: cut ? 1.2 : .7 };
      D.rect('STAIR', m - .08, -(st.y + st.rise + 1), .16, st.rise + 1, { fill: 'soft', w: .5 }); for (let i = 0; i < n; i++) { const y = -(st.y + st.rise * (i + 1) / n); D.line('STAIR', m, y, m + Math.cos(i / n * Math.PI * 2) * r, y, ink); } continue; }
    const pts = [[a, -st.y]]; for (let i = 1; i <= steps; i++) pts.push([a + (b - a) * (i - 1) / steps, -(st.y + st.rise * i / steps)], [a + (b - a) * i / steps, -(st.y + st.rise * i / steps)]); pts.push([b, -(st.y + st.rise - .22)], [a + .3, -st.y]);
    D.poly('STAIR', pts, { fill: cut ? 'soft' : 'paper', stroke: cut ? 'ink' : 'soft', w: cut ? 1 : .6 }); }
  for (const l of M.lifts) { const xs = l.corners.map(c => c[0]), a = Math.min(...xs), b = Math.max(...xs); D.rect('STAIR', a, -l.y1, b - a, l.y1 - l.y0, { stroke: 'soft', w: .8 }); D.line('STAIR', a, -l.y1, b, -l.y0, { stroke: 'faint', w: .5 }); D.rect('STAIR', a + .15, -(l.y0 + 2.3), b - a - .3, 2.2, { fill: 'sheet', w: .6 }); D.text('TEXT', (a + b) / 2, -(l.y0 + 1.1), 'LIFT', { size: 9, halo: true }); }
  for (const r of M.rails) for (let i = 0; i < r.pts.length - 1; i++) { const [a, b] = [r.pts[i], r.pts[i + 1]]; if (Math.abs(a[1] - b[1]) > .3 || a[1] > z) continue; D.rect('STEEL', Math.min(a[0], b[0]), -(r.y + 1.05), Math.abs(b[0] - a[0]), 1.05, { stroke: 'steel', w: .7 }); }
  // people and furniture near the cut
  for (const f of M.furniture) { if (f.z > z + 1.2 || f.z < z - 2.5 || f.h < .3) continue; D.rect('FURN', f.x - f.w / 2, -(f.y + f.h), f.w, f.h, { stroke: 'soft', fill: 'paper', w: .6 }); }
  for (const l of M.levels.slice(0, M.nMain)) { const x = -s.W * .28 + l.i * .9, y = l.y; D.circle('FURN', x, -(y + 1.55), .13, { fill: 'ink', stroke: null }); D.poly('FURN', [[x - .2, -y], [x - .13, -(y + 1.38)], [x + .13, -(y + 1.38)], [x + .2, -y]], { fill: 'ink', stroke: null }); }
  // cut slabs
  for (const q of M.slabs) {
    let list = spans(q.pts, z); for (const h of q.holes) list = subtract(list, spans(h, z));
    for (const [a, b] of list) {
      if (q.ground) D.rect('SECTION', a, -q.y, b - a, q.main ? s.plinth : .45, { fill: 'stone', w: 1 });
      else { D.rect('SECTION', a, -q.y, b - a, SLAB, { fill: 'wall', w: .8 }); if (q.main) for (let x = a + .2; x < b; x += 2.4) D.rect('STEEL', x - .05, -q.y + SLAB, .1, .24, { fill: 'steel', stroke: null }); D.rect('STEEL', a, -q.y + SLAB + .24, b - a, .08, { fill: 'steel', stroke: null }); }
    }
    if (list.length) for (const r of M.rooms.filter(r => r.level === q.level && q.main && r.inside)) for (const [a, b] of spans(r.pts, z)) if (b - a > 1) D.text('ROOM', (a + b) / 2, -(r.y + 2.15), r.name.toUpperCase(), { size: Math.max(7, Math.min(11, (b - a) / u / Math.max(5, r.name.length) * 1.5)), bold: true, halo: true });
  }
  // cut walls
  for (const w of M.walls) {
    if (Math.abs(w.uz) < 1e-3) continue; const uu = (z - w.a[1]) / w.uz; if (uu < 0 || uu > w.len) continue;
    const n = w.inward || [-w.uz, w.ux], x = w.a[0] + w.ux * uu + n[0] * w.off, h = topAt(w.top, uu), t = Math.max(w.t, 2.4 * u);
    const open = w.openings.filter(o => uu >= o.u0 && uu <= o.u1).map(o => [o.y0, o.y1]);
    for (const [a, b] of subtract([[0, h]], open)) D.rect('SECTION', x - t / 2, -(w.y + b), t, b - a, { fill: w.mat === 'glass' ? 'glass' : 'ink', w: .8 });
    for (const [a, b] of open) D.line('WINDOW', x, -(w.y + a), x, -(w.y + b), { w: .7 });
  }
  if (main) {
    const sec = g.section(Math.max(-s.L / 2, Math.min(s.L / 2, z)));
    D.poly('ROOF', sec.map(([x, y]) => [x, -y]), { closed: false, w: 3.2 });
    const frames = M.members.filter(m => m.frame !== undefined), near = g.zs.reduce((a, q, i) => Math.abs(q - z) < Math.abs(g.zs[a] - z) ? i : a, 0);
    for (const m of frames) if (m.frame === near) D.line('STEEL', m.a[0], -m.a[1], m.b[0], -m.b[1], { w: m.kind === 'web' ? 1 : m.kind === 'haunch' ? 1.4 : 2, stroke: 'steel' });
    for (const c of M.columns) if ((c.kind === 'main' || c.kind === 'floor' || c.kind === 'extra') && Math.abs(c.z - g.zs[near]) < .35) D.rect('STEEL', c.x - c.w / 2, -c.y1, c.w, c.y1, { fill: 'steel', stroke: null, alpha: .85 });
    if (s.roof === 'flat') for (const x of [-s.W / 2, s.W / 2 - .15]) D.rect('SECTION', x, -(g.eave + .8), .15, .8, { fill: 'wall' });
  }
  for (const r of M.roofs) for (const [a, b] of spans(r.pts, z)) D.poly('ROOF', Array.from({ length: 9 }, (_, i) => { const x = a + (b - a) * i / 8; return [x, -(Math.max(...r.heights))]; }), { closed: false, w: 2.4 });
  const left = D.box[0], right = D.box[2];
  D.line('GROUND', left - 30 * u, gy, right + 30 * u, gy, { w: 2.4 });
  for (let x = left - 30 * u; x < right + 26 * u; x += 12 * u) D.line('GROUND', x + 8 * u, gy, x, gy + 8 * u, { stroke: 'faint', w: .5 });
  if (main) {
    const marks = [...M.levels.slice(0, M.nMain).map(l => [l.y, l.name]), [g.eave, 'Eave'], [g.top, 'Top']], xm = right + 18 * u; let last = Infinity;
    for (const [y, name] of marks) { D.line('DIM', right + 6 * u, -y, xm + 6 * u, -y, { stroke: 'accent', w: .8 }); if (last - y > 13 * u || y > last) D.text('DIM', xm + 12 * u, -y + 3 * u, `${name} +${F.len(y + s.plinth)}`, { size: 9.5, anchor: 'start' }); last = y; }
    for (const l of M.levels.slice(0, M.nMain)) D.dim(left, -l.y, left, -(l.y + l.h), -22 * u, F.len(l.h));
    D.dim(-s.W / 2, gy, s.W / 2, gy, 34 * u, F.len(s.W));
  }
  const b = D.bounds(0);
  D.text('TITLE', b.x + b.w / 2, b.y + b.h + 26 * u, `SECTION ${name}`, { size: 16, bold: true });
  D.text('TITLE', b.x + b.w / 2, b.y + b.h + 43 * u, opt.note || `Cut ${F.len(Math.abs(s.L / 2 - z))} behind the front, looking toward the back`, { size: 10, fill: 'soft' });
  return D;
}

export function roofPlan(s, e, opt = {}) {
  const M = e.M, g = e.g, F = makeFmt(opt.unit || 'ft');
  const D = new Drawing('Roof plan', Math.max(s.W, s.L) + 8, { kind: 'roof' }), u = D.u;
  if (M.main) {
    for (const f of g.faces) D.poly('ROOF', f.map(p => [p[0], p[2]]), { fill: 'sheet', w: 1.2 });
    for (const f of g.faces) { const xs = f.map(p => p[0]), zs = f.map(p => p[2]), cx = xs.reduce((a, b) => a + b) / f.length, cz = zs.reduce((a, b) => a + b) / f.length;
      let n = null; for (let i = 1; i < f.length - 1 && !n; i++) { const a = f[i].map((v, k) => v - f[0][k]), b = f[i + 1].map((v, k) => v - f[0][k]), c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; if (Math.hypot(...c) > 1e-6) n = c[1] < 0 ? c.map(v => -v) : c; }
      if (!n || s.roof === 'flat') continue; const h = Math.hypot(n[0], n[2]); if (h < 1e-5) continue; const dx = n[0] / h, dz = n[2] / h, len = Math.min(2, (Math.max(...xs) - Math.min(...xs)) * .35 + .3);
      D.line('ROOF', cx - dx * len / 2, cz - dz * len / 2, cx + dx * len / 2, cz + dz * len / 2, { w: .8, stroke: 'accent' }); D.poly('ROOF', [[cx + dx * len / 2, cz + dz * len / 2], [cx + dx * (len / 2 - 8 * u) - dz * 4 * u, cz + dz * (len / 2 - 8 * u) + dx * 4 * u], [cx + dx * (len / 2 - 8 * u) + dz * 4 * u, cz + dz * (len / 2 - 8 * u) - dx * 4 * u]], { fill: 'accent', stroke: null }); }
    for (const [a, b] of [...g.hips, ...g.ridges]) D.line('ROOF', a[0], a[2], b[0], b[2], { w: 2.4 });
    for (const [a, b] of g.eaves) D.line('ROOF', a[0], a[2], b[0], b[2], { w: 1.8, stroke: 'plumb', dash: [8, 4] });
    D.rect('GRID', -s.W / 2, -s.L / 2, s.W, s.L, { stroke: 'soft', dash: [4, 4], w: .6 });
    for (const q of M.drain.filter(q => q.main)) for (const t of q.ts) { const p = along(q, t, true); D.circle('PLUMB', p[0], p[2], 4 * u, { stroke: 'plumb', fill: 'paper', w: 1.2 }); }
    if (!opt.drain) { D.dim(-s.W / 2, s.L / 2 + .6, s.W / 2, s.L / 2 + .6, 24 * u, F.len(s.W)); D.dim(-s.W / 2 - .6, -s.L / 2, -s.W / 2 - .6, s.L / 2, 24 * u, F.len(s.L)); }
  }
  const extra = roomRoofPlan(D, s, M, F, opt.drain);
  if (opt.drain) return D;
  const b = D.bounds(0); northArrow(D, b.x + b.w + 22 * u, b.y + 30 * u, bearingUp(e));
  D.text('TITLE', b.x + b.w / 2, b.y + b.h + 30 * u, 'ROOF PLAN', { size: 16, bold: true });
  if (M.main) D.text('TITLE', b.x + b.w / 2, b.y + b.h + 47 * u, `Roof area ${F.area(e.a.roof)}  ·  slope ${s.roof === 'flat' ? 'to falls' : s.slope + '°'}  ·  dashed blue: gutters`, { size: 10, fill: 'soft' });
  else if (extra) D.text('TITLE', b.x + b.w / 2, b.y + b.h + 47 * u, `Roof area ${F.area(extra.area)}${extra.gutter ? `  ·  gutters ${F.len(extra.gutter)} with ${extra.pipes} downpipes (dashed blue)` : ''}  ·  arrows show the way water runs  ·  heights from floor`, { size: 10, fill: 'soft' });
  return D;
}

// Roofs of rooms: slopes, ridge, heights, water direction, gutters and downpipes.
function roomRoofPlan(D, s, M, F, plain = false) {
  if (!M.roofs.length) return null;
  const u = D.u; let area = 0;
  const reach = (pts, c, d) => { let best = Infinity; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], ex = q[0] - p[0], ez = q[1] - p[1], den = d[0] * ez - d[1] * ex; if (Math.abs(den) < 1e-9) return; const t = ((p[0] - c[0]) * ez - (p[1] - c[1]) * ex) / den, k = ((p[0] - c[0]) * d[1] - (p[1] - c[1]) * d[0]) / den; if (t > 0 && k >= -1e-6 && k <= 1 + 1e-6) best = Math.min(best, t); }); return Number.isFinite(best) ? best : 0; };
  for (const r of M.roofs) for (const f of r.faces) {
    D.poly('ROOF', f.map(p => [p[0], p[2]]), { fill: 'sheet', w: .9 });
    const n = [0, 0, 0]; f.forEach((a, i) => { const b = f[(i + 1) % f.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]); }); area += Math.hypot(...n) / 2;
    if (r.kind === 'gable') { const ridge = f.filter(p => Math.abs(r.plane.P([p[0], p[2]]) - r.plane.mid) < .002); if (ridge.length >= 2) D.line('ROOF', ridge[0][0], ridge[0][2], ridge[ridge.length - 1][0], ridge[ridge.length - 1][2], { w: 2.4 }); }
  }
  for (const r of M.rooms) if (!r.zone && r.level === 0) D.poly('GRID', r.pts, { stroke: 'faint', w: .5, dash: [2, 3] });
  for (const run of M.gutters.runs) D.line('PLUMB', run.a[0], run.a[2], run.b[0], run.b[2], { w: 1.8, stroke: 'plumb', dash: [8, 4] });
  for (const p of M.gutters.pipes) D.circle('PLUMB', p.x, p.z, 4 * u, { stroke: 'plumb', fill: 'paper', w: 1.2 });
  for (const r of M.roofs) {
    const c0 = labelPoint(r.pts.map(([x, y]) => ({ x, y }))), c = [c0.x, c0.y], box = frameBox(r.pts), name = r.b.name;
    const size = Math.max(7, Math.min(11, box.w / u / Math.max(14, name.length) * 1.5));
    const small = size * .85, wide = t => t.length * small * .57 * u;
    let lines = r.kind === 'flat' ? [`Flat at ${F.len(r.plane.eave)}`] : [`Eave ${F.len(r.plane.eave)} · Top ${F.len(r.plane.top)}`];
    if (r.kind !== 'flat' && wide(lines[0]) > box.w * .88) lines = [`Eave ${F.len(r.plane.eave)}`, `Top ${F.len(r.plane.top)}`];
    if (r.group && r.name !== name) lines.push(`Shared: ${r.name}`);
    D.text('TEXT', c[0], c[1] - 3 * u, name, { size, bold: true, halo: true });
    lines.forEach((t, i) => D.text('TEXT', c[0], c[1] + (size + 1 + i * (small + 1.5)) * u, t, { size: small, fill: 'soft', halo: true }));
    const halfW = Math.max(wide(name) * 1.15, ...lines.map(wide)) / 2, halfH = (size + 3 + lines.length * small) * u;
    if (r.kind === 'flat') continue;
    for (const f of r.faces) {
      const q = f.map(p => [p[0], p[2]]), m = r.kind === 'gable' ? q.reduce((a, p) => [a[0] + p[0] / q.length, a[1] + p[1] / q.length], [0, 0]) : c;
      const k = r.kind === 'gable' ? Math.sign(r.plane.P(m) - r.plane.mid) || 1 : 1, d = [r.dir[0] * k, r.dir[1] * k], room = reach(q, m, d);
      const from = Math.min(r.kind === 'gable' ? 14 * u : Math.abs(d[0]) * (halfW + 6 * u) + Math.abs(d[1]) * (d[1] > 0 ? halfH + 4 * u : size * u + 12 * u), room * .62), to = Math.min(from + 48 * u, room * .88); if (to - from < 8 * u) continue;
      const a = [m[0] + d[0] * from, m[1] + d[1] * from], e = [m[0] + d[0] * to, m[1] + d[1] * to], w = 4.5 * u;
      D.line('ROOF', a[0], a[1], e[0], e[1], { w: 1.2, stroke: 'accent' });
      D.poly('ROOF', [e, [e[0] - d[0] * 9 * u - d[1] * w, e[1] - d[1] * 9 * u + d[0] * w], [e[0] - d[0] * 9 * u + d[1] * w, e[1] - d[1] * 9 * u - d[0] * w]], { fill: 'accent', stroke: null });
    }
  }
  if (!M.main && !plain) { const all = M.roofs.flatMap(r => r.pts), xs = all.map(p => p[0]), zs = all.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs); D.dim(x0, z1, x1, z1, 40 * u, F.len(x1 - x0)); D.dim(x0, z0, x0, z1, 40 * u, F.len(z1 - z0)); }
  return { area, gutter: M.gutters.runs.reduce((a, r) => a + r.len, 0), pipes: M.gutters.pipes.length };
}

// Roof drainage: gutters, numbered downpipes with their distances, and what each one has to carry.
export function drainPlan(s, e, opt = {}) {
  const F = makeFmt(opt.unit || 'ft'), A = analyse(e.M.drain, s.drain, F.area);
  const D = roofPlan(s, e, { ...opt, drain: true }), u = D.u;
  D.title = 'Roof drainage';
  const all = A.gutters.flatMap(g => [g.a, g.b]), mid = all.length ? [all.reduce((a, p) => a + p[0], 0) / all.length, all.reduce((a, p) => a + p[2], 0) / all.length] : [0, 0];
  for (const g of A.gutters) {
    const a = [g.a[0], g.a[2]], b = [g.b[0], g.b[2]], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, d = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    // which side of the gutter faces away from its roof
    let n = [g.a[0] - g.pa[0], g.a[2] - g.pa[2]]; if (Math.hypot(...n) < .01) n = [(a[0] + b[0]) / 2 - mid[0], (a[1] + b[1]) / 2 - mid[1]];
    const side = -d[1] * n[0] + d[0] * n[1] >= 0 ? 1 : -1, out = [-d[1] * side, d[0] * side];
    D.line('PLUMB', ...a, ...b, { w: 3, stroke: 'plumb' });
    const stops = [0, ...g.pipes.map(p => p.t), 1];
    // chain of distances between the ends and the pipes
    if (g.pipes.length && g.pipes.length <= 14) for (let i = 0; i + 1 < stops.length; i++) { const k = stops[i], m = stops[i + 1], span = (m - k) * len; if (span / u < 62) continue; D.dim(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, side * 30 * u, F.len(span)); }
    g.pipes.forEach((p, i) => { const q = along(g, p.t, true); D.circle('PLUMB', q[0], q[2], 6 * u, { stroke: 'plumb', fill: 'paper', w: 1.6 }); D.circle('PLUMB', q[0], q[2], 2 * u, { stroke: null, fill: 'plumb' }); D.text('PLUMB', q[0] - out[0] * 17 * u, q[2] - out[1] * 17 * u + 3 * u, `P${i + 1}`, { size: 8, fill: 'plumb', halo: true }); });
    const c = [(a[0] + b[0]) / 2 + out[0] * 52 * u, (a[1] + b[1]) / 2 + out[1] * 52 * u];
    D.text('PLUMB', c[0], c[1] + 4 * u, g.name, { size: 13, bold: true, fill: 'plumb', halo: true });
  }
  const box = D.bounds(0); northArrow(D, box.x + box.w + 24 * u, box.y + 30 * u, bearingUp(e));
  const cols = [['Gutter', 0], ['Length', 58], ['Roof area', 130], ['Pipes', 220], ['Most to one pipe', 268], ['L a minute', 378], ['Pipe', 450]], wide = 530, x = box.x + box.w / 2 - wide / 2 * u;
  let y = box.y + box.h + 30 * u;
  D.text('TITLE', box.x + box.w / 2, y, 'ROOF DRAINAGE PLAN', { size: 16, bold: true }); y += 18 * u;
  D.text('TITLE', box.x + box.w / 2, y, s.drain.rain ? `Design rainfall ${s.drain.rain} mm an hour` : 'Design rainfall not entered', { size: 10, fill: 'soft' }); y += 24 * u;
  const row = (cells, o = {}) => { cells.forEach((t, i) => D.text('TITLE', x + cols[i][1] * u, y, t, { size: 9.5, anchor: 'start', ...o })); y += 15 * u; };
  row(cols.map(c => c[0]), { bold: true }); D.line('TITLE', x, y - 10 * u, x + wide * u, y - 10 * u, { w: .8 });
  for (const g of A.gutters) row([g.name, F.len(g.len), F.area(g.area), String(g.pipes.length), g.pipes.length ? F.area(g.worst) : '-', g.flow ? String(Math.round(g.flow)) : '-', g.size.dia ? `${g.size.dia} mm` : { rain: '-', storm: 'Engineer', big: 'Add pipes', none: 'None' }[g.size.why]]);
  y += 8 * u;
  if (s.drain.dia) { D.text('TITLE', box.x + box.w / 2, y, `Pipe size chosen for the work: ${s.drain.dia} mm`, { size: 10 }); y += 16 * u; }
  D.text('TITLE', box.x + box.w / 2, y, A.checked ? `Pipe sizes checked by ${A.checked}` : 'GUTTER AND PIPE SIZE: NOT CHECKED', { size: 12, bold: true, fill: A.checked ? 'ink' : 'accent' }); y += 15 * u;
  D.text('TITLE', box.x + box.w / 2, y, 'Pipe column read from an online scan of IS 2527:1984, Table 3. Gutter sizes by the engineer.', { size: 9, fill: 'soft' });
  return D;
}

// Structural framing: columns and beams of one floor, or the roof frame.
export function framing(s, e, level, opt = {}) {
  const M = e.M, g = e.g, F = makeFmt(opt.unit || 'ft'), roof = level >= M.nMain;
  const D = new Drawing(roof ? 'Roof framing plan' : `${M.levels[level].name} framing plan`, Math.max(s.W, s.L) + 8, { kind: 'framing' }), u = D.u;
  const zs = g.zs;
  if (roof) {
    const plan = (m, o) => { if (Math.hypot(m.b[0] - m.a[0], m.b[2] - m.a[2]) > .05) D.line('STEEL', m.a[0], m.a[2], m.b[0], m.b[2], o); };
    for (const m of M.members) if (m.kind === 'purlin') plan(m, { w: .5, stroke: 'faint' });
    for (const m of M.members) if (['eave', 'hip', 'transfer', 'canopyB', 'custom'].includes(m.kind)) plan(m, { w: m.kind === 'transfer' ? 3.4 : 1.4, stroke: 'steel' });
    for (const m of M.members) if (['rafter', 'chordB'].includes(m.kind)) plan(m, { w: 2.6, stroke: 'steel' });
    for (const m of M.members) if (m.kind === 'rbrace' || m.kind === 'brace') plan(m, { w: .8, stroke: 'accent', dash: [6, 3] });
  } else {
    for (const b of M.beams.filter(b => b.level === level)) D.line('STEEL', b.a[0], b.a[2], b.b[0], b.b[2], { w: b.kind === 'primary' ? 2.6 : 1, stroke: 'steel' });
    for (const q of M.slabs.filter(q => q.level === level && q.main)) for (const h of q.holes) { D.poly('STAIR', h, { w: 1 }); D.line('STAIR', ...h[0], ...h[2], { w: .5, stroke: 'soft' }); }
    if (level === 0) D.text('TEXT', 0, 0, M.found.on ? 'Footings and tie beams: see sheet S-001' : 'Ground floor: column footings and plinth beams', { size: 11, halo: true });
  }
  const cols = M.columns.filter(c => c.kind !== 'placed' && c.kind !== 'room' && (!roof || c.kind !== 'floor'));
  const marks = columnMarks(M);
  for (const c of cols) { D.rect('COLUMN', c.x - .14, c.z - .16, .28, .32, { fill: 'ink' }); D.text('TEXT', c.x + .2 + 6 * u, c.z - .2, marks.of(c), { size: 8.5, fill: 'accent', halo: true }); if (level === 0 && !roof && !M.found.on) D.rect('SECTION', c.x - .6, c.z - .6, 1.2, 1.2, { stroke: 'soft', dash: [5, 3], w: .7 }); }
  for (let i = 0; i < g.nb; i++) D.dim(-s.W / 2, zs[i], -s.W / 2, zs[i + 1], 30 * u, F.len(zs[i + 1] - zs[i]));
  const xl = [...new Set(cols.map(c => +c.x.toFixed(2)))].sort((a, b) => a - b); for (let i = 0; i < xl.length - 1; i++) D.dim(xl[i], s.L / 2, xl[i + 1], s.L / 2, 30 * u, F.len(xl[i + 1] - xl[i]));
  // member schedule beside the plan
  const used = new Map(); for (const m of roof ? M.members : M.beams.filter(b => b.level === level)) { const key = memberName(m.kind) + '|' + (m.kind === 'haunch' ? 'cut from rafter' : m.sec); used.set(key, true); }
  const b0 = D.bounds(0), sx = b0.x + b0.w + 28 * u; let sy = b0.y + 12 * u;
  const row = (a, b, bold) => { D.text('TEXT', sx, sy, a, { size: 9, anchor: 'start', bold }); D.text('TEXT', sx + 128 * u, sy, b, { size: 9, anchor: 'start', bold }); D.line('GRID', sx, sy + 4 * u, sx + 240 * u, sy + 4 * u, { stroke: 'faint', w: .4 }); sy += 15 * u; };
  row('COLUMN MARK', 'SECTION', true); for (const [mark, c] of marks.list) row(`${mark}  ${memberName(c.kind)}`, c.sec);
  sy += 10 * u; row('MEMBER', 'SECTION', true); for (const key of [...used.keys()].slice(0, 16)) row(...key.split('|'));
  const b = D.bounds(0); D.text('TITLE', b.x + b.w / 2, b.y + b.h + 28 * u, D.title.toUpperCase(), { size: 16, bold: true });
  D.text('TITLE', b.x + b.w / 2, b.y + b.h + 45 * u, 'Preliminary member sizes for planning and costing. Final design by a licensed structural engineer.', { size: 10, fill: 'soft' });
  return D;
}
const spanOf = pts => { const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]); return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)); };
// rows of words beside a plan, under headings
function sideTable(D, groups, widths) {
  const u = D.u, b = D.bounds(0), x = b.x + b.w + 28 * u; let y = b.y + 12 * u; const total = widths.reduce((a, w) => a + w, 0);
  for (const [head, rows] of groups) {
    for (const [i, row] of [head, ...rows].entries()) { let at = x; row.forEach((t, k) => { D.text('TEXT', at, y, String(t), { size: 9, anchor: 'start', bold: !i }); at += widths[k] * u; }); D.line('GRID', x, y + 4 * u, x + total * u, y + 4 * u, { stroke: i ? 'faint' : 'soft', w: i ? .4 : .8 }); y += 15 * u; }
    y += 11 * u;
  }
}
const underTitle = (D, note) => { const u = D.u, b = D.bounds(0); D.text('TITLE', b.x + b.w / 2, b.y + b.h + 28 * u, D.title.toUpperCase(), { size: 16, bold: true }); D.text('TITLE', b.x + b.w / 2, b.y + b.h + 45 * u, note, { size: 10, fill: 'soft' }); };

// Footings, pedestals and tie beams, with their schedule.
export function foundationPlan(s, e, opt = {}) {
  const M = e.M, N = M.found, F = makeFmt(opt.unit || 'ft'), pts = N.footings.map(f => [f.x, f.z]);
  const D = new Drawing('Foundation plan', Math.max(8, spanOf(pts)) + 8, { kind: 'framing' }), u = D.u;
  for (const r of M.rooms) if (r.level === 0 && !r.zone) D.poly('GRID', r.pts, { stroke: 'faint', w: .6, dash: [2, 3] });
  for (const p of M.platforms) { D.poly('SITE', p.pts, { stroke: 'soft', w: .8, dash: [8, 3] }); const c = p.pts.reduce((a, q) => [a[0] + q[0] / p.pts.length, a[1] + q[1] / p.pts.length], [0, 0]); D.text('TEXT', c[0], c[1], `Raised ${F.len(p.h)}`, { size: 9, fill: 'soft', halo: true }); }
  for (const t of N.ties) {
    const { a, b } = t, len = t.len || 1, n = [-(b.z - a.z) / len * N.tieW / 2, (b.x - a.x) / len * N.tieW / 2];
    D.poly('STEEL', [[a.x + n[0], a.z + n[1]], [b.x + n[0], b.z + n[1]], [b.x - n[0], b.z - n[1]], [a.x - n[0], a.z - n[1]]], { fill: 'fill', stroke: 'ink', w: .7 });
  }
  for (const f of N.footings) {
    D.poly('SECTION', boxCorners({ x: f.x, z: f.z, w: f.len + .2, d: f.wid + .2, rot: f.rot }), { stroke: 'soft', dash: [4, 3], w: .6 });
    D.poly('COLUMN', boxCorners({ x: f.x, z: f.z, w: f.len, d: f.wid, rot: f.rot }), { stroke: 'ink', w: 1.2 });
    D.poly('COLUMN', boxCorners({ x: f.x, z: f.z, w: f.ped, d: f.ped, rot: f.rot }), { fill: 'ink' });
    D.text('TEXT', f.x + f.len / 2 + 3 * u, f.z - f.wid / 2 - 2 * u, f.mark, { size: 8.5, fill: 'accent', anchor: 'start', halo: true, bold: true });
  }
  for (const t of N.ties) if (t.len > 80 * u) D.text('DIM', (t.a.x + t.b.x) / 2, (t.a.z + t.b.z) / 2 - 3 * u, F.len(t.len), { size: 7, fill: 'soft', halo: true });
  const xs = N.footings.map(f => f.x), zs = N.footings.map(f => f.z), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), big = Math.max(...N.footings.map(f => Math.max(f.len, f.wid))) / 2;
  if (x1 - x0 > .3) D.dim(x0, z1 + big, x1, z1 + big, 30 * u, F.len(x1 - x0));
  if (z1 - z0 > .3) D.dim(x0 - big, z0, x0 - big, z1, 30 * u, F.len(z1 - z0));
  const q = N.q, level = v => `${v >= 0 ? '+' : '−'} ${F.len(Math.abs(v))}`;
  sideTable(D, [
    [['MARK', 'LENGTH × WIDTH', 'THICK', 'DEPTH', 'NOS'], N.schedule.map(r => [r.mark, `${F.len(r.len, true)} × ${F.len(r.wid, true)}`, F.len(r.thk, true), F.len(r.depth, true), r.n])],
    [['ITEM', 'SIZE OR LEVEL'], [['Pedestal', `${F.len(s.found.ped, true)} square`], ['Concrete bed', F.len(N.pcc, true)], ...(N.ties.length ? [['Tie beam', `${F.len(N.tieW, true)} × ${F.len(N.tieD, true)}`], ['Top of tie beam', `${level(s.found.tieTop)} from ground`]] : []), ...(s.found.raise ? [['Ground raised by', F.len(s.found.raise, true)]] : [])]],
    [['QUANTITY', 'AMOUNT'], [['Excavation', `${q.excav.toFixed(1)} cu m`], ['Concrete bed', `${q.pcc.toFixed(1)} cu m`], ['Reinforced concrete', `${q.rcc.toFixed(1)} cu m`], ['Reinforcement', `${Math.round(q.steel)} kg`], ['Anchor bolt sets', q.anchor]]],
  ], [96, 150, 66, 66, 30]);
  underTitle(D, 'Sizes as entered, for planning and costing. A structural engineer must design the foundations from a soil report.');
  return D;
}

// Columns, beams, rafters and purlins of the separate rooms on one floor.
export function roomFraming(s, e, level, opt = {}) {
  const M = e.M, F = makeFmt(opt.unit || 'ft'), rf = M.rframe, cols = rf.columns.filter(c => c.level === level);
  const D = new Drawing(`${M.levels[level].name} room frame plan`, Math.max(8, spanOf(cols.map(c => [c.x, c.z]))) + 8, { kind: 'framing' }), u = D.u;
  for (const r of M.rooms) if (r.outside && !r.zone && r.level === level) { D.poly('GRID', r.pts, { stroke: 'faint', w: .6, dash: [2, 3] }); D.text('TEXT', r.c[0], r.c[1], r.name, { size: 9.5, fill: 'soft', halo: true }); }
  const line = (m, o) => { if (Math.hypot(m.b[0] - m.a[0], m.b[2] - m.a[2]) > .05) D.line('STEEL', m.a[0], m.a[2], m.b[0], m.b[2], o); };
  for (const m of rf.members) if (m.level === level && m.kind === 'pur') line(m, { w: .4, stroke: 'faint' });
  for (const m of rf.members) if (m.level === level && m.kind !== 'pur') line(m, { w: 1.1, stroke: 'steel', dash: m.kind === 'link' ? [6, 3] : null });
  const done = new Set();
  for (const b of rf.beams) if (b.level === level) { line(b, { w: 2.4, stroke: 'steel' }); if (done.has(b.key)) continue; done.add(b.key);
    const all = rf.beams.filter(q => q.key === b.key), len = all.reduce((a, q) => a + Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1], q.b[2] - q.a[2]), 0), z = all[all.length - 1];
    if (len > 40 * u) D.text('DIM', (b.a[0] + z.b[0]) / 2, (b.a[2] + z.b[2]) / 2 - 3 * u, F.len(len), { size: 7, fill: 'soft', halo: true }); }
  const marks = [...new Set(cols.map(c => c.sec))];
  cols.forEach(c => { const w = Math.max(c.w, 4 * u); D.poly('COLUMN', boxCorners({ x: c.x, z: c.z, w, d: Math.max(c.d, 4 * u), rot: c.rot || 0 }), { fill: 'ink' }); D.text('TEXT', c.x + w / 2 + 3 * u, c.z - 3 * u, `RC${marks.indexOf(c.sec) + 1}`, { size: 8, fill: 'accent', anchor: 'start', halo: true }); });
  const T = roomFrameTotals(rf);
  sideTable(D, [
    [['COLUMN MARK', 'SECTION', 'NOS'], marks.map((m, i) => [`RC${i + 1}`, m, cols.filter(c => c.sec === m).length])],
    [['MEMBER, ALL FLOORS', 'SECTION', 'METRES'], T.rows.map(r => [r.group, r.sec, r.len.toFixed(1)])],
  ], [118, 108, 46]);
  underTitle(D, 'Where rooms meet they share one column and one beam. Preliminary sizes; final design by a licensed structural engineer.');
  return D;
}

// Column marks: one letter group per use, numbered by section.
export function columnMarks(M) {
  const prefix = { main: 'C', extra: 'C', floor: 'FC', post: 'WP', canopy: 'CP', room: 'RC' }, map = new Map(), count = {};
  for (const c of M.columns) { if (!prefix[c.kind]) continue; const key = c.kind + '|' + c.sec; if (!map.has(key)) { count[prefix[c.kind]] = (count[prefix[c.kind]] || 0) + 1; map.set(key, [prefix[c.kind] + count[prefix[c.kind]], c]); } }
  return { of: c => map.get(c.kind + '|' + c.sec)?.[0] || '', list: [...map.values()] };
}

export function services(s, e, kind, level, opt = {}) {
  const M = e.M, F = makeFmt(opt.unit || 'ft'), T = tally(s, e, level, kind), wet = kind === 'plumb' || kind === 'drain';
  const under = { ...opt, marks: false, tint: false, grid: false, furniture: wet };
  const base = floorPlan(s, e, level, under), apart = [...farRooms(s, M).values()].some(r => r.level === level) ? floorPlan(s, e, level, { ...under, only: 'blocks' }) : null;
  const rooms = M.rooms.filter(r => r.level === level), all = [...rooms.flatMap(r => r.pts), ...T.list.map(p => [p.x, p.z]), ...(M.main ? [[-s.W / 2, -s.L / 2], [s.W / 2, s.L / 2 + (level ? 0 : s.canopy)]] : [])];
  if (!all.length) all.push([-5, -5], [5, 5]);
  const x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0])), z0 = Math.min(...all.map(p => p[1])), z1 = Math.max(...all.map(p => p[1]));
  const D = new Drawing(`${M.levels[level].name} ${MEP[kind][2]} layout`, Math.max(x1 - x0, z1 - z0) + 5, { kind: 'services' }); D.u = base.u; const u = D.u;
  D._grow(x0 - .8, z0 - .8); D._grow(x1 + .8, z1 + .8);
  // the plan underneath, pale
  for (const src of [base, ...(apart ? [apart] : [])]) for (const p of src.prims) {
    if (p.layer === 'TITLE' || p.layer === 'DIM' || p.layer === 'GRID') continue;
    const q = { ...p, alpha: p.k === 'text' ? undefined : .42 }; if (p.k === 'text') q.fill = 'faint';
    if (p.layer === 'FURN') { if (q.stroke) q.stroke = 'faint'; if (q.fill && q.fill !== 'paper') q.fill = null; }
    if (p.pts) for (const [x, z] of p.pts) D._grow(x, z);
    D.prims.push(q);
  }
  for (const r of T.runs) { const [, colour, w, dash] = RUNS[r.type];
    D.poly(kind === 'elec' ? 'ELEC' : kind === 'hvac' ? 'HVAC' : 'PLUMB', r.pts, { closed: false, stroke: colour, w, dash, alpha: r.type === 'duct' ? .5 : undefined });
    if (r.tag && r.type !== 'switch') { const a = r.pts[r.pts.length - 2], b = r.pts[r.pts.length - 1]; D.text('ELEC', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 2 * u, r.tag, { size: 7.5, bold: true, fill: colour, halo: true }); } }
  for (const p of T.list) mark(D, kind, p.t, p.x, p.z);
  if (opt.bare) return D;   // on screen the counts are listed under the plan instead
  // schedule under the drawing: symbols with counts, then the runs
  const b = D.bounds(0), top = b.y + b.h + 26 * u, cols = Math.max(1, Math.min(3, Math.floor(b.w / (230 * u)))), rows = [...Object.entries(POINTS[kind]).filter(([t]) => T.count[t]).map(([t, name]) => ({ t, text: `${name}: ${T.count[t]}` })), ...Object.entries(T.len).map(([type, m]) => ({ type, text: `${RUNS[type][0]}: about ${F.len(m)} in plan` }))];
  const per = Math.ceil(rows.length / cols) || 1;
  rows.forEach((r, i) => { const x = b.x + Math.floor(i / per) * (b.w / cols), y = top + (i % per) * 19 * u;
    if (r.t) mark(D, kind, r.t, x + 18 * u, y - 3.5 * u); else { const [, colour, w, dash] = RUNS[r.type]; D.line('TITLE', x + 4 * u, y - 3.5 * u, x + 32 * u, y - 3.5 * u, { stroke: colour, w: Math.min(3, w), dash }); }
    D.text('TITLE', x + 42 * u, y, r.text, { size: 10, anchor: 'start' }); });
  let y = top + per * 19 * u + 10 * u;
  if (!T.list.length) { D.text('TITLE', b.x + b.w / 2, y, 'Nothing is placed on this floor for this layout.', { size: 10.5 }); y += 18 * u; }
  D.text('TITLE', b.x + b.w / 2, y + 6 * u, D.title.toUpperCase(), { size: 15, bold: true });
  D.text('TITLE', b.x + b.w / 2, y + 22 * u, note(s, kind), { size: 8.5, fill: 'soft' });
  D.text('TITLE', b.x + b.w / 2, y + 35 * u, `Layout only, NOT CHECKED. ${T.own ? 'Positions edited by hand. ' : 'Positions placed automatically. '}A qualified engineer must design and approve it before work.`, { size: 8.5, fill: 'accent' });
  return D;
}

// Counts and run lengths of every layout, floor by floor.
export function serviceSchedule(s, e, opt = {}) {
  const M = e.M, F = makeFmt(opt.unit || 'ft'), levels = M.levels.map((l, i) => i), all = Object.keys(MEP).map(kind => ({ kind, floors: levels.map(L => tally(s, e, L, kind)) }));
  const names = M.levels.map(l => l.name), first = 250, cell = 74, wide = first + cell * (names.length + 1), D = new Drawing('Services schedule', wide / 60, { kind: 'schedule' }), u = D.u;
  let y = 0; const row = (cells, o = {}) => { D.text('TITLE', 4 * u, y, cells[0], { size: o.size || 10, anchor: 'start', bold: o.bold }); cells.slice(1).forEach((c, i) => D.text('TITLE', (first + cell * i + cell - 6) * u, y, c, { size: o.size || 10, anchor: 'end', bold: o.bold })); D.line('TITLE', 0, y + 5 * u, wide * u, y + 5 * u, { stroke: 'faint', w: .5 }); y += (o.gap || 17) * u; };
  row(['SERVICES SCHEDULE'], { size: 15, bold: true, gap: 24 });
  for (const { kind, floors } of all) {
    const types = Object.keys(POINTS[kind]).filter(t => floors.some(f => f.count[t])), runs = Object.keys(RUNS).filter(t => floors.some(f => f.len[t]));
    if (!types.length) continue;
    row([MEP[kind][0].toUpperCase(), ...names.map(n => n.replace(' floor', '')), 'Total'], { bold: true });
    for (const t of types) row([POINTS[kind][t], ...floors.map(f => String(f.count[t] || '-')), String(floors.reduce((a, f) => a + (f.count[t] || 0), 0))]);
    for (const t of runs) row([`${RUNS[t][0]}, plan length`, ...floors.map(f => f.len[t] ? F.len(f.len[t]).replace(/ \[.*/, '') : '-'), F.len(floors.reduce((a, f) => a + (f.len[t] || 0), 0)).replace(/ \[.*/, '')], { size: 9 });
    if (kind === 'elec') row(['Circuits (lighting and power)', ...floors.map(f => String(f.circuits.length || '-')), String(floors.reduce((a, f) => a + f.circuits.length, 0))]);
    y += 8 * u;
  }
  row(['Counts come from these layouts, not from the cost sheet, which uses planning allowances. Vertical runs are not measured. NOT CHECKED.'], { size: 8.5 });
  return D;
}

// ---------- site plan (plot's front side at the bottom) ----------
export function sitePlan(s, e, opt = {}) {
  const F = makeFmt(opt.unit || 'ft'), site = e.site, fr = site.frame;
  const P = site.poly.map(([x, z]) => fr.plot(x, z)), th = Math.atan2(P[1].y - P[0].y, P[1].x - P[0].x), c = Math.cos(th), n = Math.sin(th);
  const at = p => [p.x * c + p.y * n, -(-p.x * n + p.y * c)], mp = (x, z) => at(fr.plot(x, z)), pts = P.map(at);
  const ext = Math.max(Math.max(...pts.map(p => p[0])) - Math.min(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1])) - Math.min(...pts.map(p => p[1]))) + 10;
  // what lies round the plot makes the sheet wider
  const S = s.surround, plot = P.map(p => [p.x, p.y]), A = site.real ? axes(plot) : null, near = A ? S.list.map(f => ({ f, q: shape(A, f) })) : [], onPlan = p => at({ x: p[0], y: p[1] });
  const all = [...pts, ...near.flatMap(k => k.q.pts.map(onPlan))], wide = near.length ? Math.max(ext, Math.max(...all.map(p => p[0])) - Math.min(...all.map(p => p[0])) + 6, Math.max(...all.map(p => p[1])) - Math.min(...all.map(p => p[1])) + 6) : ext;
  const D = new Drawing('Site plan', wide, { kind: 'site' }), u = D.u, main = e.M.main, ownRoad = near.some(k => k.f.side === 'front' && isRoad(k.f.kind));
  const signed = v => `${v > 0 ? '+' : v < 0 ? '-' : '±'}${F.len(Math.abs(v))}`;
  for (const { f, q } of near) if (f.kind !== 'ramp') {
    const outline = q.pts.map(onPlan), a = onPlan(q.a), b = onPlan(q.b), d = dist(a, b) || 1, t = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], nn = [-t[1], t[0]];
    D.poly('SITE', outline, { fill: isRoad(f.kind) ? 'road' : f.kind === 'rail' || f.kind === 'open' ? 'ground' : f.kind === 'water' || f.kind === 'canal' ? 'water' : f.kind === 'trees' ? 'green' : f.kind === 'industry' ? 'brick' : 'fill', stroke: 'soft', w: .9 });
    if (isRoad(f.kind)) D.line('SITE', ...a, ...b, { stroke: 'paper', w: 1.6, dash: [12, 8] });
    if (f.kind === 'bridge') for (const k of [-1, 1]) D.line('SITE', ...add(a, nn, k * (f.width / 2 - .3)), ...add(b, nn, k * (f.width / 2 - .3)), { stroke: 'ink', w: 1.2 });
    if (f.kind === 'rail') { for (let v = .5; v < d; v += 1.5) D.line('SITE', ...add(add(a, t, v), nn, -1.35), ...add(add(a, t, v), nn, 1.35), { stroke: 'faint', w: 1 }); for (const k of [-.84, .84]) D.line('SITE', ...add(a, nn, k), ...add(b, nn, k), { stroke: 'ink', w: 1 }); }
    if (f.kind === 'trees') for (let v = 2; v < d - 1; v += 4) D.circle('LANDSCAPE', ...add(a, t, v), Math.min(1.4, f.width * .4), { stroke: 'greenline', w: .8 });
    if (f.buffer) D.poly('SETBACK', shape(A, f, f.buffer).pts.map(onPlan), { stroke: 'accent', w: .7, dash: [5, 4] });
  }
  for (const { f, q } of near) if (f.kind !== 'ramp') {
    const m = onPlan(q.c), a = onPlan(q.a), b = onPlan(q.b); let rot = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (Math.abs(rot) > 90.01) rot -= 180 * Math.sign(rot);
    const lines = [`${f.name.toUpperCase()}${f.level ? `  ${signed(f.level)}` : ''}`, ...(f.buffer ? [`keep buildings ${F.len(f.buffer)} clear`] : [])];
    const r = rot * Math.PI / 180; lines.forEach((l, i) => D.text('TEXT', m[0] - Math.sin(r) * i * 12 * u, m[1] + Math.cos(r) * i * 12 * u, l, { size: i ? 8.5 : 10, bold: !i, rot, halo: true, fill: i ? 'accent' : 'ink' }));
  }
  const GF = { natural: 'ground', lawn: 'green', paver: 'paving', brick: 'brick', gravel: 'ground', asphalt: 'road' };
  D.poly('SITE', pts, { stroke: null, fill: GF[s.ground] || 'ground' });
  // road along the front, unless the surroundings give one
  const a = pts[0], b = pts[1], fl = dist(a, b), t = [(b[0] - a[0]) / fl, (b[1] - a[1]) / fl], out = [-t[1], t[0]], rw = Math.max(3.5, ext * .09);
  const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], away = out[1] < 0 ? [-out[0], -out[1]] : out;
  if (!ownRoad) {
  D.poly('SITE', [add(add(a, t, -2), away, .6), add(add(b, t, 2), away, .6), add(add(b, t, 2), away, rw), add(add(a, t, -2), away, rw)], { fill: 'road', stroke: 'soft', w: .6 });
  D.line('SITE', ...add(add(a, t, -2), away, rw / 2 + .3), ...add(add(b, t, 2), away, rw / 2 + .3), { stroke: 'paper', w: 1.6, dash: [12, 8] });
  let ra = Math.atan2(t[1], t[0]) * 180 / Math.PI; if (Math.abs(ra) > 90) ra -= 180 * Math.sign(ra);
  const rp = add(mid, away, rw - 8 * u); D.text('SITE', rp[0], rp[1], 'ROAD', { size: 11, bold: true, rot: ra });
  }
  for (const ar of site.areas) { const q = ar.plot.map(at), m = labelPoint(q.map(p => ({ x: p[0], y: p[1] }))); D.poly('LANDSCAPE', q, { fill: AREAS[ar.a.kind][2], stroke: 'soft', w: .7, dash: ar.a.kind === 'reserve' ? [6, 4] : null }); D.text('TEXT', m.x, m.y, AREAS[ar.a.kind][0], { size: 10, halo: true }); D.text('TEXT', m.x, m.y + 13 * u, F.area(ar.size), { size: 9, fill: 'soft', halo: true }); }
  if (site.terrain) { const T = contours(site.terrain.surf, P); for (const l of T.lines) { for (const [p, q] of l.segs) D.line('GROUND', ...at(p), ...at(q), { stroke: 'elec', w: .6, alpha: .8 }); const m = at(l.segs[Math.floor(l.segs.length / 2)][0]); D.text('GROUND', m[0], m[1], l.z.toFixed(2), { size: 8, fill: 'elec', halo: true }); } }
  if (site.path) { const p = mp(...site.path[0]), q = mp(...site.path[1]), d = dist(p, q) || 1, nn = [-(q[1] - p[1]) / d * site.pathW / 2, (q[0] - p[0]) / d * site.pathW / 2]; D.poly('SITE', [add(p, nn), add(q, nn), add(q, nn, -1), add(p, nn, -1)], { fill: 'paving', stroke: 'faint', w: .5 }); }
  for (const p of e.M.paths.filter(p => p.level === 0)) D.poly('SITE', p.pts.map(q => mp(...q)), { closed: false, stroke: 'soft', w: Math.max(1, p.w / u * .5), alpha: .5 });
  // plot line, side lengths and setbacks
  D.poly('PLOT', pts, { stroke: 'plot', w: 2.2, dash: s.boundary === 'none' ? [14, 4, 3, 4] : null });
  const turn = Math.sign(pts.reduce((q, v, i) => { const w = pts[(i + 1) % pts.length]; return q + v[0] * w[1] - w[0] * v[1]; }, 0)) || 1;
  if (site.real) pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], len = dist(p, q); if (len / u < 40) return; const o = i === 0 && !ownRoad ? rw + 12 * u : 14 * u; D.dim(p[0], p[1], q[0], q[1], -turn * o, F.len(len)); });
  if (s.gate) { const g = site.gate, p = mp(g.x - g.dx * g.w / 2, g.z - g.dz * g.w / 2), q = mp(g.x + g.dx * g.w / 2, g.z + g.dz * g.w / 2); D.line('SITE', ...p, ...q, { stroke: 'paper', w: 5 }); for (const k of [p, q]) D.rect('SITE', k[0] - 3 * u, k[1] - 3 * u, 6 * u, 6 * u, { fill: 'ink' }); const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; D.text('TEXT', m[0], m[1] - 8 * u, 'ENTRY / EXIT', { size: 9, bold: true, halo: true }); }
  const NAME = { tank: 'Water tank', sump: 'Sump', septic: 'Septic', dg: 'Generator', cabin: 'Security', rwh: 'RWH' };
  const SZ = { car: [2.2, 4.6], truck: [2.8, 7.5], bike: [.8, 1.9], bench: [1.8, .6], tableset: [2, 2], fountain: [3, 3], pond: [3.4, 2.4], pergola: [3.6, 3], cabin: [2.2, 2.2], pylon: [1.8, .5], tank: [2, 2], sump: [1.6, 1.6], septic: [2.4, 1.4], dg: [2.4, 1.4], flag: [.5, .5], rwh: [1, 1] };
  const tilt = (fr.ang - th);
  for (const it of site.items) {
    const q = mp(it.x, it.z);
    if (it.t === 'tree') { D.circle('LANDSCAPE', ...q, 1.2, { fill: 'green', stroke: 'greenline', w: .8, alpha: .9 }); D.circle('LANDSCAPE', ...q, .18, { fill: 'greenline', stroke: null }); continue; }
    if (it.t === 'shrub') { D.circle('LANDSCAPE', ...q, .42, { fill: 'green', stroke: 'greenline', w: .6 }); continue; }
    if (it.t === 'olight') { D.circle('SITE', ...q, 3.4 * u, { fill: 'elec', stroke: null }); continue; }
    const [w0, d0] = SZ[it.t] || [1, 1], [w, d] = it.spin ? [d0, w0] : [w0, d0], cc = Math.cos(-tilt), ss = Math.sin(-tilt), rot = (x, y) => [q[0] + x * cc - y * ss, q[1] + x * ss + y * cc];
    D.poly('SITE', [rot(-w / 2, -d / 2), rot(w / 2, -d / 2), rot(w / 2, d / 2), rot(-w / 2, d / 2)], { fill: it.t === 'pond' || it.t === 'fountain' || it.t === 'sump' ? 'water' : 'paper', stroke: 'soft', w: .8 });
    if (it.t === 'car' || it.t === 'truck') D.poly('SITE', [rot(-w * .36, -d * .22), rot(w * .36, -d * .22), rot(w * .36, d * .2), rot(-w * .36, d * .2)], { stroke: 'faint', w: .6 });
    if (NAME[it.t]) D.text('TEXT', q[0], q[1] + d / 2 + 10 * u, NAME[it.t], { size: 8.5, halo: true });
  }
  for (const r of site.blocks.filter(r => !r.inside).sort((a, b) => (a.b.level || 0) - (b.b.level || 0))) { const q = r.plot.map(at), m = labelPoint(q.map(p => ({ x: p[0], y: p[1] }))); D.poly('WALL', q, { fill: 'brick', stroke: r.outside || r.clash.length ? 'accent' : 'ink', w: 1.4 }); D.text('ROOM', m.x, m.y - 1 * u, r.b.name, { size: 10, bold: true, halo: true }); D.text('ROOM', m.x, m.y + 12 * u, F.area(r.info.area), { size: 9, fill: 'soft', halo: true }); }
  if (main) {
    const corners = [[-s.W / 2, -s.L / 2], [s.W / 2, -s.L / 2], [s.W / 2, s.L / 2], [-s.W / 2, s.L / 2]].map(([x, z]) => mp(x, z)), m = mp(0, 0);
    D.poly('SETBACK', corners.map(p => add(p, [1, 1], .6)), { fill: 'soft', stroke: null, alpha: .25 });
    D.poly('WALL', corners, { fill: 'paper', w: 2.4 });
    for (const [p, q] of [...e.g.hips, ...e.g.ridges]) D.line('ROOF', ...mp(p[0], p[2]), ...mp(q[0], q[2]), { w: .8, stroke: 'soft' });
    for (let i = 1; i < 14; i++) { const k = i / 14, p = [corners[0][0] + (corners[1][0] - corners[0][0]) * k, corners[0][1] + (corners[1][1] - corners[0][1]) * k], q = [corners[3][0] + (corners[2][0] - corners[3][0]) * k, corners[3][1] + (corners[2][1] - corners[3][1]) * k]; D.line('HATCH', ...p, ...q, { stroke: 'faint', w: .4 }); }
    if (s.canopy > 0) D.poly('ROOF', [[-s.W / 2, s.L / 2], [s.W / 2, s.L / 2], [s.W / 2, s.L / 2 + s.canopy], [-s.W / 2, s.L / 2 + s.canopy]].map(([x, z]) => mp(x, z)), { stroke: 'ink', dash: [6, 3], w: .8 });
    D.text('ROOM', m[0], m[1] - 2 * u, (s.project || 'Main building').toUpperCase(), { size: 11, bold: true, halo: true }); D.text('ROOM', m[0], m[1] + 13 * u, `${floorsText(s)} · ${F.len(s.W)} × ${F.len(s.L)}`, { size: 9.5, halo: true });
  }
  if (A && S.drop > 0) for (const k of edgeSides(plot)) if (S.edges[k.side] === 'wall') D.line('WALL', ...onPlan(k.a), ...onPlan(k.b), { stroke: 'ink', w: 5 });
  for (const { f, q } of near) if (f.kind === 'ramp') {
    const a = onPlan(q.a), b = onPlan(q.b), d = dist(a, b) || 1, t = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], nn = [-t[1], t[0]], m = onPlan(q.c);
    D.poly('SITE', q.pts.map(onPlan), { fill: 'paving', stroke: 'ink', w: 1 });
    D.line('SITE', ...add(a, t, .5), ...add(b, t, -.5), { w: .9 }); for (const k of [-1, 1]) D.line('SITE', ...add(b, t, -.5), ...add(add(b, t, -.5 - 9 * u), nn, k * 4 * u), { w: .9 });
    D.text('TEXT', m[0], m[1] - 6 * u, `RAMP DOWN ${gradient(S.drop, f.length)}`, { size: 8.5, bold: true, halo: true });
  }
  const bb = D.bounds(0); northArrow(D, bb.x + bb.w + 26 * u, bb.y + 34 * u, ((s.north + Math.atan2(-n, c) * 180 / Math.PI) % 360 + 360) % 360);
  scaleBar(D, bb.x, bb.y + bb.h + 28 * u, opt.unit || 'ft', wide);
  D.text('TITLE', bb.x + bb.w / 2, bb.y + bb.h + 60 * u, 'SITE PLAN', { size: 16, bold: true });
  const size = site.real ? site.area : 0;
  D.text('TITLE', bb.x + bb.w / 2, bb.y + bb.h + 77 * u, site.real ? `Plot ${F.area(size)} · ${(size / 40.4686).toFixed(2)} cents · front faces ${DIRNAME[dirOf(plotFacing(s))].toLowerCase()}${s.northSet ? '' : ' (unconfirmed)'}` : 'Illustrative yard: no plot size entered', { size: 10, fill: 'soft' });
  if (A && S.drop > 0) D.text('TITLE', bb.x + bb.w / 2, bb.y + bb.h + 92 * u, `Plot ground is ${F.len(S.drop)} below the ground outside · heavy lines are retaining walls · see sheet A-002`, { size: 10, fill: 'soft' });
  return D;
}

// A cut you placed yourself: across the building, or along it from front to back.
export function cutSection(s, e, i, opt = {}) {
  const c = s.cuts[i], at = cutAt(s, e.M, c), name = cutName(i), F = makeFmt(opt.unit || 'ft');
  if (c.axis === 'across') return section(s, e, { ...opt, at, name, note: `Cut ${F.len(Math.max(0, s.L / 2 - at))} behind the front, looking toward the back` });
  const t = turnedModel(s, e);
  return section(t.s, t.e, { ...opt, at, name, note: `Cut ${F.len(Math.max(0, at + s.W / 2))} from the left, looking toward the left; the front is on your left` });
}
// The same building turned a quarter, so that a cut from front to back can be drawn like any other.
export function turnedModel(s, e) {
  const M = e.M, g = e.g, R = ([x, z]) => [-z, x], pts = l => l.map(R), spot = o => { const [x, z] = R([o.x, o.z]); return { ...o, x, z }; };
  const height = (x, z) => { let y = null; for (const f of g.faces) {
    if (!inPoly(f.map(p => [p[0], p[2]]), x, z)) continue;
    const [a, b, c] = [f[0], f[1], f[f.length - 1]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (Math.abs(n[1]) > 1e-6) y = Math.max(y ?? -1e9, a[1] - (n[0] * (x - a[0]) + n[2] * (z - a[2])) / n[1]);
  } return y; };
  const profile = cut => Array.from({ length: 161 }, (_, i) => { const h = -s.L / 2 + .002 + (s.L - .004) * i / 160; return [h, height(cut, -h)]; }).filter(p => p[1] !== null);
  const swapped = o => ({ ...spot(o), w: o.d, d: o.w });
  return { s: { ...s, W: s.L, L: s.W }, e: { ...e, g: { ...g, section: profile, zs: [] }, M: { ...M, members: [],
    walls: M.walls.map(w => ({ ...w, a: R(w.a), b: R(w.b), ux: -w.uz, uz: w.ux, inward: w.inward && R(w.inward) })), columns: M.columns.map(swapped), furniture: M.furniture.map(swapped),
    stairs: M.stairs.map(q => ({ ...q, corners: pts(q.corners) })), lifts: M.lifts.map(q => ({ ...q, corners: pts(q.corners) })), rails: M.rails.map(r => ({ ...r, pts: pts(r.pts) })),
    slabs: M.slabs.map(q => ({ ...q, pts: pts(q.pts), holes: q.holes.map(pts) })), rooms: M.rooms.map(r => ({ ...r, pts: pts(r.pts) })), roofs: M.roofs.map(r => ({ ...r, pts: pts(r.pts) })), voids: [] } } };
}

// Two cuts through the plot, front to back and side to side, with the levels around it.
export function siteSection(s, e, opt = {}) {
  const F = makeFmt(opt.unit || 'ft'), S = s.surround, site = e.site, plot = site.poly.map(([x, z]) => { const p = site.frame.plot(x, z); return [p.x, p.y]; }), A = axes(plot), drop = site.terrain ? 0 : S.drop;
  const signed = v => `${v > .001 ? '+' : v < -.001 ? '-' : '±'}${F.len(Math.abs(v))}`;
  const buildings = [...(e.M.main ? [{ name: 'Main building', h: e.g.top + s.plinth, pts: [[-s.W / 2, -s.L / 2], [s.W / 2, -s.L / 2], [s.W / 2, s.L / 2], [-s.W / 2, s.L / 2]].map(([x, z]) => { const p = site.frame.plot(x, z); return [p.x, p.y]; }) }] : []),
    ...site.blocks.filter(k => !k.inside).map(k => ({ name: k.b.name, h: k.info.top, pts: k.plot.map(p => [p.x, p.y]) }))];
  const main = buildings[0], mc = main ? A.to([main.pts.reduce((a, p) => a + p[0], 0) / main.pts.length, main.pts.reduce((a, p) => a + p[1], 0) / main.pts.length]) : null;
  const cuts = [['A', 'FRONT TO BACK', 1, mc ? mc[0] : (A.u0 + A.u1) / 2, 'Front', 'Back'], ['B', 'LEFT TO RIGHT', 0, mc ? mc[1] : (A.v0 + A.v1) / 2, 'Left', 'Right']].map(([key, name, along, where, first, last]) => {
    // along the cut: 1 = into the plot, 0 = along the front; where = position across it
    const turn = p => { const q = A.to(p); return along ? [q[1], q[0]] : [q[0], q[1]]; }, hit = pts => spans(pts.map(turn), where);
    const things = [...S.list.flatMap(f => hit(shape(A, f).pts).map(([a, b]) => ({ f, a, b }))), ...buildings.flatMap(k => hit(k.pts).map(([a, b]) => ({ k, a, b })))];
    const own = hit(plot)[0] || (along ? [A.v0, A.v1] : [A.u0, A.u1]);
    return { key, name, first, last, own, things, lo: Math.min(own[0], ...things.map(t => t.a)) - 4, hi: Math.max(own[1], ...things.map(t => t.b)) + 4 };
  });
  const wide = Math.max(...cuts.map(c => c.hi - c.lo)), D = new Drawing('Site section', wide + 6, { kind: 'section' }), u = D.u;
  const ys = cuts.flatMap(c => c.things.flatMap(t => t.k ? [t.k.h] : [drop + t.f.level + (['industry', 'building', 'trees'].includes(t.f.kind) ? t.f.tall : 1.5), drop + t.f.level - 1]));
  const top = Math.max(drop + 2, ...ys), low = Math.min(0, ...ys) - 1.5;
  let base = 0;
  for (const c of cuts) {
    base += top + 34 * u; const X = v => v - c.lo, Y = h => base - h, [o0, o1] = c.own;
    // earth: outside at the outer level, the plot at zero
    const run = drop > 0 ? [[X(c.lo), Y(drop)], [X(o0), Y(drop)], [X(o0), Y(0)], [X(o1), Y(0)], [X(o1), Y(drop)], [X(c.hi), Y(drop)]] : [[X(c.lo), Y(0)], [X(c.hi), Y(0)]];
    D.poly('GROUND', [...run, [X(c.hi), Y(low)], [X(c.lo), Y(low)]], { fill: 'ground', stroke: null });
    for (const t of c.things) if (t.f) {
      const f = t.f, y = drop + f.level, x0 = X(t.a), x1 = X(t.b), w = x1 - x0, box = (a, b, fill, o = {}) => D.rect('SITE', x0, Y(b), w, b - a, { fill, w: .8, ...o });
      if (f.kind === 'ramp') { if (drop > 0) { const high = Math.abs(t.a - o0) < Math.abs(t.b - o1); D.poly('SITE', [[x0, Y(0)], [x1, Y(0)], high ? [x1, Y(0)] : [x1, Y(drop)], high ? [x0, Y(drop)] : [x0, Y(0)]], { fill: 'paving', w: .9 }); } continue; }
      if (f.kind === 'water' || f.kind === 'canal') { D.rect('SITE', x0, Y(Math.max(drop, y)), w, Math.max(drop, y) - (y - 1), { fill: 'paper', stroke: null }); box(y - 1, y, 'water'); }
      else if (f.kind === 'bridge') { box(y - .7, y, 'road'); for (let v = x0 + w / 2; v < x0 + w / 2 + .1; v++) D.rect('SITE', v - .6, Y(y - .7), 1.2, Math.max(0, y - .7 - drop), { fill: 'fill', w: .8 }); }
      else if (f.level > .15) D.poly('SITE', [[x0 - Math.min(1, f.level * .3), Y(drop)], [x0, Y(y)], [x1, Y(y)], [x1 + Math.min(1, f.level * .3), Y(drop)]], { fill: 'ground', w: .8 });
      if (isRoad(f.kind) && f.kind !== 'bridge') box(y - .15, y + .05, 'road');
      if (f.kind === 'rail') { box(y - .1, y + .1, 'fill'); for (const k of [-.84, .84]) D.rect('SITE', x0 + w / 2 + k - .06, Y(y + .35), .12, .25, { fill: 'ink' }); }
      if (f.kind === 'industry' || f.kind === 'building') { box(y, y + f.tall * (f.kind === 'industry' ? .75 : 1), f.kind === 'industry' ? 'brick' : 'fill'); if (f.kind === 'industry') D.poly('SITE', [[x0, Y(y + f.tall * .75)], [x0 + w / 2, Y(y + f.tall)], [x1, Y(y + f.tall * .75)]], { fill: 'sheet', w: .8 }); }
      if (f.kind === 'trees') for (let v = x0 + 1.5; v < x1 - 1; v += 3.5) { D.line('LANDSCAPE', v, Y(y), v, Y(y + f.tall * .5), { stroke: 'greenline', w: 1.2 }); D.circle('LANDSCAPE', v, Y(y + f.tall * .65), Math.min(1.6, f.tall * .3), { fill: 'green', stroke: 'greenline', w: .8 }); }
    }
    D.poly('GROUND', run, { closed: false, w: 2.2 });
    if (drop > 0) for (const [x, side, out] of [[X(o0), c.first.toLowerCase(), -1], [X(o1), c.last.toLowerCase(), 1]]) if (S.edges[side] === 'wall') D.rect('WALL', x - (out < 0 ? .4 : 0), Y(drop + .3), .4, drop + .8, { fill: 'wall' });
    for (const x of [X(o0), X(o1)]) D.line('PLOT', x, Y(drop + 1), x, Y(low), { stroke: 'plot', w: .9, dash: [10, 3, 2, 3] });
    for (const t of c.things) if (t.k) { const x0 = X(t.a), w = t.b - t.a; D.rect('WALL', x0, Y(t.k.h), w, t.k.h, { fill: 'paper', w: 2 }); D.text('ROOM', x0 + w / 2, Y(t.k.h / 2), t.k.name, { size: 10, bold: true, halo: true }); D.text('TEXT', x0 + w / 2, Y(t.k.h) - 6 * u, signed(t.k.h), { size: 9, halo: true }); }
    let row = 0;
    for (const t of [...c.things].filter(t => t.f && t.f.kind !== 'ramp').sort((a, b) => a.a - b.a)) {
      const f = t.f, m = (X(t.a) + X(t.b)) / 2, y = drop + f.level + (['industry', 'building', 'trees'].includes(f.kind) ? f.tall : f.kind === 'rail' ? .4 : 0);
      D.text('TEXT', m, Y(Math.max(y, drop)) - (8 + (row++ % 2) * 24) * u - 11 * u, f.name, { size: 9.5, bold: true, halo: true }); D.text('TEXT', m, Y(Math.max(y, drop)) - (8 + ((row - 1) % 2) * 24) * u, `level ${signed(drop + f.level)}`, { size: 8.5, fill: 'soft', halo: true });
    }
    // clear distances to the nearest building on this cut, then the plot width
    const mine = c.things.filter(t => t.k); let step = 0;
    for (const t of c.things.filter(t => t.f && t.f.kind !== 'ramp')) { const near = mine.map(b => b.a >= t.b ? [t.b, b.a] : t.a >= b.b ? [b.b, t.a] : null).filter(Boolean).sort((p, q) => p[1] - p[0] - q[1] + q[0])[0]; if (near && step < 3) D.dim(X(near[0]), Y(low), X(near[1]), Y(low), (16 + 18 * step++) * u, F.len(near[1] - near[0])); }
    D.dim(X(o0), Y(low), X(o1), Y(low), (16 + 18 * step) * u, `Plot ${F.len(o1 - o0)}`);
    D.text('LEVEL', X(o0) + 4 * u, Y(0) + 13 * u, `PLOT GROUND ±0`, { size: 9, anchor: 'start', halo: true });
    if (drop > 0) D.text('LEVEL', X(c.lo), Y(drop) + 13 * u, `OUTSIDE GROUND ${signed(drop)}`, { size: 9, anchor: 'start', halo: true });
    D.text('TITLE', X(c.lo), base - low + (40 + 18 * step) * u, `SECTION ${c.key}-${c.key} · ${c.name}`, { size: 13, bold: true, anchor: 'start' });
    D.text('TEXT', X(c.lo), base - top - 30 * u, `${c.first} side`, { size: 9, fill: 'soft', anchor: 'start' }); D.text('TEXT', X(c.hi), base - top - 30 * u, `${c.last} side`, { size: 9, fill: 'soft', anchor: 'end' });
    base += -low + (46 + 18 * step) * u;
  }
  const bb = D.bounds(0); scaleBar(D, bb.x, bb.y + bb.h + 24 * u, opt.unit || 'ft', wide);
  D.text('TITLE', bb.x + bb.w / 2, bb.y + bb.h + 56 * u, 'SITE SECTIONS', { size: 16, bold: true });
  D.text('TITLE', bb.x + bb.w / 2, bb.y + bb.h + 72 * u, 'Levels are from your plot ground. Retaining walls, ramps and drainage need design by a qualified engineer. NOT CHECKED.', { size: 9.5, fill: 'soft' });
  return D;
}

// Every sheet of the project, in order.
export function sheetList(s, e) {
  const M = e.M, out = [], push = (code, name, group, make) => out.push({ code, name, group, make });
  push('A-001', 'Site plan', 'Architecture', o => sitePlan(s, e, o));
  if (e.site.real && (s.surround.list.length || s.surround.drop > 0)) push('A-002', 'Site sections', 'Architecture', o => siteSection(s, e, o));
  M.levels.forEach((l, i) => push(`A-1${String(i + 1).padStart(2, '0')}`, `${l.name} plan`, 'Architecture', o => floorPlan(s, e, i, o)));
  const far = [...farRooms(s, M).values()];
  [...new Set(far.map(r => r.level))].sort().forEach((i, k) => push(`A-15${k + 1}`, `Separate buildings, ${M.levels[i].name.toLowerCase()}`, 'Architecture', o => floorPlan(s, e, i, { ...o, only: 'blocks' })));
  push('A-201', 'Roof plan', 'Architecture', o => roofPlan(s, e, o));
  if (M.drain.length) push('A-202', 'Roof drainage', 'Architecture', o => drainPlan(s, e, o));
  ['front', 'right', 'back', 'left'].forEach((side, i) => push(`A-30${i + 1}`, `${side[0].toUpperCase() + side.slice(1)} elevation`, 'Architecture', o => elevation(s, e, side, o)));
  if (M.found.on && M.found.footings.length) push('S-001', 'Foundation plan', 'Structure', o => foundationPlan(s, e, o));
  [...new Set(M.rframe.columns.map(c => c.level))].sort((a, b) => a - b).forEach((i, k) => push(`S-3${String(k + 1).padStart(2, '0')}`, `${M.levels[i].name} room frame`, 'Structure', o => roomFraming(s, e, i, o)));
  if (M.main) {
    push('A-401', 'Section A-A', 'Architecture', o => section(s, e, o));
    for (let i = 0; i < M.nMain; i++) push(`S-1${String(i + 1).padStart(2, '0')}`, `${i ? M.levels[i].name : 'Ground floor'} framing`, 'Structure', o => framing(s, e, i, o));
    push('S-201', 'Roof framing', 'Structure', o => framing(s, e, M.nMain, o));
  }
  s.cuts.forEach((c, i) => push(`A-4${String(i + 2).padStart(2, '0')}`, `Section ${cutName(i)}`, 'Architecture', o => cutSection(s, e, i, o)));
  // services: a sheet for each floor that has something on it, then the schedule
  let any = false;
  for (const [kind, [name, code]] of Object.entries(MEP)) M.levels.forEach((l, i) => { if (!pointsFor(s, e, i, kind).list.length) return; any = true; push(`${code}-1${String(i + 1).padStart(2, '0')}`, `${l.name} ${MEP[kind][2]}`, 'Services', o => services(s, e, kind, i, o)); });
  if (any) push('SV-001', 'Services schedule', 'Services', o => serviceSchedule(s, e, o));
  return out;
}
