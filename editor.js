// The floor plan editor. Everything is drawn in the building's own directions: front at the bottom.
import { cornerTo, pickCorner } from './roomui.js';
import { PIPES } from './elements.js';
import { frameOps } from './rframe.js';
import * as C from './core.js';
import * as ops from './ops.js';
import { Drawing } from './cad.js';
import { gridLines } from './arch.js';
import { symbol, wallPoly, planOpening, planStair, WALLFILL } from './drawings.js';
import { esc } from './ui.js';

const D2R = Math.PI / 180;
const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const segDist = (x, z, a, b) => { const vx = b[0] - a[0], vz = b[1] - a[1], l = vx * vx + vz * vz || 1, t = Math.max(0, Math.min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / l)); return Math.hypot(a[0] + vx * t - x, a[1] + vz * t - z); };
// drawing ink → theme colours
const INK = { ink: 'var(--ink)', wall: 'var(--ink)', soft: 'var(--mut)', faint: 'var(--faint)', paper: 'var(--plan)', fill: 'var(--s2)', accent: 'var(--red)', glass: 'var(--glass)', green: 'color-mix(in srgb,var(--ok) 25%,transparent)', greenline: 'var(--ok)', timber: '#a9865c', brick: '#a85a42' };
const col = c => !c ? 'none' : INK[c] || c;
const n = v => +v.toFixed(3);
const TINT = { dining: '#d9a441', kitchen: '#d7662f', toilet: '#3f8fd2', wash: '#3f8fd2', bedroom: '#8a68c9', living: '#5aa66a', office: '#4d7fb8', store: '#8c7b64', finished: '#8c7b64', machine: '#78858d', entrance: '#c9577a', cash: '#c9577a', showroom: '#2fa49a', hall: '#d9a441', parking: '#6b7076', pooja: '#d98c1f', stair: '#999', electrical: '#a0a020', guard: '#777', other: '#888' };

function body(D) {
  const u = D.u; let out = '';
  const sty = p => `stroke="${col(p.stroke)}" stroke-width="${n(p.w * u)}" fill="${col(p.fill)}"${p.dash ? ` stroke-dasharray="${p.dash.map(v => n(v * u)).join(' ')}"` : ''}`;
  for (const p of D.prims) {
    if (p.k === 'poly') out += `<path d="M${p.pts.map(q => n(q[0]) + ' ' + n(q[1])).join('L')}${p.closed ? 'Z' : ''}" ${sty(p)}/>`;
    else if (p.k === 'circle') out += `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="${n(p.r)}" ${sty(p)}/>`;
    else if (p.k === 'arc') { const a = [p.x + p.r * Math.cos(p.a0), p.y + p.r * Math.sin(p.a0)], z = [p.x + p.r * Math.cos(p.a1), p.y + p.r * Math.sin(p.a1)]; out += `<path d="M${n(a[0])} ${n(a[1])}A${n(p.r)} ${n(p.r)} 0 ${Math.abs(p.a1 - p.a0) > Math.PI ? 1 : 0} ${p.a1 > p.a0 ? 1 : 0} ${n(z[0])} ${n(z[1])}" fill="none" stroke="${col(p.stroke)}" stroke-width="${n(p.w * u)}"/>`; }
    else out += `<text x="${n(p.x)}" y="${n(p.y)}" font-size="${n(p.size)}" text-anchor="${p.anchor}"${p.bold ? ' font-weight="700"' : ''} fill="${col(p.fill)}"${p.rot ? ` transform="rotate(${n(p.rot)} ${n(p.x)} ${n(p.y)})"` : ''}${p.halo ? ` stroke="var(--plan)" stroke-width="${n(p.size * .25)}" paint-order="stroke"` : ''}>${esc(p.t)}</text>`;
  }
  return out;
}
const path = (pts, closed = true) => 'M' + pts.map(p => n(p[0]) + ' ' + n(p[1])).join('L') + (closed ? 'Z' : '');

export function makeEditor(host, api) {
  host.innerHTML = '<svg class="fp" xmlns="http://www.w3.org/2000/svg" role="application" aria-label="Floor plan"></svg>';
  const svg = host.firstChild;
  let view = null, temp = null, frame = 0, draft = [], draftId = null, box = null, dead = false;
  const build = s => C.buildModel(s, C.geom(s), C.siteLayout(s, null));
  let tempModel = null;
  const state = () => temp || api.S();
  const model = () => { if (!temp) return api.model(); return tempModel ||= build(temp); };
  const level = () => Math.min(api.level(), model().levels.length - 1);

  function extent() {
    const s = state(), M = model(), pts = [];
    if (M.main) pts.push([-s.W / 2, -s.L / 2], [s.W / 2, s.L / 2 + s.canopy], [s.W / 2, -s.L / 2], [-s.W / 2, s.L / 2 + s.canopy]);
    for (const r of M.rooms) if (r.level === level() || !M.main) pts.push(...r.pts);
    for (const f of M.furniture) if (f.level === level() && !f.auto) pts.push([f.x, f.z]);
    for (const q of [...M.stairs.filter(q => q.level === level()), ...M.lifts]) pts.push(...q.corners);
    if (!pts.length) pts.push([-12, -12], [12, 12]);
    for (let i = 0; i < pts.length; i++) pts[i] = lie(pts[i]);
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]);
    return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  }
  function fit() {
    const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return;
    // room is left for the floor chips, the tool bar and the buttons down the side
    const [x0, z0, x1, z1] = extent(), left = 12, right = w < 620 ? 58 : 66, top = h < 330 ? 48 : 60, foot = h < 330 ? 60 : 76;
    const k = Math.max(2, Math.min(200, Math.min((w - left - right) / (x1 - x0 + .5), (h - top - foot) / (z1 - z0 + .5))));
    view = { cx: (x0 + x1) / 2 + (right - left) / 2 / k, cz: (z0 + z1) / 2 + (foot - top) / 2 / k, k, a: angle() }; draw();
  }
  const zoom = f => { if (view) { view.own = true; view.k = Math.max(2, Math.min(300, view.k * f)); draw(); } };
  const rect = () => svg.getBoundingClientRect();
  const straight = (cx, cy) => { const r = rect(); return [view.cx + (cx - r.left - r.width / 2) / view.k, view.cz + (cy - r.top - r.height / 2) / view.k]; };
  const world = (cx, cy) => unlie(straight(cx, cy));

  // ---------- snapping ----------
  const step = () => api.unit() === 'ft' ? .1524 : .1;
  // the board may be turned. The view is kept in screen-straight coordinates; `lie` takes a point of the model there, `unlie` brings it back
  let live = null; // while two fingers are twisting
  const angle = () => { if (live !== null) return live; const v = api.S().viewAng; return v === null || v === undefined ? 0 : v - ops.angOf(api.model()); };
  const spin = ([x, z], a) => { if (!a) return [x, z]; const c = Math.cos(a * D2R), s = Math.sin(a * D2R); return [x * c - z * s, x * s + z * c]; };
  const lie = p => spin(p, angle()), unlie = p => spin(p, -angle());
  const grid = v => Math.round(v / step()) * step();
  function guides(skip) {
    const s = state(), M = model(), L = level(), xs = [], zs = [];
    if (M.main && L < M.nMain) { const g = C.geom(s); xs.push(-s.W / 2, s.W / 2, ...g.cols); zs.push(-s.L / 2, s.L / 2, ...g.zs); }
    const base = [xs.length, zs.length];
    for (const r of M.rooms) if (r.level === L && r.id !== skip && !r.zone) for (const p of r.pts) { const [x, z] = lie(p); xs.push(x); zs.push(z); }
    // the main building's own lines only help while the board is square to it
    if (angle() % 90) { return { xs: xs.filter((_, i) => i >= base[0]), zs: zs.filter((_, i) => i >= base[1]) }; }
    // project grid lines, so walls and rooms snap to them
    const G = gridLines(s); if (G) for (const [list, vert] of [[G.xs, true], [G.zs, false]]) for (const q of list) { const [a, b] = (vert ? [[q.at, G.z0], [q.at, G.z1]] : [[G.x0, q.at], [G.x1, q.at]]).map(lie); if (Math.abs(a[0] - b[0]) < .01) xs.push(a[0]); else zs.push(a[1]); }
    return { xs, zs };
  }
  const nearest = (v, list, tol) => { let best = null; for (const g of list) { const d = g - v; if (Math.abs(d) <= tol && (best === null || Math.abs(d) < Math.abs(best))) best = d; } return best; };
  function snapPoint(p, skip) {
    if (angle()) return unlie(snapLie(lie(p), skip));
    return snapLie(p, skip);
  }
  // snaps a point already in screen-straight coordinates
  function snapLie([x, z], skip) {
    const G = guides(skip), tol = 12 / view.k, dx = nearest(x, G.xs, tol), dz = nearest(z, G.zs, tol);
    return [dx === null ? grid(x) : x + dx, dz === null ? grid(z) : z + dz];
  }
  function snapLine(p) {
    const M = model(), L = level(), tol = 12 / view.k; let best = null;
    for (const w of M.walls) if (w.level === L) for (const q of [w.a, w.b]) { const d = dist(p, q); if (d < tol && (!best || d < best.d)) best = { d, q }; }
    if (best) return [...best.q];
    let [x, z] = snapPoint(p); const prev = draft[draft.length - 1];
    if (prev) { if (Math.abs(x - prev[0]) < Math.abs(z - prev[1]) * .12) x = prev[0]; else if (Math.abs(z - prev[1]) < Math.abs(x - prev[0]) * .12) z = prev[1]; }
    return [x, z];
  }

  // ---------- what is under the finger ----------
  const shownColumn = (M, c, L) => c.kind === 'canopy' ? L === 0 : c.level !== undefined ? c.level === L : !!M.main && L < M.nMain;
  const inBox = (it, x, z, pad) => C.inPoly(C.boxCorners({ ...it, w: it.w + pad * 2, d: it.d + pad * 2 }), x, z);
  function boxOf(sel) { // the selected box shape, for the resize handle
    if (!sel) return null; const s = state(), M = model(), a = ops.angOf(M);
    if (sel.t === 'room') { const b = s.blocks.find(q => q.id === sel.id); if (!b || b.shape !== 'rect') return null; const [x, z] = M.frame.model(b.x, b.y); return { x, z, w: b.w, d: b.d, rot: b.rot - a }; }
    if (sel.t === 'item') { const i = s.items.find(q => q.id === sel.id); if (!i || i.pts) return null; const [x, z] = M.frame.model(i.x, i.y); return { x, z, w: i.w, d: i.d, rot: i.rot - a }; }
    return null;
  }
  // the resize handle stands a little outside its corner, so that the corner itself can be dragged too
  function handleAt(b) { const c = C.boxCorners(b)[1], d = Math.hypot(c[0] - b.x, c[1] - b.z) || 1, o = 30 / view.k; return [c[0] + (c[0] - b.x) / d * o, c[1] + (c[1] - b.z) / d * o]; }
  function hit([x, z]) {
    const s = state(), M = model(), L = level(), tol = 12 / view.k, sel = api.selected();
    const b = boxOf(sel); if (b && dist(handleAt(b), [x, z]) < 18 / view.k) return { t: 'handle', of: sel };
    if (sel?.t === 'room') { const r = M.rooms.find(q => q.id === sel.id && q.level === L); if (r && !r.zone) { let near = null; r.pts.forEach((p, i) => { const d = dist(p, [x, z]); if (d < 20 / view.k && (!near || d < near.d)) near = { d, i }; }); if (near) return { t: 'rcorner', of: sel, i: near.i }; } }
    if (sel?.t === 'item') { const it = s.items.find(i => i.id === sel.id); if (it?.pts && it.level === L) for (let i = 0; i < it.pts.length; i++) if (dist(M.frame.model(it.pts[i].x, it.pts[i].y), [x, z]) < 20 / view.k) return { t: 'vertex', of: sel, i }; }
    // structural columns: small and exact, so they come first
    let col0 = null;
    for (const c of M.columns) { if (!c.key || !shownColumn(M, c, L)) continue; const d = Math.hypot(c.x - x, c.z - z); if (d < Math.max(c.w / 2, 13 / view.k) && (!col0 || d < col0.d)) col0 = { d, t: 'column', key: c.key }; }
    if (col0) return col0;
    let best = null;
    for (const o of M.openings) { if (o.level !== L || o.loose) continue; const w = o.wall, nx = w.inward?.[0] ?? -w.uz, nz = w.inward?.[1] ?? w.ux, p = u => [w.a[0] + w.ux * u + nx * w.off, w.a[1] + w.uz * u + nz * w.off], d = segDist(x, z, p(o.u0), p(o.u1)); if (d < Math.max(tol, w.t / 2 + 5 / view.k) && (!best || d < best.d)) best = { d, t: 'opening', id: o.id, level: L, host: o.host }; }
    if (best) return best;
    for (const c of M.columns) if (c.id && c.level === L && inBox({ ...c, rot: c.rot || 0 }, x, z, tol)) return { t: 'item', id: c.id };
    const pick = [];
    M.furniture.forEach((f, i) => { if (f.level === L && api.show().furniture && inBox(f, x, z, 3 / view.k)) pick.push({ area: f.w * f.d, h: f.auto ? { t: 'auto', i } : { t: 'item', id: f.id } }); });
    if (pick.length) return pick.sort((a, b) => a.area - b.area)[0].h;
    for (const st of M.stairs) if (st.level === L && C.inPoly(st.corners, x, z)) return st.auto ? { t: 'autostair', id: st.id } : { t: 'item', id: st.id };
    for (const l of M.lifts) if (l.from <= L && l.to >= L && C.inPoly(l.corners, x, z)) return { t: 'item', id: l.id };
    for (const r of M.ramps) if (r.level === L && C.inPoly(r.corners, x, z)) return { t: 'item', id: r.id };
    for (const it of s.items) { if (!it.pts || it.level !== L) continue; const pts = it.pts.map(p => M.frame.model(p.x, p.y)); for (let i = 0; i < pts.length - 1; i++) if (segDist(x, z, pts[i], pts[i + 1]) < Math.max(tol, it.type === 'path' ? it.w / 2 : .1)) return { t: 'item', id: it.id }; }
    for (const v of M.voids) if (v.level === L && C.inPoly(v.corners, x, z)) return { t: 'item', id: v.id };
    const rooms = M.rooms.filter(r => r.level === L && C.inPoly(r.pts, x, z)).sort((a, b) => (a.zone ? 1 : 0) - (b.zone ? 1 : 0) || a.area - b.area);
    if (rooms.length) return rooms[0].zone ? { t: 'zone', id: rooms[0].id } : { t: 'room', id: rooms[0].id };
    if (M.main && L < M.nMain && Math.abs(x) <= s.W / 2 && Math.abs(z) <= s.L / 2) return { t: 'floor' };
    return null;
  }

  // ---------- drawing ----------
  function draw() {
    if (dead || !host.clientWidth) return;
    if (!view) return fit();
    const A = angle();
    if ((view.a || 0) !== A) { if (!view.own && live === null) return fit(); [view.cx, view.cz] = spin(spin([view.cx, view.cz], -(view.a || 0)), A); view.a = A; } // turning goes about the middle of the screen
    sync();
    const s = state(), M = model(), L = level(), k = view.k, u = 1 / k, w = host.clientWidth, h = host.clientHeight, sel = api.selected(), show = api.show(), F = api.fmt;
    const x0 = view.cx - w * u / 2, z0 = view.cz - h * u / 2;
    svg.setAttribute('viewBox', `${n(x0)} ${n(z0)} ${n(w * u)} ${n(h * u)}`);
    const gs = [.5, 1, 2, 5, 10, 20, 50].find(v => v * k > 17) || 100;
    let out = `<defs><pattern id="dots" width="${gs}" height="${gs}" patternUnits="userSpaceOnUse"><circle cx="${n(1.1 * u)}" cy="${n(1.1 * u)}" r="${n(1.1 * u)}" fill="var(--dot)"/></pattern></defs><rect x="${n(x0 - gs)}" y="${n(z0 - gs)}" width="${n(w * u + gs * 2)}" height="${n(h * u + gs * 2)}" fill="url(#dots)"/>`;
    const P = (d, a) => `<path d="${d}" ${a}/>`, sw = v => `stroke-width="${n(v * u)}"`;
    const backdrop = out.length;
    const site = api.site();
    if (L === 0 && site.real) out += P(path(site.poly), `fill="none" stroke="var(--red)" ${sw(1.2)} stroke-dasharray="${n(8 * u)} ${n(4 * u)}" opacity=".6"`);
    const main = M.main && L < M.nMain;
    if (L > 0 && show.ghost) for (const q of M.walls) if (q.level === L - 1) out += P(path(wallPoly(q, 0, q.len)), 'fill="var(--faint)" opacity=".35"');
    if (main) out += `<rect x="${-s.W / 2}" y="${-s.L / 2}" width="${s.W}" height="${s.L}" fill="var(--s1)" fill-opacity="${L > 0 && show.ghost ? .55 : 1}" stroke="var(--faint)" ${sw(1)}/>`;
    if (M.main && L === 0 && s.canopy > 0) out += `<rect x="${-s.W / 2}" y="${s.L / 2}" width="${s.W}" height="${s.canopy}" fill="none" stroke="var(--faint)" ${sw(1)} stroke-dasharray="${n(5 * u)} ${n(4 * u)}"/>`;
    for (const r of M.rooms) { if (r.level !== L) continue; const tint = TINT[r.kind] || '#888';
      out += P(path(r.pts), r.zone ? `fill="${tint}" fill-opacity=".07" stroke="var(--faint)" ${sw(1)} stroke-dasharray="${n(5 * u)} ${n(4 * u)}"` : `fill="${tint}" fill-opacity=".16" stroke="${tint}" stroke-opacity=".45" ${sw(1)}`); }
    for (const v of M.voids) if (v.level === L) { const c = v.square || v.corners; out += P(path(v.corners), `fill="var(--plan)" stroke="var(--mut)" ${sw(1)}`) + P(v.round ? `M${n(v.x + (c[0][0] - v.x) * .7)} ${n(v.z + (c[0][1] - v.z) * .7)}L${n(v.x + (c[2][0] - v.x) * .7)} ${n(v.z + (c[2][1] - v.z) * .7)}M${n(v.x + (c[1][0] - v.x) * .7)} ${n(v.z + (c[1][1] - v.z) * .7)}L${n(v.x + (c[3][0] - v.x) * .7)} ${n(v.z + (c[3][1] - v.z) * .7)}` : `M${c[0]}L${c[2]}M${c[1]}L${c[3]}`, `stroke="var(--faint)" ${sw(1)} fill="none"`); }
    const GL = gridLines(s);
    if (GL) for (const [list, vert] of [[GL.xs, true], [GL.zs, false]]) for (const q of list) {
      const a = vert ? [q.at, GL.z0 - 20 * u] : [GL.x0 - 20 * u, q.at], b = vert ? [q.at, GL.z1 + 8 * u] : [GL.x1 + 8 * u, q.at];
      out += P(`M${a}L${b}`, `fill="none" stroke="var(--red)" stroke-opacity=".45" ${sw(.8)} stroke-dasharray="${n(10 * u)} ${n(3 * u)} ${n(2 * u)} ${n(3 * u)}"`) + `<circle cx="${n(a[0])}" cy="${n(a[1])}" r="${n(8 * u)}" fill="var(--plan)" stroke="var(--red)" ${sw(1)}/><text x="${n(a[0])}" y="${n(a[1] + 3.2 * u)}" font-size="${n(9 * u)}" text-anchor="middle" fill="var(--ink)" font-family="Space Mono,monospace">${q.name}</text>`;
    }
    for (const p of M.paths) if (p.level === L) out += P(path(p.pts, false), `fill="none" stroke="var(--warn)" stroke-opacity=".28" stroke-width="${p.w}" stroke-linejoin="round"`) + P(path(p.pts, false), `fill="none" stroke="var(--warn)" ${sw(1.2)} stroke-dasharray="${n(6 * u)} ${n(5 * u)}"`);
    const Dg = new Drawing('p', 10); Dg.u = u * 1.05;
    for (const r of M.ramps) if (r.level === L) { const c = r.corners; Dg.poly('STAIR', c, { w: 1, fill: 'fill' }); const m = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2], e = [(c[2][0] + c[3][0]) / 2, (c[2][1] + c[3][1]) / 2]; Dg.line('STAIR', ...m, ...e, { stroke: 'accent', w: 1.2 }); Dg.line('STAIR', ...c[0], ...e, { w: .6 }); Dg.line('STAIR', ...c[1], ...e, { w: .6 }); }
    for (const st of M.stairs) if (st.level === L) planStair(Dg, st, !st.last || st.auto, L > 0 && M.stairs.some(q => q.id === st.id && q.level === L - 1));
    for (const l of M.lifts) if (l.from <= L && l.to >= L) { const c = l.corners; Dg.poly('STAIR', c, { w: 1.4, fill: 'fill' }); Dg.line('STAIR', ...c[0], ...c[2], { w: .7 }); Dg.line('STAIR', ...c[1], ...c[3], { w: .7 }); }
    if (show.furniture) for (const f of M.furniture) if (f.level === L) symbol(Dg, f, f.auto ? 'faint' : 'soft');
    out += body(Dg);
    // walls, broken at the openings
    const Dw = new Drawing('w', 10); Dw.u = u * 1.05;
    for (const q of M.walls) { if (q.level !== L) continue; let at = 0;
      const put = (a, b) => { if (b - a > .02) out += P(path(wallPoly(q, a, b)), `fill="${col(WALLFILL[q.mat] || 'wall')}" stroke="${q.mat === 'glass' ? 'var(--glass)' : 'var(--ink)'}" ${sw(q.mat === 'glass' ? 1.4 : .6)}`); };
      for (const o of q.openings) { put(at, o.u0); at = Math.max(at, o.u1); } put(at, q.len);
      for (const o of q.openings) planOpening(Dw, q, o); }
    out += body(Dw);
    for (const c of M.columns) { if (!shownColumn(M, c, L)) continue; const pts = C.boxCorners({ x: c.x, z: c.z, w: Math.max(c.w, 5 * u), d: Math.max(c.d, 5 * u), rot: c.rot || 0 }); out += P(path(pts), `fill="var(--red)"`); }
    for (const r of M.rails) if (r.level === L) out += P(path(r.pts, false), `fill="none" stroke="var(--mut)" ${sw(3)}`) + P(path(r.pts, false), `fill="none" stroke="var(--plan)" ${sw(1)}`);
    for (const r of M.runs) if (r.level === L) { const c = PIPES[r.use][1]; out += P(path(r.pts, false), `fill="none" stroke="${c}" ${sw(r.use === 'gutter' ? 3.5 : 2.2)} stroke-linejoin="round" ${r.h < 0 ? `stroke-dasharray="${n(7 * u)} ${n(4 * u)}"` : ''}`); for (const p of r.pts) out += `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="${n(3 * u)}" fill="${c}"/>`; }
    // names
    const text = (x, z, t, px, extra = '') => `<text x="${n(x)}" y="${n(z)}" font-size="${n(px * u)}" text-anchor="middle" stroke="var(--plan)" stroke-width="${n(3 * u)}" paint-order="stroke" ${extra}>${esc(t)}</text>`;
    if (show.names) for (const r of M.rooms) { if (r.level !== L) continue; const c = C.labelPoint(r.pts.map(([x, z]) => ({ x, y: z }))), bb = C.frameBox(r.pts);
      const wide = Math.max(...r.pts.map(p => p[0])) - Math.min(...r.pts.map(p => p[0])), px = Math.max(8, Math.min(13, wide * k / Math.max(4, r.name.length) * 1.5));
      if (wide * k < 30) continue;
      out += text(c.x, c.y, r.name, px, 'fill="var(--ink)" font-weight="700"'); if (wide * k > 56) out += text(c.x, c.y + 13 * u, `${F(bb.w)} × ${F(bb.d)}`, 9.5, 'fill="var(--mut)" font-family="Space Mono,monospace"'); }
    if (show.dims && main) { const Dd = new Drawing('d', 10); Dd.u = u * 1.05; Dd.dim(s.W / 2, -s.L / 2, -s.W / 2, -s.L / 2, 22 * u, F(s.W)); Dd.dim(-s.W / 2, -s.L / 2, -s.W / 2, s.L / 2, 22 * u, F(s.L)); out += body(Dd); out += text(0, s.L / 2 + (L === 0 ? s.canopy : 0) + 22 * u, 'FRONT', 10, 'fill="var(--red)" font-family="Space Mono,monospace" letter-spacing=".2em"'); }
    // selection
    const red = `fill="none" stroke="var(--red)" ${sw(2.5)}`;
    if (sel) {
      if (sel.t === 'column') { const c = M.columns.find(q => q.key === sel.key); if (c) { const same = q => sel.scope === 'frame' ? q.kind === 'main' && q.i === c.i : sel.scope === 'line' ? q.kind === 'main' && q.j === c.j : q === c; for (const q of M.columns.filter(same)) out += `<circle cx="${n(q.x)}" cy="${n(q.z)}" r="${n(Math.max(q.w, 15 * u))}" fill="var(--red)" fill-opacity=".18" stroke="var(--red)" ${sw(2)}/>`;
        if (shownColumn(M, c, L)) { out += P(`M${n(-s.W / 2)} ${n(c.z)}H${n(c.x)}M${n(c.x)} ${n(-s.L / 2)}V${n(c.z)}`, `fill="none" stroke="var(--red)" ${sw(1)} stroke-dasharray="${n(4 * u)} ${n(4 * u)}"`) + `<text x="${n((c.x - s.W / 2) / 2)}" y="${n(c.z - 5 * u)}" font-size="${n(11 * u)}" text-anchor="middle" fill="var(--red)" stroke="var(--plan)" stroke-width="${n(3 * u)}" paint-order="stroke" font-family="Space Mono,monospace">${esc(F(c.x + s.W / 2))}</text><text x="${n(c.x + 5 * u)}" y="${n((c.z - s.L / 2) / 2)}" font-size="${n(11 * u)}" fill="var(--red)" stroke="var(--plan)" stroke-width="${n(3 * u)}" paint-order="stroke" font-family="Space Mono,monospace">${esc(F(c.z + s.L / 2))}</text>`; } } }
      if (sel.t === 'room' || sel.t === 'zone') { const r = M.rooms.find(r => r.id === sel.id && r.level === L); if (r) { out += P(path(r.pts), red + ` stroke-dasharray="${n(7 * u)} ${n(3 * u)}"`); r.pts.forEach((p, i) => { const q = r.pts[(i + 1) % r.pts.length], len = dist(p, q); if (len * k > 44) out += text((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 3 * u, F(len), 10, 'fill="var(--red)" font-family="Space Mono,monospace"'); }); if (sel.t === 'room') r.pts.forEach((p, i) => { out += `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="${n(7.5 * u)}" fill="#fff" stroke="var(--red)" ${sw(2.5)}/><text x="${n(p[0])}" y="${n(p[1] + 3 * u)}" font-size="${n(8.5 * u)}" text-anchor="middle" fill="#111" font-family="Space Mono,monospace">${i + 1}</text>`; }); } }
      if (sel.t === 'item') {
        const it = s.items.find(i => i.id === sel.id);
        if (it?.pts) { const pts = it.pts.map(p => M.frame.model(p.x, p.y)); out += P(path(pts, false), red); for (const p of pts) out += `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="${n(7 * u)}" fill="var(--red)" stroke="#fff" ${sw(1.5)}/>`; }
        else if (it) { const [x, z] = M.frame.model(it.x, it.y); out += P(path(C.boxCorners({ x, z, w: it.w, d: it.d, rot: it.rot - ops.angOf(M) })), red); }
      }
      if (sel.t === 'opening') { const o = M.openings.find(q => q.id === sel.id && q.level === L); if (o && !o.loose) out += P(path(wallPoly(o.wall, o.u0, o.u1)), `fill="var(--red)" fill-opacity=".35" stroke="var(--red)" ${sw(3)}`); }
      const b = boxOf(sel); if (b) { const c = handleAt(b); out += `<circle cx="${n(c[0])}" cy="${n(c[1])}" r="${n(10 * u)}" fill="var(--red)" stroke="#fff" ${sw(2)}/>` + P(`M${n(c[0] - 4 * u)} ${n(c[1] + 4 * u)}L${n(c[0] + 4 * u)} ${n(c[1] - 4 * u)}`, `stroke="#fff" ${sw(1.6)}`); }
    }
    if (A) out = out.slice(0, backdrop) + `<g class="turned" transform="rotate(${n(A)})">${out.slice(backdrop)}</g>`;
    if (box) { const [a, b] = box, x = Math.min(a[0], b[0]), z = Math.min(a[1], b[1]), bw = Math.abs(a[0] - b[0]), bd = Math.abs(a[1] - b[1]); out += `<rect x="${n(x)}" y="${n(z)}" width="${n(bw)}" height="${n(bd)}" fill="var(--red)" fill-opacity=".14" stroke="var(--red)" ${sw(2)}/>` + text(x + bw / 2, z + bd / 2, `${F(bw)} × ${F(bd)}`, 13, 'fill="var(--ink)" font-family="Space Mono,monospace"'); }
    if (draft.length) { const laid = draft.map(lie); out += P(path(laid, false), `fill="none" stroke="var(--red)" ${sw(2.5)} stroke-linejoin="round"`); laid.forEach((p, i) => { out += `<circle cx="${n(p[0])}" cy="${n(p[1])}" r="${n(5.5 * u)}" fill="var(--red)"/>`; if (i) out += text((p[0] + laid[i - 1][0]) / 2, (p[1] + laid[i - 1][1]) / 2 - 5 * u, F(dist(p, laid[i - 1])), 11, 'fill="var(--ink)" font-family="Space Mono,monospace"'); }); }
    svg.innerHTML = out;
    // words stay upright on a turned board
    if (A) for (const t of svg.querySelectorAll('g.turned text:not([transform])')) t.setAttribute('transform', `rotate(${n(-A)} ${t.getAttribute('x')} ${t.getAttribute('y')})`);
  }
  const schedule = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); };

  // ---------- placing ----------
  function attempt(fn) { try { fn(); } catch (e) { api.say(e.message || 'That could not be done.'); } }
  const apply = (r, sel) => { api.commit(r.patch, sel === undefined ? null : sel); };
  function tap(p) {
    const s = api.S(), M = api.model(), L = level(), tool = api.tool(), type = api.choice();
    if (tool === 'select') {
      const h = hit(p);
      if (h?.t === 'auto') return attempt(() => { const r = ops.adoptFurniture(s, M, h.i); apply(r, { t: 'item', id: r.id }); });
      if (h?.t === 'autostair') return api.select({ t: 'room', id: h.id });
      if (h?.t === 'handle' || h?.t === 'vertex') return;
      if (h?.t === 'rcorner') { pickCorner(h.of.id, h.i); return api.select(h.of); }
      return api.select(h && { t: h.t, id: h.id, key: h.key, level: h.level, host: h.host });
    }
    if (tool === 'door' || tool === 'window') return attempt(() => { const r = ops.addOpening(s, M, L, type, p[0], p[1], Math.max(.9, 26 / view.k)); if (!r) return api.say('Tap on a wall.'); apply(r, { t: 'opening', id: r.id, level: L }); });
    if (tool === 'stair' || tool === 'furn') return attempt(() => { const q = [grid(p[0]), grid(p[1])], r = ops.addItem(s, M, L, type, q[0], q[1]); apply(r, null); api.placed(r.id); });
    if (tool === 'line') {
      sync();
      const q = snapLine(p);
      if (draft.length && dist(q, draft[draft.length - 1]) < 14 / view.k) return finishLine();
      const closing = draft.length >= 3 && dist(q, draft[0]) < 14 / view.k;
      if (draft.length >= 60) return api.say('That line has reached 60 points. Press Finish and start another.');
      draft.push(closing ? [...draft[0]] : q); view.own = true;
      attempt(save);
      if (closing) return finishLine();
      api.onDraft(draft.length); schedule();
    }
  }
  // A wall is part of the design from its second point on, so nothing is lost by changing tool, floor or screen.
  function save() {
    if (draft.length < 2) return;
    const s = api.S(), M = api.model();
    if (!draftId) { const r = ops.addLine(s, M, level(), api.choice(), draft, api.lineExtra()); draftId = r.id; api.commit(r.patch, null); }
    else api.commit({ items: s.items.map(i => i.id !== draftId ? i : { ...i, pts: draft.map(([x, z]) => { const q = M.frame.plot(x, z); return { x: Math.round(q.x * 1000) / 1000, y: Math.round(q.y * 1000) / 1000 }; }) }) }, null);
  }
  // follows undo and redo while a line is being drawn
  function sync() {
    if (!draftId) return;
    const it = api.S().items.find(i => i.id === draftId);
    if (!it) { draft = []; draftId = null; api.onDraft(0); }
    else if (it.pts.length !== draft.length) { const M = api.model(); draft = it.pts.map(p => M.frame.model(p.x, p.y)); api.onDraft(draft.length); }
  }
  function finishLine() {
    const made = !!draftId; draft = []; draftId = null; api.onDraft(0); schedule(); if (made) api.finished?.();
  }

  // ---------- dragging ----------
  function dragTo(act, p) {
    const s = api.S(), M = act.model, L = level(), h = act.target, a = ops.angOf(M);
    const d = [p[0] - act.start[0], p[1] - act.start[1]];
    const o = M.frame.plot(0, 0), q = M.frame.plot(d[0], d[1]), dp = { x: q.x - o.x, y: q.y - o.y };
    if (h.t === 'column') {
      const q = snapPoint(p);
      const c = M.columns.find(c => c.key === h.key);
      temp = c?.kind === 'room' ? { ...s, rframe: frameOps.moveBy(s, M, c, q[0] - c.x, q[1] - c.z) } : { ...s, steel: C.steelOps.moveColumn(s, h.key, q[0], q[1]) };
    } else if (h.t === 'rcorner') {
      const b = s.blocks.find(q => q.id === h.of.id); if (!b) return;
      const nb = cornerTo(b, h.i, M.frame.plot(...snapPoint(p, b.id))); if (!nb) return;
      temp = { ...s, blocks: s.blocks.map(q => q.id === b.id ? nb : q), ...ops.holdMain(s, M) };
    } else if (h.t === 'room') {
      const r = M.rooms.find(r => r.id === h.id); if (!r) return;
      const dl = lie(d), laid = r.pts.map(lie), G = guides(h.id), tol = 10 / view.k, xs = laid.map(q => q[0] + dl[0]), zs = laid.map(q => q[1] + dl[1]);
      const best = (vals, list) => { let b = null; for (const v of [Math.min(...vals), Math.max(...vals)]) { const f = nearest(v, list, tol); if (f !== null && (b === null || Math.abs(f) < Math.abs(b))) b = f; } return b; };
      let sx = best(xs, G.xs), sz = best(zs, G.zs);
      const [mx, mz] = unlie([dl[0] + (sx ?? grid(dl[0]) - dl[0]), dl[1] + (sz ?? grid(dl[1]) - dl[1])]), q2 = M.frame.plot(mx, mz);
      temp = { ...s, ...ops.moveRoom(s, M, h.id, q2.x - o.x, q2.y - o.y), ...ops.holdMain(s, M) };
    } else if (h.t === 'item') {
      temp = { ...s, items: s.items.map(i => i.id !== h.id ? i : i.pts ? { ...i, pts: i.pts.map(q => ({ x: q.x + dp.x, y: q.y + dp.y })) } : (() => { const [x, z] = M.frame.model(i.x, i.y), n = M.frame.plot(grid(x + d[0]), grid(z + d[1])); return { ...i, x: n.x, y: n.y }; })()), ...ops.holdMain(s, M) };
    } else if (h.t === 'vertex') {
      const w = M.frame.plot(...snapPoint(p));
      temp = { ...s, items: s.items.map(i => i.id !== h.of.id ? i : { ...i, pts: i.pts.map((q, j) => j === h.i ? w : q) }), ...ops.holdMain(s, M) };
    } else if (h.t === 'opening') {
      const target = ops.nearestHost(M, L, p[0], p[1]); if (!target || target.d > Math.max(1.5, 40 / view.k)) return;
      temp = { ...s, openings: s.openings.map(q => q.id === h.id ? { ...q, host: target.host, edge: target.edge, t: target.t } : q) };
    } else if (h.t === 'handle') {
      const b = act.box, fixed = C.boxCorners(b)[3], c = Math.cos(b.rot * D2R), sn = Math.sin(b.rot * D2R), ax = [c, -sn], ay = [-sn, -c], at = handleAt(b), corner = C.boxCorners(b)[1], t = snapPoint([p[0] - at[0] + corner[0], p[1] - at[1] + corner[1]], h.of.id);
      const small = h.of.t === 'room' ? .8 : .2;
      const w = Math.max(small, (t[0] - fixed[0]) * ax[0] + (t[1] - fixed[1]) * ax[1]), dd = Math.max(small, -((t[0] - fixed[0]) * ay[0] + (t[1] - fixed[1]) * ay[1]));
      const cx = fixed[0] + ax[0] * w / 2 - ay[0] * dd / 2, cz = fixed[1] + ax[1] * w / 2 - ay[1] * dd / 2, n = M.frame.plot(cx, cz);
      const change = q => q.id === h.of.id ? { ...q, w: +w.toFixed(3), d: +dd.toFixed(3), x: n.x, y: n.y } : q;
      temp = { ...s, ...(h.of.t === 'room' ? { blocks: s.blocks.map(change) } : { items: s.items.map(change) }), ...ops.holdMain(s, M) };
    }
    tempModel = null; schedule();
  }

  // ---------- touch and mouse ----------
  const pointers = new Map(); let act = null;
  svg.addEventListener('pointerdown', e => {
    if (!view) return; e.preventDefault(); try { svg.setPointerCapture(e.pointerId); } catch {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; temp = tempModel = null; box = null; act = { pinch: true, d: Math.hypot(a.x - b.x, a.y - b.y), at: world((a.x + b.x) / 2, (a.y + b.y) / 2), k: view.k, twist: Math.atan2(b.y - a.y, b.x - a.x) / D2R, from: angle(), turning: false }; schedule(); return; }
    if (pointers.size > 2) return;
    const p = world(e.clientX, e.clientY), tool = api.tool();
    act = { x: e.clientX, y: e.clientY, start: p, view: { ...view }, moved: false, mode: 'pan' };
    if (tool === 'room' && e.button !== 1) act.mode = 'box';
    else if (tool === 'select') {
      const h = hit(p), sel = api.selected();
      if (h && (['handle', 'vertex', 'rcorner', 'opening', 'item', 'auto', 'column'].includes(h.t) || (h.t === 'room' && sel?.t === 'room' && sel.id === h.id))) { act.mode = 'drag'; act.target = h; act.model = api.model(); if (h.t === 'handle') act.box = boxOf(h.of); }
    }
  });
  // before something is dragged for the first time, automatic things become the designer's own
  function prepare() {
    const h = act.target, s = api.S(), M = act.model;
    if (h.t === 'auto') { const r = ops.adoptFurniture(s, M, h.i); if (!r?.id) return false; api.commit(r.patch, { t: 'item', id: r.id }); act.target = { t: 'item', id: r.id }; act.model = api.model(); }
    else if (h.t === 'opening') { const o = M.openings.find(q => q.id === h.id && q.level === h.level); if (!o) return false; if (o.auto) { const r = ops.materialise(s, M, o.host, o.level), id = r.made.get(o.id); api.commit(r.patch, { t: 'opening', id, level: o.level }); act.target = { t: 'opening', id, level: o.level }; act.model = api.model(); } else api.select({ t: 'opening', id: h.id, level: h.level }); }
    else if (h.t === 'item') api.select({ t: 'item', id: h.id });
    else if (h.t === 'column') api.select({ t: 'column', key: h.key });
    return true;
  }
  svg.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId) || !act) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (act.pinch) { if (pointers.size < 2) return; view.own = true; const [a, b] = [...pointers.values()], r = rect(); view.k = Math.max(2, Math.min(300, act.k * Math.hypot(a.x - b.x, a.y - b.y) / (act.d || 1)));
      const t = ((Math.atan2(b.y - a.y, b.x - a.x) / D2R - act.twist) % 360 + 540) % 360 - 180; if (!api.S().viewLock && Math.abs(t) > 7) act.turning = true; if (act.turning) live = Math.round(act.from + t);
      const at = lie(act.at); view.a = angle(); view.cx = at[0] - ((a.x + b.x) / 2 - r.left - r.width / 2) / view.k; view.cz = at[1] - ((a.y + b.y) / 2 - r.top - r.height / 2) / view.k; schedule(); return; }
    if (!act.moved && Math.hypot(e.clientX - act.x, e.clientY - act.y) < 8) return;
    if (!act.moved) { act.moved = true; if (act.mode === 'drag' && !prepare()) act.mode = 'pan'; }
    if (act.mode === 'box') { box = [snapLie(lie(act.start)), snapLie(lie(world(e.clientX, e.clientY)))]; schedule(); }
    else if (act.mode === 'drag') dragTo(act, world(e.clientX, e.clientY));
    else if (!api.S().viewLock) { view.own = true; view.cx = act.view.cx - (e.clientX - act.x) / view.k; view.cz = act.view.cz - (e.clientY - act.y) / view.k; schedule(); }
  });
  const end = e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId); if (!act) return;
    if (act.pinch) { if (live !== null) { const viewAng = live + ops.angOf(api.model()); api.turned(viewAng); live = null; } if (!pointers.size) act = null; return; }
    const a = act; act = null;
    if (e.type === 'pointercancel') { temp = tempModel = null; box = null; schedule(); return; }
    if (a.mode === 'box') {
      const b = box; box = null;
      attempt(() => {
        const s = api.S(), M = api.model(), L = level(), kind = api.choice();
        let cx, cz, w, d;
        if (b && Math.abs(b[0][0] - b[1][0]) > .7 && Math.abs(b[0][1] - b[1][1]) > .7) { [cx, cz] = unlie([(b[0][0] + b[1][0]) / 2, (b[0][1] + b[1][1]) / 2]); w = Math.abs(b[0][0] - b[1][0]); d = Math.abs(b[0][1] - b[1][1]); }
        else if (!a.moved) { [, w, d] = C.KINDS[kind]; if (M.main && L < M.nMain) { w = Math.min(w, s.W * .6); d = Math.min(d, s.L * .4); } [cx, cz] = snapPoint(a.start); }
        else return schedule();
        const r = ops.addRoom(s, M, L, kind, cx, cz, w, d);
        // drawn on a turned board, the room lies square to the screen
        if (angle()) r.patch.blocks = r.patch.blocks.map(q => q.id === r.id ? { ...q, rot: s.viewAng } : q);
        api.commit(r.patch, { t: 'room', id: r.id }); api.placed?.();
      });
      return;
    }
    if (a.mode === 'drag' && a.moved) { const t = temp; temp = tempModel = null; if (t) api.commit(t); else schedule(); return; }
    if (!a.moved) tap(a.start); else schedule();
  };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  svg.addEventListener('wheel', e => { e.preventDefault(); if (!view) return; view.own = true; const p = straight(e.clientX, e.clientY), k = Math.max(2, Math.min(300, view.k * Math.exp(-e.deltaY * .0015))); view.cx = p[0] - (p[0] - view.cx) * view.k / k; view.cz = p[1] - (p[1] - view.cz) * view.k / k; view.k = k; schedule(); }, { passive: false });
  // until the plan has been moved by hand it stays fitted when the space around it changes
  const ro = new ResizeObserver(() => view && !view.own && !act ? fit() : schedule()); ro.observe(host);

  return {
    draw: schedule, fit, zoom, finishLine,
    undoPoint() {
      sync(); draft.pop();
      if (draftId) { const id = draftId; attempt(() => { if (draft.length >= 2) save(); else { draftId = null; api.commit({ items: api.S().items.filter(i => i.id !== id) }, null); } }); }
      api.onDraft(draft.length); schedule();
    },
    // ends the line being drawn; what is already drawn stays
    cancel() { draft = []; draftId = null; box = null; api.onDraft(0); schedule(); },
    get draftLength() { return draft.length; },
    centre: () => view ? unlie([view.cx, view.cz]) : [0, 0],
    // a direction on the screen, as a direction in the building
    dir: v => unlie(v),
    view: () => view, setView(v) { view = v; schedule(); },
    toScreen: (px, pz) => { const r = rect(), [x, z] = lie([px, pz]); return [r.left + r.width / 2 + (x - view.cx) * view.k, r.top + r.height / 2 + (z - view.cz) * view.k]; },
    destroy() { dead = true; ro.disconnect(); cancelAnimationFrame(frame); },
  };
}
