// One steel frame shared by all the separate rooms: where rooms meet they use the same column and the same beam.
// Columns are placed automatically, one per corner, and every one can then be moved, removed, resized or added to.
import { D2R } from './geo.js';
import { newId } from './blocks.js';
import { parseSec } from './steel.js';
import { ridgeAt } from './broof.js';

export const RSECS = { col: ['Columns', 'SHS 100x100x4'], beam: ['Eave and tie beams', 'RHS 100x50x4'], raf: ['Rafters', 'RHS 100x50x4'], pur: ['Purlins', 'Z 100x50x20x2'], link: ['Added members', 'RHS 80x40x3'] };
const JOIN = .35; // corners closer than this share one column
const num = (v, a, b, d) => { v = parseFloat(v); return Number.isFinite(v) ? Math.round(Math.min(b, Math.max(a, v)) * 1000) / 1000 : d; };
const KEY = /^[nma]:[\w-]{1,24}(:[\d.]{1,12}){0,2}$/;

export function cleanRframe(f) {
  f = f && typeof f === 'object' ? f : {};
  const o = { on: f.on !== false, bay: num(f.bay, 2, 12, 6), rm: [], mv: {}, sec: {}, add: [], links: [], rmB: [] };
  for (const [k, [, d]] of Object.entries(RSECS)) o[k] = parseSec(f[k]) ? f[k] : d;
  o.rm = [...new Set((Array.isArray(f.rm) ? f.rm : []).filter(k => KEY.test(k)))].slice(0, 400);
  o.rmB = [...new Set((Array.isArray(f.rmB) ? f.rmB : []).filter(k => typeof k === 'string' && /^b:[\w:.|-]{3,90}$/.test(k)))].slice(0, 400);
  for (const [k, v] of Object.entries(f.mv && typeof f.mv === 'object' ? f.mv : {}).slice(0, 400)) if (KEY.test(k) && Array.isArray(v)) o.mv[k] = [num(v[0], -200, 200, 0), num(v[1], -200, 200, 0)];
  for (const [k, v] of Object.entries(f.sec && typeof f.sec === 'object' ? f.sec : {}).slice(0, 600)) if ((KEY.test(k) || /^b:/.test(k)) && k.length < 100 && parseSec(v)) o.sec[k] = v;
  const point = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? [num(p[0], -5000, 5000, 0), num(p[1], -5000, 5000, 0), num(p[2], -10, 60, 0)] : null;
  for (const c of (Array.isArray(f.add) ? f.add : []).slice(0, 150)) if (c && /^[\w-]{1,24}$/.test(c.id)) o.add.push({ id: c.id, x: num(c.x, -5000, 5000, 0), y: num(c.y, -5000, 5000, 0), level: Math.round(num(c.level, 0, 11, 0)), h: num(c.h, 0, 20, 0) });
  for (const c of (Array.isArray(f.links) ? f.links : []).slice(0, 300)) { const a = point(c?.a), b = point(c?.b); if (a && b && /^[\w-]{1,24}$/.test(c.id)) o.links.push({ id: c.id, a, b, sec: parseSec(c.sec) ? c.sec : '' }); }
  return o;
}

// segments of the line f(p) = t that lie inside an outline of [x, z] points; g orders the points along it
function chords(pts, f, g, t) {
  const hit = [];
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], a = f(p) - t, b = f(q) - t; if ((a > 0) !== (b > 0)) { const k = a / (a - b); hit.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); } });
  hit.sort((a, b) => g(a) - g(b));
  const out = []; for (let i = 0; i + 1 < hit.length; i += 2) if (g(hit[i + 1]) - g(hit[i]) > .2) out.push([hit[i], hit[i + 1]]);
  return out;
}

export function roomFrame(s, M) {
  const F = s.rframe || cleanRframe(), out = { columns: [], beams: [], members: [], nodes: [] };
  const frame = M.frame, floorH = s.floorH || 3.3;
  // members you drew between two points stand even when the automatic frame is switched off
  const links = () => { for (const l of F.links) { const [x, z] = frame.model(l.a[0], l.a[1]), [u, v] = frame.model(l.b[0], l.b[1]); out.members.push({ kind: 'link', id: l.id, a: [x, l.a[2], z], b: [u, l.b[2], v], sec: l.sec || F.link, level: 0 }); } };
  if (!F.on) { links(); return out; }
  const vec = (dx, dy) => { const a = frame.model(0, 0), b = frame.model(dx, dy); return [b[0] - a[0], b[1] - a[1]]; };
  const blockOf = new Map((s.blocks || []).map(b => [b.id, b]));
  const covered = r => M.rooms.some(o => o !== r && o.outside && o.level === r.level + 1 && Math.hypot(o.c[0] - r.c[0], o.c[1] - r.c[1]) < Math.sqrt(r.area));
  const rooms = M.rooms.filter(r => r.outside && !r.zone && r.frame !== false && (blockOf.get(r.id)?.roof !== 'open' || M.planes.has(r.id) || covered(r))).map(r => ({ ...r, plane: M.planes.get(r.id), under: covered(r) }));
  const roofAt = (r, x, z) => r.under || !r.plane ? r.y + (r.under ? floorH - .15 : blockOf.get(r.id)?.h || 3) : r.plane.Hm(x, z);
  const mains = M.columns.filter(c => c.kind !== 'placed' && c.kind !== 'room');
  const onMain = (x, z, y) => mains.some(c => Math.hypot(c.x - x, c.z - z) < JOIN && y > c.y0 - .6 && y < c.y1 + .6);

  const levels = [...new Set([...rooms.map(r => r.level), ...F.add.map(a => a.level)])].sort((a, b) => a - b);
  for (const level of levels) {
    const here = rooms.filter(r => r.level === level), nodes = [];
    const node = (x, z, key) => { let n = nodes.find(q => Math.hypot(q.x - x, q.z - z) < JOIN); if (!n) { n = { key, x, z, level, rooms: new Set() }; nodes.push(n); } return n; };
    // 1. corners
    const corners = here.map(r => r.pts.map(([x, z], i) => node(x, z, `n:${r.id}:${i}:0`)));
    // 2. each side is cut where another room's corner stands on it
    const segs = new Map();
    here.forEach((r, k) => r.pts.forEach((p, i) => {
      const a = corners[k][i], b = corners[k][(i + 1) % r.pts.length]; if (a === b) return;
      const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
      const on = nodes.filter(n => n !== a && n !== b).map(n => ({ n, t: ((n.x - a.x) * dx + (n.z - a.z) * dz) / (len * len), d: Math.abs((n.x - a.x) * dz - (n.z - a.z) * dx) / len })).filter(q => q.d < JOIN && q.t * len > JOIN * .7 && (1 - q.t) * len > JOIN * .7).sort((p, q) => p.t - q.t);
      const chain = [a, ...on.map(q => q.n), b];
      for (let j = 0; j + 1 < chain.length; j++) {
        const u = chain[j], v = chain[j + 1], id = [u.key, v.key].sort().join('|');
        let g = segs.get(id); if (!g) segs.set(id, g = { a: u, b: v, rooms: [], room: r, edge: i }); g.rooms.push(r); u.rooms.add(r); v.rooms.add(r);
      }
    }));
    // 3. long stretches get columns in between
    const count = new Map(), pieces = [];
    for (const g of segs.values()) {
      const len = Math.hypot(g.b.x - g.a.x, g.b.z - g.a.z), n = Math.max(1, Math.ceil(len / F.bay - .02));
      let prev = g.a;
      for (let j = 1; j <= n; j++) {
        let next = g.b;
        if (j < n) { const at = `${g.room.id}:${g.edge}`, k = (count.get(at) || 0) + 1; count.set(at, k); next = node(g.a.x + (g.b.x - g.a.x) * j / n, g.a.z + (g.b.z - g.a.z) * j / n, `m:${g.room.id}:${g.edge}:${k}`); g.rooms.forEach(r => next.rooms.add(r)); }
        if (next !== prev) pieces.push({ a: prev, b: next, rooms: g.rooms });
        prev = next;
      }
    }
    // 4. columns you added yourself
    for (const c of F.add.filter(c => c.level === level)) { const [x, z] = frame.model(c.x, c.y); nodes.push({ key: `a:${c.id}`, id: c.id, x, z, level, rooms: new Set(here.filter(r => Math.hypot(r.c[0] - x, r.c[1] - z) < Math.sqrt(r.area) * 1.2)), own: c }); }
    // 5. your moves, then heights
    for (const n of nodes) {
      const mv = F.mv[n.key]; n.home = [n.x, n.z]; if (mv) { const [dx, dz] = vec(...mv); n.x += dx; n.z += dz; }
      const list = [...n.rooms], y0 = list.length ? Math.min(...list.map(r => r.y)) : level * floorH + .45 - s.plinth;
      n.y0 = y0; n.top = n.own?.h ? y0 + n.own.h : list.length ? Math.max(...list.map(r => roofAt(r, n.x, n.z))) : y0 + 3;
      n.main = onMain(n.x, n.z, (n.y0 + n.top) / 2);
      n.off = F.rm.includes(n.key);
      if (n.main) continue;
      out.nodes.push({ key: n.key, x: n.x, z: n.z, y0: n.y0, y1: n.top, level, off: n.off, rooms: list.map(r => r.id) });
      if (n.off) continue;
      const sec = F.sec[n.key] || F.col, D = parseSec(sec);
      out.columns.push({ key: n.key, id: n.key, x: n.x, z: n.z, y0: n.y0, y1: n.top, sec, w: D.d / 1000, d: D.b / 1000, rot: -(blockOf.get(list[0]?.id)?.rot || 0) + frame.ang / D2R, kind: 'room', level, rooms: list.map(r => r.id), added: !!n.own, moved: !!mv });
    }
    // 6. beams, one per stretch however many rooms share it
    const done = new Set();
    for (const g of pieces) {
      const key = `b:${[g.a.key, g.b.key].sort().join('|')}`; if (done.has(key) || F.rmB.includes(key)) continue; done.add(key);
      if (g.a.main && g.b.main) continue;
      const hi = (x, z) => Math.max(...g.rooms.map(r => roofAt(r, x, z))), p = [g.a.x, g.a.z], q = [g.b.x, g.b.z];
      const r = g.rooms.find(r => r.plane && !r.under), t = r ? ridgeAt(r.plane, p, q) : null;
      const line = [0, ...(t === null ? [] : [t]), 1].map(k => { const x = p[0] + (q[0] - p[0]) * k, z = p[1] + (q[1] - p[1]) * k; return [x, hi(x, z) - .06, z]; });
      for (let i = 0; i + 1 < line.length; i++) out.beams.push({ key, a: line[i], b: line[i + 1], sec: F.sec[key] || F.beam, level, role: 'rbeam' });
    }
  }
  // 7. rafters down the slope and purlins across it
  for (const roof of M.roofs) {
    const ids = roof.rooms || [], list = rooms.filter(r => ids.includes(r.id)); if (!list.length) continue;
    const P = roof.plane.P, dir = roof.dir, Q = p => p[1] * dir[0] - p[0] * dir[1];
    const at = (p, drop) => [p[0], roof.Hm(...p) - drop, p[1]];
    const qs = roof.pts.map(Q), q0 = Math.min(...qs), q1 = Math.max(...qs), nr = Math.max(1, Math.ceil((q1 - q0) / Math.min(3, F.bay)));
    for (let i = 1; i < nr; i++) for (const [a, b] of chords(roof.pts, Q, P, q0 + (q1 - q0) * i / nr)) {
      const t = ridgeAt(roof.plane, a, b), line = t === null ? [a, b] : [a, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], b];
      for (let j = 0; j + 1 < line.length; j++) out.members.push({ kind: 'raf', a: at(line[j], .1), b: at(line[j + 1], .1), sec: F.raf, level: roof.level });
    }
    const ps = roof.pts.map(P), p0 = Math.min(...ps), p1 = Math.max(...ps), np = Math.max(1, Math.ceil((p1 - p0) / 1.4));
    for (let i = 0; i <= np; i++) for (const [a, b] of chords(roof.pts, P, Q, p0 + .04 + (p1 - p0 - .08) * i / np)) out.members.push({ kind: 'pur', a: at(a, .02), b: at(b, .02), sec: F.pur, level: roof.level });
  }
  links();
  return out;
}

export const isRoomKey = k => /^[nma]:/.test(k || '');
const copy = s => JSON.parse(JSON.stringify(s.rframe || cleanRframe()));
const r3 = v => Math.round(v * 1000) / 1000;
// Your changes to the automatic frame. Each returns the new settings.
export const frameOps = {
  set(s, change) { return { ...copy(s), ...change }; },
  // move a column by a distance on the plot
  shift(s, key, dx, dy) {
    const f = copy(s);
    if (key[0] === 'a') f.add = f.add.map(c => 'a:' + c.id === key ? { ...c, x: r3(c.x + dx), y: r3(c.y + dy) } : c);
    else { const [x, y] = f.mv[key] || [0, 0], v = [r3(x + dx), r3(y + dy)]; if (v[0] || v[1]) f.mv[key] = v; else delete f.mv[key]; }
    return f;
  },
  // the same, given as model distances
  moveBy(s, M, c, dx, dz) { const a = M.frame.plot(c.x, c.z), b = M.frame.plot(c.x + dx, c.z + dz); return frameOps.shift(s, c.key, b.x - a.x, b.y - a.y); },
  remove(s, key) { const f = copy(s); if (key[0] === 'a') { f.add = f.add.filter(c => 'a:' + c.id !== key); delete f.sec[key]; } else if (!f.rm.includes(key)) f.rm.push(key); return f; },
  restore(s, key) { const f = copy(s); f.rm = f.rm.filter(k => k !== key); f.rmB = f.rmB.filter(k => k !== key); return f; },
  home(s, key) { const f = copy(s); delete f.mv[key]; f.rm = f.rm.filter(k => k !== key); return f; },
  add(s, M, x, z, level = 0) { const f = copy(s), id = newId(), p = M.frame.plot(x, z); f.add.push({ id, x: r3(p.x), y: r3(p.y), level, h: 0 }); return { rframe: f, key: 'a:' + id }; },
  section(s, key, sec) { const f = copy(s); if (sec === 'auto') delete f.sec[key]; else f.sec[key] = sec; return f; },
  removeBeam(s, key) { const f = copy(s); if (!f.rmB.includes(key)) f.rmB.push(key); return f; },
  link(s, M, a, b) { const f = copy(s), id = newId(), at = ([x, y, z]) => { const p = M.frame.plot(x, z); return [r3(p.x), r3(p.y), r3(y)]; }; f.links.push({ id, a: at(a), b: at(b), sec: '' }); return f; },
  removeLink(s, id) { const f = copy(s); f.links = f.links.filter(l => l.id !== id); return f; },
  linkSection(s, id, sec) { const f = copy(s); f.links = f.links.map(l => l.id === id ? { ...l, sec: sec === 'auto' ? '' : sec } : l); return f; },
  reset(s) { const f = copy(s); return { ...f, rm: [], mv: {}, sec: {}, add: [], links: [], rmB: [] }; },
};

// metres and kilograms of the room frame, by section
export function roomFrameTotals(rf) {
  const rows = new Map();
  const put = (group, code, len) => { const D = parseSec(code); if (!D) return; const k = group + code, r = rows.get(k) || rows.set(k, { group, sec: code, n: 0, len: 0, kg: 0 }).get(k); r.n++; r.len += len; r.kg += len * D.kgm; };
  const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  for (const c of rf.columns) put('Columns', c.sec, c.y1 - c.y0);
  for (const b of rf.beams) put('Eave and tie beams', b.sec, length(b.a, b.b));
  for (const m of rf.members) put(m.kind === 'raf' ? 'Rafters' : m.kind === 'pur' ? 'Purlins' : 'Added members', m.sec, length(m.a, m.b));
  const list = [...rows.values()];
  return { rows: list, kg: list.reduce((a, r) => a + r.kg, 0) };
}
