// Plot geometry, building fit, site blocks, terrain and where outdoor items go.
import { D2R, signedArea, bbox, centroid, pointIn, segDist, edgeDist, segCross, isSimple, overlap, contains, area as ringArea, fromSides } from './geo.js';
import { toPlotPts, blockInfo, AREAS, triOK } from './blocks.js';
import { surface, pad } from './terrain.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Plot corners as [x, y], counter-clockwise, with the front side first.
export function plotPoly(s) {
  if (s.plotShape === 'rect') return [[0, 0], [s.plotW, 0], [s.plotW, s.plotD], [0, s.plotD]];
  if (s.plotShape === 'tri') {
    const a = s.triA, b = s.triB, c = s.triC; // a front, b left, c right
    if (a + b <= c || a + c <= b || b + c <= a) return null;
    const x = (a * a + b * b - c * c) / (2 * a), y = Math.sqrt(Math.max(0, b * b - x * x));
    return [[0, 0], [a, 0], [x, y]];
  }
  if (s.plotShape === 'poly') {
    const p = s.plotPts || []; if (p.length < 3 || !isSimple(p)) return null;
    const f = ((s.frontEdge % p.length) + p.length) % p.length;
    return [...p.slice(f), ...p.slice(0, f)].map(q => [q.x, q.y]);
  }
  return null;
}
export const polyArea = P => Math.abs(P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
const ring = P => P.map(([x, y]) => ({ x, y }));
const isConvex = P => P.every((p, i) => { const q = P[(i + 1) % P.length], r = P[(i + 2) % P.length]; return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]) >= -1e-7; });
// signed distance to each edge of a counter-clockwise polygon must be at least the setback
function edges(P, s) {
  return P.map((p, i) => { const q = P[(i + 1) % P.length], dx = q[0] - p[0], dy = q[1] - p[1], n = Math.hypot(dx, dy);
    return { p, nx: -dy / n, ny: dx / n, off: i === 0 ? s.setFront : s.setOther, ang: Math.atan2(dy, dx) }; });
}
const rectAt = (cx, cy, w, d, ang) => { const co = Math.cos(ang), si = Math.sin(ang); return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, y]) => [cx + x * co - y * si, cy + x * si + y * co]); };
// Is a shape inside the plot, with every plot side at least its setback away?
export function keepsSetbacks(P, shape, setFront, setOther) {
  const R = ring(P), S = shape;
  if (!S.every(p => pointIn(R, p.x, p.y) || edgeDist(R, p.x, p.y) < 1e-3)) return { inside: false, clear: false };
  let clear = true;
  for (let i = 0; i < R.length; i++) {
    const a = R[i], b = R[(i + 1) % R.length], off = i === 0 ? setFront : setOther;
    let d = Infinity;
    for (let j = 0; j < S.length; j++) { const p = S[j], q = S[(j + 1) % S.length]; if (segCross(a, b, p, q)) return { inside: false, clear: false }; d = Math.min(d, segDist(p.x, p.y, a, b), segDist(a.x, a.y, p, q), segDist(b.x, b.y, p, q)); }
    if (d < off - 2e-3) clear = false;
  }
  return { inside: true, clear };
}
const footOK = (P, corners, front, other) => { const r = keepsSetbacks(P, ring(corners), front, other); return r.inside && r.clear; };

// Convex plots: for one angle the allowed centre positions form a convex region, found exactly.
function convexFit(s, P) {
  const E = edges(P, s), xs = P.map(p => p[0]), ys = P.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const front = s.plotShape === 'poly' ? E[0].ang : 0;
  const turn = a => Math.abs(Math.atan2(Math.sin(a - front), Math.cos(a - front)));
  const angs = [...new Set(E.flatMap(e => [0, 1, 2, 3].map(k => +(((e.ang + k * Math.PI / 2) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)).toFixed(5))))];
  angs.sort((a, b) => turn(a) - turn(b));
  const place = (w, d, ang) => {
    const rel = rectAt(0, 0, w, d, ang);
    const need = E.map(e => ({ ...e, min: e.off - Math.min(...rel.map(r => r[0] * e.nx + r[1] * e.ny)) }));
    let poly = [[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY]];
    for (const e of need) {
      const f = p => (p[0] - e.p[0]) * e.nx + (p[1] - e.p[1]) * e.ny - e.min, out = [];
      poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], a = f(p), b = f(q);
        if (a >= -1e-6) out.push(p);
        if ((a > 1e-6 && b < -1e-6) || (a < -1e-6 && b > 1e-6)) { const t = a / (a - b); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); } });
      poly = out; if (!poly.length) return null;
    }
    // as close to the front side as possible, then centred on it
    const e0 = E[0], tx = e0.ny, ty = -e0.nx, depth = p => (p[0] - e0.p[0]) * e0.nx + (p[1] - e0.p[1]) * e0.ny, along = p => p[0] * tx + p[1] * ty;
    const near = Math.min(...poly.map(depth)), low = poly.filter(p => depth(p) < near + 1e-4);
    const mid = P.length === 4 && s.plotShape === 'rect' ? [(minX + maxX) / 2, 0] : [(P[0][0] + P[1][0]) / 2, (P[0][1] + P[1][1]) / 2];
    const c = s.plotShape === 'poly' ? along(mid) : along([(minX + maxX) / 2, 0]);
    const a = clamp(c, Math.min(...low.map(along)), Math.max(...low.map(along)));
    const base = low[0], k = a - along(base), x = base[0] + tx * k, y = base[1] + ty * k;
    return { cx: x, cy: y, ang, corners: rel.map(r => [x + r[0], y + r[1]]) };
  };
  const find = k => { for (const a of angs) { const r = place(s.W * k, (s.L + s.canopy) * k, a); if (r) return r; } return null; };
  let fit = find(1);
  // A garden front: if there is spare depth, step the building back so there is room for parking and entry.
  if (fit && turn(fit.ang) < 1e-4) {
    for (let extra = 8; extra >= .5; extra -= .5) { const E0 = E[0].off; E[0].off = E0 + extra; const r = place(s.W, s.L + s.canopy, fit.ang); E[0].off = E0; if (r) { fit = r; break; } }
  }
  let k = 1;
  if (!fit) { let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; find(m) ? lo = m : hi = m; } k = lo; }
  return { fit, shown: fit || find(k * 0.999), k };
}
// Plots with inward corners: search positions, nearest the front side first.
function searchFit(s, P) {
  const R = ring(P), E = edges(P, s), q = bbox(R), step = Math.max(.25, Math.max(q.x1 - q.x0, q.y1 - q.y0) / 70);
  const a = R[0], b = R[1], mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, e0 = E[0];
  const cells = [];
  for (let x = q.x0 + step / 2; x < q.x1; x += step) for (let y = q.y0 + step / 2; y < q.y1; y += step) if (pointIn(R, x, y)) cells.push({ x, y, room: edgeDist(R, x, y), depth: (x - e0.p[0]) * e0.nx + (y - e0.p[1]) * e0.ny, side: Math.hypot(x - mid.x, y - mid.y) });
  const order = [...cells].sort((p, r) => (p.depth - r.depth) * 1 + (p.side - r.side) * .35);
  const front = e0.ang, turn = v => Math.abs(Math.atan2(Math.sin(v - front), Math.cos(v - front)));
  const angs = [...new Set(E.flatMap(e => [0, 1, 2, 3].map(k => +(e.ang + k * Math.PI / 2).toFixed(4))))].sort((p, r) => turn(p) - turn(r)).filter((v, i, l) => l.findIndex(u => Math.abs(Math.atan2(Math.sin(u - v), Math.cos(u - v))) < .02) === i).slice(0, 20);
  const place = (k, ang, extra = 0) => {
    const w = s.W * k, d = (s.L + s.canopy) * k, need = Math.min(w, d) / 2 + Math.min(s.setFront, s.setOther) - 1e-3;
    for (const c of order) { if (c.room < need || c.depth < s.setFront + extra) continue; const corners = rectAt(c.x, c.y, w, d, ang); if (footOK(P, corners, s.setFront + extra, s.setOther)) return { cx: c.x, cy: c.y, ang, corners }; }
    return null;
  };
  const find = k => { for (const v of angs) { const r = place(k, v); if (r) return r; } return null; };
  let fit = find(1);
  if (fit && turn(fit.ang) < 1e-3) for (const extra of [8, 6, 4, 2]) { const r = place(1, fit.ang, extra); if (r) { fit = r; break; } }
  let k = 1, shown = fit;
  if (!fit) { let lo = 0, hi = 1; for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2, r = find(m); if (r) { lo = m; shown = r; } else hi = m; } k = lo; }
  return { fit, shown, k };
}
const memo = new Map();
export function fitSite(s) {
  const P = plotPoly(s); if (!P) return null;
  const key = JSON.stringify([s.plotShape, P, s.W, s.L, s.canopy, s.setFront, s.setOther, s.mainOn, s.mainPos]);
  let r = memo.get(key); if (r) return r;
  const area = polyArea(P), front = Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]);
  if (s.mainOn === false) { const c = centroid(ring(P)); r = { P, area, fit: null, shown: { cx: c.x, cy: c.y, ang: front, corners: [] }, k: 1, none: true }; }
  else if (s.mainPos) {
    const m = s.mainPos, ang = m.rot * D2R, corners = rectAt(m.x, m.y, s.W, s.L + s.canopy, ang), t = keepsSetbacks(P, ring(corners), s.setFront, s.setOther);
    const here = { cx: m.x, cy: m.y, ang, corners };
    r = { P, area, fit: here, shown: here, k: 1, manual: true, inside: t.inside, clear: t.clear };
  } else r = { P, area, ...(isConvex(P) ? convexFit(s, P) : searchFit(s, P)) };
  if (memo.size > 40) memo.clear();
  memo.set(key, r); return r;
}
// Compass bearing (degrees clockwise from north) that the front side of the plot faces.
export function plotFacing(s) {
  const P = plotPoly(s); const [a, b] = P ? [P[0], P[1]] : [[0, 0], [1, 0]];
  return ((s.north + Math.atan2(b[1] - a[1], -(b[0] - a[0])) / D2R) % 360 + 360) % 360;
}
// Links between plot coordinates and the 3D model (building at the origin, front toward +z).
export function frameFor(s, f = fitSite(s)) {
  const at = f?.fit || f?.shown;
  let cx = 0, cy = 0, ang = 0;
  if (at) { cx = at.cx; cy = at.cy; ang = at.ang; }
  else if (f) { const c = centroid(ring(f.P)); cx = c.x; cy = c.y; }
  else if (s.mainPos) { cx = s.mainPos.x; cy = s.mainPos.y; ang = s.mainPos.rot * D2R; }
  const half = s.mainOn === false ? 0 : s.canopy / 2, co = Math.cos(ang), si = Math.sin(ang);
  return {
    cx, cy, ang,
    model: (x, y) => { const dx = x - cx, dy = y - cy; return [dx * co + dy * si, -(-dx * si + dy * co) + half]; },
    plot: (x, z) => { const rx = x, ry = half - z; return { x: cx + rx * co - ry * si, y: cy + rx * si + ry * co }; },
    // model direction [x, z] pointing at a compass bearing
    toward: bearing => { const v = (bearing - s.north) * D2R, px = Math.sin(v), py = Math.cos(v); return [px * co + py * si, -(-px * si + py * co)]; },
  };
}
// Site blocks and areas, with positions checked against the main building and each other.
export function placements(s, f = fitSite(s), frame = frameFor(s, f)) {
  const W = s.W, L = s.L, main = s.mainOn !== false;
  const mainPts = main ? [[-W / 2, -L / 2], [W / 2, -L / 2], [W / 2, L / 2 + s.canopy], [-W / 2, L / 2 + s.canopy]].map(([x, z]) => frame.plot(x, z)) : null;
  const blocks = (s.blocks || []).map(b => {
    const info = blockInfo(b), plot = toPlotPts(b, info.local), pts = plot.map(p => frame.model(p.x, p.y));
    const inside = main && pts.every(([x, z]) => Math.abs(x) <= W / 2 + .08 && z >= -L / 2 - .08 && z <= L / 2 + .08);
    return { b, info, plot, pts, inside, clash: [] };
  });
  for (const k of blocks) {
    if (!k.inside && mainPts && overlap(k.plot, mainPts)) k.clash.push('the main building');
    for (const o of blocks) if (o !== k && o.inside === k.inside && (o.b.level || 0) === (k.b.level || 0) && overlap(k.plot, o.plot)) k.clash.push(o.b.name);
    if (f && !k.inside) { const r = keepsSetbacks(f.P, k.plot, s.setFront, s.setOther); k.outside = !r.inside; k.setback = r.inside && !r.clear; }
  }
  const areas = (s.areas || []).map(a => ({ a, plot: a.pts, pts: a.pts.map(p => frame.model(p.x, p.y)), size: ringArea(a.pts), outside: !!f && !contains(ring(f.P), a.pts, .3) }));
  return { blocks, areas, mainPts };
}

const SIZE = { car: [2.5, 5], truck: [3, 8], bike: [.9, 2.1], tree: [1.6, 1.6], shrub: [.7, .7], olight: [.4, .4], bench: [1.8, .7], tableset: [2.2, 2.2], fountain: [3, 3], pond: [3.4, 2.4], pergola: [3.6, 3], cabin: [2.2, 2.2], flag: [.6, .6], pylon: [1.8, .5], tank: [2.2, 2.2], dg: [2.4, 1.3], sump: [1.8, 1.8], rwh: [1, 1], septic: [2.4, 1.6] };
const BLOCKING = ['water', 'court', 'solar', 'road', 'parking', 'orchard', 'reserve'];
export function siteLayout(s, sv) {
  const f = fitSite(s), main = s.mainOn !== false, zFront = main ? s.L / 2 + s.canopy : 0, frame = frameFor(s, f), pl = placements(s, f, frame);
  let poly, real = false;
  if (f) { poly = f.P.map(([x, y]) => frame.model(x, y)); real = true; }
  else { // no usable plot: a working yard around everything, for the picture only
    const all = [...pl.blocks.flatMap(k => k.pts), ...pl.areas.flatMap(a => a.pts), ...(main ? [[-s.W / 2, -s.L / 2], [s.W / 2, zFront]] : [[-8, -8], [8, 8]])], xs = all.map(p => p[0]), zs = all.map(p => p[1]);
    const x0 = Math.min(...xs) - 6, x1 = Math.max(...xs) + 6, back = Math.min(...zs) - 6, front = Math.max(...zs) + 10;
    poly = [[x0, front], [x1, front], [x1, back], [x0, back]];
  }
  const R = poly.map(([x, y]) => ({ x, y }));
  const inside = (x, z, m) => pointIn(R, x, z) && edgeDist(R, x, z) >= m;
  const taken = main ? [[-s.W / 2 - .7, -s.L / 2 - .7, s.W / 2 + .7, zFront + .5]] : [];
  const shapes = [...pl.blocks.filter(k => !k.inside).map(k => ({ pts: k.pts, veh: true })), ...pl.areas.filter(a => BLOCKING.includes(a.a.kind)).map(a => ({ pts: a.pts, veh: a.a.kind !== 'parking', parking: a.a.kind === 'parking' }))]
    .map(o => { const r = o.pts.map(([x, y]) => ({ x, y })); return { ...o, r, q: bbox(r) }; });
  const [fa, fb] = [poly[0], poly[1]], flen = Math.hypot(fb[0] - fa[0], fb[1] - fa[1]);
  const gw = Math.min(s.gateW, flen * .6), mid = [(fa[0] + fb[0]) / 2, (fa[1] + fb[1]) / 2], dir = [(fb[0] - fa[0]) / flen, (fb[1] - fa[1]) / flen];
  const gate = { x: mid[0], z: mid[1], dx: dir[0], dz: dir[1], w: gw };
  const door = [0, zFront + .4], pathW = 1.8;
  const path = s.path && main ? [door, [gate.x, gate.z]] : null;
  if (path) { const steps = Math.ceil(Math.hypot(gate.x - door[0], gate.z - door[1])); for (let i = 0; i <= steps; i++) { const k = i / Math.max(1, steps), x = door[0] + (gate.x - door[0]) * k, z = door[1] + (gate.z - door[1]) * k, h = Math.max(pathW, s.gate ? gw * .6 : 0) / 2; taken.push([x - h, z - h, x + h, z + h]); } }
  const q0 = bbox(R), { x0, x1 } = q0, z0 = q0.y0, z1 = q0.y1;
  const step = Math.max(.6, Math.max(x1 - x0, z1 - z0) / 90), cells = [];
  for (let x = x0; x <= x1; x += step) for (let z = z0; z <= z1; z += step) if (inside(x, z, .2)) cells.push([x, z, edgeDist(R, x, z)]);
  const items = [], placed = {}, wanted = {};
  const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  const onShape = (r, vehicle) => shapes.some(o => {
    if (vehicle && o.parking) return false;
    if (r[2] < o.q.x0 || r[0] > o.q.x1 || r[3] < o.q.y0 || r[1] > o.q.y1) return false;
    const mx = (r[0] + r[2]) / 2, mz = (r[1] + r[3]) / 2;
    return [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]], [mx, mz], [mx, r[1]], [mx, r[3]], [r[0], mz], [r[2], mz]].some(([x, z]) => pointIn(o.r, x, z)) || o.r.some(p => p.x > r[0] && p.x < r[2] && p.y > r[1] && p.y < r[3]);
  });
  const parks = shapes.filter(o => o.parking), inPark = c => parks.some(o => pointIn(o.r, c[0], c[1]));
  function put(t, count, score, gap = .25) {
    wanted[t] = count; placed[t] = 0; if (!count) return;
    const vehicle = t === 'car' || t === 'bike' || t === 'truck';
    const [w, d] = SIZE[t], order = cells.map(c => [score(c) - (vehicle && parks.length && inPark(c) ? 1e6 : 0), c]).sort((a, b) => a[0] - b[0]);
    for (const spin of [false, true]) {
      const hw = (spin ? d : w) / 2, hd = (spin ? w : d) / 2;
      for (const [, [x, z]] of order) {
        if (placed[t] >= count) return;
        const r = [x - hw, z - hd, x + hw, z + hd];
        if (![[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]].every(([a, b]) => inside(a, b, .15))) continue;
        const pad = [r[0] - gap, r[1] - gap, r[2] + gap, r[3] + gap];
        if (taken.some(q => hit(pad, q)) || onShape(pad, vehicle)) continue;
        taken.push(r); items.push({ t, x, z, spin }); placed[t]++;
      }
      if (w === d) return;
    }
  }
  const dist = (c, x, z) => Math.hypot(c[0] - x, c[1] - z), front = c => (c[1] > zFront ? 0 : 1000);
  // by Vastu, water goes north-east, the overhead tank south-west, septic north-west, power south-east
  const vp = (bearing, otherwise) => { if (!s.vastuPlace) return otherwise; const [vx, vz] = frame.toward(bearing); return c => -(c[0] * vx + c[1] * vz); };
  put('cabin', s.cabin ? 1 : 0, c => dist(c, gate.x + gate.w, gate.z));
  put('pylon', s.pylon ? 1 : 0, c => dist(c, gate.x - gate.w, gate.z));
  if (s.vastuPlace) { put('tank', sv?.tank ? 1 : 0, vp(225)); put('sump', sv?.sump ? 1 : 0, vp(45)); put('septic', sv?.wet && s.drainage === 'septic' ? 1 : 0, vp(315)); put('dg', s.backup === 'dg' ? 1 : 0, vp(135)); put('fountain', s.waterBody === 'fountain' ? 1 : 0, vp(45)); put('pond', s.waterBody === 'pond' ? 1 : 0, vp(45)); }
  put('truck', s.trucks, c => front(c) + dist(c, x1, zFront));
  put('car', s.cars, c => front(c) + c[1] * -.5 + Math.abs(c[0] - x0) * .3, .2);
  put('bike', s.bikes, c => front(c) + dist(c, x1, z1), .08);
  if (!s.vastuPlace) { put('fountain', s.waterBody === 'fountain' ? 1 : 0, c => front(c) + dist(c, x0 / 2, (zFront + z1) / 2)); put('pond', s.waterBody === 'pond' ? 1 : 0, c => dist(c, x0 * .7, zFront)); }
  put('pergola', s.pergola ? 1 : 0, c => dist(c, x1 * .8, z0 * .4));
  const util = c => dist(c, x0, z0);
  if (!s.vastuPlace) { put('tank', sv?.tank ? 1 : 0, util); put('dg', s.backup === 'dg' ? 1 : 0, util); put('sump', sv?.sump ? 1 : 0, c => dist(c, x1, z0)); }
  put('rwh', Math.min(sv?.pits || 0, 8), c => c[2] + dist(c, x1, z0) * .1); if (!s.vastuPlace) put('septic', sv?.wet && s.drainage === 'septic' ? 1 : 0, c => dist(c, (x0 + x1) / 2, z0));
  put('tableset', s.tablesets, c => front(c) + dist(c, x1 / 2, zFront + 2));
  put('bench', s.benches, c => dist(c, gate.x / 2 + 2.2, (zFront + gate.z) / 2));
  put('flag', s.flag ? 1 : 0, c => dist(c, gate.x + 2.5, gate.z - 2));
  put('olight', s.olights, c => { const near = c[2] < 1.4 ? 0 : 100; return near + Math.abs(((Math.atan2(c[1], c[0]) * Math.max(4, s.olights) / (2 * Math.PI)) % 1 + 1) % 1 - .5) * 10; }, 2.5);
  put('tree', s.trees, c => c[2] * 2 + ((c[0] * 7 + c[1] * 13) % 3 + 3) % 3 * .2, 1.4);
  put('shrub', s.shrubs, c => Math.min(c[2], Math.max(0, Math.abs(c[0]) - s.W / 2) + Math.abs(c[1] - zFront)) + ((c[0] * 11 + c[1] * 5) % 2 + 2) % 2 * .1, .5);
  // ground levels: the main floor pad is the zero level of the model
  let terrain = null, height = () => 0;
  const surf = surface(s.levels || []);
  if (surf) {
    const mainPad = pl.mainPts ? pad(surf, pl.mainPts) : null, datum = mainPad ? mainPad.level : surf.mean;
    let cut = mainPad?.cut || 0, fill = mainPad?.fill || 0;
    for (const k of pl.blocks) if (!k.inside) { const p = pad(surf, k.plot); k.base = p.level - datum; cut += p.cut; fill += p.fill; }
    const flat = pl.blocks.filter(k => !k.inside).map(k => ({ r: k.pts.map(([x, y]) => ({ x, y })), z: k.base }));
    height = (x, z) => {
      for (const o of flat) if (pointIn(o.r, x, z)) return o.z;
      const p = frame.plot(x, z), h = surf.at(p.x, p.y) - datum;
      if (!main) return h;
      const d = Math.hypot(Math.max(0, Math.abs(x) - s.W / 2), Math.max(0, -s.L / 2 - z, z - zFront));
      return d <= 1 ? 0 : d < 4 ? h * (d - 1) / 3 : h;
    };
    terrain = { surf, datum, cut, fill };
  }
  const perimeter = poly.reduce((a, p, i) => { const q = poly[(i + 1) % poly.length]; return a + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
  const footprint = main ? s.W * (s.L + s.canopy) : 0, blockArea = pl.blocks.filter(k => !k.inside).reduce((a, k) => a + k.info.area, 0), areaArea = pl.areas.reduce((a, x) => a + (x.a.kind === 'reserve' ? 0 : x.size), 0);
  const openArea = Math.max(0, polyArea(poly) - footprint - blockArea - areaArea);
  const pathLen = path ? Math.max(0, Math.hypot(gate.x - door[0], gate.z - door[1])) : 0;
  const q = [], add = (k, v) => { if (v > 0) q.push([k, v]); }, checks = [];
  const bad = m => checks.push({ bad: true, m });
  const pathArea = pathLen * pathW;
  if (s.ground !== 'natural' && real) add('g_' + s.ground, Math.max(0, openArea - pathArea));
  if (s.boundary !== 'none' && real) add('b_' + s.boundary, Math.max(0, perimeter - (s.gate ? gate.w : 0)));
  add('gate', s.gate ? 1 : 0); add('path', real ? pathArea : 0);
  for (const x of pl.areas) if (AREAS[x.a.kind][1]) add(AREAS[x.a.kind][1], x.size);
  add('tree', s.trees); add('shrub', s.shrubs); add('parking', s.cars); add('olight', s.olights); add('bench', s.benches); add('tableset', s.tablesets);
  add('fountain', s.waterBody === 'fountain' ? 1 : 0); add('pond', s.waterBody === 'pond' ? 1 : 0); add('pergola', s.pergola ? 1 : 0); add('cabin', s.cabin ? 1 : 0); add('flag', s.flag ? 1 : 0); add('pylon', s.pylon ? 1 : 0);
  if (terrain) { add('cut', terrain.cut); add('fill', terrain.fill); }
  const labels = { car: 'cars', truck: 'trucks', bike: 'two-wheelers', tree: 'trees', shrub: 'shrubs', olight: 'outdoor lights', bench: 'benches', tableset: 'table sets', fountain: 'fountain', pond: 'pond', pergola: 'pergola', cabin: 'security cabin' };
  const short = Object.entries(labels).filter(([k]) => placed[k] < wanted[k]).map(([k, l]) => `${placed[k]} of ${wanted[k]} ${l}`);
  if (short.length) bad(`Not everything fits outside. Room for ${short.join(', ')}.`);
  for (const k of pl.blocks) {
    if (k.b.shape === 'tri' && !triOK(k.b)) bad(`${k.b.name}: the three sides do not form a triangle.`);
    if (k.clash.length) bad(`${k.b.name} overlaps ${[...new Set(k.clash)].join(', ')}.`);
    if (k.outside) bad(`${k.b.name} is partly outside the plot.`); else if (k.setback) bad(`${k.b.name} is closer to the plot line than the setback.`);
  }
  const out = pl.areas.filter(a => a.outside).length; if (out) bad(`${out} landscape area(s) cross the plot line.`);
  if (!real && s.plotShape !== 'none') bad('Plot shape is not complete, so ground surface and boundary are not costed.');
  if (!real && s.plotShape === 'none') checks.push({ bad: false, m: 'No plot entered, so ground surface and boundary are shown but not costed.' });
  return { poly, real, gate, path, pathW, items, placed, openArea, perimeter, quantities: q, checks, blocks: pl.blocks, areas: pl.areas, terrain, height, frame, area: real ? f.area : 0 };
}
