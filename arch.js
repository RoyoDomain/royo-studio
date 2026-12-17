// Architecture tools: curved walls, stair types, the project grid, facade treatments and extra section cuts.
export const STAIRS = { dog: 'Dog-leg (two flights)', straight: 'Straight flight', spiral: 'Spiral', escalator: 'Escalator' };
// width and depth each type starts with
export const STAIRSIZE = { dog: [2.4, 4.8], straight: [1.5, 6.2], spiral: [2.4, 2.4], escalator: [1.6, 7.5] };
export const FACADES = { none: 'Plain', fins: 'Vertical fins', shades: 'Sun shade ledges', curtain: 'Curtain-wall grid', bands: 'Floor bands', screen: 'Screen of slats' };
// [spacing, depth] each starts with, in metres
const FACE = { fins: [1.2, .35], shades: [3.3, .6], curtain: [1.2, .1], bands: [3.3, .15], screen: [.3, .08] };
export const FACADE_RATE = { fins: 'fac_fins', shades: 'fac_shades', curtain: 'fac_curtain', bands: 'fac_bands', screen: 'fac_screen' };
const SIDES = ['front', 'right', 'back', 'left'];
const num = (v, a, b, d) => { v = parseFloat(v); return Number.isFinite(v) ? Math.round(Math.min(b, Math.max(a, v)) * 1000) / 1000 : d; };

// Points along a wall that bows by `bulge` metres at its middle (plus: to the left going from a to b).
export function bowed(a, b, bulge) {
  const dx = b[0] - a[0], dz = b[1] - a[1], c = Math.hypot(dx, dz);
  const h = Math.min(Math.abs(bulge), c / 2), side = Math.sign(bulge);
  if (c < .5 || h < .05) return [a, b];
  const R = (c * c / 4 + h * h) / (2 * h), half = Math.atan2(c / 2, R - h);
  const n = Math.max(4, Math.min(24, Math.floor(2 * half * R / 1.3)));
  const ux = dx / c, uz = dz / c, nx = uz * side, nz = -ux * side, mx = (a[0] + b[0]) / 2 + nx * (h - R), mz = (a[1] + b[1]) / 2 + nz * (h - R);
  return Array.from({ length: n + 1 }, (_, i) => { if (i === 0) return a; if (i === n) return b; const t = -half + 2 * half * i / n; return [mx + nx * R * Math.cos(t) + ux * R * Math.sin(t), mz + nz * R * Math.cos(t) + uz * R * Math.sin(t)]; });
}
export function bowedLine(pts, bulge) {
  if (!bulge) return pts;
  const out = [pts[0]];
  for (let i = 0; i < pts.length - 1 && out.length < 60; i++) out.push(...bowed(pts[i], pts[i + 1], bulge).slice(1));
  return out;
}

// Risers and treads of a stair, as plain arithmetic on its size.
export function stairSteps(kind, rise, w, d) {
  if (kind === 'escalator') return null;
  if (kind === 'straight') { const n = Math.max(4, Math.ceil(rise / .175)); return { n, riser: rise / n, tread: d / n }; }
  if (kind === 'spiral') { const n = Math.max(8, Math.ceil(rise / .19)), r = Math.min(w, d) / 2; return { n, riser: rise / n, tread: Math.PI * 2 * r * .65 / n }; }
  const per = Math.max(4, Math.ceil(rise / 2 / .175)), land = Math.min(1.2, d * .3);
  return { n: per * 2, riser: rise / (per * 2), tread: (d - land) / per };
}

// ---------- grid ----------
// "6, 6, 7.5" or "4@6, 3" (four bays of 6, then one of 3). Values are in the unit given, returned in metres.
export function readSpacings(text, fac = 1) {
  const out = [];
  for (const part of String(text ?? '').split(/[,;+\s]+/).filter(Boolean)) {
    const m = /^(?:(\d{1,2})\s*[@x×*])?(\d+(?:\.\d+)?)$/i.exec(part); if (!m) return null;
    const v = parseFloat(m[2]) * fac; if (!(v >= .5 && v <= 100)) return null;
    for (let i = 0; i < (m[1] ? +m[1] : 1) && out.length < 60; i++) out.push(Math.round(v * 1000) / 1000);
  }
  return out;
}
export function cleanGrid(g) {
  g = g && typeof g === 'object' ? g : {};
  const list = v => (Array.isArray(v) ? v : []).slice(0, 60).map(n => num(n, .5, 100, 0)).filter(Boolean);
  return { on: !!g.on, x: list(g.x), z: list(g.z), ox: num(g.ox, -500, 500, 0), oz: num(g.oz, -500, 500, 0) };
}
const letter = i => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + i % 26);
// Grid lines in building coordinates, counted from the front left corner: letters across, numbers toward the back.
export function gridLines(s) {
  const g = s.grid; if (!g?.on || (!g.x.length && !g.z.length)) return null;
  let x = -s.W / 2 + g.ox, z = s.L / 2 - g.oz;
  const xs = [{ at: x, name: letter(0) }], zs = [{ at: z, name: '1' }];
  g.x.forEach((v, i) => { x += v; xs.push({ at: x, name: letter(i + 1) }); });
  g.z.forEach((v, i) => { z -= v; zs.push({ at: z, name: String(i + 2) }); });
  return { xs, zs, x0: xs[0].at, x1: x, z0: z, z1: zs[0].at };
}

// ---------- facades ----------
export function cleanFacade(f) {
  f = f && typeof f === 'object' ? f : {};
  const out = { colour: /^#[0-9a-f]{6}$/i.test(f.colour) ? f.colour : '#c9a36a' };
  for (const k of SIDES) {
    const q = f[k] && typeof f[k] === 'object' ? f[k] : {}, type = Object.hasOwn(FACADES, q.type) ? q.type : 'none', [gap, deep] = FACE[type] || [1, .2];
    out[k] = { type, gap: num(q.gap, .15, 12, gap), deep: num(q.deep, .03, 3, deep), ground: !!q.ground };
  }
  return out;
}
export const facadeDefaults = type => ({ gap: (FACE[type] || [1])[0], deep: (FACE[type] || [1, .2])[1] });
// Every piece of the facade as a box on one side: u along the side from its left end, y up, out from the wall.
// `eave` and `floors` (floor heights) come from the model.
export function facadeParts(s, floors, eave) {
  const parts = [], areas = {};
  if (s.mainOn === false) return { parts, areas };
  for (const side of SIDES) {
    const f = s.facade[side]; if (f.type === 'none') continue;
    const len = side === 'front' || side === 'back' ? s.W : s.L, y0 = f.ground || floors.length < 2 ? .05 : floors[1], y1 = eave; if (y1 - y0 < .5) continue;
    areas[f.type] = (areas[f.type] || 0) + len * (y1 - y0);
    const add = (u0, u1, a, b, out, deep, fill = 'colour') => { if (parts.length < 4000) parts.push({ side, u0, u1, y0: a, y1: b, out, deep, fill }); };
    const count = (span, gap) => Math.max(1, Math.min(300, Math.round(span / gap)));
    if (f.type === 'fins') { const n = count(len, f.gap); for (let i = 0; i <= n; i++) { const u = Math.min(len - .08, Math.max(0, len * i / n - .04)); add(u, u + .08, y0, y1, 0, f.deep); } }
    if (f.type === 'shades') for (let y = y0 + 2.4, i = 0; y < y1 + .01 && i < 40; y += f.gap, i++) add(0, len, y, y + .12, 0, f.deep);
    if (f.type === 'curtain') {
      add(0, len, y0, y1, .02, .03, 'glass');
      const n = count(len, f.gap); for (let i = 0; i <= n; i++) { const u = Math.min(len - .06, Math.max(0, len * i / n - .03)); add(u, u + .06, y0, y1, .05, f.deep); }
      for (const y of [...new Set([y0, ...floors.filter(y => y > y0 + .5), ...floors.filter(y => y >= y0 - .1).map(y => y + 1), y1 - .06])].filter(y => y < y1)) add(0, len, y, y + .06, .05, f.deep);
    }
    if (f.type === 'bands') { for (const y of floors.filter(y => y > .5)) add(0, len, y - .45, Math.min(y1, y + .25), 0, f.deep); add(0, len, y1 - .6, y1, 0, f.deep); }
    if (f.type === 'screen') {
      const n = count(len, f.gap); for (let i = 0; i <= n; i++) { const u = Math.min(len - .04, Math.max(0, len * i / n - .02)); add(u, u + .04, y0, y1, .25, f.deep); }
      for (const y of [y0, (y0 + y1) / 2, y1 - .08]) add(0, len, y, y + .08, .22, .04);
    }
  }
  return { parts, areas };
}
// where one side of the main building runs: start point, direction along it and outward
export function sideFrame(s, side) {
  const x = s.W / 2, z = s.L / 2;
  return { front: { o: [-x, z], t: [1, 0], n: [0, 1] }, right: { o: [x, z], t: [0, -1], n: [1, 0] }, back: { o: [x, -z], t: [-1, 0], n: [0, -1] }, left: { o: [-x, -z], t: [0, 1], n: [-1, 0] } }[side];
}

// ---------- extra section cuts ----------
// axis 'across' runs side to side at a depth; 'along' runs front to back at a distance from the left. t is a share of the building.
export function cleanCuts(list) {
  return (Array.isArray(list) ? list : []).slice(0, 6).map((c, i) => c && typeof c === 'object' ? { id: String(c.id || `c${i}`).slice(0, 24), axis: c.axis === 'along' ? 'along' : 'across', t: num(c.t, 0, 1, .5) } : null).filter(Boolean);
}
export const cutName = i => `${String.fromCharCode(66 + i)}-${String.fromCharCode(66 + i)}`;
// the plan's extent: the main building, or everything drawn when there is none
export function extentOf(s, M) {
  if (M.main) return { x0: -s.W / 2, x1: s.W / 2, z0: -s.L / 2, z1: s.L / 2 };
  const pts = [...M.rooms.flatMap(r => r.pts), ...M.walls.flatMap(w => [w.a, w.b])];
  if (!pts.length) return { x0: -5, x1: 5, z0: -5, z1: 5 };
  return { x0: Math.min(...pts.map(p => p[0])), x1: Math.max(...pts.map(p => p[0])), z0: Math.min(...pts.map(p => p[1])), z1: Math.max(...pts.map(p => p[1])) };
}
// where a cut lies, in building coordinates
export function cutAt(s, M, c) { const E = extentOf(s, M); return c.axis === 'across' ? E.z1 - (E.z1 - E.z0) * c.t : E.x0 + (E.x1 - E.x0) * c.t; }
