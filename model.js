// Turns the project into one building model: floors, walls with openings, slabs, stairs, rooms and furniture.
// Model coordinates are metres: x to the right, z toward the front, y up from the main floor (top of plinth).
import { D2R, pointIn, edgeDist, area as ringArea } from './geo.js';
import { kindOfName, labelPoint, blockInfo, toPlotPts, sideParts } from './blocks.js';
import { roomRoofs, ridgeAt, gutters } from './broof.js';
import { mainGutters } from './drain.js';
import { foundations, raiseAt } from './found.js';
import { roomFrame } from './rframe.js';
import { siteLayout } from './site.js';
import { zoneRects } from './spaces.js';
import { OPENINGS, FURN, MOUNT, ONROOF, PIPES, isDoor, levelsOf, typeInfo } from './elements.js';
import { bowedLine } from './arch.js';
import { buildSteel } from './steel.js';

export const SLAB = 0.15;
const SOLID = ['sheet', 'board', 'brick', 'stone', 'timber', 'acp', 'puf'];
const THICK = { brick: .23, stone: .23, half: .23, board: .12, sheet: .08, glass: .05, jaali: .1, acp: .08, timber: .1, louvre: .08, puf: .08, pufglass: .08, mesh: .05, aacpuf: .05 };
const ring = P => P.map(([x, z]) => ({ x, y: z }));
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export const inPoly = (P, x, z) => pointIn(ring(P), x, z);
export const polyAreaXZ = P => ringArea(ring(P));
export const windowType = s => ({ sliding: 'window', tall: 'win_tall', arched: 'win_arched', ribbon: 'win_ribbon', wood: 'win_wood' })[s.winType] || 'window';

// height of a wall's top at distance u along it
export function topAt(top, u) {
  if (u <= top[0][0]) return top[0][1];
  for (let i = 1; i < top.length; i++) if (u <= top[i][0] + 1e-9) { const [a, p] = top[i - 1], [b, q] = top[i]; return b - a < 1e-9 ? Math.min(p, q) : p + (q - p) * (u - a) / (b - a); }
  return top[top.length - 1][1];
}
const topCut = (top, u0, u1) => [[0, topAt(top, u0)], ...top.filter(([u]) => u > u0 + 1e-6 && u < u1 - 1e-6).map(([u, h]) => [u - u0, h]), [u1 - u0, topAt(top, u1)]];
const minTop = (top, u0, u1) => Math.min(topAt(top, u0), topAt(top, u1), ...top.filter(([u]) => u > u0 && u < u1).map(p => p[1]));

// Rectangle corners of a placed box item: local x across, local y toward its back.
export function boxCorners(it) {
  const c = Math.cos(it.rot * D2R), n = Math.sin(it.rot * D2R), ax = [c, -n], ay = [-n, -c];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [it.x + ax[0] * i * it.w / 2 + ay[0] * j * it.d / 2, it.z + ax[1] * i * it.w / 2 + ay[1] * j * it.d / 2]);
}
export const axesOf = it => { const c = Math.cos(it.rot * D2R), n = Math.sin(it.rot * D2R); return { ax: [c, -n], ay: [-n, -c] }; };

export function buildModel(s, g, site = siteLayout(s, null)) {
  const main = s.mainOn !== false, W = s.W, L = s.L, frame = site.frame, pl = { blocks: site.blocks, areas: site.areas };
  const base = main ? levelsOf(s) : [];
  const maxL = Math.max(base.length - 1, 0, ...s.blocks.map(b => b.level || 0), ...(s.items || []).map(i => i.level || 0));
  const levels = [...base];
  for (let i = levels.length; i <= maxL; i++) { const prev = levels[i - 1]; levels.push({ i, name: i ? `Level ${i}` : 'Ground floor', short: i ? 'L' + i : 'G', y: prev ? prev.y + prev.h : 0, h: s.floorH || 3.3, floor: s.floor, extra: true, walls: {} }); }
  const nMain = base.length, H = nMain ? base[nMain - 1].y + base[nMain - 1].h : 0;
  const M = { levels, nMain, H, W, L, main, walls: [], slabs: [], columns: [], beams: [], stairs: [], lifts: [], ramps: [], voids: [], rooms: [], furniture: [], paths: [], rails: [], runs: [], platforms: site.areas.filter(q => q.a.kind === 'raised').map(q => ({ pts: q.pts, h: q.a.h ?? .6, retain: q.a.retain !== false })), plotPoly: s.plotShape === 'none' ? [] : site.poly, openings: [], roofs: [], members: [], steel: null, hosts: new Map(), frame, plinth: s.plinth, placed: pl };
  const angDeg = frame.ang / D2R;
  const toModel = p => frame.model(p.x, p.y);
  const mItem = it => { const [x, z] = frame.model(it.x, it.y); return { ...it, x, z, rot: it.rot - angDeg }; };
  const inMain = (x, z, pad = .05) => main && Math.abs(x) <= W / 2 + pad && Math.abs(z) <= L / 2 + pad;

  // ---------- stairs, lifts and voids first: they cut the slabs ----------
  const holes = levels.map(() => []);
  const items = s.items || [];
  const explicitStairRects = [];
  const addStair = (it, from, to, inside) => {
    const c = boxCorners(it);
    for (let i = from; i <= to; i++) {
      const L0 = levels[i]; if (!L0) continue;
      M.stairs.push({ id: it.id, kind: it.kind, level: i, y: inside ? L0.y : it.base + i * (s.floorH || 3.3), rise: it.h || L0.h, x: it.x, z: it.z, rot: it.rot, w: it.w, d: it.d, corners: c, last: i === to });
      if (holes[i + 1] && !(it.h && it.h < L0.h - .15)) holes[i + 1].push(c);
    }
    explicitStairRects.push({ c, from, to });
  };
  for (const raw of items) {
    const info = typeInfo(raw.type); if (!info) continue;
    if (info.mode !== 'box') continue;
    const it = mItem(raw); it.base = .45 - s.plinth;
    const inside = inMain(it.x, it.z);
    if (it.type === 'stair') {
      const top = inside ? nMain - 2 : levels.length - 2;
      const to = it.all ? Math.max(it.level, top) : it.level;
      addStair(it, it.level, Math.min(to, levels.length - 1), inside);
    } else if (it.type === 'lift') {
      const top = inside ? nMain - 1 : levels.length - 1, to = it.all ? Math.max(it.level, top) : Math.min(it.level + 1, top), c = boxCorners(it);
      M.lifts.push({ id: it.id, from: it.level, to, x: it.x, z: it.z, rot: it.rot, w: it.w, d: it.d, corners: c, y0: levels[it.level].y, y1: levels[to].y + levels[to].h });
      for (let i = it.level + 1; i <= to; i++) holes[i]?.push(c);
    } else if (it.type === 'void') {
      const square = boxCorners(it), { ax, ay } = axesOf(it);
      const c = it.round ? Array.from({ length: 24 }, (_, i) => { const t = i / 24 * Math.PI * 2, u = Math.cos(t) * it.w / 2, v = Math.sin(t) * it.d / 2; return [it.x + ax[0] * u + ay[0] * v, it.z + ax[1] * u + ay[1] * v]; }) : square;
      const to = it.all ? Math.max(it.level, (inside ? nMain : levels.length) - 1) : it.level;
      for (let i = it.level; i <= Math.min(to, levels.length - 1); i++) {
        M.voids.push({ id: it.id, level: i, corners: c, square, round: !!it.round, x: it.x, z: it.z });
        if (i > 0) { holes[i]?.push(c); M.rails.push({ level: i, y: levels[i].y, pts: [...c, c[0]], auto: true }); }
      }
    } else if (it.type === 'ramp') {
      const L0 = levels[it.level], ground = it.level === 0, y0 = ground ? -s.plinth : L0.y;
      M.ramps.push({ id: it.id, level: it.level, x: it.x, z: it.z, rot: it.rot, w: it.w, d: it.d, corners: boxCorners(it), y0, y1: ground ? 0 : L0.y + L0.h });
    } else if (it.type === 'column') {
      const L0 = levels[it.level];
      M.columns.push({ id: it.id, x: it.x, z: it.z, y0: L0.y, y1: L0.y + L0.h, w: it.w, d: it.d, rot: it.rot, sec: 'SHS 100x100x4', kind: 'placed', level: it.level });
    }
  }

  // ---------- walls ----------
  const refs = levels.map(() => []); // reference lines already walled
  function addWall(level, a, b, top, o) {
    const len = dist(a, b); if (len < .15) return;
    const ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    let free = [[0, len]];
    for (const w of refs[level]) {
      if (Math.abs(ux * w.uz - uz * w.ux) > .03) continue;
      if (Math.abs((a[0] - w.a[0]) * w.uz - (a[1] - w.a[1]) * w.ux) > .16) continue;
      const p = (w.a[0] - a[0]) * ux + (w.a[1] - a[1]) * uz, q = (w.b[0] - a[0]) * ux + (w.b[1] - a[1]) * uz, lo = Math.min(p, q), hi = Math.max(p, q);
      free = free.flatMap(([u, v]) => hi <= u + .02 || lo >= v - .02 ? [[u, v]] : [[u, Math.min(v, lo)], [Math.max(u, hi), v]].filter(([m, n]) => n - m > .15));
    }
    for (const [u, v] of free) {
      const wa = lerp(a, b, u / len), wb = lerp(a, b, v / len);
      // a side left open keeps its place, so that the room next door does not wall it up
      const wall = o.mat === 'open' ? null : { ...o, id: `w${M.walls.length}`, level, a: wa, b: wb, len: v - u, ux, uz, top: topCut(top, u, v), openings: [] };
      if (wall) M.walls.push(wall); refs[level].push({ a: wa, b: wb, ux, uz, wall });
    }
  }
  const flatTop = (len, h) => [[0, h], [len, h]];
  const mainEdges = [[[-W / 2, L / 2], [W / 2, L / 2], 'front'], [[W / 2, L / 2], [W / 2, -L / 2], 'right'], [[W / 2, -L / 2], [-W / 2, -L / 2], 'back'], [[-W / 2, -L / 2], [-W / 2, L / 2], 'left']];
  const mainTop = (lv, side) => {
    const len = side === 'front' || side === 'back' ? W : L, type = lv.walls[side];
    if (type === 'half') return flatTop(len, 1);
    if (!lv.top) return flatTop(len, lv.h);
    if (side === 'front') return g.endTop.map(([x, y]) => [x + W / 2, y - lv.y]);
    if (side === 'back') return g.endTop.map(([x, y]) => [W / 2 - x, y - lv.y]).reverse();
    return flatTop(len, g.sideH[side] - lv.y);
  };
  const mainWalls = () => {
    for (const lv of base) {
      mainEdges.forEach(([a, b, side], edge) => {
        M.hosts.set(`main|${lv.i}|${edge}`, [a, b]);
        const type = lv.walls[side]; if (type === 'open') return;
        const len = dist(a, b), t = THICK[type] || .15;
        // inward normal: the left of a→b seen with z down
        addWall(lv.i, a, b, mainTop(lv, side), { y: lv.y, mat: type, t, off: t / 2, nx: -(b[0] - a[0]) / len, nz: 0, ext: true, side, host: 'main', edge, inward: [(b[1] - a[1]) / len, -(b[0] - a[0]) / len] });
      });
    }
  };
  // rooms and blocks
  // a block is covered when another one sits on the floor above it
  const covered = k => pl.blocks.some(o => o !== k && !o.inside && (o.b.level || 0) === (k.b.level || 0) + 1 && (inPoly(k.pts, ...centreOf(o.pts)) || inPoly(o.pts, ...centreOf(k.pts))));
  const centreOf = P => { const c = labelPoint(ring(P)); return [c.x, c.y]; };
  const blocks = pl.blocks.map(k => {
    const b = k.b, level = Math.min(b.level || 0, levels.length - 1), inside = k.inside && level < nMain, lv = levels[level];
    const c = labelPoint(ring(k.pts)), up = inside ? 0 : raiseAt(M.platforms, c.x, c.y);
    const y = inside ? lv.y : (k.base || 0) + up + (b.lift || 0) + (b.fl ?? .45) - s.plinth + level * (s.floorH || 3.3);
    return { k, b, level, inside, lv, y, up, pts: k.pts };
  });
  const roofed = roomRoofs(s, frame, blocks.filter(q => !q.inside).map(q => ({ b: q.b, pts: q.pts, y: q.y, level: q.level, covered: covered(q.k) })), s.plinth);
  M.roofs = roofed.roofs; M.planes = roofed.planes;
  const sideTasks = [];
  for (const q of blocks) {
    const { k, b, level, inside, lv, pts } = q, c = centreOf(pts);
    const base0 = inside ? 0 : (k.base || 0) + q.up + (b.lift || 0), isCovered = !inside && covered(k), plane = roofed.planes.get(b.id);
    M.rooms.push({ id: b.id, name: b.name, kind: b.kind, bare: b.bare, level, pts, area: k.info.area, c, inside, outside: !inside, floor: b.floor, y: q.y, wall: b.wall, frame: b.frame });
    if (!inside) M.slabs.push({ level, pts, holes: holes[level].filter(h => inPoly(pts, ...centreOf(h))), y: q.y, t: level ? SLAB : Math.max(.04, b.fl), mat: b.floor, block: b.id, ground: !level, base: base0 - s.plinth });
    pts.forEach((p, i) => {
      const r = pts[(i + 1) % pts.length]; M.hosts.set(`${b.id}|${level}|${i}`, [p, r]);
      const len = dist(p, r); if (len < .15) return;
      let full;
      if (inside) full = flatTop(len, Math.min(b.h, lv.top ? lv.h : lv.h - SLAB));
      else if (isCovered) full = flatTop(len, (s.floorH || 3.3) - SLAB);
      else if (plane) { const at = t => [len * t, Math.max(.3, plane.Hm(...lerp(p, r, t)) - q.y)], ridge = ridgeAt(plane, p, r); full = [0, ...(ridge === null ? [] : [ridge]), 1].map(at); }
      else full = flatTop(len, b.h);
      // which side of the edge is the room?
      let nx = -(r[1] - p[1]) / len, nz = (r[0] - p[0]) / len;
      if (!inPoly(pts, (p[0] + r[0]) / 2 + nx * .05, (p[1] + r[1]) / 2 + nz * .05)) { nx = -nx; nz = -nz; }
      for (const part of sideParts(b, i, len)) {
        const own = !!b.sides?.[i]; if (part.mat === 'open' && !own) continue;
        const pa = lerp(p, r, part.from / len), pb = lerp(p, r, part.to / len);
        let top = part.mat === 'half' ? flatTop(part.to - part.from, 1) : topCut(full, part.from, part.to);
        // a side set by hand along the main building's face follows the building's height
        let onShell = null;
        if (inside && own) onShell = mainEdges.find(([a, c]) => [pa, pb].every(v => Math.abs((v[0] - a[0]) * (c[1] - a[1]) - (v[1] - a[1]) * (c[0] - a[0])) / dist(a, c) < .16));
        if (onShell && part.mat !== 'half') {
          const [a, c, side] = onShell, n = dist(a, c), u = v => ((v[0] - a[0]) * (c[0] - a[0]) + (v[1] - a[1]) * (c[1] - a[1])) / n, u0 = u(pa), u1 = u(pb), mt = mainTop(lv, side);
          top = u1 >= u0 ? topCut(mt, u0, u1) : topCut(mt, u1, u0).map(([v, h]) => [u0 - u1 - v, h]).reverse();
        }
        const mat = part.mat, thick = inside && !onShell ? (mat === 'brick' || mat === 'stone' ? .115 : THICK[mat] || .12) : THICK[mat] || .15;
        sideTasks.push({ own, args: [level, pa, pb, top, { y: q.y, mat, t: thick, off: inside && !onShell ? 0 : thick / 2, inward: [nx, nz], ext: !inside || !!onShell, host: b.id, edge: i, part: part.k, block: b.id, colour: part.colour, sill: part.sill, head: part.head }] });
      }
    });
  }
  // sides set by hand first, then the main walls, then every other room side
  for (const t of sideTasks) if (t.own) addWall(...t.args);
  if (main) mainWalls();
  for (const t of sideTasks) if (!t.own) addWall(...t.args);
  // free walls
  for (const raw of items) {
    if (raw.type !== 'wall') continue;
    const pts = bowedLine(raw.pts.map(toModel), raw.bulge), level = Math.min(raw.level, levels.length - 1), lv = levels[level];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], len = dist(a, b); if (len < .1) continue;
      M.hosts.set(`${raw.id}|${level}|${i}`, [a, b]);
      const mid = lerp(a, b, .5), y = inMain(...mid) ? lv.y : -s.plinth + level * (s.floorH || 3.3) + raiseAt(M.platforms, ...mid);
      const h = raw.mat === 'half' ? 1 : raw.h || (lv.top ? lv.h : lv.h - SLAB);
      addWall(level, a, b, flatTop(len, h), { y, mat: raw.mat, t: raw.w, off: 0, inward: [-(b[1] - a[1]) / len, (b[0] - a[0]) / len], ext: false, host: raw.id, edge: i, item: raw.id });
    }
  }

  // ---------- openings ----------
  const manual = new Set(s.manual || []);
  const wanted = [];
  for (const o of s.openings || []) wanted.push({ ...o, auto: false });
  if (main) for (const lv of base) if (!manual.has('main|' + lv.i)) wanted.push(...autoMain(s, base, lv, g));
  for (const q of blocks) if (!manual.has(q.b.id)) wanted.push(...autoRoom(s, q, W, L, main));
  for (const o of wanted) {
    const level = Math.min(o.level, levels.length - 1), seg = M.hosts.get(`${o.host}|${level}|${o.edge}`);
    if (!seg) continue;
    const [a, b] = seg, len = dist(a, b), c = lerp(a, b, o.t), ux = (b[0] - a[0]) / len, uz = (b[1] - a[1]) / len;
    let best = null, bd = .2;
    for (const r of refs[level]) {
      if (!r.wall || Math.abs(ux * r.uz - uz * r.ux) > .05) continue;
      const w = r.wall, u = (c[0] - w.a[0]) * w.ux + (c[1] - w.a[1]) * w.uz, d = Math.abs((c[0] - w.a[0]) * w.uz - (c[1] - w.a[1]) * w.ux);
      if (u < -.02 || u > w.len + .02) continue;
      if (d < bd) { bd = d; best = { w, u }; }
    }
    const door = isDoor(o.type);
    if (!best) { if (!o.auto) M.openings.push({ ...o, level, at: c, ux, uz, width: o.w, loose: true, door }); continue; }
    const w = best.w, width = Math.min(o.w, w.len - .08); if (width < .3) continue;
    const u0 = Math.max(.04, Math.min(w.len - width - .04, best.u - width / 2)), u1 = u0 + width;
    const half = w.mat === 'half'; if (half && !door) continue;
    const roof = minTop(w.top, u0, u1), sill = door ? 0 : Math.max(0, Math.min(o.sill, roof - .35)), h = half ? roof : Math.min(o.h, roof - sill - .06);
    if (h < .2) continue;
    if (w.openings.some(p => u0 < p.u1 + .06 && u1 > p.u0 - .06 && sill < p.y1 + .04 && sill + h > p.y0 - .04)) continue;
    const cut = { id: o.id, type: o.type, u0, u1, y0: sill, y1: sill + h, auto: o.auto, host: o.host, edge: o.edge, t: o.t, level, door, wall: w, at: lerp(w.a, w.b, (u0 + u1) / 2 / w.len), ux: w.ux, uz: w.uz, width };
    w.openings.push(cut); M.openings.push(cut);
  }
  // PUF walls with glass: view panels fill the length left free by doors and windows
  for (const w of M.walls) {
    if (w.mat !== 'pufglass' || w.openings.some(o => o.type === 'viewpanel')) continue;
    const roof = minTop(w.top, 0, w.len), y0 = Math.min(w.sill ?? .9, roof - .5), y1 = Math.min(w.head ?? 2.4, roof - .1); if (y1 - y0 < .3) continue;
    let free = [[.12, w.len - .12]];
    for (const o of w.openings) free = free.flatMap(([u, v]) => o.u1 + .1 <= u || o.u0 - .1 >= v ? [[u, v]] : [[u, o.u0 - .1], [o.u1 + .1, v]].filter(([m, n]) => n - m > .1));
    let k = 0;
    for (const [u, v] of free) {
      if (v - u < .6) continue;
      const n = Math.max(1, Math.round((v - u) / 1.35)), cell = (v - u) / n;
      for (let i = 0; i < n; i++) {
        const u0 = u + i * cell + .05, u1 = u0 + cell - .1, t = (u0 + u1) / 2 / w.len;
        const cut = { id: `view-${w.id}-${k++}`, type: 'viewpanel', u0, u1, y0, y1, auto: true, host: w.host, edge: w.edge, t, level: w.level, door: false, wall: w, at: lerp(w.a, w.b, t), ux: w.ux, uz: w.uz, width: u1 - u0, panel: true };
        w.openings.push(cut); M.openings.push(cut);
      }
    }
  }
  for (const w of M.walls) w.openings.sort((a, b) => a.u0 - b.u0);

  // ---------- main floors and frame ----------
  if (main) {
    const rect = [[-W / 2, L / 2], [W / 2, L / 2], [W / 2, -L / 2], [-W / 2, -L / 2]];
    for (const lv of base) M.slabs.push({ level: lv.i, pts: rect, holes: holes[lv.i].filter(h => inMain(...centreOf(h))), y: lv.y, t: lv.i ? SLAB : s.plinth, mat: lv.floor, main: true, ground: lv.i === 0 });
    const st = M.steel = buildSteel(s, g, { levels, nMain, holes, openings: M.openings });
    M.columns.push(...st.columns); M.members = st.members; M.beams = st.beams;
  }
  M.rframe = roomFrame(s, M); M.columns.push(...M.rframe.columns);
  M.gutters = s.gutters === false ? { runs: [], pipes: [], list: [] } : gutters(M.roofs, s.plinth, s.drain);
  // every gutter of the project, main building first
  M.drain = [...(main ? mainGutters(s, g) : []), ...M.gutters.list];

  // ---------- paths and railings ----------
  for (const raw of items) {
    if (raw.type !== 'path' && raw.type !== 'rail') continue;
    const pts = raw.pts.map(toModel), level = Math.min(raw.level, levels.length - 1), mid = lerp(pts[0], pts[1], .5);
    const y = inMain(...mid, .01) ? levels[level].y : -s.plinth + level * (s.floorH || 3.3) + raiseAt(M.platforms, ...mid);
    (raw.type === 'path' ? M.paths : M.rails).push({ id: raw.id, level, pts, w: raw.w, y });
  }

  // ---------- zones (when a floor has no rooms drawn) ----------
  if (main) {
    const lv = base.find(l => !l.stilt);
    if (lv && lv.i === 0 && !M.rooms.some(r => r.level === 0 && r.inside) && !items.some(i => i.type === 'wall' && i.level === 0)) {
      for (const z of zoneRects(s)) { const x = -W / 2 + z.x, zf = L / 2 - z.d; const pts = [[x, zf], [x + z.w, zf], [x + z.w, zf - z.depth], [x, zf - z.depth]];
        M.rooms.push({ id: 'zone:' + z.name, name: z.name, kind: kindOfName(z.name), level: 0, pts, area: z.area, c: [x + z.w / 2, zf - z.depth / 2], inside: true, zone: true, y: 0 }); }
    }
    if (s.stilt && !M.rooms.some(r => r.level === 0 && r.inside)) M.rooms.push({ id: 'stilt', name: 'Stilt parking', kind: 'parking', level: 0, pts: [[-W / 2, L / 2], [W / 2, L / 2], [W / 2, -L / 2], [-W / 2, -L / 2]], area: W * L, c: [0, 0], inside: true, zone: true, y: 0 });
  }

  // ---------- furniture ----------
  // the roof height above a point, looking a little way round it for things at the very edge
  function roofAt(x, z, near = 0) {
    const tries = near ? [[0, 0], [near, 0], [-near, 0], [0, near], [0, -near]] : [[0, 0]];
    for (const [dx, dz] of tries) {
      const hits = M.roofs.filter(r => inPoly(r.pts, x + dx, z + dz)).map(r => r.Hm(x + dx, z + dz));
      if (main) for (const f of g.faces) {
        if (!inPoly(f.map(p => [p[0], p[2]]), x + dx, z + dz)) continue;
        const [a, b, c] = [f[0], f[1], f[f.length - 1]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        if (Math.abs(n[1]) > 1e-6) hits.push(a[1] - (n[0] * (x + dx - a[0]) + n[2] * (z + dz - a[2])) / n[1]);
      }
      if (hits.length) return Math.max(...hits);
    }
    return null;
  }
  for (const raw of items) {
    if (!Object.hasOwn(FURN, raw.type)) continue;
    const it = mItem(raw), level = Math.min(raw.level, levels.length - 1);
    const y = inMain(it.x, it.z) ? levels[level].y : -s.plinth + level * (s.floorH || 3.3) + raiseAt(M.platforms, it.x, it.z);
    const room = M.rooms.find(r => r.level === level && !r.zone && inPoly(r.pts, it.x, it.z));
    const floor = room ? room.y : y, roofed = it.up === undefined && ONROOF.includes(it.type) ? roofAt(it.x, it.z) : null;
    const at = it.up !== undefined ? floor + it.up : roofed !== null ? roofed - .04 : floor + (MOUNT[it.type] || 0);
    M.furniture.push({ id: it.id, type: it.type, level, x: it.x, z: it.z, rot: it.rot, w: it.w, d: it.d, h: it.h || FURN[it.type][3], y: at, floor });
  }
  // ---------- pipe, drain, cable and gutter runs ----------
  for (const raw of items) {
    if (raw.type !== 'pipe') continue;
    const pts = raw.pts.map(toModel), level = Math.min(raw.level, levels.length - 1), mid = lerp(pts[0], pts[1], .5);
    const room = M.rooms.find(r => r.level === level && !r.zone && inPoly(r.pts, ...mid)), y = room ? room.y : inMain(...mid, .01) ? levels[level].y : -s.plinth + level * (s.floorH || 3.3) + raiseAt(M.platforms, ...mid);
    const roof = raw.h === undefined ? Math.min(...pts.map(p => roofAt(p[0], p[1], .6) ?? Infinity)) : null;
    M.runs.push({ id: raw.id, level, pts, use: raw.use, dia: raw.dia, y, h: raw.h !== undefined ? raw.h : Number.isFinite(roof) ? roof - y - .12 : PIPES[raw.use][3], len: pts.slice(1).reduce((a, p, i) => a + dist(pts[i], p), 0) });
  }
  if (s.furnishAuto) {
    // lights, fans, drains and roof fittings do not stand in for a room's furniture
    const own = M.furniture.filter(f => !MOUNT[f.type] && !ONROOF.includes(f.type) && !['Plumbing', 'Drainage', 'Roofing', 'Electrical'].includes(FURN[f.type][4]));
    for (const r of M.rooms) {
      if (r.bare || own.some(f => f.level === r.level && inPoly(r.pts, f.x, f.z))) continue;
      // keep clear of doors, stairs, lifts and voids, and of rooms drawn on top of this floor area
      const avoid = [...M.stairs.filter(q => q.level === r.level || q.level === r.level - 1).map(q => q.corners), ...M.lifts.filter(q => q.from <= r.level && q.to >= r.level).map(q => q.corners), ...M.voids.filter(q => q.level === r.level).map(q => q.corners),
        ...(r.zone ? M.rooms.filter(o => !o.zone && o.level === r.level).map(o => o.pts) : [])];
      const doors = M.openings.filter(o => o.level === r.level && o.door && !o.loose);
      if (r.kind === 'stair' && !M.stairs.some(q => q.level === r.level && inPoly(r.pts, q.x, q.z)) && r.level < levels.length - 1) {
        const bb = frameBox(r.pts); const it = { id: r.id, x: bb.cx, z: bb.cz, rot: bb.rot, w: Math.max(1.8, bb.w - .3), d: Math.max(2.6, bb.d - .3) };
        const c = boxCorners(it); M.stairs.push({ ...it, level: r.level, y: r.y, rise: levels[r.level].h, corners: c, auto: true, last: true });
        const slab = M.slabs.find(q => q.level === r.level + 1 && (q.main ? r.inside : true)); slab?.holes.push(c); continue;
      }
      for (const p of autoFurniture(r, avoid, doors)) M.furniture.push({ ...p, level: r.level, y: r.y, auto: true });
    }
  }
  M.found = foundations(s, M);
  return M;
}

// Auto openings of the main envelope on one floor.
function autoMain(s, base, lv, g) {
  if (lv.stilt) return [];
  const out = [], first = base.find(l => !l.stilt), isFirst = lv === first, sides = ['front', 'right', 'back', 'left'];
  const len = side => side === 'front' || side === 'back' ? s.W : s.L;
  const add = (type, side, t, extra = {}) => { const [, w, h, sill] = OPENINGS[type]; out.push({ id: `auto-${lv.i}-${out.length}`, level: lv.i, host: 'main', edge: sides.indexOf(side), t, type, w, h, sill, auto: true, ...extra }); };
  if (isFirst && lv.walls.front !== 'open') {
    const n = s.doors, w = Math.min(s.doorW, s.W * .9 / Math.max(1, n));
    for (let i = 0; i < n; i++) add(s.doorW >= 2.4 ? 'main' : s.doorW >= 1.5 ? 'double' : 'door', 'front', (i + .5) / n, { w, h: Math.min(lv.h - .3, 3) });
  }
  const wt = windowType(s), solid = ['left', 'right', 'back'].filter(k => SOLID.includes(lv.walls[k]));
  const spread = (count, type) => { if (!solid.length) return; for (let i = 0; i < count; i++) { const side = solid[i % solid.length], per = Math.ceil(count / solid.length), j = Math.floor(i / solid.length); add(type, side, (j + .5) / per, { w: Math.min(OPENINGS[type][1], len(side) / per * .8) }); } };
  if (isFirst) spread(s.windows, wt);
  else {
    if (SOLID.includes(lv.walls.front)) { const n = Math.max(1, Math.floor(s.W / 3.5)); for (let i = 0; i < n; i++) add(wt, 'front', (i + .5) / n); }
    if (s.windows) spread(s.windows, wt);
    else for (const side of solid) { const n = Math.floor(len(side) / 4); for (let i = 0; i < n; i++) add(wt, side, (i + .5) / n); }
  }
  if (lv.top && s.vents && solid.length) { const n = s.vents; for (let i = 0; i < n; i++) { const side = solid[i % solid.length], per = Math.ceil(n / solid.length), j = Math.floor(i / solid.length); add('vent', side, (j + .5) / per, { sill: Math.max(.3, lv.h - .75), w: Math.min(.9, len(side) / per * .7) }); } }
  return out;
}
// A door for every room, and windows for separate blocks.
function autoRoom(s, q, W, L, main) {
  const { b, pts, level, inside } = q, out = [];
  if (b.wall === 'open' || b.kind === 'parking' || b.kind === 'stair') return out;
  const add = (type, edge, t, extra = {}) => { const [, w, h, sill] = OPENINGS[type]; out.push({ id: `auto-${b.id}-${out.length}`, level, host: b.id, edge, t, type, w, h, sill, auto: true, ...extra }); };
  const matOf = i => b.sides?.[i]?.[0]?.mat || b.wall;
  const edges = pts.map((p, i) => { const r = pts[(i + 1) % pts.length], mid = lerp(p, r, .5); return { i, p, r, mid, len: dist(p, r), onShell: main && inside && ((Math.abs(Math.abs(mid[0]) - W / 2) < .16 && Math.abs(p[0] - r[0]) < .16) || (Math.abs(Math.abs(mid[1]) - L / 2) < .16 && Math.abs(p[1] - r[1]) < .16)) }; });
  const walled = edges.filter(e => matOf(e.i) !== 'open'), solid = walled.filter(e => matOf(e.i) !== 'pufglass'), doorable = solid.length ? solid : walled;
  const free = doorable.filter(e => !e.onShell && e.len >= 1.1);
  const door = inside ? free.sort((a, c) => Math.hypot(a.mid[0], a.mid[1] * .35) - Math.hypot(c.mid[0], c.mid[1] * .35))[0] : (level === 0 ? doorable.filter(e => e.len >= 1.1).sort((a, c) => c.mid[1] - a.mid[1])[0] : null);
  if (door) { const wide = ['dining', 'hall', 'showroom', 'entrance', 'finished', 'machine'].includes(b.kind) && door.len > 2.6; add(wide ? 'double' : 'door', door.i, .5, b.kind === 'toilet' || b.kind === 'wash' ? { w: .8 } : {}); }
  if (!inside && ['brick', 'board', 'stone', 'timber', 'acp', 'sheet', 'puf'].includes(b.wall)) for (const e of edges) {
    if (b.sides?.[e.i]) continue; // sides set by hand get only the openings you place
    if (e === door) { if (e.len > 6) { add(windowType(s), e.i, .16); add(windowType(s), e.i, .84); } continue; }
    const n = b.kind === 'toilet' || b.kind === 'store' ? 0 : Math.floor(e.len / 3.5); for (let j = 0; j < n; j++) add(windowType(s), e.i, (j + .5) / n);
    if (b.kind === 'toilet' || b.kind === 'store') add('vent', e.i, .5);
  }
  return out;
}
// The tightest box around a polygon, aligned with its longest side.
export function frameBox(P) {
  let best = 0, len = 0; P.forEach((p, i) => { const l = dist(p, P[(i + 1) % P.length]); if (l > len) { len = l; best = i; } });
  const a = P[best], b = P[(best + 1) % P.length];
  let ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]) / D2R; // same sense as item rotation
  ang = ((ang % 90) + 90) % 90; if (ang > 45) ang -= 90;
  const c = Math.cos(ang * D2R), n = Math.sin(ang * D2R), ax = [c, -n], ay = [-n, -c];
  const us = P.map(p => p[0] * ax[0] + p[1] * ax[1]), vs = P.map(p => p[0] * ay[0] + p[1] * ay[1]);
  const u = (Math.min(...us) + Math.max(...us)) / 2, v = (Math.min(...vs) + Math.max(...vs)) / 2;
  return { cx: u * ax[0] + v * ay[0], cz: u * ax[1] + v * ay[1], w: Math.max(...us) - Math.min(...us), d: Math.max(...vs) - Math.min(...vs), rot: ang };
}
// Furniture that suits the room, placed only where it fits.
export function autoFurniture(r, avoid = [], doors = []) {
  const bb = frameBox(r.pts), out = [], c = Math.cos(bb.rot * D2R), n = Math.sin(bb.rot * D2R), ax = [c, -n], ay = [-n, -c];
  const W = bb.w, D = bb.d;
  const world = (u, v) => [bb.cx + ax[0] * u + ay[0] * v, bb.cz + ax[1] * u + ay[1] * v];
  const taken = [];
  // u across, v toward the back, measured from the middle of the box
  function put(type, u, v, turn = 0) {
    const [, w, d, h] = FURN[type], [x, z] = world(u, v), rot = bb.rot + turn, it = { type, x, z, rot, w, d, h };
    const corners = boxCorners({ ...it, w: w + .16, d: d + .16 });
    if (!corners.every(([a, b]) => inPoly(r.pts, a, b))) return false;
    const rad = Math.hypot(w, d) / 2;
    if (doors.some(o => Math.hypot(o.at[0] - x, o.at[1] - z) < Math.min(w, d) / 2 + .9)) return false;
    if (avoid.some(h => inPoly(h, x, z) || corners.some(([a, b]) => inPoly(h, a, b)))) return false;
    if (taken.some(t => Math.hypot(t.x - x, t.z - z) < Math.min(rad, t.rad) * 1.25)) return false;
    taken.push({ x, z, rad }); out.push(it); return true;
  }
  const grid = (type, pw, pd, margin = .5, max = 80, turn = 0) => {
    const [, w, d] = FURN[type], ew = turn % 180 ? d : w, ed = turn % 180 ? w : d, nx = Math.floor((W - 2 * margin - ew) / pw) + 1, ny = Math.floor((D - 2 * margin - ed) / pd) + 1;
    let k = 0; for (let j = 0; j < ny && k < max; j++) for (let i = 0; i < nx && k < max; i++) if (put(type, (i - (nx - 1) / 2) * pw, (j - (ny - 1) / 2) * pd, turn)) k++;
    return k;
  };
  const alongBack = (type, count, inset = .12, side = 1) => { const [, w, d] = FURN[type]; const nx = Math.min(count, Math.max(1, Math.floor((W - .3) / (w + .25)))); for (let i = 0; i < nx; i++) put(type, (i - (nx - 1) / 2) * (w + .25), side * (D / 2 - d / 2 - inset), side < 0 ? 180 : 0); };
  if (/meeting|conference|board ?room/i.test(r.name)) { if (!grid('conference', 4.2, 3, .35, 4)) put('table4', 0, 0); return out; }
  if (r.zone && /pantry|break ?room|cafeteria/i.test(r.name)) { alongBack('sink', 1, .12); put('fridge', W / 2 - .6, -D / 2 + .7, 90); grid('table2', 2, 1.8, .6, 6); return out; }
  switch (r.kind) {
    case 'dining': if (!grid('table4', 2.4, 2.3, .4, 60)) grid('table2', 1.8, 1.4, .2, 20); break;
    case 'kitchen': alongBack('stove', 3); alongBack('sink', 1, .12, -1); grid('prep', 2.6, 2.2, 1.1, 6); put('fridge', -W / 2 + .75, 0, 90); break;
    case 'store': grid('rack', 3.1, 1.9, .3, 30); break;
    case 'finished': alongBack('shelf', 4); grid('pallet', 1.8, 1.8, .9, 8); break;
    case 'machine': grid('machine', 4, 3.4, .9, 24); break;
    case 'office': if (r.area < 14) { put('desk', 0, D / 2 - 1); alongBack('shelf', 1, .12, -1); } else grid('desk', 2.3, 2.2, .35, 40); break;
    case 'cash': put('counter', 0, 0); break;
    case 'toilet': alongBack('wc', 4); alongBack('basin', 3, .08, -1); break;
    case 'wash': alongBack('basin', 5); break;
    case 'living': alongBack('sofa', 1, .15); put('coffee', 0, D / 2 - 1.8); alongBack('tv', 1, .1, -1); put('armchair', -W / 2 + .75, D / 2 - 1.8, 90); put('plant', W / 2 - .5, D / 2 - .5); break;
    case 'bedroom': if (!put('bed', 0, D / 2 - 1.2)) put('bed1', 0, D / 2 - 1.15); put('wardrobe', -W / 2 + .45, -D / 2 + 1.2, 90); put('dresser', W / 2 - .4, -D / 2 + 1, 90); break;
    case 'pooja': put('altar', 0, D / 2 - .6); grid('mat', 2.8, 1.2, .5, 20); break;
    case 'hall': put('stage', 0, D / 2 - 1.4); for (let v = D / 2 - 4; v > -D / 2 + .8; v -= 1.15) { const m = Math.floor((W - 1.8) / 2 / 3.15); for (let i = 0; i < Math.max(1, m); i++) { put('chairs', .75 + 1.5 + i * 3.15, v); put('chairs', -.75 - 1.5 - i * 3.15, v); } } break;
    case 'showroom': if (!grid('gondola', 3.2, 2.1, .6, 30)) put('mannequin', 0, 0); if (r.area > 12) put('counter', W / 2 - 1.6, -D / 2 + .8); break;
    case 'parking': grid('car', 2.7, 5.4, .3, 40, D >= 4.9 ? 0 : 90); break;
    case 'entrance': put('reception', 0, D / 2 - 1); alongBack('sofa', 1, .15, -1); put('plant', W / 2 - .5, D / 2 - .5); put('plant', -W / 2 + .5, D / 2 - .5); break;
    case 'guard': put('desk', 0, 0); break;
    case 'electrical': grid('machine', 3, 2.2, .4, 2); break;
  }
  return out;
}

// Quantities that come straight from the model.
export function modelQuantities(M) {
  const walls = {}, openings = {}; let glass = 0;
  for (const w of M.walls) {
    let a = 0; for (let i = 1; i < w.top.length; i++) a += (w.top[i][0] - w.top[i - 1][0]) * (w.top[i][1] + w.top[i - 1][1]) / 2;
    for (const o of w.openings) a -= (o.u1 - o.u0) * (o.y1 - o.y0);
    const key = w.block ? 'block' : w.item ? 'partition' : 'main'; walls[key] ||= {}; walls[key][w.mat] = (walls[key][w.mat] || 0) + Math.max(0, a);
  }
  for (const o of M.openings) { if (o.loose) continue; const rate = OPENINGS[o.type][4]; if (!rate) continue; openings[rate] = (openings[rate] || 0) + 1; }
  const slabs = M.slabs.filter(q => q.level > 0).reduce((a, q) => a + Math.max(0, polyAreaXZ(q.pts) - q.holes.reduce((b, h) => b + polyAreaXZ(h), 0)), 0);
  const rail = M.rails.reduce((a, r) => a + r.pts.reduce((b, p, i) => i ? b + dist(r.pts[i - 1], p) : 0, 0), 0);
  const pipes = {};
  for (const r of M.runs) { const k = PIPES[r.use][4]; pipes[k] = (pipes[k] || 0) + r.len; }
  return { pipes, walls, openings, glass, slabs, rail, flights: M.stairs.filter(q => q.kind !== 'escalator').length, escalators: M.stairs.filter(q => q.kind === 'escalator').length, lifts: M.lifts.length, stops: M.lifts.reduce((a, l) => a + l.to - l.from + 1, 0), ramps: M.ramps.reduce((a, r) => a + r.w * r.d, 0), paths: M.paths };
}
export { blockInfo, toPlotPts, edgeDist };
