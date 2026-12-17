// Mirroring, and placing copies in a line or on a grid: for rooms, for assets and for the whole layout. Plot coordinates.
import * as C from './core.js';
import * as ops from './ops.js';
import { asPoly, localPts, toPlotPts, sideParts, cleanBlock, newId, fallVec } from './blocks.js';
import { bbox, pointIn, D2R } from './geo.js';

const r3 = v => Math.round(v * 1000) / 1000, turn = a => r3(((a % 360) + 360) % 360);
const ROOMS = 240, ITEMS = 1500;

// a reflection across a line through c that runs at th degrees. 'lr' swaps left and right of that line, 'fb' front and back.
export function mirrorer(c, th, axis) {
  const cs = Math.cos(th * D2R), sn = Math.sin(th * D2R);
  const point = p => { const dx = p.x - c.x, dy = p.y - c.y; let u = dx * cs + dy * sn, v = -dx * sn + dy * cs; if (axis === 'lr') u = -u; else v = -v; return { x: r3(c.x + u * cs - v * sn), y: r3(c.y + u * sn + v * cs) }; };
  // for things that look the same from either hand
  const rot = r => turn(2 * th - r + (axis === 'fb' ? 180 : 0));
  return { point, rot };
}

// A room turned into its mirror image in its own axes. Walls, parts, doors and columns stay with their sides.
export function flipBlock(src, axis) {
  const keep = src.shape === 'rect' || (src.shape === 'trap' && axis === 'lr'), b = keep ? src : asPoly(src), P = localPts(src), n = P.length;
  const flipped = localPts(b).map(p => axis === 'lr' ? { x: -p.x, y: p.y } : { x: p.x, y: -p.y });
  const edge = keep && axis === 'lr' ? i => (n - i) % n : i => (n - 2 - i + n) % n;
  const corner = keep && axis === 'lr' ? i => (1 - i + n) % n : i => n - 1 - i;
  const sides = {};
  for (const [k, own] of Object.entries(src.sides || {})) {
    const i = +k; if (i >= n) continue;
    const p = P[i], q = P[(i + 1) % n], parts = sideParts(src, i, Math.hypot(q.x - p.x, q.y - p.y)).reverse();
    sides[edge(i)] = parts.map((s, j) => { const raw = own[s.k] || own[0]; return { ...raw, w: j === parts.length - 1 ? 0 : r3(s.to - s.from) }; });
  }
  const fall = src.shape === undefined ? 0 : axis === 'lr' ? turn(360 - (src.fall || 0)) : turn(180 - (src.fall || 0));
  const block = cleanBlock({ ...b, pts: keep ? b.pts : flipped.reverse(), sides, fall });
  return { block, edge, corner };
}

const within = (s, b) => { const ring = toPlotPts(b), level = b.level || 0; return i => (i.level || 0) === level && (i.pts ? i.pts.every(p => pointIn(ring, p.x, p.y)) : pointIn(ring, i.x, i.y)); };
const movedItem = (i, f, rot) => i.pts ? { ...i, pts: i.pts.map(f) } : { ...i, ...f(i), rot: rot(i.rot) };
const boxOf = b => bbox(localPts(b));
// a distance in the room's own axes, as a step on the plot
const step = (b, u, v) => { const c = Math.cos(b.rot * D2R), n = Math.sin(b.rot * D2R); return { x: u * c - v * n, y: u * n + v * c }; };

function frameKeys(rf, id, f) {
  if (!rf) return {};
  const one = k => { const a = k.split(':'); if (a[1] !== id || !['n', 'm'].includes(a[0])) return k; if (a[0] === 'm') return null; a[2] = f.corner(+a[2]); return a.join(':'); };
  const key = k => { if (!k.startsWith('b:')) return one(k); const q = k.slice(2).split('|').map(one); return q.every(Boolean) ? 'b:' + q.sort().join('|') : null; };
  const map = o => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [key(k), v]).filter(([k]) => k));
  return { rframe: { ...rf, rm: (rf.rm || []).map(key).filter(Boolean), rmB: (rf.rmB || []).map(key).filter(Boolean), mv: map(rf.mv), sec: map(rf.sec) } };
}

// turn this room into its own mirror image, furniture and all
export function flipRoom(s, M, id, axis) {
  const b = s.blocks.find(q => q.id === id); if (!b) return {};
  const f = flipBlock(b, axis), m = mirrorer(b, b.rot, axis), inside = within(s, b);
  return {
    ...ops.holdMain(s, M), ...frameKeys(s.rframe, id, f),
    blocks: s.blocks.map(q => q.id === id ? f.block : q),
    openings: s.openings.map(o => o.host === id ? { ...o, edge: f.edge(o.edge), t: r3(1 - o.t) } : o),
    items: s.items.map(i => inside(i) ? movedItem(i, m.point, m.rot) : i),
  };
}

function copyName(taken, name) {
  const base = name.replace(/ \d+$/, ''); let k = 2; while (taken.has(`${base} ${k}`)) k++;
  const out = `${base.slice(0, 36)} ${k}`; taken.add(out); return out;
}
// build copies of one room: each entry says how the copy is shaped and where it goes
function addCopies(s, M, b, list) {
  if (s.blocks.length + list.length > ROOMS) throw new Error(`The limit is ${ROOMS} rooms.`);
  const taken = new Set(s.blocks.map(q => q.name)), inside = s.items.filter(within(s, b)), own = s.openings.filter(o => o.host === b.id);
  const blocks = [...s.blocks], openings = [...s.openings], items = [...s.items], manual = [...s.manual]; let groups = s.roofGroups || [], last = null;
  for (const c of list) {
    const id = newId(); last = id;
    blocks.push({ ...c.block, id, name: copyName(taken, b.name), x: r3(c.at.x), y: r3(c.at.y) });
    for (const o of own) { const q = c.opening(o); if (q) openings.push({ ...q, id: newId(), host: id }); }
    for (const i of inside) if (items.length < ITEMS) items.push({ ...c.item(i), id: newId() });
    if (s.manual.includes(b.id)) manual.push(id);
    groups = groups.map(g => g.rooms.includes(b.id) ? { ...g, rooms: [...g.rooms, id] } : g);
  }
  return { id: last, patch: { ...ops.holdMain(s, M), blocks, openings, items, manual, roofGroups: groups } };
}

// a mirror image built against one side of the room: 'left', 'right', 'front' or 'back'
export function mirrorCopy(s, M, id, side) {
  const b = s.blocks.find(q => q.id === id); if (!b) return null;
  const axis = side === 'left' || side === 'right' ? 'lr' : 'fb', f = flipBlock(b, axis), q = boxOf(b), w = q.x1 - q.x0, d = q.y1 - q.y0;
  const o = step(b, side === 'right' ? w : side === 'left' ? -w : 0, side === 'back' ? d : side === 'front' ? -d : 0), at = { x: b.x + o.x, y: b.y + o.y };
  const line = { x: b.x + o.x / 2, y: b.y + o.y / 2 }, m = mirrorer(line, b.rot, axis);
  // an opening that lies on the shared line is already there
  const P = localPts(b), shared = i => { const p = P[i], r = P[(i + 1) % P.length], on = v => side === 'right' ? v.x > q.x1 - .05 : side === 'left' ? v.x < q.x0 + .05 : side === 'back' ? v.y > q.y1 - .05 : v.y < q.y0 + .05; return on(p) && on(r); };
  return addCopies(s, M, b, [{ block: f.block, at, opening: o => shared(o.edge) ? null : { ...o, edge: f.edge(o.edge), t: r3(1 - o.t) }, item: i => movedItem(i, m.point, m.rot) }]);
}

const whole = (v, a, b) => Math.max(a, Math.min(b, Math.round(+v) || a));
// offsets of a grid, leaving out the original. cols runs to the right (negative: to the left), rows to the back.
function grid(cols, rows, px, py) {
  const out = [], nx = whole(Math.abs(cols), 1, 60), ny = whole(Math.abs(rows), 1, 60), sx = cols < 0 ? -1 : 1, sy = rows < 0 ? -1 : 1;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (i || j) out.push([sx * i * px, sy * j * py]);
  return out;
}
export function repeatRoom(s, M, id, { cols = 1, rows = 1, gapX = 0, gapY = 0 }) {
  const b = s.blocks.find(q => q.id === id); if (!b) return null;
  const q = boxOf(b), list = grid(cols, rows, q.x1 - q.x0 + (+gapX || 0), q.y1 - q.y0 + (+gapY || 0));
  if (!list.length) return null;
  return addCopies(s, M, b, list.map(([u, v]) => { const o = step(b, u, v), shift = p => ({ x: r3(p.x + o.x), y: r3(p.y + o.y) }); return { block: b, at: { x: b.x + o.x, y: b.y + o.y }, opening: x => x, item: i => movedItem(i, shift, r => r) }; }));
}

// copies of an asset along its own width (across) and depth (back), spaced centre to centre
export function repeatItem(s, M, id, { cols = 1, rows = 1, px, py }) {
  const it = s.items.find(q => q.id === id); if (!it || it.pts) return null;
  const list = grid(cols, rows, px || it.w + .3, py || it.d + .3);
  if (!list.length) return null;
  if (s.items.length + list.length > ITEMS) throw new Error(`The limit is ${ITEMS} items.`);
  const made = list.map(([u, v]) => { const o = step(it, u, v); return { ...it, id: newId(), x: r3(it.x + o.x), y: r3(it.y + o.y) }; });
  return { made: made.length, patch: { ...ops.holdMain(s, M), items: [...s.items, ...made] } };
}

// a copy of an asset or a line on the other side of the room it stands in (or of the building)
export function mirrorItem(s, M, id, axis) {
  const it = s.items.find(q => q.id === id); if (!it) return null;
  if (s.items.length >= ITEMS) throw new Error(`The limit is ${ITEMS} items.`);
  const room = s.blocks.find(b => within(s, b)(it));
  const o = M.frame.plot(0, 0), m = mirrorer(room || o, room ? room.rot : M.frame.ang / D2R, axis), nid = newId();
  return { id: nid, room: room?.name || '', patch: { ...ops.holdMain(s, M), items: [...s.items, { ...movedItem(it, m.point, m.rot), id: nid }] } };
}

// The whole layout as its mirror image, about its own middle. The plot itself stays as surveyed.
export function mirrorLayout(s, M, axis) {
  const th = s.viewAng ?? M.frame.ang / D2R, cs = Math.cos(th * D2R), sn = Math.sin(th * D2R);
  const pts = s.blocks.flatMap(b => toPlotPts(b));
  const main = s.mainOn !== false;
  if (main) for (const [x, z] of [[-s.W / 2, -s.L / 2], [s.W / 2, -s.L / 2], [s.W / 2, s.L / 2], [-s.W / 2, s.L / 2]]) pts.push(M.frame.plot(x, z));
  if (!pts.length) return null;
  const q = bbox(pts.map(p => ({ x: p.x * cs + p.y * sn, y: -p.x * sn + p.y * cs }))), u = (q.x0 + q.x1) / 2, v = (q.y0 + q.y1) / 2;
  const m = mirrorer({ x: u * cs - v * sn, y: u * sn + v * cs }, th, axis);
  // every room and the building are flipped left to right in their own axes; the turn does the rest
  const flips = new Map(s.blocks.map(b => [b.id, flipBlock(b, 'lr')]));
  const patch = {
    blocks: s.blocks.map(b => ({ ...flips.get(b.id).block, ...m.point(b), rot: m.rot(b.rot) })),
    openings: s.openings.map(o => { const f = flips.get(o.host); if (f) return { ...o, edge: f.edge(o.edge), t: r3(1 - o.t) }; return o.host === 'main' ? { ...o, edge: (4 - o.edge) % 4, t: r3(1 - o.t) } : o; }),
    items: s.items.map(i => movedItem(i, m.point, m.rot)),
    roofGroups: (s.roofGroups || []).map(g => { const [x, y] = fallVec(g.fall), a = m.point({ x: 0, y: 0 }), b = m.point({ x: x * 100, y: y * 100 }); return { ...g, fall: turn(Math.round(Math.atan2(b.x - a.x, -(b.y - a.y)) / D2R * 10) / 10) }; }),
  };
  if (s.rframe) {
    let rf = s.rframe;
    for (const [id, f] of flips) rf = frameKeys(rf, id, f).rframe;
    const d = (dx, dy) => { const a = m.point({ x: 0, y: 0 }), b = m.point({ x: dx, y: dy }); return [r3(b.x - a.x), r3(b.y - a.y)]; };
    const p3 = p => { const k = m.point({ x: p[0], y: p[1] }); return [k.x, k.y, p[2]]; };
    patch.rframe = { ...rf, mv: Object.fromEntries(Object.entries(rf.mv || {}).map(([k, w]) => [k, d(...w)])), add: (rf.add || []).map(c => ({ ...c, ...m.point(c) })), links: (rf.links || []).map(l => ({ ...l, a: p3(l.a), b: p3(l.b) })) };
  }
  let reset = false;
  if (main) {
    const rot = m.rot(M.frame.ang / D2R), mid = m.point(M.frame.plot(0, 0)), k = (s.canopy || 0) / 2;
    patch.mainPos = { x: r3(mid.x + Math.sin(rot * D2R) * k), y: r3(mid.y - Math.cos(rot * D2R) * k), rot };
    const st = s.steel;
    if (st) {
      reset = !!(Object.keys(st.cols || {}).length || st.extra?.length || st.custom?.length);
      patch.steel = { ...st, brace: { ...st.brace, left: st.brace.right, right: st.brace.left }, lines: st.lines ? st.lines.map(v => r3(1 - v)).sort((a, b) => a - b) : null, cols: {}, extra: [], custom: [] };
    }
    patch.levelOpts = (s.levelOpts || []).map(o => { const n = { ...o }; delete n.left; delete n.right; if (o.right) n.left = o.right; if (o.left) n.right = o.left; return n; });
  }
  return { patch, reset };
}
