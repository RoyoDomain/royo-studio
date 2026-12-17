// Services layouts: where each electrical, air, water and drain point goes on every floor, and how the runs travel.
// Layouts only. Cable, duct and pipe sizes, loads and approvals are for qualified engineers.
import { LIGHTS, SQFT, OPTS } from './catalog.js';
import { TON } from './services.js';
import { inPoly } from './model.js';
import { newId } from './blocks.js';

export const MEP = { elec: ['Electrical', 'E', 'electrical'], hvac: ['HVAC and ventilation', 'M', 'HVAC and ventilation'], plumb: ['Water supply', 'P', 'water supply'], drain: ['Drainage', 'D', 'drainage'] };
// point types of each layout
export const POINTS = {
  elec: { db: 'Distribution board', swb: 'Switch board', light: 'Light', fan: 'Ceiling fan', wfan: 'Wall fan', s6: '6 A socket', s16: '16 A power socket', data: 'Data / TV point', cam: 'CCTV camera', smoke: 'Smoke detector' },
  hvac: { idu: 'AC indoor unit', odu: 'AC outdoor unit', ahu: 'Duct unit', sup: 'Supply diffuser', ret: 'Return grille', cooler: 'Air cooler', exh: 'Exhaust fan', hood: 'Kitchen hood', fresh: 'Fresh air fan' },
  plumb: { riser: 'Water riser from tank', tap: 'Water point', hw: 'Water heater', valve: 'Stop valve' },
  drain: { out: 'Fixture outlet', trap: 'Floor trap', sstack: 'Soil stack', wstack: 'Waste stack', gtrap: 'Grease trap', ic: 'Inspection chamber', end: 'Septic tank, treatment plant or sewer' },
};
// run types: [label, colour, line weight, dashes, pipe run that replaces it]
export const RUNS = {
  feed: ['Circuit from the board', 'elec', 1.1, null, 'cable'], switch: ['Switch wiring', 'elec', .6, [3, 3], 'cable'], power: ['Power circuit', 'accent', 1, [8, 3], 'cable'],
  ref: ['Refrigerant and drain line', 'hvac', 1.2, [9, 3, 2, 3], null], duct: ['Supply duct', 'hvac', 5, null, null], cold: ['Cold water', 'plumb', 1.3, null, 'water'], hot: ['Hot water', 'accent', 1.1, [6, 3], 'hot'],
  soil: ['Soil pipe', 'ink', 2, null, 'drain'], waste: ['Waste pipe', 'soft', 1.4, null, 'drain'], sewer: ['Drain to outfall', 'ink', 2.4, [10, 4], 'drain'],
};
const CAP = 500, PER_ROOM = 60;
const WATER = ['wc', 'wc_in', 'basin', 'basin_ct', 'trough', 'sink', 'sink3', 'shower', 'urinal', 'tap'];
const SOIL = ['wc', 'wc_in', 'urinal'], WARM = ['shower', 'basin', 'basin_ct', 'sink', 'sink3'];

export function cleanMep(m) {
  const own = {};
  for (const [key, list] of Object.entries(m?.own && typeof m.own === 'object' ? m.own : {}).slice(0, 48)) {
    const k = /^(elec|hvac|plumb|drain):(\d|1[01])$/.exec(key); if (!k || !Array.isArray(list)) continue;
    own[key] = list.slice(0, CAP).filter(p => p && Object.hasOwn(POINTS[k[1]], p.t) && Number.isFinite(+p.x) && Number.isFinite(+p.y) && Math.abs(p.x) <= 5000 && Math.abs(p.y) <= 5000)
      .map(p => ({ id: String(p.id || newId()).slice(0, 24), t: p.t, x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000, ...(typeof p.f === 'string' && WATER.includes(p.f) ? { f: p.f } : {}) }));
  }
  return { own };
}

// ---------- small geometry ----------
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const edges = pts => pts.map((a, i) => { const b = pts[(i + 1) % pts.length], len = dist(a, b) || 1; return { a, b, len, u: [(b[0] - a[0]) / len, (b[1] - a[1]) / len] }; });
const box = pts => { const x = pts.map(p => p[0]), z = pts.map(p => p[1]); return { x0: Math.min(...x), x1: Math.max(...x), z0: Math.min(...z), z1: Math.max(...z) }; };
// the unit step from an edge into its room
function inward(r, e) { const m = [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], n = [-e.u[1], e.u[0]]; return inPoly(r.pts, m[0] + n[0] * .05, m[1] + n[1] * .05) ? n : [-n[0], -n[1]]; }
// n places spread over a room; `shift` moves the second layer (fans) away from the first (lights)
export function spread(r, n, shift = 0) {
  if (n < 1) return [];
  const b = box(r.pts), w = b.x1 - b.x0, d = b.z1 - b.z0;
  for (let more = 0; more < 24; more++) {
    const m = n + more, nx = Math.max(1, Math.min(m, Math.round(Math.sqrt(m * w / (d || 1))))), nz = Math.ceil(m / nx), out = [];
    for (let j = 0; j < nz; j++) { const inRow = Math.min(nx, m - j * nx); for (let i = 0; i < inRow; i++) { const x = b.x0 + (i + .5 + shift) * w / (inRow + shift * 2), z = b.z0 + (j + .5 + shift) * d / (nz + shift * 2); if (inPoly(r.pts, x, z) && !(r.skip || []).some(p => inPoly(p, x, z))) out.push([x, z]); } }
    if (out.length >= n) return Array.from({ length: n }, (_, i) => out[Math.floor((i + .5) * out.length / n)]);
  }
  return [r.c];
}
// places along the walls, clear of doors
function onWalls(r, n, doors, inset = .14, from = .5) {
  const E = edges(r.pts), total = E.reduce((a, e) => a + e.len, 0), out = [];
  for (let i = 0; i < n * 3 && out.length < n; i++) {
    let at = ((i + from) / n % 1) * total, e = E[0];
    for (e of E) { if (at <= e.len) break; at -= e.len; }
    const p = [e.a[0] + e.u[0] * at, e.a[1] + e.u[1] * at], k = inward(r, e), q = [p[0] + k[0] * inset, p[1] + k[1] * inset];
    if (!doors.some(d => dist(d.at, p) < d.width / 2 + .2) && !out.some(o => dist(o, q) < .4)) out.push(q);
  }
  return out;
}

// The rooms of one floor. A main-building floor with little drawn on it also counts as one open room.
export function roomsOn(s, e, level) {
  const M = e.M, rooms = M.rooms.filter(r => r.level === level);
  if (M.main && level < M.nMain) {
    const W = s.W, L = s.L, drawn = rooms.filter(r => r.inside);
    if (drawn.reduce((a, r) => a + r.area, 0) < W * L * .6) rooms.push({ id: 'floor', name: M.levels[level].name, kind: M.levels[level].stilt ? 'parking' : s.use === 'warehouse' || s.use === 'workshop' ? 'machine' : 'hall', level, inside: true, open: true, c: [0, 0],
      pts: [[-W / 2, L / 2], [W / 2, L / 2], [W / 2, -L / 2], [-W / 2, -L / 2]], skip: drawn.map(r => r.pts), area: Math.max(1, W * L - drawn.reduce((a, r) => a + r.area, 0)) });
  }
  return rooms;
}
// the walls of a room that face the open air, longest first
function outsideEdges(s, e, r, rooms) {
  const M = e.M, W = s.W, L = s.L;
  return edges(r.pts).filter(q => q.len > .5).map(q => { const k = inward(r, q), p = [(q.a[0] + q.b[0]) / 2 - k[0] * .4, (q.a[1] + q.b[1]) / 2 - k[1] * .4];
    const shut = rooms.some(o => o !== r && !o.open && inPoly(o.pts, ...p)) || (M.main && r.level < M.nMain && Math.abs(p[0]) < W / 2 - .05 && Math.abs(p[1]) < L / 2 - .05);
    return { ...q, k, shut }; }).sort((a, b) => a.shut - b.shut || b.len - a.len);
}
const onEdge = (q, t, out = 0) => [q.a[0] + (q.b[0] - q.a[0]) * t - q.k[0] * out, q.a[1] + (q.b[1] - q.a[1]) * t - q.k[1] * out];
const doorsOn = (e, level) => e.M.openings.filter(o => o.level === level && o.door && !o.loose && o.at);
const roomDoors = (r, doors) => doors.filter(d => edges(r.pts).some(q => { const t = (d.at[0] - q.a[0]) * q.u[0] + (d.at[1] - q.a[1]) * q.u[1]; return t > -.1 && t < q.len + .1 && Math.abs((d.at[0] - q.a[0]) * q.u[1] - (d.at[1] - q.a[1]) * q.u[0]) < .3; }));
const cooledType = s => ['split', 'cassette', 'ducted', 'vrf'].includes(s.cooling);
// rooms that get air conditioning: the largest first, until the share asked for is covered
export function cooledRooms(s, rooms) {
  if (!cooledType(s) || !(s.cooledPct > 0)) return [];
  const can = rooms.filter(r => !['toilet', 'wash', 'store', 'stair', 'parking', 'kitchen', 'electrical', 'finished'].includes(r.kind)).sort((a, b) => b.area - a.area), need = can.reduce((a, r) => a + r.area, 0) * s.cooledPct / 100;
  let got = 0; return can.filter(r => { if (got >= need - .5) return false; got += r.area; return true; });
}
const fixturesOn = (e, level) => e.M.furniture.filter(f => f.level === level && WATER.includes(f.type));
// wet rooms with nothing drawn in them still need a water point and an outlet
function wetPoints(e, level, rooms) {
  const list = fixturesOn(e, level).map(f => ({ at: [f.x, f.z], f: f.type }));
  for (const r of rooms) if (['toilet', 'kitchen', 'wash'].includes(r.kind) && !list.some(p => inPoly(r.pts, ...p.at))) list.push({ at: r.c, f: r.kind === 'kitchen' ? 'sink' : r.kind === 'wash' ? 'basin' : 'wc' });
  return list;
}
// one riser and one pair of stacks for each building, in the same place on every floor
function shafts(s, e) {
  const M = e.M, groups = new Map();
  for (let L = 0; L < M.levels.length; L++) {
    const rooms = roomsOn(s, e, L);
    for (const p of wetPoints(e, L, rooms)) {
      const r = rooms.find(r => !r.open && inPoly(r.pts, ...p.at)) || rooms.find(r => inPoly(r.pts, ...p.at));
      const key = M.main && Math.abs(p.at[0]) <= s.W / 2 && Math.abs(p.at[1]) <= s.L / 2 ? 'main' : r?.id || 'yard';
      let g = groups.get(key); if (!g) groups.set(key, g = { key, room: r, rooms, soil: false, waste: false, levels: new Set() });
      g.levels.add(L); if (SOIL.includes(p.f)) g.soil = true; else g.waste = true;
    }
  }
  for (const g of groups.values()) {
    const r = g.room && !g.room.open ? g.room : null;
    if (r) { const q = outsideEdges(s, e, r, g.rooms)[0]; g.riser = onEdge(q, .12, -.18); g.sstack = onEdge(q, .78, -.18); g.wstack = onEdge(q, .9, -.18); g.out = q; }
    else { const x = s.W / 2 - .35, z = -s.L / 2 + .35; g.riser = [x - 1.2, z]; g.sstack = [x - .5, z]; g.wstack = [x, z]; g.out = { a: [s.W / 2, -s.L / 2], b: [s.W / 2, -s.L / 2 + 2], k: [-1, 0] }; }
  }
  return [...groups.values()];
}

// ---------- the automatic layouts ----------
const AUTO = {
  elec(s, e, level, rooms, add) {
    const M = e.M, doors = doorsOn(e, level), [, , lumen] = LIGHTS[s.lightType], cooled = new Set(cooledRooms(s, rooms).map(r => r.id)), stilt = M.levels[level].stilt;
    for (const r of rooms) {
      const a = r.area, dim = ['toilet', 'store', 'stair', 'parking', 'wash'].includes(r.kind), own = roomDoors(r, doors);
      if (a < 1) continue;
      for (const p of spread(r, Math.min(PER_ROOM, Math.max(1, Math.ceil(s.lux * (dim ? .5 : 1) * a / (lumen * .5)))))) add('light', p);
      if (!['toilet', 'parking', 'stair', 'wash', 'electrical'].includes(r.kind) && !stilt) {
        if (s.fanType === 'ceiling' || s.fanType === 'hvls') for (const p of spread(r, Math.min(40, Math.max(1, Math.ceil(a / (s.fanType === 'hvls' ? 180 : 13)))), .3)) add('fan', p);
        if (s.fanType === 'wall') for (const p of onWalls(r, Math.min(30, Math.ceil(a / 20)), own, .14, .25)) add('wfan', p);
      }
      if (r.open) add('swb', [-s.W / 2 + .2, s.L / 2 - 1.6]);
      else if (own.length) for (const d of own.slice(0, 2)) { const side = [1, -1].map(k => [d.at[0] + d.ux * k * (d.width / 2 + .25), d.at[1] + d.uz * k * (d.width / 2 + .25)]), toward = [r.c[0] - d.at[0], r.c[1] - d.at[1]], n = [-d.uz, d.ux], k = n[0] * toward[0] + n[1] * toward[1] < 0 ? -1 : 1;
        const spot = side.map(p => [p[0] + n[0] * k * .16, p[1] + n[1] * k * .16]).find(p => inPoly(r.pts, ...p)); if (spot) add('swb', spot); }
      else add('swb', onWalls(r, 1, [], .14, .1)[0] || r.c);
      if (!['toilet', 'wash', 'parking', 'stair'].includes(r.kind)) for (const p of onWalls(r, Math.min(30, Math.max(1, Math.round(a / 12))), own)) add('s6', p);
      const heavy = (r.kind === 'kitchen' ? 2 : 0) + (r.kind === 'machine' ? Math.min(12, Math.ceil(a / 30)) : 0) + (r.kind === 'toilet' && s.hotWater === 'electric' ? 1 : 0) + (cooled.has(r.id) && s.cooling === 'split' ? Math.max(1, Math.ceil(a * SQFT / TON[s.use] / 1.5)) : 0);
      for (const p of onWalls(r, Math.min(24, heavy), own, .14, .8)) add('s16', p);
      if (['living', 'bedroom', 'entrance', 'cash'].includes(r.kind)) for (const p of onWalls(r, 1, own, .14, .3)) add('data', p);
      for (const f of M.furniture.filter(f => f.level === level && (f.type === 'desk' || f.type === 'reception') && inPoly(r.pts, f.x, f.z) && !(r.skip || []).some(k => inPoly(k, f.x, f.z))).slice(0, 40)) add('data', [f.x + .25, f.z]);
      if (s.fireAlarm && !['toilet', 'wash'].includes(r.kind)) for (const p of spread(r, Math.min(20, Math.ceil(a / 60)), .6)) add('smoke', p);
    }
    if (!rooms.length) return;
    const main = M.main && level < M.nMain;
    add('db', main ? [-s.W / 2 + .75, s.L / 2 - .7] : onWalls(rooms[0], 1, doors, .2, .05)[0] || rooms[0].c);
    if (level === 0 && s.cctv > 0) { const b = main ? { x0: -s.W / 2, x1: s.W / 2, z0: -s.L / 2, z1: s.L / 2 } : box(rooms.flatMap(r => r.pts)), around = [[b.x0, b.z1], [b.x1, b.z1], [b.x1, b.z0], [b.x0, b.z0]];
      for (let i = 0; i < Math.min(40, s.cctv); i++) { const a = around[i % 4], q = around[(i + 1) % 4], t = Math.floor(i / 4) / (Math.floor((s.cctv - 1) / 4) + 1); add('cam', [a[0] + (q[0] - a[0]) * t, a[1] + (q[1] - a[1]) * t]); } }
  },
  hvac(s, e, level, rooms, add) {
    const M = e.M; if (M.levels[level].stilt) return;
    const cooled = cooledRooms(s, rooms);
    let vrf = null;
    for (const r of cooled) {
      const tr = r.area * SQFT / TON[s.use], out = outsideEdges(s, e, r, rooms)[0];
      if (s.cooling === 'ducted') { add('ahu', onEdge(out, .15, -.5)); for (const p of spread(r, Math.min(PER_ROOM, Math.max(2, Math.ceil(r.area / 15))))) add('sup', p); add('ret', onEdge(out, .45, -.35)); add('odu', onEdge(out, .15, .7)); continue; }
      const n = Math.min(16, Math.max(1, Math.ceil(tr / { split: 1.5, cassette: 3, vrf: 2 }[s.cooling])));
      const places = s.cooling === 'split' ? Array.from({ length: n }, (_, i) => onEdge(out, (i + .5) / n, -.22)) : spread(r, n);
      places.forEach((p, i) => { add('idu', p); if (s.cooling !== 'vrf') add('odu', onEdge(out, (i + .5) / places.length, .65)); else vrf ||= onEdge(out, .5, .8); });
    }
    if (vrf) add('odu', vrf);
    for (const r of rooms) {
      const out = () => outsideEdges(s, e, r, rooms)[0];
      if (r.kind === 'toilet') add('exh', onEdge(out(), .5, -.08));
      if (r.kind === 'kitchen') { if (s.hood) { const f = M.furniture.find(f => f.level === level && ['stove', 'dum', 'tandoor'].includes(f.type) && inPoly(r.pts, f.x, f.z)); add('hood', f ? [f.x, f.z] : r.c); } add('exh', onEdge(out(), .3, -.08)); }
      if (['toilet', 'kitchen', 'wash', 'stair', 'parking'].includes(r.kind) || cooled.includes(r) || r.area < 6) continue;
      const height = M.levels[level].h || 3.3, count = (rate, cap) => Math.min(cap, Math.max(1, Math.ceil(r.area * height * rate / 5000)));
      if (s.vent === 'exhaust') { const q = out(), n = count(6, 12); for (let i = 0; i < n; i++) add('exh', onEdge(q, (i + .5) / n, -.08)); }
      if (s.vent === 'mechanical') { const q = out(), n = count(6, 8); for (let i = 0; i < n; i++) add('fresh', onEdge(q, (i + .5) / n, -.3)); }
      if (s.cooling === 'evap') { const q = out(), n = Math.min(12, Math.max(1, Math.ceil(r.area * height * 25 / 18000))); for (let i = 0; i < n; i++) add('cooler', onEdge(q, (i + .5) / n, .5)); }
    }
  },
  plumb(s, e, level, rooms, add) {
    const wet = wetPoints(e, level, rooms);
    for (const p of wet) add('tap', p.at, p.f);
    for (const g of shafts(s, e)) if ([...g.levels].some(L => L >= level)) add('riser', g.riser);
    const doors = doorsOn(e, level);
    for (const r of rooms) {
      if (r.open || !wet.some(p => inPoly(r.pts, ...p.at))) continue;
      const d = roomDoors(r, doors)[0]; if (d) add('valve', [d.at[0] + (r.c[0] - d.at[0]) * .25, d.at[1] + (r.c[1] - d.at[1]) * .25]);
      if (s.hotWater !== 'none' && wet.some(p => WARM.includes(p.f) && inPoly(r.pts, ...p.at)) && (r.kind === 'toilet' || r.kind === 'kitchen')) { const g = e.M.furniture.find(f => f.level === level && f.type === 'geyser' && inPoly(r.pts, f.x, f.z)); add('hw', g ? [g.x, g.z] : onWalls(r, 1, doors, .25, .65)[0] || r.c); }
    }
  },
  drain(s, e, level, rooms, add) {
    const M = e.M, wet = wetPoints(e, level, rooms), groups = shafts(s, e);
    for (const p of wet) add('out', p.at, p.f);
    for (const r of rooms) if (!r.open && ['toilet', 'wash', 'kitchen'].includes(r.kind)) add('trap', [r.c[0] + .25, r.c[1] + .25]);
    for (const g of groups) if ([...g.levels].some(L => L >= level)) { if (g.soil) add('sstack', g.sstack); if (g.waste) add('wstack', g.wstack); }
    if (level || s.drainage === 'none' || !groups.length) return;
    for (const g of groups) add('ic', onEdge(g.out, .85, 1));
    if (groups.some(g => g.waste) && rooms.some(r => r.kind === 'kitchen')) { const r = rooms.find(r => r.kind === 'kitchen'); add('gtrap', onEdge(outsideEdges(s, e, r, rooms)[0], .5, .6)); }
    // towards the front, beside the building
    const b = box([...rooms.flatMap(r => r.pts), ...groups.map(g => g.riser)]);
    add('end', M.main ? [s.W / 2 + 1.2, s.L / 2 + 2] : [b.x1 - 1.5, b.z1 + 2.5]);
  },
};

// The points of one layout on one floor: your own if you have changed them, otherwise the automatic ones.
export function pointsFor(s, e, level, kind) {
  const own = s.mep.own[`${kind}:${level}`], M = e.M;
  if (own) return { own: true, list: own.map(p => { const [x, z] = M.frame.model(p.x, p.y); return { id: p.id, t: p.t, x, z, ...(p.f ? { f: p.f } : {}) }; }) };
  const list = []; if (!M.levels[level]) return { own: false, list };
  const add = (t, p, f) => { if (p && list.length < CAP && Number.isFinite(p[0]) && Number.isFinite(p[1])) list.push({ id: `a${list.length}`, t, x: p[0], z: p[1], ...(f ? { f } : {}) }); };
  AUTO[kind](s, e, level, roomsOn(s, e, level), add);
  return { own: false, list };
}
// the same points as they are saved once you change them
export const keepPoints = (e, list) => list.map(p => { const q = e.M.frame.plot(p.x, p.z); return { id: p.id.startsWith('a') && p.id.length < 6 ? newId() : p.id, t: p.t, x: q.x, y: q.y, ...(p.f ? { f: p.f } : {}) }; });

// ---------- runs ----------
const elbow = (a, b) => Math.abs(a[0] - b[0]) < .02 || Math.abs(a[1] - b[1]) < .02 ? [a, b] : [a, [b[0], a[1]], b];
const near = (from, list) => list.reduce((best, p) => !best || dist(from, [p.x, p.z]) < dist(from, [best.x, best.z]) ? p : best, null);
const at = p => [p.x, p.z];
// visit points one after the other, always going to the nearest one next
function chain(start, list) { const left = [...list], out = [start]; let here = start; while (left.length) { const p = near(here, left); left.splice(left.indexOf(p), 1); here = at(p); out.push(here); } return out; }
const along = path => path.slice(1).flatMap((b, i) => elbow(path[i], b).slice(i ? 1 : 0));

export function routes(s, e, level, kind, list = pointsFor(s, e, level, kind).list) {
  const rooms = roomsOn(s, e, level), runs = [], circuits = [], of = (...t) => list.filter(p => t.includes(p.t));
  const roomOf = p => rooms.find(r => !r.open && inPoly(r.pts, p.x, p.z)) || rooms.find(r => r.open) || null;
  // a floor on which you have drawn your own runs keeps only those
  const drawn = new Set(e.M.runs.filter(r => r.level === level).map(r => r.use));
  const run = (type, pts, tag) => { if (pts.length > 1 && !drawn.has(RUNS[type][4])) runs.push({ type, pts, tag }); };
  if (kind === 'elec') {
    const db = of('db')[0]; if (!db) return { runs, circuits };
    const watts = { light: LIGHTS[s.lightType][1], fan: 70, wfan: 60, s6: 80, smoke: 5, cam: 15, data: 5 };
    const byRoom = new Map(); for (const p of of('light', 'fan', 'wfan', 's6')) { const k = roomOf(p)?.id || ''; if (!byRoom.has(k)) byRoom.set(k, []); byRoom.get(k).push(p); }
    // lighting circuits: up to 10 points or 800 W each
    let group = [], load = 0, n = 0;
    const close = () => { if (!group.length) return; const name = `L${++n}`, sw = near(group[0] && at(group[0]), of('swb')), from = sw && dist(at(sw), at(group[0])) < 30 ? at(sw) : at(db);
      if (from[0] !== db.x || from[1] !== db.z) run('feed', elbow(at(db), from), name);
      run('switch', chain(from, group), name); circuits.push({ name, points: group.length, watts: load }); group = []; load = 0; };
    for (const items of byRoom.values()) { for (const p of items) { if (group.length >= 10 || load + watts[p.t] > 800) close(); group.push(p); load += watts[p.t]; } if (group.length >= 6) close(); }
    close();
    // power circuits: two 16 A sockets each
    const heavy = [...of('s16')]; let k = 0;
    while (heavy.length) { const a = heavy.shift(), b = near(at(a), heavy); if (b) heavy.splice(heavy.indexOf(b), 1); const name = `P${++k}`; run('power', along([at(db), at(a), ...(b ? [at(b)] : [])]), name); circuits.push({ name, points: b ? 2 : 1, watts: (b ? 2 : 1) * 1500 }); }
  }
  if (kind === 'hvac') {
    // each indoor unit takes its own outdoor unit while there are enough; VRF units share
    const outs = of('odu'), ins = of('idu', 'ahu'), pair = new Map(), taken = new Set();
    if (s.cooling !== 'vrf') for (const [p, o] of ins.flatMap(p => outs.map(o => [p, o])).sort((a, b) => dist(at(a[0]), at(a[1])) - dist(at(b[0]), at(b[1])))) if (!pair.has(p) && !taken.has(o)) { pair.set(p, o); taken.add(o); }
    for (const p of ins) { const o = pair.get(p) || near(at(p), outs); if (o) run('ref', elbow(at(p), at(o))); }
    const units = of('ahu'); const served = new Map();
    for (const p of of('sup')) { const u = near(at(p), units.filter(u => roomOf(u) === roomOf(p))) || near(at(p), units); if (!u) continue; if (!served.has(u)) served.set(u, []); served.get(u).push(p); }
    for (const [u, sup] of served) {
      const xs = sup.map(p => p.x), zs = sup.map(p => p.z), wide = Math.max(...xs) - Math.min(...xs) >= Math.max(...zs) - Math.min(...zs), i = wide ? 0 : 1, mid = (wide ? zs : xs).reduce((a, b) => a + b, 0) / sup.length;
      const ends = sup.map(p => at(p)[i]).concat(at(u)[i]), T = v => wide ? [v, mid] : [mid, v];
      run('duct', [at(u), T(at(u)[i]), T(Math.min(...ends))]); run('duct', [T(at(u)[i]), T(Math.max(...ends))]);
      for (const p of sup) if (Math.abs(at(p)[1 - i] - mid) > .05) run('duct', [T(at(p)[i]), at(p)]);
    }
  }
  if (kind === 'plumb') {
    const risers = of('riser');
    for (const p of of('tap', 'hw')) { const r = near(at(p), risers); if (r) run('cold', elbow(at(r), at(p))); }
    for (const h of of('hw')) for (const p of of('tap').filter(p => WARM.includes(p.f || 'basin') && roomOf(p) === roomOf(h))) run('hot', elbow([h.x + .1, h.z + .1], [p.x + .1, p.z + .1]));
  }
  if (kind === 'drain') {
    const soil = of('sstack'), waste = of('wstack'), traps = of('trap'), ics = of('ic'), end = of('end')[0];
    for (const p of of('out')) {
      if (SOIL.includes(p.f)) { const t = near(at(p), soil); if (t) run('soil', elbow(at(p), at(t))); continue; }
      const trap = near(at(p), traps.filter(t => roomOf(t) === roomOf(p))), t = trap || near(at(p), waste); if (t) run('waste', elbow(at(p), at(t)));
    }
    for (const p of traps) { const t = near(at(p), waste) || near(at(p), soil); if (t) run('waste', elbow(at(p), at(t))); }
    for (const t of [...soil, ...waste, ...of('gtrap')]) { const c = near(at(t), ics); if (c) run(t.t === 'sstack' ? 'soil' : 'waste', elbow(at(t), at(c))); }
    // the chambers run one into the next, ending at the outfall
    if (end && ics.length) { const order = [...ics].sort((a, b) => dist(at(b), at(end)) - dist(at(a), at(end))); order.forEach((c, i) => run('sewer', elbow(at(c), at(order[i + 1] || end)))); }
  }
  return { runs, circuits };
}
export const lengthOf = pts => pts.slice(1).reduce((a, p, i) => a + dist(pts[i], p), 0);

// counts and plan lengths of one layout on one floor
export function tally(s, e, level, kind) {
  const P = pointsFor(s, e, level, kind), R = routes(s, e, level, kind, P.list), count = {}, len = {};
  for (const p of P.list) count[p.t] = (count[p.t] || 0) + 1;
  for (const r of R.runs) len[r.type] = (len[r.type] || 0) + lengthOf(r.pts);
  return { own: P.own, list: P.list, runs: R.runs, circuits: R.circuits, count, len };
}
export function note(s, kind) {
  return { elec: `${LIGHTS[s.lightType][0]} for about ${s.lux} lux. Circuits are grouped at 10 points or 800 W, and 2 power sockets (commonly quoted IS 732 limits).`,
    hvac: `${OPTS.cooling[s.cooling]}; ${OPTS.vent[s.vent].toLowerCase()}. Unit and duct sizes are not worked out.`,
    plumb: 'Pipe sizes, tank levels and pressures are not worked out.', drain: 'Slopes, levels, pipe sizes and vent pipes are not worked out. Rainwater is on the roof drainage sheet.' }[kind];
}

// ---------- symbols ----------
export function mark(D, kind, t, x, z) {
  const u = D.u, layer = kind === 'elec' ? 'ELEC' : kind === 'hvac' ? 'HVAC' : 'PLUMB', c = kind === 'elec' ? 'elec' : kind === 'hvac' ? 'hvac' : 'plumb';
  const dot = (r, o = {}) => D.circle(layer, x, z, r * u, { stroke: c, fill: 'paper', w: 1.2, ...o });
  const line = (a, b, c2, d, o = {}) => D.line(layer, x + a * u, z + b * u, x + c2 * u, z + d * u, { stroke: c, w: 1, ...o });
  const rect = (w, h, o = {}) => D.rect(layer, x - w * u / 2, z - h * u / 2, w * u, h * u, { stroke: c, fill: 'paper', w: 1.2, ...o });
  const word = (text, size = 7, fill = c) => D.text(layer, x, z + size * .36 * u, text, { size, bold: true, fill });
  switch (t) {
    case 'light': dot(5.5); line(-3.8, -3.8, 3.8, 3.8); line(-3.8, 3.8, 3.8, -3.8); break;
    case 'fan': dot(2.5, { fill: c }); for (let i = 0; i < 3; i++) { const a = i * 2.094 - 1.571; line(0, 0, Math.cos(a) * 10, Math.sin(a) * 10, { w: 2 }); } break;
    case 'wfan': dot(7); word('WF', 6); break;
    case 'swb': rect(12, 8, { fill: c }); break;
    case 'db': rect(20, 11, { fill: 'ink', stroke: 'ink' }); word('DB', 7.5, 'paper'); break;
    case 's6': dot(4); line(0, -8, 0, -4); break;
    case 's16': dot(5.5, { stroke: 'accent' }); line(0, -10, 0, -5.5, { stroke: 'accent' }); word('16', 6, 'accent'); break;
    case 'data': D.poly(layer, [[x, z - 6 * u], [x + 6 * u, z + 5 * u], [x - 6 * u, z + 5 * u]], { stroke: c, fill: 'paper', w: 1.2 }); break;
    case 'cam': rect(11, 8); D.poly(layer, [[x + 5.5 * u, z], [x + 10 * u, z - 4 * u], [x + 10 * u, z + 4 * u]], { fill: c, stroke: null }); break;
    case 'smoke': dot(6, { dash: [2, 2] }); word('S', 7); break;
    case 'idu': rect(22, 9, { fill: 'glass' }); word('AC', 7); break;
    case 'odu': rect(16, 13); dot(4); break;
    case 'ahu': rect(22, 16, { fill: 'glass' }); word('AHU', 6.5); break;
    case 'sup': rect(11, 11); line(-5.5, -5.5, 5.5, 5.5); line(-5.5, 5.5, 5.5, -5.5); break;
    case 'ret': rect(11, 11); for (const v of [-3, 0, 3]) line(-5.5, v, 5.5, v); break;
    case 'cooler': rect(15, 15, { fill: 'glass' }); word('CL', 7); break;
    case 'exh': dot(7); word('EX', 6); break;
    case 'hood': rect(24, 14, { dash: [4, 2] }); word('HOOD', 6); break;
    case 'fresh': dot(7); word('FA', 6); break;
    case 'riser': dot(8, { fill: c }); word('R', 8, 'paper'); break;
    case 'tap': dot(4); line(-4, 0, 4, 0); break;
    case 'hw': dot(7, { stroke: 'accent' }); word('WH', 6, 'accent'); break;
    case 'valve': D.poly(layer, [[x - 6 * u, z - 4 * u], [x + 6 * u, z + 4 * u], [x + 6 * u, z - 4 * u], [x - 6 * u, z + 4 * u]], { stroke: c, fill: 'paper', w: 1.1 }); break;
    case 'out': dot(3, { fill: c }); break;
    case 'trap': rect(10, 10); dot(2.5); break;
    case 'sstack': dot(8, { fill: 'ink', stroke: 'ink' }); word('SS', 6.5, 'paper'); break;
    case 'wstack': dot(8, { stroke: 'ink' }); word('WS', 6.5, 'ink'); break;
    case 'gtrap': rect(18, 11); word('GT', 7); break;
    case 'ic': rect(13, 13, { stroke: 'ink' }); line(-6.5, -6.5, 6.5, 6.5, { stroke: 'ink' }); break;
    case 'end': rect(34, 18, { stroke: 'ink', fill: 'fill' }); word('OUTFALL', 6, 'ink'); break;
  }
}
