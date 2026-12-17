// Touch editing on the 3D model: tap to add or select, drag to move, and marks around what is selected.
import * as C from './core.js';
import * as ops from './ops.js';
import { frameOps } from './rframe.js';
import { toast } from './ui.js';
import { makeSketch } from './s_sketch.js';

const D2R = Math.PI / 180;
const STEELTAGS = ['column', 'bay', 'member', 'steel', 'rbeam', 'rlink', 'rframe'];
const BELOW = ['footing', 'tie'];

// host: { v, box, active(), tool(), choice(), level(), needLevel(), sel(), select(v), mode: 'build'|'steel', draft, repaint() }
export function makeTouch(app, host) {
  const { v, box } = host;
  const M = () => v.model;
  const step = () => app.unit() === 'ft' ? .1524 : .1;
  const grid = q => Math.round(q / step()) * step();
  const lvY = L => M().levels[Math.min(L, M().levels.length - 1)].y;
  const act = fn => { try { return fn(); } catch (e) { toast(e.message || 'That could not be done.'); return false; } };
  let down = null, pointers = 0, line = [], lineId = null, first = null; // first: start of a new steel member

  // thin steel is hard to hit: look a little around the finger too, columns first
  function pickAt(cx, cy) {
    if (host.mode !== 'steel') return v.pick(cx, cy);
    const want = t => STEELTAGS.includes(t.t) || BELOW.includes(t.t) || t.t === 'item';
    let best = null;
    for (const [dx, dy] of [[0, 0], [-9, 0], [9, 0], [0, -9], [0, 9], [-15, 0], [15, 0], [0, -15], [0, 15], [-9, -9], [9, 9], [9, -9], [-9, 9]]) {
      const h = v.pick(cx + dx, cy + dy, want); if (!h) continue;
      const rank = h.tag.t === 'column' ? 0 : ['bay', 'member', 'rbeam', 'rlink', ...BELOW].includes(h.tag.t) ? 1 : 2;
      if (!best || rank < best.rank) best = { ...h, rank };
      if (!dx && !dy && rank === 0) break;
    }
    return best;
  }
  function thingOf(h) {
    const t = h?.tag; if (!t) return null;
    if (t.t === 'wall') return t.item ? { t: 'item', id: t.item } : { t: 'side', level: t.level, host: t.host, edge: t.edge };
    if (t.t === 'opening') return { t: 'opening', id: t.id, level: t.level, host: t.host };
    if (t.t === 'steel') return { t: 'steel', role: t.role };
    return { ...t };
  }
  const same = (a, b) => !!a && !!b && a.t === b.t && (a.t === 'column' || a.t === 'rbeam' || BELOW.includes(a.t) ? a.key === b.key : a.t === 'rframe' ? a.kind === b.kind : a.t === 'bay' ? a.side === b.side : a.t === 'steel' ? a.role === b.role : a.t === 'side' ? a.host === b.host && a.edge === b.edge && a.level === b.level : a.id === b.id);
  const roomAt = h => { if (!h) return null; const m = M(), [x, y, z] = h.point; return m.rooms.filter(r => Math.abs(r.y - y) < .15 && C.inPoly(r.pts, x, z) && (host.level() == null || r.level === host.level())).sort((a, b) => a.area - b.area)[0] || null; };

  // ---------- walls drawn on the floor ----------
  function snapFloor(cx, cy, L) {
    const m = M(), y = lvY(L), p = v.onLevel(cx, cy, y); if (!p) return null;
    let best = null;
    for (const w of m.walls) if (w.level === L) for (const q of [w.a, w.b]) { const s = v.project(q[0], y, q[1]); if (!s) continue; const d = Math.hypot(s[0] - cx, s[1] - cy); if (d < 18 && (!best || d < best.d)) best = { d, q }; }
    if (best) return [...best.q];
    let [x, z] = [grid(p[0]), grid(p[1])]; const prev = line[line.length - 1];
    if (prev) { if (Math.abs(x - prev[0]) < Math.abs(z - prev[1]) * .12) x = prev[0]; else if (Math.abs(z - prev[1]) < Math.abs(x - prev[0]) * .12) z = prev[1]; }
    return [x, z];
  }
  function saveLine(L) {
    if (line.length < 2) return;
    const s = app.S, m = M(), c = host.choice();
    if (!lineId) { const r = ops.addLine(s, m, L, 'wall', line, { mat: c, w: { brick: .23, stone: .23, half: .23 }[c] || .12 }); lineId = r.id; app.set(r.patch); }
    else app.set({ items: s.items.map(i => i.id !== lineId ? i : { ...i, pts: line.map(([x, z]) => { const q = m.frame.plot(x, z); return { x: Math.round(q.x * 1000) / 1000, y: Math.round(q.y * 1000) / 1000 }; }) }) });
  }
  let corner = null;
  function boxWalls(a, b) {
    corner = null;
    if (Math.abs(b[0] - a[0]) < .3 || Math.abs(b[1] - a[1]) < .3) return toast('Make the box a little bigger.');
    act(() => { line = [a, [b[0], a[1]], b, [a[0], b[1]], a]; lineId = null; saveLine(host.needLevel()); line = []; lineId = null; });
    mark(); host.repaint();
  }
  function sync() {
    if (!lineId) return;
    const it = app.S.items.find(i => i.id === lineId);
    if (!it) { line = []; lineId = null; } else if (it.pts.length !== line.length) line = it.pts.map(p => M().frame.model(p.x, p.y));
  }
  function endLine() { line = []; lineId = null; mark(); host.repaint(); }
  function backPoint() {
    sync(); line.pop();
    if (lineId) { const id = lineId; if (line.length >= 2) saveLine(host.level() ?? 0); else { lineId = null; app.set({ items: app.S.items.filter(i => i.id !== id) }); } }
    mark(); host.repaint();
  }

  // ---------- new steel members ----------
  // the joints a new member can start or end on: column tops and feet, beam and rafter ends
  function joints() {
    const m = M(), out = [], seen = new Set();
    const add = p => { const k = p.map(v => Math.round(v * 5)).join(','); if (!seen.has(k)) { seen.add(k); out.push([...p]); } };
    for (const c of m.columns) { add([c.x, c.y1, c.z]); add([c.x, c.y0, c.z]); }
    for (const q of [...m.beams, ...m.rframe.beams, ...m.members.filter(q => ['rafter', 'chordB', 'eave', 'custom'].includes(q.kind)), ...m.rframe.members.filter(q => q.kind === 'link')]) { add(q.a); add(q.b); }
    return out;
  }
  // the nearest joint on screen, else the point touched on a steel part
  function steelPoint(cx, cy, h) {
    let best = null;
    for (const p of joints()) { const q = v.project(...p); if (!q) continue; const d = Math.hypot(q[0] - cx, q[1] - cy); if (d < 34 && (!best || d < best.d)) best = { d, p }; }
    if (best) return best.p;
    if (!h) return null;
    const m = M(), t = h.tag, p = [...h.point];
    if (t.t === 'column') { const c = m.columns.find(q => q.key === t.key); if (c) return [c.x, Math.max(c.y0, Math.min(c.y1, p[1])), c.z]; }
    return STEELTAGS.includes(t.t) ? p : null;
  }
  const onMain = ([x, , z]) => M().main && Math.abs(x) <= app.S.W / 2 + .2 && z >= -app.S.L / 2 - .2 && z <= app.S.L / 2 + app.S.canopy + .2;

  const sketch = makeSketch(app, { v, box, host, M, thingOf, marksFor: s => marksFor(s), pickAt: (x, y) => pickAt(x, y), grid,
    wall: { last: () => line[line.length - 1], corner: () => corner,
      box(w, h, aim) { if (!corner) return false; const a = corner, sx = aim && aim[0] < a[0] ? -1 : 1, sz = aim && aim[1] < a[1] ? -1 : 1; boxWalls(a, [a[0] + w * sx, a[1] + h * sz]); return true; }, level: () => host.needLevel(), add(q) { line.push(q); act(() => saveLine(host.needLevel())); mark(); host.repaint(); }, snap: (x, y) => snapFloor(x, y, host.needLevel()) } });

  // ---------- a tap ----------
  function tap(cx, cy) {
    const tool = host.tool(), h = pickAt(cx, cy), s = app.S, m = M();
    if (host.mode === 'steel') {
      if (tool === 'addcol') return act(() => {
        const y = h ? h.point[1] : 0, p = h ? [h.point[0], h.point[2]] : v.onLevel(cx, cy, y); if (!p) return;
        const x = grid(p[0]), z = grid(p[1]);
        if (onMain([x, 0, z])) { const r = C.steelOps.addColumn(s, x, z); host.select({ t: 'column', key: r.key }, true); app.set({ steel: r.steel }); }
        else { const room = m.rooms.filter(r => r.outside && C.inPoly(r.pts, x, z)).sort((a, b) => Math.abs(a.y - y) - Math.abs(b.y - y))[0]; const r = frameOps.add(s, m, x, z, room?.level || 0); host.select({ t: 'column', key: r.key }, true); app.set({ rframe: r.rframe }); }
        host.done();
      });
      if (tool === 'link') {
        const p = steelPoint(cx, cy, h); if (!p) return toast('Tap a dot, or a point on a column or beam.');
        if (!first) { first = p; mark(); return host.repaint(); }
        if (Math.hypot(p[0] - first[0], p[1] - first[1], p[2] - first[2]) < .2) return toast('Tap a second point further away.');
        return act(() => { const patch = onMain(first) && onMain(p) ? { steel: C.steelOps.addMember(s, first, p) } : { rframe: frameOps.link(s, m, first, p) }; first = null; app.set(patch); toast('Member added.', [{ label: 'Undo', run: () => app.undo() }]); });
      }
      return host.select(thingOf(h));
    }
    if (tool === 'door' || tool === 'window') {
      if (h?.tag?.t === 'opening') return host.select(thingOf(h));
      if (h?.tag?.t !== 'wall') return toast('Tap on a wall.');
      const t = h.tag;
      return act(() => { const r = ops.addOpeningAt(s, m, t.level, host.choice(), t.host, t.edge, h.point[0], h.point[2]); if (!r) return; host.select({ t: 'opening', id: r.id, level: t.level }, true); app.set(r.patch); });
    }
    if (tool === 'wall') {
      const L = host.needLevel(); sync();
      const q = snapFloor(cx, cy, L); if (!q) return;
      const near = p => { const a = v.project(p[0], lvY(L), p[1]); return a && Math.hypot(a[0] - cx, a[1] - cy) < 18; };
      if (line.length && near(line[line.length - 1])) return endLine();
      const closing = line.length >= 3 && near(line[0]);
      if (line.length >= 60) return toast('That wall has reached 60 points. Press Finish and start another.');
      line.push(closing ? [...line[0]] : q);
      act(() => saveLine(L));
      if (closing) return endLine();
      mark(); return host.repaint();
    }
    if (tool === 'stair') {
      if (h?.tag?.t === 'item' && s.items.find(i => i.id === h.tag.id)?.type === 'stair') return host.select(thingOf(h));
      const L = host.needLevel(), p = v.onLevel(cx, cy, lvY(L)); if (!p) return;
      return act(() => { const kind = host.choice(), [w, d] = C.STAIRSIZE[kind], r = ops.addItem(s, m, L, 'stair', grid(p[0]), grid(p[1]), { kind, w, d }); host.select({ t: 'item', id: r.id }, true); app.set(r.patch); host.done(); });
    }
    if (tool === 'place') return;
    if (tool === 'rect') { const q = snapFloor(cx, cy, host.needLevel()); if (!q) return; if (corner) return boxWalls(corner, q); corner = q; return mark(); }
    if (tool === 'tape') return sketch.tapeTap(cx, cy);
    if (tool === 'pull') return sketch.pullTap(cx, cy);
    if (tool === 'furn') {
      if (h?.tag?.t === 'item' && !app.S.items.find(i => i.id === h.tag.id)?.pts) return host.select(thingOf(h));
      const L = host.needLevel(), p = v.onLevel(cx, cy, lvY(L)); if (!p) return;
      return act(() => { const r = ops.addItem(s, M(), L, host.choice(), grid(p[0]), grid(p[1])); host.select({ t: 'item', id: r.id }, true); app.set(r.patch); });
    }
    // select
    if (h?.tag?.t === 'auto') return act(() => { const r = ops.adoptFurniture(s, m, h.tag.i); if (!r?.id) return; host.select({ t: 'item', id: r.id }, true); app.set(r.patch); });
    const it = thingOf(h);
    if (it) return host.select(it);
    const room = roomAt(h);
    host.select(room ? { t: room.zone ? 'zone' : 'room', id: room.id } : null);
  }

  // ---------- dragging what is selected ----------
  function canDrag(cx, cy) {
    const sel = host.sel(); if (!sel || !['select', 'move', 'door', 'window', 'furn', 'stair'].includes(host.tool())) return null;
    const h = pickAt(cx, cy);
    // the red marks show through roofs and canopies, so a finger on the marks takes hold as well
    if (sel.t === 'opening' && (h?.tag?.t === 'opening' && h.tag.id === sel.id || onMarks(cx, cy, sel))) return { kind: 'opening' };
    if (sel.t === 'column') { if (h?.tag?.t === 'column' && h.tag.key === sel.key) return { kind: 'column', y: h.point[1] }; const c = M().columns.find(q => q.key === sel.key); if (c) for (let i = 0; i <= 12; i++) { const y = c.y0 + (c.y1 - c.y0) * i / 12, p = v.project(c.x, y, c.z); if (p && Math.hypot(p[0] - cx, p[1] - cy) < 18) return { kind: 'column', y }; } return null; }
    if (!h) return null;
    if (sel.t === 'item' && (h.tag?.id === sel.id || h.tag?.item === sel.id)) { const it = app.S.items.find(i => i.id === sel.id); return it ? { kind: 'move', y: lvY(it.level) } : null; }
    if (sel.t === 'room' && roomAt(h)?.id === sel.id) return { kind: 'move', y: roomAt(h).y };
    return null;
  }
  function onMarks(cx, cy, sel) {
    const b = marksFor(sel)[0]; if (!b?.box) return false;
    const [x, y, z] = b.box, [w, h] = b.size, c = Math.cos(b.rot * D2R), n = Math.sin(b.rot * D2R), pts = [];
    for (const i of [-1, 1]) for (const j of [-1, 1]) { const p = v.project(x + c * i * w / 2, y + j * h / 2, z - n * i * w / 2); if (p) pts.push(p); }
    if (!pts.length) return false;
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), pad = 14;
    return cx > Math.min(...xs) - pad && cx < Math.max(...xs) + pad && cy > Math.min(...ys) - pad && cy < Math.max(...ys) + pad;
  }
  function preview(d, cx, cy) {
    const m = M(), sel = host.sel();
    if (d.kind === 'opening') {
      const o = m.openings.find(q => q.id === sel.id && q.level === sel.level); if (!o?.wall) return;
      let w = d.wall || o.wall, point = null;
      const h = v.pick(cx, cy, t => t.t === 'wall' && t.level === o.level && !t.item || t.t === 'wall' && t.level === o.level);
      if (h && (h.tag.host !== w.host || h.tag.edge !== w.edge)) { const nw = m.walls.find(q => q.id === h.tag.id); if (nw) { w = nw; point = h.point; } }
      d.wall = w;
      point ||= v.onUpright(cx, cy, w.a, [w.ux, w.uz]); if (!point) return;
      // keep the same grip on it: move by as much as the finger has moved
      if (w === o.wall) { const a = v.onUpright(d.x0, d.y0, w.a, [w.ux, w.uz]); if (a) { const mid = (o.u0 + o.u1) / 2; point = [w.a[0] + w.ux * mid + point[0] - a[0], w.y + (o.y0 + o.y1) / 2 + point[1] - a[1], w.a[1] + w.uz * mid + point[2] - a[2]]; } }
      const width = o.u1 - o.u0, height = o.y1 - o.y0, len = w.len;
      const u = Math.max(width / 2, Math.min(len - width / 2, grid((point[0] - w.a[0]) * w.ux + (point[2] - w.a[1]) * w.uz)));
      const sill = o.door ? 0 : Math.max(0, grid(point[1] - w.y - height / 2));
      d.to = { host: w.host, edge: w.edge, x: w.a[0] + w.ux * u, z: w.a[1] + w.uz * u, sill };
      v.mark([openingBox(w, u, width, o.door ? 0 : sill, height)]);
    } else if (d.kind === 'column') {
      const c = m.columns.find(q => q.key === sel.key), p = v.onLevel(cx, cy, d.y); if (!c || !p) return;
      d.to = [grid(p[0]), grid(p[1])];
      v.mark([{ line: [[d.to[0], c.y0, d.to[1]], [d.to[0], c.y1, d.to[1]]], r: .08 }, { dot: [d.to[0], c.y1, d.to[1]], size: .18 }, { line: [[c.x, d.y, c.z], [d.to[0], d.y, d.to[1]]], r: .025 }]);
    } else {
      const p = v.onLevel(cx, cy, d.y), a = v.onLevel(d.x0, d.y0, d.y); if (!p || !a) return;
      d.to = [grid(p[0] - a[0]), grid(p[1] - a[1])];
      v.mark(marksFor(sel, d.to));
    }
  }
  function drop(d) {
    const s = app.S, m = M(), sel = host.sel(); if (!d.to) return mark();
    act(() => {
      let r = null;
      if (d.kind === 'opening') { r = ops.placeOpening(s, m, sel, d.to.host, d.to.edge, d.to.x, d.to.z, d.to.sill); if (r?.blocked) { toast('Another door or window is in the way.'); r = null; } }
      else if (d.kind === 'column') { const c = m.columns.find(q => q.key === sel.key); r = c && ops.nudge(s, m, sel, d.to[0] - c.x, d.to[1] - c.z); }
      else r = ops.nudge(s, m, sel, d.to[0], d.to[1]);
      if (!r) return mark();
      if (r.sel) host.select(r.sel, true);
      app.set(r.patch);
    });
  }

  // ---------- marks ----------
  const openingBox = (w, u, width, y0, height) => { const nx = w.inward?.[0] ?? -w.uz, nz = w.inward?.[1] ?? w.ux; return { box: [w.a[0] + w.ux * u + nx * w.off, w.y + y0 + height / 2, w.a[1] + w.uz * u + nz * w.off], size: [width + .06, height + .06, w.t + .14], rot: Math.atan2(-w.uz, w.ux) / D2R, r: .022 }; };
  const outline = (pts, y, r = .03) => ({ line: [...pts, pts[0]].map(([x, z]) => [x, y, z]), r });
  function marksFor(sel, shift = [0, 0]) {
    const m = M(), out = [], [sx, sz] = shift, at = ([x, z]) => [x + sx, z + sz];
    if (!sel) return out;
    if (sel.t === 'opening') { const o = m.openings.find(q => q.id === sel.id && q.level === sel.level); if (o?.wall) out.push(openingBox(o.wall, (o.u0 + o.u1) / 2, o.u1 - o.u0, o.y0, o.y1 - o.y0)); }
    else if (sel.t === 'side') { for (const w of m.walls) if (w.level === sel.level && w.host === sel.host && w.edge === sel.edge) { const nx = w.inward?.[0] ?? -w.uz, nz = w.inward?.[1] ?? w.ux, p = ([u, h]) => [w.a[0] + w.ux * u + nx * w.off, w.y + h, w.a[1] + w.uz * u + nz * w.off]; out.push({ line: [p([0, 0]), p([w.len, 0]), ...[...w.top].reverse().map(p), p([0, 0])], r: .035 }); } }
    else if (sel.t === 'footing') { const q = m.found.footings.find(q => q.key === sel.key); if (q) out.push({ box: [q.x, q.bottom + q.thk / 2, q.z], size: [q.len + .08, q.thk + .08, q.wid + .08], rot: q.rot, r: .04 }); }
    else if (sel.t === 'tie') { const q = m.found.ties.find(q => q.key === sel.key), y = m.found.top; if (q) out.push({ line: [[q.a.x, y, q.a.z], [q.b.x, y, q.b.z]], r: .09 }); }
    else if (sel.t === 'room' || sel.t === 'zone') { const r = m.rooms.find(q => q.id === sel.id); if (r) out.push(outline(r.pts.map(at), r.y + .06, .05), outline(r.pts.map(at), r.y + 1.2, .02)); }
    else if (sel.t === 'item') {
      for (const w of m.walls) if (w.item === sel.id) { const a = at(w.a), b = at(w.b), h = Math.min(...w.top.map(p => p[1])); out.push({ line: [[a[0], w.y, a[1]], [b[0], w.y, b[1]], [b[0], w.y + h, b[1]], [a[0], w.y + h, a[1]], [a[0], w.y, a[1]]], r: .035 }); }
      const it = app.S.items.find(i => i.id === sel.id);
      if (it?.pts && !out.length) out.push({ line: it.pts.map(p => { const q = at(m.frame.model(p.x, p.y)); return [q[0], lvY(it.level) + .1, q[1]]; }), r: .06 });
      for (const f of [...m.furniture, ...m.stairs, ...m.lifts, ...m.ramps, ...m.voids, ...m.columns]) {
        if (f.id !== sel.id) continue; const q = at([f.x, f.z]), y = f.y ?? f.y0 ?? lvY(f.level ?? it?.level ?? 0), h = f.h || (f.y1 !== undefined && f.y0 !== undefined ? f.y1 - f.y0 : f.rise) || .3, w = f.w ?? it?.w, d = f.d ?? it?.d, rot = f.rot ?? (it ? it.rot - m.frame.ang / D2R : 0);
        out.push({ box: [q[0], y + h / 2, q[1]], size: [w + .08, h + .04, d + .08], rot, r: .022 }); break;
      }
    } else if (sel.t === 'column') {
      const c = m.columns.find(q => q.key === sel.key); if (!c) return out;
      const mates = m.columns.filter(q => sel.scope === 'frame' ? q.kind === 'main' && q.i === c.i : sel.scope === 'line' ? q.kind === 'main' && q.j === c.j : q === c);
      for (const q of mates) out.push({ line: [[q.x + sx, q.y0, q.z + sz], [q.x + sx, q.y1, q.z + sz]], r: Math.max(.07, q.w * .35) }, { dot: [q.x + sx, q.y1, q.z + sz], size: .16 });
      if (c.kind !== 'room') out.push({ line: [[-app.S.W / 2, c.y0 + .05, c.z], [c.x, c.y0 + .05, c.z], [c.x, c.y0 + .05, -app.S.L / 2]], r: .015 });
    } else if (sel.t === 'rbeam') { for (const q of m.rframe.beams) if (q.key === sel.key) out.push({ line: [q.a, q.b], r: .08 }); }
    else if (sel.t === 'rlink') { for (const q of m.rframe.members) if (q.id === sel.id) out.push({ line: [q.a, q.b], r: .08 }); }
    else if (sel.t === 'rframe') { for (const q of m.rframe.members) if (q.kind === sel.kind && out.length < 300) out.push({ line: [q.a, q.b], r: .035 }); }
    else if (sel.t === 'bay') { for (const q of m.members) if (q.side === sel.side && q.bay === sel.bay && q.kind === 'brace') out.push({ line: [q.a, q.b], r: .06 }); }
    else if (sel.t === 'member' || sel.t === 'steel') { for (const q of m.members.concat(m.beams)) if (sel.t === 'member' ? q.id === sel.id : q.role === sel.role) { out.push({ line: [q.a, q.b], r: .035 }); if (out.length > 260) break; }
      if (sel.t === 'steel') for (const c of m.columns) if (c.sec && out.length < 300 && (c.kind === 'post' ? 'post' : c.kind === 'floor' ? 'floorColumn' : c.kind === 'canopy' ? 'canopy' : 'column') === sel.role) out.push({ line: [[c.x, c.y0, c.z], [c.x, c.y1, c.z]], r: .05 }); }
    return out;
  }
  function mark() {
    if (!host.active()) return v.mark([]);
    const list = marksFor(host.sel());
    if (line.length) { const y = lvY(host.level() ?? 0) + .08; if (line.length > 1) list.push({ line: line.map(([x, z]) => [x, y, z]), r: .05 }); for (const [x, z] of line) list.push({ dot: [x, y, z], size: .14 }); }
    if (host.mode === 'steel' && host.tool() === 'link') for (const p of joints().slice(0, 400)) list.push({ dot: p, size: .11 });
    if (first) list.push({ dot: first, size: .3 });
    if (corner && host.tool() === 'rect') list.push({ dot: [corner[0], lvY(host.level() ?? 0) + .08, corner[1]], size: .14 });
    v.mark(list);
  }

  // ---------- pointer ----------
  const release = () => { if (down?.drag) v.lock(false); down = null; };
  box.addEventListener('pointerdown', e => {
    pointers++;
    if (!host.active() || e.button > 0) return;
    if (pointers > 1) { release(); mark(); return; }
    down = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, drag: null };
    const d = host.tool() === 'pull' ? sketch.pullStart(e.clientX, e.clientY) : canDrag(e.clientX, e.clientY);
    sketch.clearHover();
    if (d) { down.drag = { ...d, x0: e.clientX, y0: e.clientY }; v.lock(true); try { e.target.setPointerCapture(e.pointerId); } catch {} }
  }, true);
  box.addEventListener('pointermove', e => {
    if (!down || down.id !== e.pointerId) return;
    if (!down.moved && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 9) return;
    down.moved = true; if (down.drag) down.drag.kind === 'pull' ? sketch.pullMove(down.drag, e.clientX, e.clientY) : preview(down.drag, e.clientX, e.clientY);
  }, true);
  const up = e => {
    pointers = Math.max(0, pointers - 1);
    if (!down || down.id !== e.pointerId) return;
    const d = down; release();
    if (e.type === 'pointercancel') return mark();
    if (d.drag && d.moved) d.drag.kind === 'pull' ? sketch.pullDrop(d.drag) : drop(d.drag); else if (!d.moved) tap(d.x, d.y);
  };
  box.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !e.buttons && !down) sketch.hover(e.clientX, e.clientY); });
  box.addEventListener('pointerleave', () => sketch.clearHover());
  box.addEventListener('pointerup', up, true); box.addEventListener('pointercancel', up, true);

  return {
    mark: () => { sync(); mark(); sketch.refresh(); }, endLine, backPoint, sketch,
    get points() { return line.length; }, get linking() { return !!first; },
    tapAt: (x, y) => tap(x, y), cancel() { line = []; lineId = null; first = null; corner = null; release(); sketch.reset(); },
    destroy() { release(); sketch.reset(); sketch.destroy(); v.lock(false); v.mark([]); },
  };
}
