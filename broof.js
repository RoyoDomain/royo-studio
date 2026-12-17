// Roofs of separate rooms, and roofs laid over several rooms at once. Everything is in model coordinates.
import { D2R, pointIn, area as ringArea } from './geo.js';
import { gutter, withPipes, along } from './drain.js';
import { roofPlane, fallVec, newId } from './blocks.js';

export const ROOFKINDS = { slope: 'One slope', gable: 'Two slopes', flat: 'Flat' };
const num = (v, a, b, d) => { v = parseFloat(v); return Number.isFinite(v) ? Math.round(Math.min(b, Math.max(a, v)) * 1000) / 1000 : d; };

export function cleanRoofGroups(list) {
  const used = new Set(), out = [];
  for (const g of Array.isArray(list) ? list : []) {
    if (!g || typeof g !== 'object') continue;
    const rooms = (Array.isArray(g.rooms) ? g.rooms : []).map(String).filter(id => !used.has(id)).slice(0, 60); if (!rooms.length) continue;
    rooms.forEach(id => used.add(id));
    const eave = num(g.eave, 1.8, 18, 3.6);
    out.push({ id: String(g.id || newId()).slice(0, 24), name: String(g.name || `Roof ${out.length + 1}`).slice(0, 30), rooms, kind: Object.hasOwn(ROOFKINDS, g.kind) ? g.kind : 'slope',
      fall: num(((+g.fall % 360) + 360) % 360, 0, 360, 0), eave, top: Math.max(eave, num(g.top, 1.8, 20, eave + .6)), hull: !!g.hull, colour: /^#[0-9a-f]{6}$/i.test(g.colour) ? g.colour : '#4a5258' });
  }
  return out.slice(0, 30);
}

export function hull(points) {
  const P = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (P.length < 3) return P;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = list => { const h = []; for (const p of list) { while (h.length > 1 && cross(h[h.length - 2], h[h.length - 1], p) <= 1e-9) h.pop(); h.push(p); } h.pop(); return h; };
  return [...half(P), ...half([...P].reverse())];
}
// the part of an outline where f(point) >= 0
function clip(pts, f) {
  const out = [];
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], a = f(p), b = f(q); if (a >= 0) out.push(p); if ((a > 0 && b < 0) || (a < 0 && b > 0)) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } });
  return out;
}
// where along p→r the ridge crosses, as a fraction, or null
export function ridgeAt(plane, p, r) {
  if (plane.kind !== 'gable') return null;
  const a = plane.P(p) - plane.mid, b = plane.P(r) - plane.mid;
  return a * b < -1e-6 ? a / (a - b) : null;
}

// plot direction (x right, y back) into model direction (x right, z front)
const modelDir = (frame, dx, dy) => { const a = frame.model(0, 0), b = frame.model(dx, dy), n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / n, (b[1] - a[1]) / n]; };

// rooms: [{ b, pts (model), y (floor), level, covered }]. Returns { roofs, planes: Map(room id → plane with Hm) }
export function roomRoofs(s, frame, rooms, plinth) {
  const roofs = [], planes = new Map(), groups = s.roofGroups || [];
  const done = new Set();
  const add = (plane, base, pts, extra) => {
    const Hm = (x, z) => base + plane.H(x, z);
    const parts = plane.kind === 'gable' ? [clip(pts, p => plane.mid - plane.P(p)), clip(pts, p => plane.P(p) - plane.mid)].filter(q => q.length >= 3) : [pts];
    return { ...extra, kind: plane.kind, pts, plane, Hm, base, faces: parts.map(q => q.map(([x, z]) => [x, Hm(x, z), z])), heights: pts.map(([x, z]) => Hm(x, z)), eave: base + plane.eave, top: base + plane.top };
  };
  for (const g of groups) {
    const list = rooms.filter(q => g.rooms.includes(q.b.id) && !done.has(q.b.id)); if (!list.length) continue;
    const all = list.flatMap(q => q.pts), base = list[0].y, outline = g.hull ? hull(all) : all;
    const a = g.fall * D2R, dir = modelDir(frame, Math.sin(a), -Math.cos(a));
    const plane = roofPlane(g.kind, g.eave, g.top, outline, dir);
    for (const q of list) { done.add(q.b.id); planes.set(q.b.id, { ...plane, Hm: (x, z) => base + plane.H(x, z), dir, group: g.id }); }
    const info = { group: g.id, name: g.name, colour: g.colour, level: Math.max(...list.map(q => q.level)), y: base, dir, rooms: list.map(q => q.b.id) };
    if (g.hull) roofs.push(add(plane, base, outline, { ...info, block: null, b: { name: g.name } }));
    else for (const q of list) if (!q.covered) roofs.push(add(plane, base, q.pts, { ...info, block: q.b.id, b: q.b, level: q.level }));
  }
  for (const q of rooms) {
    const b = q.b; if (done.has(b.id) || b.roof === 'open') continue;
    // the room's own directions, turned onto the plot and then into the model
    const [fx, fy] = fallVec(b.fall || 0), c = Math.cos(b.rot * D2R), n = Math.sin(b.rot * D2R), dir = modelDir(frame, fx * c - fy * n, fx * n + fy * c);
    const plane = roofPlane(b.roof, b.h, b.h2, q.pts, dir);
    planes.set(b.id, { ...plane, Hm: (x, z) => q.y + plane.H(x, z), dir });
    if (!q.covered) roofs.push(add(plane, q.y, q.pts, { block: b.id, level: q.level, colour: b.colour, y: q.y, b, dir, rooms: [b.id], name: b.name }));
  }
  return { roofs, planes };
}

// Gutters along the low edges, with downpipes. Edges shared inside one roof carry none.
export function gutters(roofs, plinth, drain = null, over = .3) {
  const list = [], loose = new Map(), group = r => r.group || r;
  for (const r of roofs) {
    if (r.kind === 'flat') continue;
    const same = roofs.filter(o => o !== r && o.group && o.group === r.group);
    r.faces.forEach((face, fi) => {
      const flat = face.map(p => ({ x: p[0], y: p[2] })), here = [];
      face.forEach((p, i) => {
        const q = face[(i + 1) % face.length], len = Math.hypot(q[0] - p[0], q[2] - p[2]); if (len < .4) return;
        let nx = (q[2] - p[2]) / len, nz = -(q[0] - p[0]) / len; const mx = (p[0] + q[0]) / 2, mz = (p[2] + q[2]) / 2;
        if (pointIn(flat, mx + nx * .05, mz + nz * .05)) { nx = -nx; nz = -nz; }
        const down = r.plane.P([nx, nz]);
        // water leaves this edge: with two slopes either way out counts, as long as the edge is on that side
        const side = r.kind === 'gable' ? Math.sign(r.plane.P([mx, mz]) - r.plane.mid) : 1;
        if (down * side < .5) return;
        if (same.some(o => pointIn(o.pts.map(([x, y]) => ({ x, y })), mx + nx * .2, mz + nz * .2))) return;
        const a = [p[0] + nx * over, p[1] - .06, p[2] + nz * over], b = [q[0] + nx * over, q[1] - .06, q[2] + nz * over];
        const g = gutter(`${r.block || r.group || r.name}:${fi}:${i}`, a, b, { level: r.level, roof: group(r), pa: [p[0] + nx * .09, p[1], p[2] + nz * .09], pb: [q[0] + nx * .09, q[1], q[2] + nz * .09] });
        const n = Math.max(1, Math.ceil(len / 7));
        // starting positions, the same as earlier versions
        withPipes(g, drain, Array.from({ length: n }, (_, k) => n === 1 ? .04 : k / (n - 1) * .92 + .04));
        here.push(g);
      });
      const area = ringArea(flat), total = here.reduce((x, g) => x + g.len, 0);
      if (!here.length) loose.set(group(r), (loose.get(group(r)) || 0) + area);
      for (const g of here) { g.area += area * g.len / total + over * g.len; list.push(g); }
    });
  }
  // a slope with no low edge of its own drains over its neighbour: share it among the gutters of the same roof
  for (const [key, area] of loose) { const to = list.filter(g => g.roof === key), total = to.reduce((x, g) => x + g.len, 0); for (const g of to) g.area += area * g.len / total; }
  const runs = list.map(g => ({ a: g.a, b: g.b, level: g.level, len: g.len }));
  const pipes = list.flatMap(g => g.ts.map(t => { const at = along(g, t); return { x: at[0], z: at[2], y1: at[1] - .1, y0: -plinth + .1, level: g.level }; }));
  for (const g of list) delete g.roof;
  return { runs, pipes, list };
}
