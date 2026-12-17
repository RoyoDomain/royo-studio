// What lies around the plot: roads, rail, water and neighbours, a plot that sits below the ground outside, and the clear distances you set.
// Plot coordinates are metres. A feature's height is measured from the ground outside your plot: plus is higher, minus is lower.
// A lowered plot sits `drop` metres below that ground.
import { newId } from './blocks.js';
import { pointIn, segDist, segCross } from './geo.js';

// [label, width, length (0 = the whole side), level, height of what stands on it, fill on drawings]
export const SURR = {
  road: ['Road', 7, 0, 0, 0, 'road'], highroad: ['Raised road', 9, 0, 3, 0, 'road'], bridge: ['Flyover or bridge', 9, 0, 6, 0, 'road'], rail: ['Railway track', 6, 0, 1, 0, 'ground'],
  water: ['Lake or pond', 15, 25, -1, 0, 'water'], canal: ['Canal, river or drain', 6, 0, -1.5, 0, 'water'], industry: ['Factory or industry', 20, 30, 0, 9, 'brick'],
  building: ['Neighbouring building', 10, 12, 0, 7, 'fill'], trees: ['Trees or green belt', 5, 0, 0, 5, 'green'], open: ['Open ground', 10, 15, 0, 0, 'paving'], ramp: ['Access ramp', 4, 14, 0, 0, 'paving'],
};
export const SIDES = { front: 'Front', back: 'Back', left: 'Left', right: 'Right' };
export const EDGES = { wall: 'Retaining wall', slope: 'Earth slope', open: 'Cut face, nothing built' };
export const isRoad = k => k === 'road' || k === 'highroad' || k === 'bridge';
const num = (v, a, b, d) => { v = parseFloat(v); return Number.isFinite(v) ? Math.round(Math.min(b, Math.max(a, v)) * 1000) / 1000 : d; };

export function cleanSurround(o) {
  o = o && typeof o === 'object' ? o : {};
  const list = (Array.isArray(o.list) ? o.list : []).slice(0, 60).map(f => {
    if (!f || !Object.hasOwn(SURR, f.kind)) return null;
    const [label, w, len, level, tall] = SURR[f.kind];
    return { id: String(f.id || newId()).slice(0, 24), kind: f.kind, name: String(f.name || label).slice(0, 40), side: Object.hasOwn(SIDES, f.side) ? f.side : 'front',
      gap: num(f.gap, 0, 1000, 0), width: num(f.width, .5, 500, w), length: num(f.length, 0, 2000, len), along: num(f.along, -1000, 1000, 0), level: num(f.level, -30, 60, level), tall: num(f.tall, 0, 150, tall), turn: num(f.turn, -90, 90, 0), buffer: num(f.buffer, 0, 1000, 0) };
  }).filter(Boolean);
  const edges = Object.fromEntries(Object.keys(SIDES).map(k => [k, Object.hasOwn(EDGES, o.edges?.[k]) ? o.edges[k] : 'wall']));
  return { drop: num(o.drop, 0, 30, 0), cost: o.cost !== false, edges, list };
}

// The plot's own directions: u along the front side, v into the plot.
export function axes(P) {
  const a = P[0], b = P[1], n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = [(b[0] - a[0]) / n, (b[1] - a[1]) / n];
  let v = [-u[1], u[0]];
  const mid = P.reduce((q, p) => [q[0] + p[0] / P.length, q[1] + p[1] / P.length], [0, 0]);
  if ((mid[0] - a[0]) * v[0] + (mid[1] - a[1]) * v[1] < 0) v = [-v[0], -v[1]];
  const to = p => [(p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], (p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]];
  const from = (s, t) => [a[0] + u[0] * s + v[0] * t, a[1] + u[1] * s + v[1] * t];
  const q = P.map(to), us = q.map(p => p[0]), vs = q.map(p => p[1]);
  return { u, v, to, from, u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) };
}
// Corners of one feature in plot coordinates, in order round it, with its centre line.
export function shape(A, f, grow = 0) {
  const acrossV = f.side === 'front' || f.side === 'back', span = acrossV ? A.u1 - A.u0 : A.v1 - A.v0, mid = acrossV ? (A.u0 + A.u1) / 2 : (A.v0 + A.v1) / 2;
  const len = f.length || span + 2 * Math.max(8, span * .25);
  let c;
  if (f.kind === 'ramp') {
    // a ramp lies inside the plot, running in from the chosen side
    c = f.side === 'front' ? [mid + f.along, A.v0 + f.length / 2] : f.side === 'back' ? [mid + f.along, A.v1 - f.length / 2] : f.side === 'left' ? [A.u0 + f.length / 2, mid + f.along] : [A.u1 - f.length / 2, mid + f.along];
  } else c = f.side === 'front' ? [mid + f.along, A.v0 - f.gap - f.width / 2] : f.side === 'back' ? [mid + f.along, A.v1 + f.gap + f.width / 2] : f.side === 'left' ? [A.u0 - f.gap - f.width / 2, mid + f.along] : [A.u1 + f.gap + f.width / 2, mid + f.along];
  // the long axis: beside the plot for features, running into the plot for a ramp
  let d = f.kind === 'ramp' ? (acrossV ? [0, 1] : [1, 0]) : (acrossV ? [1, 0] : [0, 1]);
  if (f.kind === 'ramp' && (f.side === 'back' || f.side === 'right')) d = [-d[0], -d[1]];
  const t = (f.kind === 'ramp' ? 0 : f.turn) * Math.PI / 180, dx = d[0] * Math.cos(t) - d[1] * Math.sin(t), dy = d[0] * Math.sin(t) + d[1] * Math.cos(t), nx = -dy, ny = dx;
  const L = (f.kind === 'ramp' ? f.length : len) + 2 * grow, W = f.width + 2 * grow;
  const at = (s, w) => A.from(c[0] + dx * s + nx * w, c[1] + dy * s + ny * w);
  return { pts: [at(-L / 2, -W / 2), at(L / 2, -W / 2), at(L / 2, W / 2), at(-L / 2, W / 2)], a: at(-L / 2, 0), b: at(L / 2, 0), c: at(0, 0), len: L, width: W };
}
export const shapes = (s, P) => { const A = axes(P); return s.surround.list.map(f => ({ f, ...shape(A, f) })); };
// which side of the plot each plot edge faces
export function edgeSides(P) {
  const A = axes(P), mid = P.reduce((q, p) => [q[0] + p[0] / P.length, q[1] + p[1] / P.length], [0, 0]), m = A.to(mid);
  return P.map((p, i) => {
    const q = P[(i + 1) % P.length], a = A.to(p), b = A.to(q); let n = [b[1] - a[1], -(b[0] - a[0])];
    if (n[0] * ((a[0] + b[0]) / 2 - m[0]) + n[1] * ((a[1] + b[1]) / 2 - m[1]) < 0) n = [-n[0], -n[1]];
    return { a: p, b: q, len: Math.hypot(q[0] - p[0], q[1] - p[1]), side: Math.abs(n[1]) >= Math.abs(n[0]) ? (n[1] < 0 ? 'front' : 'back') : (n[0] < 0 ? 'left' : 'right') };
  });
}
// shortest distance between two outlines; 0 when they touch or overlap
export function between(P, Q) {
  const ring = l => l.map(([x, y]) => ({ x, y })), p = ring(P), q = ring(Q);
  if (p.some(k => pointIn(q, k.x, k.y)) || q.some(k => pointIn(p, k.x, k.y))) return 0;
  let d = Infinity;
  for (let i = 0; i < p.length; i++) for (let j = 0; j < q.length; j++) {
    const a = p[i], b = p[(i + 1) % p.length], c = q[j], e = q[(j + 1) % q.length];
    if (segCross(a, b, c, e)) return 0;
    d = Math.min(d, segDist(a.x, a.y, c, e), segDist(b.x, b.y, c, e), segDist(c.x, c.y, a, b), segDist(e.x, e.y, a, b));
  }
  return d;
}
const plotArea = P => Math.abs(P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

// Quantities for a lowered plot and its ramps.
export function earthworks(s, P) {
  const S = s.surround, out = { excav: 0, wall: 0, ramp: 0 };
  if (!P || !(S.drop > 0)) return out;
  out.excav = plotArea(P) * S.drop;
  out.wall = edgeSides(P).reduce((a, e) => a + (S.edges[e.side] === 'wall' ? e.len * S.drop : 0), 0);
  out.ramp = S.list.filter(f => f.kind === 'ramp').reduce((a, f) => a + f.width * Math.hypot(f.length, S.drop), 0);
  return out;
}
export const gradient = (drop, length) => drop > 0 && length > 0 ? `1 in ${(length / drop).toFixed(1)}` : '';

// buildings: [{ name, pts }] in plot coordinates. Returns [{ bad, m }].
export function surroundChecks(s, P, buildings, len = v => `${v.toFixed(1)} m`) {
  const S = s.surround, out = [];
  if (!P) return S.list.length || S.drop ? [{ bad: true, m: 'Enter the plot size to place the surroundings.' }] : out;
  const all = shapes(s, P);
  for (const q of all) {
    const f = q.f;
    if (f.kind === 'ramp') {
      if (!(S.drop > 0)) out.push({ bad: true, m: `${f.name}: set how far the plot is below the outside ground, or remove the ramp.` });
      else out.push({ bad: false, m: `${f.name} on the ${SIDES[f.side].toLowerCase()} side falls ${len(S.drop)} over ${len(f.length)}: ${gradient(S.drop, f.length)}. Confirm the allowed gradient for the vehicles that use it.` });
      for (const b of buildings) if (between(q.pts, b.pts) < .01) out.push({ bad: true, m: `${f.name} runs into ${b.name}.` });
      continue;
    }
    if (between(q.pts, P) === 0 && f.gap > .01) out.push({ bad: true, m: `${f.name} overlaps the plot. Check its distance and turn.` });
    if (!f.buffer || !buildings.length) continue;
    const near = buildings.map(b => ({ b, d: between(q.pts, b.pts) })).sort((a, b) => a.d - b.d);
    const close = near.filter(k => k.d < f.buffer - 1e-6);
    if (close.length) for (const k of close.slice(0, 4)) out.push({ bad: true, m: `${k.b.name} is ${len(k.d)} from ${f.name}. You set ${len(f.buffer)} to be kept clear.` });
    else out.push({ bad: false, m: `Nearest building is ${len(near[0].d)} from ${f.name}; you set ${len(f.buffer)} to be kept clear.` });
  }
  if (S.drop > 0) out.push({ bad: true, m: `The plot is ${len(S.drop)} below the ground outside. Plan storm water pumping or a gravity outlet, and have retaining walls designed by an engineer from a soil report.` });
  return out;
}
