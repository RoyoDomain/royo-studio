// SketchUp-style working on the 3D model: hover highlight, snap points, push and pull, tape measure,
// and a size box that takes typed measurements.
import * as C from './core.js';
import { make, toast } from './ui.js';

// "10", "10'6", "10' 6\"", "6\"", "3m", "3000mm", "-2" → metres. A bare number is in the app's unit.
export function readSize(text, unit) {
  const t = String(text).trim().toLowerCase(); if (!t) return null;
  const sign = t.startsWith('-') ? -1 : 1, u = t.replace(/^[-+]\s*/, '');
  let m = /^(\d+(?:\.\d+)?)\s*(mm|cm|m)$/.exec(u);
  if (m) return sign * m[1] * { mm: .001, cm: .01, m: 1 }[m[2]];
  m = /^(?:(\d+(?:\.\d+)?)\s*(?:'|ft))?\s*(?:-?\s*(\d+(?:\.\d+)?)\s*(?:"|''|in)?)?$/.exec(u);
  if (!m || m[1] === undefined && m[2] === undefined) return null;
  if (m[1] !== undefined) return sign * (+m[1] * .3048 + (+m[2] || 0) * .0254);
  if (/("|''|in)$/.test(u)) return sign * m[2] * .0254;
  return sign * m[2] * (unit === 'ft' ? .3048 : 1);
}

const OUT = { front: [0, 1], back: [0, -1], left: [-1, 0], right: [1, 0] };

export function makeSketch(app, ctx) {
  const { v, box, host, M, thingOf, marksFor, pickAt, grid, wall } = ctx;
  const view = box.parentElement;
  const vcb = make('<label class="vcb" hidden><span></span><input type="text" inputmode="text" autocomplete="off" aria-label="Type a size"></label>');
  const tip = make('<div class="snaptip" hidden></div>');
  view.append(vcb, tip);
  const input = vcb.querySelector('input');
  let tape = [], pulled = null, mouse = null, frame = 0;

  const len = d => app.fmtLen(Math.abs(d));
  const signed = d => (d < 0 ? '−' : '+') + len(d);
  function showBox(label, value = '') { vcb.hidden = false; vcb.querySelector('span').textContent = label; if (document.activeElement !== input) input.value = value; }
  const hideBox = () => { vcb.hidden = true; input.value = ''; input.blur(); };
  const tipAt = (cx, cy, text) => { const r = view.getBoundingClientRect(); tip.hidden = !text; tip.textContent = text || ''; tip.style.left = cx - r.left + 14 + 'px'; tip.style.top = cy - r.top + 12 + 'px'; };

  // ---------- snap points ----------
  function points() {
    const m = M(), list = [], L = host.level();
    for (const w of m.walls) {
      if (L != null && w.level !== L) continue;
      const h0 = w.top[0][1], h1 = w.top[w.top.length - 1][1];
      for (const [p, h] of [[w.a, h0], [w.b, h1]]) list.push(['Endpoint', p[0], w.y, p[1]], ['Endpoint', p[0], w.y + h, p[1]]);
      list.push(['Midpoint', (w.a[0] + w.b[0]) / 2, w.y, (w.a[1] + w.b[1]) / 2]);
      for (const o of w.openings) for (const u of [o.u0, o.u1]) for (const y of [o.y0, o.y1]) list.push(['Endpoint', w.a[0] + w.ux * u, w.y + y, w.a[1] + w.uz * u]);
    }
    for (const c of m.columns) if (L == null || c.level === L) list.push(['Endpoint', c.x, c.y0, c.z], ['Endpoint', c.x, c.y1, c.z]);
    return list;
  }
  function snap(cx, cy) {
    let best = null;
    for (const [kind, x, y, z] of points()) {
      const p = v.project(x, y, z); if (!p) continue;
      const d = Math.hypot(p[0] - cx, p[1] - cy); if (d < 14 && (!best || d < best.d)) best = { d, kind, p: [x, y, z] };
    }
    if (best) return best;
    const h = v.pick(cx, cy); return h ? { kind: 'On face', p: [...h.point] } : null;
  }
  const dot = s => ({ dot: s.p, size: .1 });

  // ---------- push and pull ----------
  // which part of the main building is under the finger: one of its four walls, or the roof
  function pullable(cx, cy) {
    const s = app.S, m = M(), h = v.pick(cx, cy); if (!h || s.mainOn === false) return null;
    const t = h.tag;
    if (t?.t === 'wall' && t.host === 'main') { const w = m.walls.find(q => q.host === 'main' && q.edge === t.edge && q.level === t.level); if (w) return { side: w.side, at: h.point }; }
    if (t?.t === 'opening') { const o = m.openings.find(q => q.id === t.id && q.level === t.level); if (o?.wall?.host === 'main') return { side: o.wall.side, at: h.point }; }
    if (h.point[1] > s.eave + .05 && Math.abs(h.point[0]) <= s.W / 2 + 1 && Math.abs(h.point[2]) <= s.L / 2 + 1) return { side: 'roof', at: h.point };
    return null;
  }
  function outline(side, d) {
    const s = app.S, W = s.W, L = s.L, H = M().H || s.eave;
    if (side === 'roof') { const y = H + d, c = [[-W / 2, y, -L / 2], [W / 2, y, -L / 2], [W / 2, y, L / 2], [-W / 2, y, L / 2]]; return [{ line: [...c, c[0]], r: .06 }, ...c.map(p => ({ line: [[p[0], 0, p[2]], p], r: .03 }))]; }
    const [nx, nz] = OUT[side];
    const x0 = -W / 2 - (side === 'left' ? d : 0), x1 = W / 2 + (side === 'right' ? d : 0), z0 = -L / 2 - (side === 'back' ? d : 0), z1 = L / 2 + (side === 'front' ? d : 0);
    const c = y => [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], [x0, y, z0]];
    const mid = [nx * (W / 2), 1.2, nz * (L / 2)];
    return [{ line: c(.05), r: .05 }, { line: c(H), r: .05 }, { line: [mid, [mid[0] + nx * d, 1.2, mid[2] + nz * d]], r: .05 }, { dot: [mid[0] + nx * d, 1.2, mid[2] + nz * d], size: .18 }];
  }
  // the value kept inside what the building settings allow
  function allowed(side, d) {
    const s = app.S, [now, lo, hi] = side === 'roof' ? [s.eave, 2.1, 15] : side === 'left' || side === 'right' ? [s.W, 3, 90] : [s.L, 3, 200];
    return Math.max(lo, Math.min(hi, now + d)) - now;
  }
  function apply(side, d) {
    const s = app.S; d = allowed(side, d); if (Math.abs(d) < .005) return toast('That wall cannot move further.');
    let patch;
    if (side === 'roof') patch = { eave: s.eave + d };
    else {
      const F = M().frame, [nx, nz] = OUT[side], a = F.plot(0, 0), b = F.plot(nx * d / 2, nz * d / 2);
      // the middle moves by half, so that the opposite wall stays where it is
      patch = { [side === 'left' || side === 'right' ? 'W' : 'L']: Math.round((side === 'left' || side === 'right' ? s.W + d : s.L + d) * 10000) / 10000, mainPos: { x: F.cx + b.x - a.x, y: F.cy + b.y - a.y, rot: F.ang * 180 / Math.PI } };
    }
    const next = C.sanitize({ ...s, ...patch }), crosses = patch.mainPos && C.standing(next, next.mainPos) < C.standing(s, { x: M().frame.cx, y: M().frame.cy, rot: M().frame.ang * 180 / Math.PI });
    app.set(patch);
    if (crosses) toast('The building now crosses the setback or plot line.');
    showBox(side === 'roof' ? 'Height moved' : 'Distance', signed(d));
  }
  function pullStart(cx, cy) {
    const p = pullable(cx, cy); if (!p) return null;
    pulled = { side: p.side }; v.mark(outline(p.side, 0)); showBox(p.side === 'roof' ? 'Eave height ±' : 'Distance');
    return { kind: 'pull', side: p.side, at: p.at, x0: cx, y0: cy, d: 0 };
  }
  function pullMove(d, cx, cy) {
    let raw = null;
    if (d.side === 'roof') { const p = v.onUpright(cx, cy, [d.at[0], d.at[2]], v.heading()[0] ? [0, 1] : [1, 0]); if (p) raw = p[1] - d.at[1]; }
    else { const p = v.onLevel(cx, cy, d.at[1]), [nx, nz] = OUT[d.side]; if (p) raw = (p[0] - d.at[0]) * nx + (p[1] - d.at[2]) * nz; }
    if (raw === null) return;
    d.d = allowed(d.side, grid(raw)); v.mark(outline(d.side, d.d)); showBox(d.side === 'roof' ? 'Eave height ±' : 'Distance', signed(d.d)); tipAt(cx, cy, signed(d.d));
  }
  function pullDrop(d) { tip.hidden = true; v.mark([]); if (d.d) apply(d.side, d.d); }
  function pullTap(cx, cy) {
    const p = pullable(cx, cy); if (!p) return toast('Tap a wall of the main building, or its roof.');
    pulled = { side: p.side }; v.mark(outline(p.side, 0)); showBox(p.side === 'roof' ? 'Eave height ±' : 'Distance', ''); toast('Type the distance and press Enter. Minus pushes in.');
  }

  // ---------- tape measure ----------
  function tapeTap(cx, cy) {
    const s = snap(cx, cy); if (!s) return;
    if (tape.length !== 1) tape = [s]; else tape.push(s);
    drawTape(tape[1]);
  }
  function drawTape(to) {
    const a = tape[0]; if (!a) return;
    if (!to) { v.mark([dot(a)]); return showBox('Length', ''); }
    const d = Math.hypot(...to.p.map((x, i) => x - a.p[i])), flat = Math.hypot(to.p[0] - a.p[0], to.p[2] - a.p[2]), rise = Math.abs(to.p[1] - a.p[1]);
    v.mark([dot(a), dot(to), { line: [a.p, to.p], r: .03 }]);
    showBox(rise > .02 && flat > .02 ? `Level ${len(flat)} · up ${len(rise)} · length` : 'Length', app.fmtLen(d));
  }

  // ---------- hover ----------
  function hover(cx, cy) {
    mouse = [cx, cy];
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0; if (!mouse || !host.active()) return clearHover();
      const [x, y] = mouse, tool = host.tool(), list = [];
      if (tool === 'tape') { const s = snap(x, y); if (s) list.push(dot(s)); tipAt(x, y, s?.kind); if (tape.length === 1 && s) drawTape(s); }
      else if (tool === 'pull') { const p = pullable(x, y); if (p) list.push(...outline(p.side, 0)); tipAt(x, y, p ? (p.side === 'roof' ? 'Roof: drag for height' : `${p.side[0].toUpperCase() + p.side.slice(1)} wall: drag`) : ''); }
      else if (tool === 'wall') {
        const q = wall.snap(x, y), last = wall.last(), Y = M().levels[Math.min(wall.level(), M().levels.length - 1)].y;
        if (q) { list.push({ dot: [q[0], Y + .08, q[1]], size: .1 }); if (last) { list.push({ line: [[last[0], Y + .08, last[1]], [q[0], Y + .08, q[1]]], r: .03 }); const d = Math.hypot(q[0] - last[0], q[1] - last[1]); tipAt(x, y, app.fmtLen(d)); showBox('Length', app.fmtLen(d)); } else tipAt(x, y, 'Start of wall'); }
      } else if (tool === 'rect') {
        const q = wall.snap(x, y), a = wall.corner(), Y = M().levels[Math.min(wall.level(), M().levels.length - 1)].y + .08;
        if (q) {
          list.push({ dot: [q[0], Y, q[1]], size: .1 });
          if (a) { list.push({ line: [[a[0], Y, a[1]], [q[0], Y, a[1]], [q[0], Y, q[1]], [a[0], Y, q[1]], [a[0], Y, a[1]]], r: .03 }); const t = `${app.fmtLen(Math.abs(q[0] - a[0]))} × ${app.fmtLen(Math.abs(q[1] - a[1]))}`; tipAt(x, y, t); showBox('Width x depth', t); }
          else { tipAt(x, y, 'First corner'); showBox('Width x depth'); }
        }
      } else if (['select', 'door', 'window', 'furn', 'stair'].includes(tool)) {
        const h = pickAt(x, y), it = thingOf(h);
        if (it && !(host.sel() && it.id && it.id === host.sel().id)) list.push(...marksFor(it).slice(0, 40));
        tip.hidden = true;
      }
      v.hint(list);
    });
  }
  function clearHover() { mouse = null; tip.hidden = true; v.hint([]); }

  // ---------- typed sizes ----------
  function commit() {
    if (host.tool() === 'rect') {
      const [w, h] = input.value.split(/\s*[x×*,]\s*/i).map(t => readSize(t, app.unit()));
      if (!w || !h) return toast('Type width x depth, such as 12x10.');
      input.value = ''; input.blur();
      return void wall.box(Math.abs(w), Math.abs(h), mouse && wall.snap(...mouse)) || toast('Tap the first corner first.');
    }
    const d = readSize(input.value, app.unit());
    if (d === null) return toast('Type a size such as 10, 10\'6 or 3m.');
    const tool = host.tool();
    if (tool === 'pull' && pulled) { input.value = ''; input.blur(); v.mark([]); return apply(pulled.side, d); }
    if (tool === 'wall') {
      const last = wall.last(); if (!last) return toast('Tap where the wall starts first.');
      const aim = mouse && wall.snap(...mouse), dx = aim ? aim[0] - last[0] : 1, dz = aim ? aim[1] - last[1] : 0, n = Math.hypot(dx, dz) || 1;
      input.value = ''; input.blur();
      return wall.add([last[0] + dx / n * Math.abs(d), last[1] + dz / n * Math.abs(d)]);
    }
  }
  input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') { input.value = ''; input.blur(); } });
  input.addEventListener('change', () => { if (matchMedia('(pointer:coarse)').matches && input.value) commit(); });
  vcb.addEventListener('pointerdown', e => e.stopPropagation());

  return {
    pullStart, pullMove, pullDrop, pullTap, tapeTap, hover, clearHover,
    // typing a number goes straight into the size box, as in SketchUp
    typeKey(e) {
      if (vcb.hidden || !['pull', 'wall', 'rect'].includes(host.tool()) || !/^[0-9.\-]$/.test(e.key)) return false;
      e.preventDefault(); input.value = e.key; input.focus(); return true;
    },
    refresh() { if (host.tool() === 'tape' && tape.length) drawTape(tape[1]); if (!['pull', 'wall', 'rect', 'tape'].includes(host.tool())) hideBox(); v.hint([]); },
    reset() { tape = []; pulled = null; clearHover(); hideBox(); },
    destroy() { cancelAnimationFrame(frame); vcb.remove(); tip.remove(); },
  };
}
