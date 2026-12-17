// Footings, tie beams and raised ground. Sizes are the ones you enter; an engineer must design them.
// Model coordinates; levels are heights above the finished ground.
import { area, perimeter, pointIn } from './geo.js';

const r3 = v => Math.round(v * 1000) / 1000;
const num = (v, a, b, d) => { v = parseFloat(v); return Number.isFinite(v) ? r3(Math.min(b, Math.max(a, v))) : d; };
// [label, smallest, largest, usual]
export const FOUND = {
  len: ['Footing length', .4, 8, 1.2], wid: ['Footing width', .4, 8, 1.2], thk: ['Footing thickness', .15, 2, .35], depth: ['Founding depth below natural ground', .3, 8, 1.5],
  pcc: ['Plain concrete bed under it', 0, .5, .1], ped: ['Pedestal, square side', .2, 1.2, .35],
  tieW: ['Tie beam width', .15, .8, .23], tieD: ['Tie beam depth', .15, 1.2, .3], tieTop: ['Tie beam top above ground', -3, 4, 0], span: ['Tie columns closer than', 1, 30, 8],
};
const OWN = ['len', 'wid', 'thk', 'depth'];
const KEY = /^[\w:.,|-]{1,80}$/;

export function cleanFound(f) {
  f = f && typeof f === 'object' ? f : {};
  const o = { on: f.on !== false, tie: f.tie !== false, raise: num(f.raise, 0, 6, 0), retain: f.retain !== false, rebar: num(f.rebar, 0, 400, 90), over: {}, rm: [], cut: [], add: [] };
  for (const [k, [, a, b, d]] of Object.entries(FOUND)) o[k] = num(f[k], a, b, d);
  for (const [k, v] of Object.entries(f.over && typeof f.over === 'object' ? f.over : {}).slice(0, 600)) if (KEY.test(k) && v && typeof v === 'object') {
    const q = {}; for (const n of OWN) if (Number.isFinite(parseFloat(v[n]))) q[n] = num(v[n], FOUND[n][1], FOUND[n][2], FOUND[n][3]);
    if (Object.keys(q).length) o.over[k] = q;
  }
  o.rm = [...new Set((Array.isArray(f.rm) ? f.rm : []).filter(k => typeof k === 'string' && KEY.test(k)))].slice(0, 600);
  o.cut = [...new Set((Array.isArray(f.cut) ? f.cut : []).filter(k => typeof k === 'string' && k.length < 180))].slice(0, 600);
  o.add = (Array.isArray(f.add) ? f.add : []).filter(k => typeof k === 'string' && k.length < 180 && k.includes('~')).slice(0, 300);
  return o;
}

const pair = (a, b) => [a, b].sort().join('~');

export function foundations(s, M) {
  const F = s.found || cleanFound(), ground = -s.plinth, natural = ground - F.raise;
  const out = { on: F.on, footings: [], off: [], ties: [], cuts: [], schedule: [], q: {}, raised: [], ground, natural };
  // what the raised ground needs, whether or not footings are listed
  const plot = (M.plotPoly || []).map(([x, y]) => ({ x, y }));
  const ground3 = (name, pts, h, retain) => { if (h > 0 && pts.length > 2) out.raised.push({ name, h, area: area(pts), edge: perimeter(pts), retain, fill: area(pts) * h, wall: retain ? perimeter(pts) * h : 0 }); };
  ground3('Whole plot', plot, F.raise, F.retain);
  (M.platforms || []).forEach((p, i) => ground3(`Raised area ${i + 1}`, p.pts.map(([x, y]) => ({ x, y })), p.h, p.retain));
  if (!F.on) return out;

  // one footing under every column that stands on the ground
  const all = [];
  const take = (c, key, group) => {
    const near = all.find(q => Math.hypot(q.x - c.x, q.z - c.z) < .35); if (near) { near.base = Math.min(near.base, c.y0); near.alias.push(key); return; }
    all.push({ key, alias: [key], x: c.x, z: c.z, base: c.y0, rot: c.rot || 0, group });
  };
  for (const c of M.columns) {
    if (c.kind === 'room') continue;
    if (c.kind === 'placed' ? c.level : c.y0 > (M.levels[0]?.y || 0) + .35) continue;
    take(c, String(c.key || c.id).slice(0, 60), c.kind === 'placed' ? 'placed' : 'main');
  }
  for (const c of M.rframe.columns) if (!c.level) take(c, c.key, 'room');
  for (const q of all) {
    if (F.rm.includes(q.key)) { out.off.push(q); continue; }
    const own = F.over[q.key], size = Object.fromEntries(OWN.map(n => [n, own?.[n] ?? F[n]]));
    out.footings.push({ ...q, ...size, ped: F.ped, own: !!own, bottom: natural - size.depth });
  }
  // marks, biggest first
  const sizes = new Map();
  for (const f of out.footings) { const k = OWN.map(n => f[n]).join('/'); (sizes.get(k) || sizes.set(k, []).get(k)).push(f); }
  [...sizes.values()].sort((a, b) => b[0].len * b[0].wid - a[0].len * a[0].wid || b[0].depth - a[0].depth).forEach((list, i) => {
    const mark = `F${i + 1}`; list.forEach(f => f.mark = mark);
    const f = list[0]; out.schedule.push({ mark, len: f.len, wid: f.wid, thk: f.thk, depth: f.depth, n: list.length });
  });

  // tie beams: along the building's grid lines, along the room frame, and the ones you add
  const byKey = new Map(out.footings.flatMap(f => f.alias.map(k => [k, f])));
  const seen = new Set();
  const tie = (a, b, mine = false) => {
    if (!a || !b || a === b) return; const key = pair(a.key, b.key); if (seen.has(key)) return; seen.add(key);
    const t = { key, a, b, len: Math.hypot(b.x - a.x, b.z - a.z), mine };
    (F.cut.includes(key) ? out.cuts : out.ties).push(t);
  };
  if (F.tie) {
    const main = out.footings.filter(f => f.group !== 'room');
    for (const [fixed, along] of [['x', 'z'], ['z', 'x']]) {
      const lines = [];
      for (const f of [...main].sort((a, b) => a[fixed] - b[fixed])) { const l = lines[lines.length - 1]; if (l && f[fixed] - l.at < .2) l.list.push(f); else lines.push({ at: f[fixed], list: [f] }); }
      for (const l of lines) { l.list.sort((a, b) => a[along] - b[along]); for (let i = 0; i + 1 < l.list.length; i++) if (l.list[i + 1][along] - l.list[i][along] <= F.span + .01) tie(l.list[i], l.list[i + 1]); }
    }
    const near = p => { let best = null, d = .45; for (const f of out.footings) { const e = Math.hypot(f.x - p[0], f.z - p[2]); if (e < d) { d = e; best = f; } } return best; };
    for (const b of M.rframe.beams) if (!b.level) {
      // the two ends of this stretch (a beam under a ridge comes in two pieces)
      const same = M.rframe.beams.filter(q => q.key === b.key);
      if (same[0] === b) tie(near(b.a), near(same[same.length - 1].b));
    }
    // where a room column was shared with the main building the beam list leaves it out, so link by place
    for (const f of out.footings.filter(f => f.group === 'room')) {
      if (out.ties.some(t => t.a === f || t.b === f)) continue;
      const next = out.footings.filter(q => q !== f).sort((a, b) => Math.hypot(a.x - f.x, a.z - f.z) - Math.hypot(b.x - f.x, b.z - f.z))[0];
      if (next && Math.hypot(next.x - f.x, next.z - f.z) <= F.span) tie(f, next);
    }
  }
  for (const k of F.add) { const [a, b] = k.split('~'); tie(byKey.get(a), byKey.get(b), true); }

  // quantities
  const q = { excav: 0, pcc: 0, rcc: 0, form: 0, refill: 0, anchor: out.footings.length, steel: 0 };
  for (const f of out.footings) {
    const pedH = Math.max(0, f.base - (f.bottom + f.thk)), below = Math.max(0, natural - (f.bottom + f.thk));
    const dig = (f.len + .6) * (f.wid + .6) * (f.depth + F.pcc), bed = F.pcc ? (f.len + .2) * (f.wid + .2) * F.pcc : 0, pad = f.len * f.wid * f.thk, ped = f.ped * f.ped * pedH;
    q.excav += dig; q.pcc += bed; q.rcc += pad + ped; q.refill += Math.max(0, dig - bed - pad - f.ped * f.ped * Math.min(pedH, below));
    q.form += 2 * (f.len + f.wid) * f.thk + 4 * f.ped * pedH;
    f.pedH = pedH;
  }
  const top = ground + F.tieTop, sunk = Math.max(0, Math.min(F.tieD, natural - (top - F.tieD)));
  for (const t of out.ties) {
    const clear = Math.max(0, t.len - F.ped), v = clear * F.tieW * F.tieD;
    q.rcc += v; q.form += 2 * clear * F.tieD; q.excav += clear * (F.tieW + .3) * sunk; q.refill += clear * .3 * sunk;
  }
  q.steel = q.rcc * F.rebar;
  out.q = q; out.top = top; out.tieW = F.tieW; out.tieD = F.tieD; out.pcc = F.pcc;
  return out;
}

// how much the ground is raised at a point on the plot, above the general ground
export const raiseAt = (platforms, x, y) => Math.max(0, ...platforms.filter(p => pointIn(p.pts.map(([a, b]) => ({ x: a, y: b })), x, y)).map(p => p.h));
