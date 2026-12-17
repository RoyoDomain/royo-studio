// Changes to a design. Each takes the design and its built model and returns the parts that change.
import { frameOps } from './rframe.js';
import * as C from './core.js';

const D = C.D2R;
export const angOf = M => M.frame.ang / D;
export const toPlot = (M, x, z) => M.frame.plot(x, z);
const r2 = v => Math.round(v * 1000) / 1000;
// keeps the main building where it is, so that placing rooms never makes it jump
export const holdMain = (s, M) => s.mainOn !== false && !s.mainPos ? { mainPos: { x: M.frame.cx, y: M.frame.cy, rot: angOf(M) } } : {};

// Turns the main roof a quarter turn without moving the building: the ground it covers, walls, doors and rooms stay put,
// and the side that was on the right becomes the front.
export function turnRoof(s, M) {
  if (s.L > 90) throw new Error('The building is too long to turn the roof: the roof span would pass 90 m.');
  const from = ['right', 'back', 'left', 'front'], names = ['front', 'right', 'back', 'left'], patch = {};
  names.forEach((n, i) => patch[n] = s[from[i]]);
  const levelOpts = s.levelOpts.map(o => { const q = { ...o }; names.forEach((n, i) => { delete q[n]; if (o[from[i]] !== undefined) q[n] = o[from[i]]; }); return q; });
  const brace = Object.fromEntries(names.map((n, i) => [n, s.steel.brace[from[i]]]));
  // the middle of the building stays where it is on the plot; the frame's own point sits half a canopy behind it
  const mid = M.frame.plot(0, 0), ang = angOf(M) + 90, half = s.canopy / 2, a = ang * Math.PI / 180;
  return { ...patch, W: s.L, L: s.W, spans: Math.max(s.spans, Math.min(8, Math.ceil(s.L / 25))), levelOpts,
    mainPos: { x: mid.x + half * Math.sin(a), y: mid.y - half * Math.cos(a), rot: ang },
    openings: s.openings.map(o => o.host === 'main' ? { ...o, edge: (o.edge + 3) % 4 } : o),
    steel: { ...s.steel, brace, frames: null, lines: null, cols: {}, extra: [], custom: [], posts: { front: 'auto', back: 'auto' } } };
}

function uniqueName(s, base, level) {
  const names = new Set(s.blocks.filter(b => (b.level || 0) === level).map(b => b.name));
  if (!names.has(base)) return base;
  for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`;
}
// A new room from a box drawn on a floor (model coordinates of its middle).
export function addRoom(s, M, level, kind, cx, cz, w, d) {
  if (s.blocks.length >= 240) throw new Error('The limit is 240 rooms.');
  const p = toPlot(M, cx, cz), inside = s.mainOn !== false && Math.abs(cx) + w / 2 <= s.W / 2 + .1 && Math.abs(cz) + d / 2 <= s.L / 2 + .1;
  let b = C.newBlock(kind, p.x, p.y, { rot: angOf(M), level });
  const lv = M.levels[level];
  b = C.cleanBlock({ ...b, w: w || b.w, d: d || b.d, name: uniqueName(s, b.name, level),
    ...(inside ? { roof: 'open', wall: kind === 'parking' ? 'open' : kind === 'toilet' ? 'brick' : 'board', floor: s.floor, h: Math.max(2.4, Math.min(b.h, lv.h - .15)) } : {}) });
  return { id: b.id, patch: { blocks: [...s.blocks, b], ...holdMain(s, M) } };
}
export function addItem(s, M, level, type, x, z, extra = {}) {
  const p = toPlot(M, x, z), it = C.newItem(type, level, p.x, p.y, { rot: angOf(M), ...extra });
  if (!it) throw new Error('That could not be placed.');
  return { id: it.id, patch: { items: [...s.items, it], ...holdMain(s, M) } };
}
export function addLine(s, M, level, type, pts, extra = {}) {
  const it = C.newItem(type, level, 0, 0, { pts: pts.map(([x, z]) => { const p = toPlot(M, x, z); return { x: r2(p.x), y: r2(p.y) }; }), ...extra });
  if (!it) throw new Error('Place at least two points.');
  return { id: it.id, patch: { items: [...s.items, it], ...holdMain(s, M) } };
}
// The nearest wall line of a floor to a point.
export function nearestHost(M, level, x, z) {
  let best = null;
  for (const [key, [a, b]] of M.hosts) {
    const [host, lv, edge] = key.split('|'); if (+lv !== level) continue;
    const vx = b[0] - a[0], vz = b[1] - a[1], len2 = vx * vx + vz * vz; if (len2 < .04) continue;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / len2)), d = Math.hypot(a[0] + vx * t - x, a[1] + vz * t - z);
    // only where a wall really stands
    const wall = M.walls.some(w => w.level === level && Math.abs((a[0] + vx * t - w.a[0]) * w.uz - (a[1] + vz * t - w.a[1]) * w.ux) < .2 && (u => u > -.05 && u < w.len + .05)((a[0] + vx * t - w.a[0]) * w.ux + (a[1] + vz * t - w.a[1]) * w.uz));
    if (!wall) continue;
    const rank = d + (host === 'main' ? -.01 : 0);
    if (!best || rank < best.rank) best = { host, edge: +edge, t, d, rank, len: Math.sqrt(len2) };
  }
  return best;
}
export function addOpening(s, M, level, type, x, z, within = 1.2) {
  const h = nearestHost(M, level, x, z);
  if (!h || h.d > within) return null;
  const o = C.newOpening(type, level, h.host, h.edge, h.t);
  // narrow it to the wall when the wall is short
  if (o.w > h.len - .15) o.w = Math.max(.5, Math.round((h.len - .15) * 100) / 100);
  return { id: o.id, patch: { openings: [...s.openings, o], ...holdMain(s, M) } };
}
const autoKey = (host, level) => host === 'main' ? `main|${level}` : host;
// Turns the automatic doors and windows of one wall group into ones that can be moved and removed.
export function materialise(s, M, host, level) {
  const made = new Map(), list = [...s.openings];
  for (const o of M.openings) {
    if (!o.auto || o.host !== host || o.level !== level) continue;
    const n = C.newOpening(o.type, level, host, o.edge, o.t, { w: o.width, h: o.y1 - o.y0, sill: o.y0 });
    list.push(n); made.set(o.id, n.id);
  }
  const key = autoKey(host, level);
  return { made, patch: { openings: list, manual: s.manual.includes(key) ? s.manual : [...s.manual, key] } };
}
export const furnitureItem = (M, f) => C.newItem(f.type, f.level, toPlot(M, f.x, f.z).x, toPlot(M, f.x, f.z).y, { rot: f.rot + angOf(M), w: f.w, d: f.d });
// The automatic furniture of one room becomes the designer's own.
export function adoptFurniture(s, M, index) {
  const f = M.furniture[index]; if (!f?.auto) return null;
  const rooms = M.rooms.filter(r => r.level === f.level && C.inPoly(r.pts, f.x, f.z)).sort((a, b) => (a.zone ? 1 : 0) - (b.zone ? 1 : 0) || a.area - b.area), room = rooms[0];
  const group = M.furniture.map((q, i) => [q, i]).filter(([q]) => q.auto && q.level === f.level && (!room || C.inPoly(room.pts, q.x, q.z)));
  let id = null; const items = [...s.items];
  for (const [q, i] of group) { const it = furnitureItem(M, q); if (!it) continue; items.push(it); if (i === index) id = it.id; }
  return { id, patch: { items, blocks: s.blocks.map(b => room && b.id === room.id ? { ...b, bare: true } : b) } };
}
export function adoptStair(s, M, roomId, level) {
  const st = M.stairs.find(q => q.auto && q.id === roomId && q.level === level); if (!st) return null;
  const p = toPlot(M, st.x, st.z), it = C.newItem('stair', level, p.x, p.y, { rot: st.rot + angOf(M), w: st.w, d: st.d, all: false });
  return { id: it.id, patch: { items: [...s.items, it] } };
}
// The ready-made zones of the ground floor become rooms that can be edited.
export function zonesToRooms(s, M) {
  const zones = M.rooms.filter(r => r.zone && r.id !== 'stilt'); const blocks = [...s.blocks]; const ids = [];
  for (const z of zones) {
    const xs = z.pts.map(p => p[0]), zs = z.pts.map(p => p[1]), w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs), p = toPlot(M, (Math.max(...xs) + Math.min(...xs)) / 2, (Math.max(...zs) + Math.min(...zs)) / 2);
    const b = C.cleanBlock({ ...C.newBlock(z.kind, p.x, p.y, { rot: angOf(M) }), name: z.name, w, d, roof: 'open', wall: 'board', floor: s.floor, h: Math.min(3, M.levels[z.level].h - .15) });
    blocks.push(b); ids.push(b.id);
  }
  return { ids, patch: { blocks, ...holdMain(s, M) } };
}
export function removeThing(s, M, sel) {
  if (sel.t === 'room') return { blocks: s.blocks.filter(b => b.id !== sel.id), openings: s.openings.filter(o => o.host !== sel.id), manual: s.manual.filter(k => k !== sel.id) };
  if (sel.t === 'item') return { items: s.items.filter(i => i.id !== sel.id), openings: s.openings.filter(o => o.host !== sel.id) };
  if (sel.t === 'opening') {
    const o = M.openings.find(q => q.id === sel.id && q.level === sel.level); if (!o) return {};
    if (!o.auto) return { openings: s.openings.filter(q => q.id !== sel.id) };
    const m = materialise(s, M, o.host, o.level), gone = m.made.get(o.id);
    return { ...m.patch, openings: m.patch.openings.filter(q => q.id !== gone) };
  }
  return {};
}
// Rooms, walls and furniture inside a room travel with it. dx, dy in plot coordinates.
export function moveRoom(s, M, id, dx, dy) {
  const b = s.blocks.find(q => q.id === id); if (!b) return {};
  const ring = C.toPlotPts(b), within = p => C.pointIn(ring, p.x, p.y);
  return {
    blocks: s.blocks.map(q => q.id === id ? { ...q, x: q.x + dx, y: q.y + dy } : q),
    items: s.items.map(i => (i.level || 0) !== (b.level || 0) ? i : i.pts ? (i.pts.every(within) ? { ...i, pts: i.pts.map(p => ({ x: p.x + dx, y: p.y + dy })) } : i) : within(i) ? { ...i, x: i.x + dx, y: i.y + dy } : i),
  };
}
// ---------- whole floors ----------
export function copyFloor(s, M, src, dst) {
  if (src === dst) return {};
  const idMap = new Map(), fresh = old => { const n = C.newId(); idMap.set(old, n); return n; };
  const blocks = s.blocks.filter(b => (b.level || 0) !== dst), items = s.items.filter(i => i.level !== dst || i.type === 'lift');
  const gone = new Set([...s.blocks.filter(b => (b.level || 0) === dst).map(b => b.id), ...s.items.filter(i => i.level === dst && i.type === 'wall').map(i => i.id)]);
  const openings = s.openings.filter(o => o.level !== dst && !gone.has(o.host));
  const manual = s.manual.filter(k => k !== `main|${dst}` && !gone.has(k));
  for (const b of s.blocks.filter(b => (b.level || 0) === src)) blocks.push({ ...b, id: fresh(b.id), level: dst });
  for (const i of s.items.filter(i => i.level === src && i.type !== 'lift' && !(i.type === 'stair' && i.all))) items.push({ ...i, id: fresh(i.id), level: dst });
  for (const o of s.openings.filter(o => o.level === src)) { if (o.host !== 'main' && !idMap.has(o.host)) continue; openings.push({ ...o, id: C.newId(), level: dst, host: o.host === 'main' ? 'main' : idMap.get(o.host) }); }
  if (s.manual.includes(`main|${src}`)) manual.push(`main|${dst}`);
  for (const k of s.manual) if (idMap.has(k)) manual.push(idMap.get(k));
  const from = s.levelOpts.find(o => o.level === src), levelOpts = [...s.levelOpts.filter(o => o.level !== dst), ...(from ? [{ ...from, level: dst, name: undefined }] : [])];
  if (blocks.length > 240) throw new Error('That would pass the limit of 240 rooms.');
  return { blocks, items, openings, manual, levelOpts };
}
export function clearFloor(s, level) {
  const gone = new Set([...s.blocks.filter(b => (b.level || 0) === level).map(b => b.id), ...s.items.filter(i => i.level === level && i.type === 'wall').map(i => i.id)]);
  return { blocks: s.blocks.filter(b => (b.level || 0) !== level), items: s.items.filter(i => i.level !== level), openings: s.openings.filter(o => o.level !== level && !gone.has(o.host)), manual: s.manual.filter(k => k !== `main|${level}` && !gone.has(k)) };
}
export function addFloor(s) {
  if (s.storeys >= 8) throw new Error('The limit is 8 floors above ground.');
  return { storeys: s.storeys + 1, ...(s.storeys === 1 && !s.stilt ? { eave: Math.min(s.eave, Math.max(3.3, s.floorH)) } : {}) };
}
export function removeTop(s) {
  const n = C.levelsOf(s).length; if (n < 2 || (s.storeys < 2)) throw new Error('There is only one floor.');
  const top = n - 1, c = clearFloor(s, top);
  return { ...c, storeys: s.storeys - 1, levelOpts: s.levelOpts.filter(o => o.level < top) };
}
// A stilt floor is added under, or taken from under, everything else.
export function setStilt(s, on) {
  if (!!s.stilt === on) return {};
  const k = on ? 1 : -1, c = on ? {} : clearFloor(s, 0), src = { ...s, ...c };
  const up = l => Math.max(0, (l || 0) + k);
  return { stilt: on, blocks: src.blocks.map(b => ({ ...b, level: up(b.level) })), items: src.items.map(i => ({ ...i, level: up(i.level) })), openings: src.openings.map(o => ({ ...o, level: up(o.level) })),
    manual: src.manual.map(m => m.startsWith('main|') ? `main|${up(+m.slice(5))}` : m), levelOpts: src.levelOpts.map(o => ({ ...o, level: up(o.level) })) };
}
export function setLevelOpt(s, level, key, value) {
  const list = s.levelOpts.filter(o => o.level !== level), o = { ...(s.levelOpts.find(q => q.level === level) || { level }) };
  if (value === '' || value === undefined || Number.isNaN(value)) delete o[key]; else o[key] = value;
  return { levelOpts: [...list, o] };
}

// ---------- exact moves and edits ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const shiftPlot = (M, dx, dz) => { const o = M.frame.plot(0, 0), q = M.frame.plot(dx, dz); return { x: q.x - o.x, y: q.y - o.y }; };

// The opening as the designer's own: automatic ones are first turned into real ones.
export function ownOpening(s, M, id, level) {
  const o = M.openings.find(q => q.id === id && q.level === level); if (!o) return null;
  if (!o.auto) return { id, patch: {}, opening: s.openings.find(q => q.id === id), cut: o };
  const m = materialise(s, M, o.host, o.level), nid = m.made.get(id);
  return { id: nid, patch: m.patch, opening: m.patch.openings.find(q => q.id === nid), cut: o };
}
// Would an opening land on top of another one on the same wall?
export function clash(M, level, host, edge, t, width, sill, height, skip) {
  const seg = M.hosts.get(`${host}|${level}|${edge}`); if (!seg) return false;
  const len = Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]), a = t * len - width / 2, b = a + width;
  return M.openings.some(p => p.level === level && p.host === host && p.edge === edge && p.id !== skip && !p.auto && !p.loose && (() => { const u = p.t * len, w = p.width ?? p.w; return a < u + w / 2 + .05 && b > u - w / 2 - .05 && sill < p.y1 + .03 && sill + height > p.y0 - .03; })());
}
const along = (seg, x, z) => { const vx = seg[1][0] - seg[0][0], vz = seg[1][1] - seg[0][1], l2 = vx * vx + vz * vz || 1; return ((x - seg[0][0]) * vx + (z - seg[0][1]) * vz) / l2; };
const fitT = (t, width, len) => { const m = Math.min(.5, (width / 2 + .04) / len); return Math.round(clamp(t, m, 1 - m) * 100000) / 100000; };

// A door or window on a chosen wall, at the tapped point.
export function addOpeningAt(s, M, level, type, host, edge, x, z) {
  const seg = M.hosts.get(`${host}|${level}|${edge}`); if (!seg) return null;
  const len = Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]);
  const o = C.newOpening(type, level, host, edge, along(seg, x, z));
  if (o.w > len - .15) o.w = Math.max(.3, Math.round((len - .15) * 100) / 100);
  o.t = fitT(o.t, o.w, len);
  if (clash(M, level, host, edge, o.t, o.w, o.sill, o.h)) throw new Error('There is already a door or window there. Move it first, or tap a free part of the wall.');
  return { id: o.id, patch: { openings: [...s.openings, o], ...holdMain(s, M) } };
}
// Puts an opening on a wall (the same or another) so that its middle is at the point given.
export function placeOpening(s, M, sel, host, edge, x, z, sill) {
  const own = ownOpening(s, M, sel.id, sel.level); if (!own) return null;
  const level = own.cut.level, seg = M.hosts.get(`${host}|${level}|${edge}`); if (!seg) return null;
  const len = Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]), o = own.opening;
  const t = fitT(along(seg, x, z), Math.min(o.w, len - .1), len), y = sill === undefined || own.cut.door ? o.sill : Math.round(clamp(sill, 0, 8) * 1000) / 1000;
  if (clash(M, level, host, edge, t, Math.min(o.w, len - .1), y, o.h, sel.id)) return { blocked: true };
  const base = own.patch.openings || s.openings;
  return { sel: { t: 'opening', id: own.id, level }, patch: { ...own.patch, openings: base.map(q => q.id === own.id ? { ...q, host, edge, t, sill: y } : q) } };
}
// du: metres along the wall (positive from the wall's start to its end). ds: change of sill height.
export function slideOpening(s, M, sel, du, ds = 0) {
  const o = M.openings.find(q => q.id === sel.id && q.level === sel.level); if (!o || o.loose) return null;
  const seg = M.hosts.get(`${o.host}|${o.level}|${o.edge}`); if (!seg) return null;
  const vx = seg[1][0] - seg[0][0], vz = seg[1][1] - seg[0][1], len = Math.hypot(vx, vz);
  // start from where it really stands, which can differ from where it was asked for
  const w = o.wall, mid = (o.u0 + o.u1) / 2, at = [w.a[0] + w.ux * mid, w.a[1] + w.uz * mid];
  const t = along(seg, at[0], at[1]) + du / len;
  const top = Math.min(...w.top.map(p => p[1])), sill = clamp(o.y0 + ds, 0, Math.max(0, top - (o.y1 - o.y0) - .06));
  return placeOpening(s, M, sel, o.host, o.edge, seg[0][0] + vx * t, seg[0][1] + vz * t, ds ? sill : undefined);
}

// Moves the main building over the plot, taking along everything that stands inside it. dx, dy in plot coordinates.
export function moveMain(s, M, dx, dy, turn = 0) {
  const at = { x: M.frame.cx + dx, y: M.frame.cy + dy, rot: angOf(M) + turn };
  const inside = new Set(M.rooms.filter(r => r.inside && !r.zone).map(r => r.id));
  const inFoot = p => { const [x, z] = M.frame.model(p.x, p.y); return Math.abs(x) <= s.W / 2 + .1 && z >= -s.L / 2 - .1 && z <= s.L / 2 + s.canopy + .1; };
  const c = Math.cos(turn * D), n = Math.sin(turn * D), ox = M.frame.cx, oy = M.frame.cy;
  const go = p => { const x = p.x - ox, y = p.y - oy; return { x: ox + x * c - y * n + dx, y: oy + x * n + y * c + dy }; };
  return {
    mainPos: { x: r2(at.x), y: r2(at.y), rot: ((at.rot % 360) + 360) % 360 },
    blocks: s.blocks.map(b => inside.has(b.id) ? { ...b, ...go(b), rot: b.rot + turn } : b),
    items: s.items.map(i => i.pts ? (i.pts.every(inFoot) ? { ...i, pts: i.pts.map(go) } : i) : inFoot(i) ? { ...i, ...go(i), rot: i.rot + turn } : i),
  };
}

// Where a structural column may be moved together with its neighbours.
export function moveColumn(s, M, key, dx, dz, scope = 'one') {
  const c = M.columns.find(q => q.key === key); if (!c) return null;
  if (c.kind === 'room') return { patch: { rframe: frameOps.moveBy(s, M, c, dx, dz) } };
  const g = C.geom(s);
  if (scope === 'frame' || scope === 'line') {
    const frame = scope === 'frame', i = frame ? c.i : c.j, list = frame ? g.zs : g.cols, size = frame ? s.L : s.W, d = frame ? dz : dx;
    if (i === undefined || i <= 0 || i >= list.length - 1) throw new Error(frame ? 'The end frames follow the length of the building. Change the length to move them.' : 'The side lines follow the width of the building. Change the width to move them.');
    if (!d) return null;
    const next = list.map((v, k) => (k === i ? clamp(v + d, list[i - 1] + .6, list[i + 1] - .6) : v) + size / 2);
    return { patch: { steel: C.steelOps.grid(s, g, frame ? 'frames' : 'lines', next) } };
  }
  return { patch: { steel: C.steelOps.moveColumn(s, key, c.x + dx, c.z + dz) } };
}

// One step of the move pad on whatever is selected. dx, dz in the building's own directions.
export function nudge(s, M, sel, dx, dz) {
  if (!sel) return null;
  const dp = shiftPlot(M, dx, dz);
  if (sel.t === 'room') { if (!s.blocks.some(b => b.id === sel.id)) return null; return { sel, patch: { ...holdMain(s, M), ...moveRoom(s, M, sel.id, dp.x, dp.y) } }; }
  if (sel.t === 'item') {
    const move = p => ({ x: r2(p.x + dp.x), y: r2(p.y + dp.y) });
    return { sel, patch: { ...holdMain(s, M), items: s.items.map(i => i.id !== sel.id ? i : i.pts ? { ...i, pts: i.pts.map(move) } : { ...i, ...move(i) }) } };
  }
  if (sel.t === 'auto' || sel.t === 'autostair') {
    const r = sel.t === 'auto' ? adoptFurniture(s, M, sel.i) : adoptStair(s, M, sel.id, sel.level); if (!r?.id) return null;
    const next = { ...s, ...r.patch }, p = next.items.find(i => i.id === r.id);
    return { sel: { t: 'item', id: r.id }, patch: { ...r.patch, ...holdMain(s, M), items: next.items.map(i => i === p ? { ...i, x: r2(i.x + dp.x), y: r2(i.y + dp.y) } : i) } };
  }
  if (sel.t === 'column') { const r = moveColumn(s, M, sel.key, dx, dz, sel.scope); return r && { sel, patch: r.patch }; }
  return null;
}
