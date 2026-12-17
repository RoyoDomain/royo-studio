// Plot and rooms, Directions and Vastu tabs.
import * as C from './core.js';
import { makePlanner } from './planner.js';
import { roomEditor, roomEvent, pickCorner } from './roomui.js';
import { readSiteFile, parseCSV, fetchLevels } from './importer.js';

const $ = q => document.querySelector(q);
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// ctx: S(), set(patch, opts), unit(), say(q, text), toast(text), pad(name), inset(), first, see3d(sun), bg(), setBg(v), hosted, rates()
export function initSiteUI(ctx) {
  const S = () => ctx.S(), fac = () => ctx.unit() === 'ft' ? C.FT : 1, U = () => ctx.unit();
  const L = v => +(v / fac()).toFixed(2);
  const sq = a => `${(a / fac() ** 2).toFixed(0)} sq ${U()}`;
  let mode = 'move', sel = ctx.first || null, draft = [], areaKind = 'lawn', method = null, history = [], bg = null, newKind = 'kitchen';
  bg = ctx.bg() || null; if (bg && !/^data:image\/(jpeg|png);base64,/.test(bg.url)) bg = null;
  const saveBg = () => { Promise.resolve(ctx.setBg(bg)).catch(() => ctx.say('#planmsg', 'The picture is too large to keep after closing.')); };

  // everything inside the main building travels with it when it moves: rooms, furniture, walls
  function carry(before, after) {
    if (before.mainOn === false) return { blocks: after.blocks, items: after.items };
    const a = C.frameFor(before), b = C.frameFor(after), turn = (b.ang - a.ang) / C.D2R, inside = new Set(C.placements(before).blocks.filter(k => k.inside).map(k => k.b.id));
    const go = p => { const m = a.model(p.x, p.y); return b.plot(m[0], m[1]); };
    const inFoot = p => { const [x, z] = a.model(p.x, p.y); return Math.abs(x) <= before.W / 2 + .1 && z >= -before.L / 2 - .1 && z <= before.L / 2 + before.canopy + .1; };
    return {
      blocks: after.blocks.map(q => inside.has(q.id) ? { ...q, ...go(q), rot: q.rot + turn } : q),
      items: after.items.map(i => i.pts ? (i.pts.every(inFoot) ? { ...i, pts: i.pts.map(go) } : i) : inFoot(i) ? { ...i, ...go(i), rot: i.rot + turn } : i),
    };
  }
  const autoPos = s => { const f = C.fitSite({ ...s, mainPos: null }), at = f?.fit || f?.shown; return at ? { x: at.cx, y: at.cy, rot: at.ang / C.D2R } : { x: 0, y: 0, rot: 0 }; };
  const here = s => { const F = C.frameFor(s); return { x: F.cx, y: F.cy, rot: F.ang / C.D2R }; };
  // a held building is placed again when a change to the plot or its size would leave it over a line
  function settle(s, patch) {
    if (patch.mainPos !== undefined || !['plotPts', 'setFront', 'setOther', 'W', 'L'].some(k => k in patch)) return patch;
    const next = C.sanitize({ ...s, ...patch });
    if (!next.keepInside || !next.mainPos || next.mainOn === false) return patch;
    const now = C.standing(next, next.mainPos); if (now >= C.standing(s, here(s))) return patch;
    const mainPos = autoPos(next); if (C.standing(next, mainPos) <= now) return patch;
    return { ...patch, mainPos, ...carry(s, { ...next, mainPos }) };
  }
  function commit(patch, opts = {}) {
    if (opts.undo !== false) { history.push(JSON.stringify(S())); if (history.length > 40) history.shift(); }
    ctx.set(patch, opts);
  }
  const holds = s => s.blocks.length || s.items.length;
  // change the plot outline: the main building is placed afresh and what is in it goes along
  const step = () => ctx.unit() === 'ft' ? C.FT / 2 : .1;
  // was the building sized to fill the plot? If so it keeps filling it when the plot or setbacks change.
  const filling = s => { if (s.mainOn === false || !s.keepInside) return false; const f = C.buildable(s, step()); return !!f && Math.abs(f.W - s.W) < .35 && Math.abs(f.L - s.L) < .35; };
  function setPlot(patch) {
    const before = S(); let next = C.sanitize({ ...before, ...patch, mainPos: null });
    const f = filling(before) ? C.buildable(next, step()) : null;
    if (f) next = C.sanitize({ ...next, W: f.W, L: f.L, mainPos: f.mainPos });
    if (holds(before)) { next.mainPos ||= autoPos(next); next = { ...next, ...carry(before, next) }; }
    if (sel !== 'main') sel = null; commit(next, { reframe: true }); planner.reset(); planner.draw();
    if (f && (Math.abs(f.W - before.W) > .05 || Math.abs(f.L - before.L) > .05)) ctx.toast(`Building refitted: ${L(f.L)} × ${L(f.W)} ${U()}. Undo keeps the old size.`);
  }
  function autoPlace() {
    const before = S(), mainPos = holds(before) ? autoPos(before) : null;
    commit({ mainPos, ...carry(before, C.sanitize({ ...before, mainPos })) });
  }
  // size the building to the largest that fits the setback lines, and put it there
  function fill() {
    const s = S(), f = C.buildable(s, step());
    if (!f) return ctx.say('#planmsg', 'No building fits inside these setbacks. Reduce the setbacks or check the plot measurements.');
    const patch = { W: f.W, L: f.L, mainPos: f.mainPos };
    commit({ ...patch, ...carry(s, C.sanitize({ ...s, ...patch })) }); sel = 'main'; render();
    ctx.say('#planmsg', `Building set to ${L(f.L)} × ${L(f.W)} ${U()} (length × breadth), inside the setbacks.`);
  }
  // ---------- the eight-direction pad ----------
  const padName = () => { const s = S(), [t, id] = (sel || '').split(':');
    if (mode === 'plot' || mode === 'area' || mode === 'scale') return null;
    if (t === 'main') return s.mainOn === false ? null : 'Building';
    if (t === 'block') return s.blocks.find(b => b.id === id)?.name.slice(0, 14) || null;
    if (t === 'corner') return s.plotShape === 'poly' && s.plotPts[+id] ? `Corner ${+id + 1}` : null;
    if (t === 'level') return s.levels[+id] ? `Level point ${+id + 1}` : null;
    if (t === 'area') return s.areas.some(a => a.id === id) ? 'Area' : null;
    return null; };
  let stopped = 0;
  function nudge(ax, ay, metres, first = true) {
    // the arrows follow the screen, also when the board is turned
    const a = (S().viewAng || 0) * C.D2R;
    const s = S(), [t, id] = (sel || '').split(':'), dx = (ax * Math.cos(a) - ay * Math.sin(a)) * metres, dy = (ax * Math.sin(a) + ay * Math.cos(a)) * metres, r = v => Math.round(v * 10000) / 10000;
    const by = p => ({ ...p, x: r(p.x + dx), y: r(p.y + dy) }), opts = { undo: first };
    if (t === 'main') {
      const from = here(s), to = C.keepIn(s, from, by(from));
      if (Math.hypot(to.x - from.x, to.y - from.y) < .002) { if (Date.now() - stopped > 4000) { stopped = Date.now(); ctx.say('#planmsg', 'The building is against the setback line. Make it smaller, or untick Keep inside plot to go further.'); ctx.toast('At the setback line.'); } return false; }
      const mainPos = { x: r(to.x), y: r(to.y), rot: to.rot };
      commit({ mainPos, ...carry(s, C.sanitize({ ...s, mainPos })) }, opts);
    } else if (t === 'block') commit({ blocks: s.blocks.map(b => b.id === id ? by(b) : b), ...(s.mainOn !== false && !s.mainPos ? { mainPos: autoPos(s) } : {}) }, opts);
    else if (t === 'level') commit({ levels: s.levels.map((p, i) => i === +id ? by(p) : p) }, opts);
    else if (t === 'area') commit({ areas: s.areas.map(a => a.id === id ? { ...a, pts: a.pts.map(by) } : a) }, opts);
    else if (t === 'corner') {
      const plotPts = s.plotPts.map((p, i) => i === +id ? by(p) : p); if (!C.isSimple(plotPts)) { ctx.toast('The plot sides would cross.'); return false; }
      commit(settle(s, { plotPts }), opts);
    } else return false;
    return true;
  }

  const host = $('#planner');
  const planner = makePlanner(host, {
    S, turned: viewAng => ctx.set({ viewAng }, { undo: false }), inset: () => ctx.inset(), bg: () => bg, mode: () => mode, draft: () => draft, selected: () => sel, fac,
    commit: patch => { const s = S(); if (patch.mainPos) patch = { ...patch, ...carry(s, C.sanitize({ ...s, mainPos: patch.mainPos })) }; else if (patch.plotPts) patch = settle(s, patch); commit(patch); },
    select: v => { sel = v; render(); },
    tap(p, hit) {
      const s = S(), r = v => Math.round(v * 20) / 20, q = { x: r(p.x), y: r(p.y) };
      if (mode === 'plot' || mode === 'area') { if (draft.length > 2 && Math.hypot(planner.toScreen(draft[0]).x - planner.toScreen(p).x, planner.toScreen(draft[0]).y - planner.toScreen(p).y) < 22) return finish(); draft.push(q); render(); return; }
      if (mode === 'scale') { if (draft.length >= 2) draft = []; draft.push({ x: p.x, y: p.y }); render(); return; }
      if (mode === 'level') { if (hit?.startsWith('level:')) { sel = hit; } else { const surf = C.surface(s.levels); sel = 'level:' + s.levels.length; commit({ levels: [...s.levels, { ...q, z: surf ? Math.round(surf.at(q.x, q.y) * 20) / 20 : 0 }] }); } render(); setTimeout(() => $('#sel_z')?.select(), 30); return; }
      if (hit?.startsWith('rc:')) { const [, id, i] = hit.split(':'); pickCorner(id, +i); sel = 'block:' + id; return render(); }
      sel = hit && !hit.startsWith('mid') ? hit : null; render();
    },
  });

  // ---------- modes ----------
  function setMode(m) {
    if (m === 'corners' && S().plotShape !== 'poly') { const P = C.plotPoly(S()); if (!P) { ctx.say('#planmsg', 'Enter a plot first, or draw one.'); return; } setPlot({ plotShape: 'poly', plotPts: P.map(([x, y]) => ({ x, y })), frontEdge: 0 }); }
    if (m === 'scale' && !bg) { ctx.say('#planmsg', 'Add a map or survey picture first (Map picture below).'); $('#pictbox').open = true; return; }
    mode = m; draft = []; sel = null; render();
  }
  function finish() {
    if (draft.length < 3) return ctx.say('#planmsg', 'Tap at least three corners.');
    const pts = C.cleanRing(draft); if (pts.length < 3 || !C.isSimple(pts)) return ctx.say('#planmsg', 'The sides cross each other. Tap the corners in order, going round.');
    const m = mode; draft = []; mode = 'move';
    if (m === 'plot') { method = 'draw'; setPlot({ plotShape: 'poly', plotPts: pts, frontEdge: 0 }); ctx.say('#planmsg', 'Plot set. Choose the front side under Plot shape and size.'); }
    else { const id = C.newId(); sel = 'area:' + id; commit({ areas: [...S().areas, { id, kind: areaKind, pts }] }); }
    render();
  }
  for (const bar of ['#planmodes', '#planzoom']) $(bar).addEventListener('click', e => { const m = e.target.dataset.mode; if (m) setMode(m); const z = e.target.dataset.zoom; if (z === 'fit') planner.fit(); else if (z) planner.zoom(+z); if (e.target.id === 'planundo' && history.length) { const prev = JSON.parse(history.pop()); sel = null; ctx.set(prev, { reframe: true }); } });
  $('#drawbar').addEventListener('click', e => { const a = e.target.dataset.a; if (!a) return;
    if (a === 'finish') finish(); if (a === 'back') { draft.pop(); render(); } if (a === 'cancel') setMode('move');
    if (a === 'scale') { const d = parseFloat($('#scaled').value) * fac(); if (draft.length < 2 || !(d > 0)) return ctx.say('#planmsg', 'Tap two points on the picture, then enter the real distance between them.');
      const [p, q] = draft, now = Math.hypot(q.x - p.x, q.y - p.y); if (now < .01) return; const k = d / now; bg = { ...bg, mpp: bg.mpp * k, x: p.x + (bg.x - p.x) * k, y: p.y + (bg.y - p.y) * k }; saveBg(); draft = []; mode = 'plot'; render(); planner.draw(); ctx.say('#planmsg', 'Picture scaled. Now tap the plot corners.'); }
  });
  $('#drawbar').addEventListener('change', e => { if (e.target.id === 'areakind') areaKind = e.target.value; });

  // ---------- add and edit ----------
  function findSpot(s, b, inside) {
    const pl = C.placements(s), F = C.frameFor(s), f = C.fitSite(s);
    const ground = k => !(k.b.level > 0);
    const free = (x, y) => { const q = C.toPlotPts({ ...b, x, y }); if (inside) { if (!q.every(p => { const [mx, mz] = F.model(p.x, p.y); return Math.abs(mx) <= s.W / 2 + .02 && Math.abs(mz) <= s.L / 2 + .02; })) return false; return !pl.blocks.some(k => ground(k) && k.inside && C.overlap(q, k.plot)); }
      if (pl.mainPts && C.overlap(q, pl.mainPts)) return false; if (pl.blocks.some(k => ground(k) && C.overlap(q, k.plot))) return false; if (f) { const t = C.keepsSetbacks(f.P, q, s.setFront, s.setOther); return t.inside && t.clear; } return true; };
    if (inside) { const info = C.blockInfo(b), bb = C.bbox(info.local), hw = (bb.x1 - bb.x0) / 2, hd = (bb.y1 - bb.y0) / 2;
      for (let j = 0; j <= 40; j++) for (let i = 0; i <= 20; i++) { const mx = -s.W / 2 + hw + (s.W - 2 * hw) * i / 20, mz = -s.L / 2 + hd + (s.L - 2 * hd) * j / 40, p = F.plot(mx, mz); if (free(p.x, p.y)) return p; }
      return null; }
    const c = planner.centre(), step = Math.max(1, Math.min(b.w, b.d) / 2);
    for (let r = 0; r < 60; r++) for (let a = 0; a < (r ? 8 + r * 4 : 1); a++) { const t = a / (r ? 8 + r * 4 : 1) * Math.PI * 2, x = c.x + Math.cos(t) * r * step, y = c.y + Math.sin(t) * r * step; if (free(x, y)) return { x, y }; }
    return null;
  }
  function addBlock(inside) {
    const s = S(); if (s.blocks.length >= 240) return ctx.say('#planmsg', 'The limit is 240 rooms and blocks.');
    if (inside && s.mainOn === false) return ctx.say('#planmsg', 'The main building is switched off.');
    const F = C.frameFor(s); let b = C.newBlock(newKind, 0, 0, { rot: inside ? F.ang / C.D2R : s.viewAng ?? F.ang / C.D2R });
    if (inside) b = C.cleanBlock({ ...b, w: Math.min(b.w, s.W * .5), d: Math.min(b.d, s.L * .35), h: Math.min(b.h, s.eave), roof: 'open', floor: s.floor });
    const same = s.blocks.filter(q => q.kind === newKind).length; if (same) b.name += ' ' + (same + 1);
    let at = findSpot(s, b, inside);
    const crowded = !at; if (!at) at = inside ? F.plot(0, 0) : planner.centre();
    b.x = Math.round(at.x * 20) / 20; b.y = Math.round(at.y * 20) / 20;
    sel = 'block:' + b.id; mode = 'move';
    // adding rooms holds the main building where it is, so the layout does not jump later
    commit({ blocks: [...s.blocks, b], ...(s.mainOn !== false && !s.mainPos ? { mainPos: autoPos(s) } : {}) });
    ctx.say('#planmsg', crowded ? 'Added, but there is no free space. Drag it or make it smaller.' : `${b.name} added. Drag it into place.`);
  }
  $('#addbar').addEventListener('click', e => { const a = e.target.dataset.add; if (a) addBlock(a === 'in'); const p = e.target.closest('[data-pick]'); if (p) { sel = p.dataset.pick; mode = 'move'; render(); $('#sel').scrollIntoView({ block: 'nearest' }); } });
  $('#addbar').addEventListener('change', e => { if (e.target.id === 'newkind') newKind = e.target.value; });

  const opt = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${esc(Array.isArray(l) ? l[0] : l)}</option>`).join('');
  const num = (id, label, v, attr = '') => `<label><span>${label}</span><input id="sel_${id}" data-f="${id}" type="number" step="any" inputmode="decimal" value="${v}" ${attr}></label>`;
  const pick = (id, label, o, v) => `<label><span>${label}</span><select id="sel_${id}" data-f="${id}">${opt(o, v)}</select></label>`;
  function selPanel() {
    const s = S(), [type, id] = (sel || '').split(':');
    if (type === 'block') {
      const b = s.blocks.find(q => q.id === id); if (!b) return '';
      const site = C.siteLayout(s, null), k = site.blocks.find(q => q.b.id === id), d = C.directions(s, site).rows.find(r => r.id === id);
      const gap = (A, B) => Math.min(...A.map(p => C.edgeDist(B, p.x, p.y)), ...B.map(p => C.edgeDist(A, p.x, p.y)));
      const f = C.fitSite(s), notes = [`Area ${sq(k.info.area)}`, k.inside ? 'room inside the main building' : 'separate block'];
      if (!k.inside && C.placements(s).mainPts) notes.push(`gap to main building ${L(C.overlap(k.plot, C.placements(s).mainPts) ? 0 : gap(k.plot, C.placements(s).mainPts))} ${U()}`);
      if (!k.inside && f) notes.push(`nearest plot side ${L(gap(k.plot, f.P.map(([x, y]) => ({ x, y }))))} ${U()}`);
      const pref = C.preferred(b.kind);
      const dims = b.shape === 'rect' ? num('w', `Width (${U()})`, L(b.w)) + num('d', `Depth (${U()})`, L(b.d))
        : b.shape === 'tri' ? num('w', `Front side (${U()})`, L(b.w)) + num('d', `Left side (${U()})`, L(b.d)) + num('w2', `Right side (${U()})`, L(b.w2))
          : b.shape === 'trap' ? num('w', `Front width (${U()})`, L(b.w)) + num('w2', `Back width (${U()})`, L(b.w2)) + num('d', `Depth (${U()})`, L(b.d))
            : b.shape === 'L' ? num('w', `Width (${U()})`, L(b.w)) + num('d', `Depth (${U()})`, L(b.d)) + num('w2', `Cut-out width (${U()})`, L(b.w2)) + num('d2', `Cut-out depth (${U()})`, L(b.d2)) : '';
      return `<h2>${esc(b.name)}</h2><p class="note">${notes.join(' · ')}. The red side is the front.</p>${d ? `<p class="note">Sits in the <b>${C.DIRNAME[d.zone].toLowerCase()}</b>, front faces <b>${C.DIRNAME[d.faces].toLowerCase()}</b>${pref.length ? `. Vastu preference: ${pref.map(p => C.DIRNAME[p].toLowerCase()).join(', ')}` : ''}.</p>` : ''}
      <div class="grid"><label><span>Name</span><input id="sel_name" data-f="name" maxlength="40" value="${esc(b.name)}"></label>${pick('kind', 'Used as', C.KINDS, b.kind)}${pick('shape', 'Shape', C.SHAPES, b.shape)}${dims}${pick('wall', 'Walls, all sides', C.WALLS, b.wall)}${pick('floor', 'Floor', C.FLOORS, b.floor)}<label><span>Roof colour</span><input id="sel_colour" data-f="colour" type="color" value="${b.colour}"></label>${num('rot', 'Turned (degrees)', +b.rot.toFixed(1))}</div>
      <div class="bar"><button data-b="ccw">⟲ 15°</button><button data-b="cw">⟳ 15°</button><button data-b="quarter">Turn 90°</button><button data-b="align">Line up with main</button><button data-b="copy">Copy</button><button data-b="del" class="danger">Delete</button></div>${roomEditor(roomCtx, b)}`;
    }
    if (type === 'area') { const a = s.areas.find(q => q.id === id); if (!a) return ''; return `<h2>${C.AREAS[a.kind][0]}</h2><p class="note">${sq(C.area(a.pts))}</p><div class="grid">${pick('kind', 'Surface', C.AREAS, a.kind)}${a.kind === 'raised' ? num('h', `Height above ground (${U()})`, L(a.h || .6)) + pick('retain', 'Edge', { yes: 'Retaining wall', no: 'Earth slope or kerb' }, a.retain === false ? 'no' : 'yes') : ''}</div>${a.kind === 'raised' ? '<p class="note">Rooms, walls and items standing here are lifted by this height. Filling and retaining wall are added to the estimate.</p>' : ''}<div class="bar"><button data-b="del" class="danger">Delete area</button></div>`; }
    if (type === 'level') { const p = s.levels[+id]; if (!p) return ''; return `<h2>Ground level point ${+id + 1}</h2><div class="grid">${num('z', `Level (${U()})`, L(p.z))}${num('x', `Across (${U()})`, L(p.x))}${num('y', `Up the plan (${U()})`, L(p.y))}</div><div class="bar"><button data-b="del" class="danger">Delete point</button></div>`; }
    if (type === 'corner') { const p = s.plotPts[+id]; if (!p || s.plotShape !== 'poly') return ''; return `<h2>Plot corner ${+id + 1}</h2><div class="grid">${num('x', `Across (${U()})`, L(p.x))}${num('y', `Up the plan (${U()})`, L(p.y))}</div><div class="bar"><button data-b="del" class="danger" ${s.plotPts.length <= 3 ? 'disabled' : ''}>Delete corner</button></div>`; }
    if (type === 'main') return `<div class="bar" aria-label="Building selected"><b>Building</b><button data-b="ccw" aria-label="Turn 15 degrees left">⟲ 15°</button><button data-b="cw" aria-label="Turn 15 degrees right">⟳ 15°</button><button data-b="quarter">90°</button><button data-b="auto" class="main" ${C.fitSite(s) ? '' : 'disabled'}>Auto place</button><button data-b="done">Done</button></div>`;
    return '';
  }
  function turnMain(rot) {
    const s = S(), from = here(s), to = C.keepIn(s, from, { x: from.x, y: from.y, rot });
    if (to.held && Math.abs(to.rot - rot) > 1e-6) return ctx.say('#planmsg', 'There is no room to turn the building inside the setbacks. Make it smaller, or untick Keep inside plot.');
    const mainPos = { x: to.x, y: to.y, rot: to.rot }; commit({ mainPos, ...carry(s, C.sanitize({ ...s, mainPos })) });
  }
  const roomCtx = { S, unit: () => U(), fac: () => fac(), fmtLen: v => `${L(v)} ${U()}`, set: patch => commit(patch), toast: t => ctx.toast(t), model: () => ctx.model(), redraw: () => render() };
  const inRoom = e => sel?.startsWith('block:') && e.target.closest('.roomed');
  $('#sel').addEventListener('change', e => { if (inRoom(e)) return void roomEvent(roomCtx, sel.slice(6), e); const f = e.target.dataset.f; if (!f) return; const value = e.target.value; setTimeout(() => edit(f, value), 0); });
  function edit(f, value) {
    const s = S(), [type, id] = (sel || '').split(':'), n = parseFloat(value), len = ['w', 'd', 'w2', 'd2', 'h', 'h2', 'x', 'y', 'z'].includes(f);
    if (len || f === 'rot') { if (!Number.isFinite(n)) return render(); }
    const v = len ? n * fac() : f === 'rot' ? n : value;
    if (type === 'block') {
      commit({ blocks: s.blocks.map(b => { if (b.id !== id) return b; const o = { ...b };
        o[f] = v;
        if (f === 'shape' && v === 'poly' && o.pts.length < 3) o.pts = C.toOrigin(C.localPts(b));
        if (f === 'shape' && v === 'tri') { o.d = Math.max(o.d, o.w * .75); o.w2 = o.d; }
        if (f === 'kind' && b.name.startsWith(C.KINDS[b.kind][0].split(' /')[0])) o.name = C.KINDS[v][0].split(' /')[0];
        return o; }) });
    } else if (type === 'area') commit({ areas: s.areas.map(a => a.id === id ? { ...a, [f]: f === 'retain' ? v === 'yes' : v } : a) });
    else if (type === 'level') commit({ levels: s.levels.map((p, i) => i === +id ? { ...p, [f]: v } : p) });
    else if (type === 'corner') { const pts = s.plotPts.map((p, i) => i === +id ? { ...p, [f]: v } : p); if (!C.isSimple(pts)) { ctx.say('#planmsg', 'That would make the plot sides cross.'); return render(); } commit(settle(s, { plotPts: pts })); }
    else if (type === 'main') turnMain(v);
  }
  $('#sel').addEventListener('click', e => {
    if (inRoom(e)) return void roomEvent(roomCtx, sel.slice(6), e);
    const a = e.target.dataset.b; if (!a) return; const s = S(), [type, id] = sel.split(':');
    if (type === 'main') { if (a === 'auto') return autoPlace(); if (a === 'done') { sel = null; return render(); } const F = C.frameFor(s); return turnMain(F.ang / C.D2R + (a === 'ccw' ? 15 : a === 'cw' ? -15 : 90)); }
    if (a === 'del') { sel = null; if (type === 'block') commit({ blocks: s.blocks.filter(b => b.id !== id) }); if (type === 'area') commit({ areas: s.areas.filter(b => b.id !== id) }); if (type === 'level') commit({ levels: s.levels.filter((_, i) => i !== +id) }); if (type === 'corner' && s.plotPts.length > 3) { const pts = s.plotPts.filter((_, i) => i !== +id); if (C.isSimple(pts)) commit({ plotPts: pts, frontEdge: +id < s.frontEdge ? s.frontEdge - 1 : Math.min(s.frontEdge, pts.length - 1) }); } return; }
    const b = s.blocks.find(q => q.id === id); if (!b) return;
    if (a === 'copy') { const c = { ...b, id: C.newId(), name: (b.name + ' copy').slice(0, 40) }, at = findSpot(s, c, C.placements(s).blocks.find(k => k.b.id === id).inside); c.x = at ? at.x : b.x + 1; c.y = at ? at.y : b.y - 1; sel = 'block:' + c.id; commit({ blocks: [...s.blocks, c] }); return; }
    const rot = a === 'align' ? C.frameFor(s).ang / C.D2R : b.rot + (a === 'ccw' ? 15 : a === 'cw' ? -15 : 90);
    commit({ blocks: s.blocks.map(q => q.id === id ? { ...q, rot } : q) });
  });

  // ---------- plot shape ----------
  const methodOf = s => method && !['rect', 'tri', 'none'].includes(method) && s.plotShape === 'poly' ? method : s.plotShape === 'poly' ? (s.plotPts.length === 4 ? 'quad' : 'draw') : method && !['rect', 'tri', 'none'].includes(method) ? method : s.plotShape;
  const METHODS = { rect: 'Rectangle', tri: 'Triangle (3 sides)', quad: '4 sides + diagonal', walk: 'Sides and angles', coords: 'Corner points', draw: 'Draw or trace', file: 'Map file (KML, GeoJSON, CSV)', none: 'No plot' };
  const field = (k, label, len = true) => { const s = S(); return `<label><span>${label}${len ? ` (${U()})` : ''}</span><input id="plot_${k}" data-k="${k}" type="number" step="any" min="0" inputmode="decimal" value="${len ? L(s[k]) : s[k]}"></label>`; };
  function plotPanel() {
    const s = S(), m = methodOf(s), P = C.plotPoly(s);
    let body = '';
    if (m === 'rect') body = '<p class="note">Square corners, using the length and breadth in step 1. Pick another shape here if the plot is not a rectangle.</p>';
    else if (m === 'tri') body = `<div class="grid">${field('triA', 'Front side')}${field('triB', 'Left side')}${field('triC', 'Right side')}</div>`;
    else if (m === 'quad') { const four = s.plotPts.length === 4 && s.plotShape === 'poly', q = four ? s.plotPts : null, d = (a, b) => q ? L(Math.hypot(q[a].x - q[b].x, q[a].y - q[b].y)) : '';
      body = `<p class="note">Measure all four sides and one diagonal, from the front-left corner to the back-right corner. Four sides alone do not fix a shape.</p><div class="grid">${[['qf', 'Front side', d(0, 1)], ['qr', 'Right side', d(1, 2)], ['qb', 'Back side', d(2, 3)], ['ql', 'Left side', d(3, 0)], ['qd', 'Diagonal', d(0, 2)]].map(([id, l, v]) => `<label><span>${l} (${U()})</span><input id="${id}" type="number" step="any" min="0" inputmode="decimal" value="${v}"></label>`).join('')}</div><div class="bar"><button class="main" data-use="quad">Use these sides</button></div>`; }
    else if (m === 'walk') body = `<p class="note">Walk round the plot starting along the front, turning left at each corner. One line per side: length, then the inside angle at the end of that side. The angle on the last line may be left as measured.</p><label class="wide"><span>Length (${U()}), angle (degrees)</span><textarea id="walktext" rows="6">${s.plotShape === 'poly' && s.plotPts.length > 2 ? C.sidesOf(s.plotPts).map(r => `${L(r.len)}, ${+r.ang.toFixed(2)}`).join('\n') : '60, 90\n40, 90\n60, 90\n40, 90'}</textarea></label><div class="bar"><button class="main" data-use="walk">Use these sides</button></div>`;
    else if (m === 'coords') body = `<p class="note">One corner per line, in order going round: across, up the plan. Take them from a survey drawing.</p><label class="wide"><span>x, y (${U()})</span><textarea id="coordtext" rows="6">${(P || []).map(([x, y]) => `${L(x)}, ${L(y)}`).join('\n')}</textarea></label><div class="bar"><button class="main" data-use="coords">Use these corners</button></div>`;
    else if (m === 'draw') body = `<p class="note">Tap <b>Draw plot</b> and then each corner on the planner. To trace a map or survey drawing, add it under Map picture, set its scale, then draw over it. Use <b>Move corners</b> to adjust.</p><div class="bar"><button class="main" data-use="startdraw">Draw plot</button><button data-use="corners">Move corners</button></div>`;
    else if (m === 'file') body = `<p class="note">Draw the plot as a polygon in Google Earth and save it as KML or KMZ, or use GeoJSON, or a CSV with lat, lon columns. North and position come with the file.</p><label class="file">Choose map file<input id="plotfile" type="file" accept=".kml,.kmz,.geojson,.json,.csv,.txt"></label>`;
    else body = '<p class="note">The ground and boundary are shown for the picture but not costed.</p>';
    const edges = P && m !== 'none' ? `<div class="tw"><table class="edges"><tr><th>Side</th><th>Length</th><th>Inside angle</th><th></th></tr>${C.sidesOf(P.map(([x, y]) => ({ x, y }))).map((r, i, all) => `<tr><td>${i + 1}</td><td>${L(r.len)} ${U()}</td><td>${all[(i + all.length - 1) % all.length].ang.toFixed(1)}° at start</td><td>${i === 0 ? '<b>Front</b>' : `<button data-front="${i}">Make front</button>`}</td></tr>`).join('')}</table></div>` : '';
    const A = P ? C.polyArea(P) : 0;
    const summary = P && m !== 'none' ? `<p><b>${(A * C.SQFT).toFixed(0)} sq ft</b> · ${A.toFixed(0)} sq m · ${(A / 40.4686).toFixed(2)} cents${A > 4047 ? ` · ${(A / 4046.86).toFixed(2)} acres` : ''} · ${P.length} corners</p>` : m !== 'none' ? '<p class="warn">The outline is not complete yet.</p>' : '';
    const facing = C.plotFacing(s);
    return `<div class="seg">${Object.entries(METHODS).map(([k, l]) => `<button data-method="${k}" class="${k === m ? 'on' : ''}">${l}</button>`).join('')}</div>${body}${summary}${edges}<div class="grid"><label><span>Front of plot faces</span><select id="plot_facing" data-k="facing">${C.DIRS.map((d, i) => `<option value="${i * 45}" ${d === C.dirOf(facing) ? 'selected' : ''}>${C.DIRNAME[d]}</option>`).join('')}</select></label>${field('line', 'Overhead line height (0 = none)')}${field('lineClear', 'Gap needed below line')}</div>`;
  }
  function sizePanel() {
    const s = S(), z = s.plotShape === 'none' ? null : C.plotSize(s), v = (id, label, n) => `<label><span>${label} (${U()})</span><input id="size_${id}" data-size="${id}" type="number" step="any" min="0" inputmode="decimal" value="${n === undefined ? '' : L(n)}"></label>`;
    const A = z ? C.polyArea(C.plotPoly(s)) : 0;
    return `<div class="grid">${v('L', 'Length, front to back', z?.L)}${v('B', 'Breadth, along the road', z?.B)}</div>${z ? `<p><b>${(A * C.SQFT).toFixed(0)} sq ft</b> · ${A.toFixed(0)} sq m · ${(A / 40.4686).toFixed(2)} cents${s.plotShape === 'rect' ? '' : ' (changing these stretches the shape)'}</p>` : '<p class="note">Enter both to add a plot.</p>'}`;
  }
  function buildPanel() {
    const s = S();
    if (s.mainOn === false) return '<p class="note">The main steel building is switched off.</p><div class="bar"><button class="main" data-site="on">Add the main building</button></div>';
    const f = C.buildable(s, step());
    return `<div class="grid">${field('L', 'Building length')}${field('W', 'Building breadth')}${field('setFront', 'Front setback')}${field('setOther', 'Other setbacks')}<label><span>Turned (degrees)</span><input id="main_rot" data-site="rot" type="number" step="any" inputmode="decimal" value="${+(((here(s).rot % 360) + 360) % 360).toFixed(1)}"></label></div>
      <div class="bar"><button class="main" data-site="fill" ${f ? '' : 'disabled'}>Fit to plot</button><button data-site="move">Move building</button><button data-site="auto" ${C.plotPoly(s) ? '' : 'disabled'}>Auto place</button></div>
      <label class="tick"><input type="checkbox" data-site="keep" ${s.keepInside ? 'checked' : ''}> Keep inside plot while moving</label>
      <p class="note">${f ? `Largest building inside the setbacks: ${L(f.L)} × ${L(f.W)} ${U()}.` : 'Nothing usable fits inside these setbacks.'} Rooms, doors and steel are edited on the Plan, 3D and Steel screens.</p>`;
  }
  $('#sizebox').addEventListener('change', e => { if (!e.target.dataset.size) return; setTimeout(() => {
    const a = parseFloat($('#size_L').value) * fac(), b = parseFloat($('#size_B').value) * fac(); if (!(a > 0 && b > 0)) return;
    if (a < 3 || b < 3 || a > 500 || b > 500) { ctx.say('#sizemsg', `Use sizes between ${L(3)} and ${L(500)} ${U()}.`); return render(); }
    const patch = C.resizePlot(S(), b, a); if (patch) { method = null; setPlot(patch); } }, 0); });
  $('#buildbox').addEventListener('change', e => {
    if (e.target.dataset.site === 'keep') { const s = S(), keepInside = e.target.checked, patch = { keepInside };
      if (keepInside && s.mainOn !== false && C.standing(s, here(s)) < 2) { const mainPos = autoPos(s); if (C.standing(s, mainPos) === 2) Object.assign(patch, { mainPos }, carry(s, C.sanitize({ ...s, mainPos }))); }
      return commit(patch); }
    if (e.target.dataset.site === 'rot') { const deg = parseFloat(e.target.value); return void setTimeout(() => Number.isFinite(deg) ? turnMain(deg) : render(), 0); }
    const k = e.target.dataset.k, value = e.target.value; if (!k) return;
    setTimeout(() => { const n = parseFloat(value); if (!Number.isFinite(n)) return render(); const s = S(), patch = { [k]: n * fac() };
      if ((k === 'setFront' || k === 'setOther') && filling(s)) { const next = C.sanitize({ ...s, ...patch }), f = C.buildable(next, step()); if (f) { const full = { ...patch, W: f.W, L: f.L, mainPos: f.mainPos }; return commit({ ...full, ...carry(s, C.sanitize({ ...s, ...full })) }); } }
      commit(settle(s, patch)); }, 0);
  });
  $('#buildbox').addEventListener('click', e => { const a = e.target.closest('button[data-site]')?.dataset.site; if (!a) return;
    if (a === 'fill') fill(); if (a === 'auto') { sel = 'main'; autoPlace(); render(); } if (a === 'on') commit({ mainOn: true });
    if (a === 'move') { mode = 'move'; draft = []; sel = 'main'; render(); host.scrollIntoView({ block: 'nearest' }); } });
  $('#plotchecks').addEventListener('click', e => { if (e.target.dataset.site === 'fill') fill(); if (e.target.dataset.site === 'auto') autoPlace(); });
  function usePlot(kind) {
    if (kind === 'startdraw') { setMode('plot'); host.scrollIntoView({ block: 'center' }); return; }
    if (kind === 'corners') { setMode('corners'); host.scrollIntoView({ block: 'center' }); return; }
    if (kind === 'quad') { const v = ['qf', 'qr', 'qb', 'ql', 'qd'].map(i => parseFloat($('#' + i).value) * fac()), P = C.fromQuad(...v); if (!P) return ctx.say('#plotmsg', 'Those five lengths do not make a plot. Check the diagonal: it runs from the front-left to the back-right corner.'); setPlot({ plotShape: 'poly', plotPts: P, frontEdge: 0 }); ctx.say('#plotmsg', 'Plot updated.'); }
    if (kind === 'walk') { const rows = $('#walktext').value.split('\n').map(l => l.split(/[,; \t]+/).filter(Boolean).map(Number)).filter(r => r.length).map(r => ({ len: r[0] * fac(), ang: r[1] })), w = C.fromSides(rows), pts = w && C.cleanRing(w.pts);
      if (!w || pts.length < 3 || !C.isSimple(pts)) return ctx.say('#plotmsg', 'Check the list: at least three lines, each with a length and an angle, and sides that do not cross.');
      const total = rows.reduce((a, r) => a + r.len, 0); if (w.gap > total * .05) return ctx.say('#plotmsg', `These sides miss closing by ${L(w.gap)} ${U()}. Check a length or angle.`);
      setPlot({ plotShape: 'poly', plotPts: pts, frontEdge: 0 }); ctx.say('#plotmsg', w.gap > .05 ? `Plot updated. The measurements missed closing by ${L(w.gap)} ${U()}; this was spread along the sides.` : 'Plot updated. The sides close exactly.'); }
    if (kind === 'coords') { try { const r = parseCSV($('#coordtext').value.split('\n').map(l => l.split(/[,; \t]+/).filter(Boolean).slice(0, 2).join(',')).join('\n'), fac()); if (!r.pts || !C.isSimple(r.pts)) throw new Error('Enter at least three corners in order, with sides that do not cross.'); setPlot({ plotShape: 'poly', plotPts: r.pts, frontEdge: 0 }); ctx.say('#plotmsg', 'Plot updated.'); } catch (e) { ctx.say('#plotmsg', e.message); } }
  }
  $('#plotbox').addEventListener('click', e => { const { method: m, use, front } = e.target.dataset;
    if (m) { method = m; if (['rect', 'tri', 'none'].includes(m)) setPlot({ plotShape: m }); else render(); }
    if (use) usePlot(use);
    if (front !== undefined) { const s = S(); if (s.plotShape === 'poly') setPlot({ frontEdge: (s.frontEdge + +front) % s.plotPts.length }); else { const P = C.plotPoly(s); setPlot({ plotShape: 'poly', plotPts: P.map(([x, y]) => ({ x, y })), frontEdge: +front }); } } });
  $('#plotbox').addEventListener('change', e => {
    const k = e.target.dataset.k, value = e.target.value;
    if (e.target.id === 'plotfile') return importFile(e.target, '#plotmsg');
    if (!k) return;
    setTimeout(() => { if (k === 'facing') return face(+value); const n = parseFloat(value); if (!Number.isFinite(n)) return render(); const v = n * fac(); if (/^(plot|tri)/.test(k)) setPlot({ [k]: v }); else commit({ [k]: v }); }, 0);
  });
  const face = deg => { const s = S(); commit({ north: ((s.north + deg - C.plotFacing(s)) % 360 + 360) % 360, northSet: true }, { reframe: false }); };
  async function importFile(input, msg) {
    const file = input.files[0]; if (!file) return;
    try {
      const r = await readSiteFile(file, fac()); const s = S();
      if (r.pts) { if (!C.isSimple(r.pts)) throw new Error('The outline in the file crosses itself.'); method = 'draw';
        setPlot({ plotShape: 'poly', plotPts: r.pts, frontEdge: 0, levels: r.levels.length ? r.levels : [], ...(r.geo ? { north: 0, northSet: true, lat: r.lat, lon: r.lon } : {}) }); ctx.say(msg, `Plot read: ${r.pts.length} corners${r.levels.length ? `, ${r.levels.length} level points` : ''}. Choose which side is the front.`); }
      else { let levels = r.levels;
        if (r.geo) { const P = C.plotPoly(s); if (!P || (!s.lat && !s.lon)) throw new Error('Level points with latitude and longitude need a plot that came from a map file, or a latitude and longitude entered below.');
          const c = C.centroid(P.map(([x, y]) => ({ x, y }))), a = s.north * C.D2R, cos = Math.cos(r.lat * C.D2R);
          levels = r.levels.map(p => { const east = (r.lon - s.lon) * 111320 * cos + p.x - r.mid.x, north = (r.lat - s.lat) * 110574 + p.y - r.mid.y; return { x: c.x + east * Math.cos(a) - north * Math.sin(a), y: c.y + east * Math.sin(a) + north * Math.cos(a), z: p.z }; }); }
        if (!levels.length) throw new Error('No plot or level points were found.'); commit({ levels }); ctx.say(msg, `${levels.length} level points read.`); }
    } catch (err) { ctx.say(msg, err instanceof SyntaxError ? 'The file is not valid GeoJSON.' : err.message || 'The file could not be read.'); }
    input.value = '';
  }

  // ---------- map picture ----------
  $('#pictbox').addEventListener('change', e => {
    if (e.target.id === 'pictalpha') { if (bg) { bg.alpha = +e.target.value; saveBg(); planner.draw(); } return; }
    if (e.target.id !== 'pictfile') return; const file = e.target.files[0]; if (!file) return;
    const img = new Image(), reader = new FileReader();
    img.onload = () => { const k = Math.min(1, 1400 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); 
      const P = C.plotPoly(S()), q = P ? C.bbox(P.map(([x, y]) => ({ x, y }))) : { x0: 0, x1: 60, y0: 0, y1: 60 }, mpp = Math.max(q.x1 - q.x0, 30) * 1.3 / c.width;
      bg = { url: c.toDataURL('image/jpeg', .82), w: c.width, h: c.height, mpp, x: (q.x0 + q.x1) / 2 - c.width * mpp / 2, y: (q.y0 + q.y1) / 2 - c.height * mpp / 2, alpha: .75 }; saveBg();
      // a picture is assumed to have north at the top
      commit({ north: 0, northSet: true }); mode = 'scale'; draft = []; planner.reset(); render(); host.scrollIntoView({ block: 'center' }); ctx.say('#planmsg', 'Picture added, taken as north up. Tap two points whose real distance you know.'); };
    img.onerror = () => { ctx.say('#pictmsg', 'That picture could not be read. Try a PNG or JPG screenshot.'); };
    reader.onload = () => { img.src = reader.result; }; reader.onerror = () => img.onerror(); reader.readAsDataURL(file); e.target.value = '';
  });
  $('#pictbox').addEventListener('click', e => { if (e.target.id === 'pictremove') { bg = null; saveBg(); if (mode === 'scale') mode = 'move'; render(); } if (e.target.id === 'pictscale') { setMode('scale'); host.scrollIntoView({ block: 'center' }); } });

  // ---------- ground levels ----------
  function levelPanel() {
    const s = S(), site = s.levels.length ? C.siteLayout(s, null) : null, t = site?.terrain;
    let info = '<p class="note">No levels yet: the ground is treated as flat.</p>';
    if (t) { const fall = C.dirOf(s.north + Math.atan2(-t.surf.gx, -t.surf.gy) / C.D2R);
      info = `<p><b>${s.levels.length}</b> point(s) · height difference <b>${L(t.surf.max - t.surf.min)} ${U()}</b>${t.surf.slope > .05 ? ` · average fall <b>${t.surf.slope.toFixed(1)}%</b> toward the ${C.DIRNAME[fall].toLowerCase()}` : ''}.</p><p class="note">Levelled pads under the buildings: about ${t.cut.toFixed(0)} cu m to cut and ${t.fill.toFixed(0)} cu m to fill.${t.surf.enough ? '' : ' Add at least three points, not in one line, for a proper surface.'}</p>`; }
    return `${info}<label class="wide"><span>One point per line: across, up the plan, level (${U()})</span><textarea id="leveltext" rows="5" placeholder="0, 0, 100">${s.levels.map(p => `${L(p.x)}, ${L(p.y)}, ${L(p.z)}`).join('\n')}</textarea></label>
    <div class="bar"><button class="main" data-l="apply">Use these levels</button><button data-l="tap">Add by tapping</button><label class="file">Import file<input id="levelfile" type="file" accept=".csv,.txt,.kml,.kmz,.geojson,.json"></label>${s.levels.length ? '<button data-l="clear" class="danger">Clear</button>' : ''}</div>
    <h3>Pull from open map data</h3><div class="grid"><label><span>Latitude of plot middle</span><input id="plot_lat" data-k="lat" type="number" step="any" inputmode="decimal" value="${s.lat || ''}" placeholder="e.g. 8.9561"></label><label><span>Longitude</span><input id="plot_lon" data-k="lon" type="number" step="any" inputmode="decimal" value="${s.lon || ''}" placeholder="e.g. 77.4204"></label></div>
    ${ctx.hosted ? '<p class="warn">The Claude link is not allowed to contact map servers. Use the Android app with internet to fetch levels.</p>' : ''}
    <div class="bar"><button data-l="fetch" ${ctx.hosted ? 'disabled' : ''}>Fetch levels</button></div>
    <p class="note">Source: Terrain Tiles (Mapzen, hosted on AWS Open Data), built from SRTM and other public data. It is coarse, can be wrong by several metres in height and cannot show small steps, pits or filled ground. Use it only for first ideas; get a level survey before design.</p>`;
  }
  $('#levelbox').addEventListener('click', async e => { const a = e.target.dataset.l; if (!a) return; const s = S();
    if (a === 'clear') { sel = null; commit({ levels: [] }); }
    if (a === 'tap') { setMode('level'); host.scrollIntoView({ block: 'center' }); }
    if (a === 'apply') { const text = $('#leveltext').value.trim(); if (!text) return commit({ levels: [] }); try { const r = parseCSV(text, fac()); if (!r.levels.length) throw new Error('Each line needs three numbers: across, up, level.'); commit({ levels: r.levels }); ctx.say('#levelmsg', `${r.levels.length} points used.`); } catch (err) { ctx.say('#levelmsg', err.message); } }
    if (a === 'fetch') { const P = C.plotPoly(s); if (!P) return ctx.say('#levelmsg', 'Enter the plot first.'); e.target.disabled = true; $('#levelmsg').textContent = 'Fetching…';
      try { const levels = await fetchLevels(s, P.map(([x, y]) => ({ x, y }))); commit({ levels }); ctx.say('#levelmsg', `${levels.length} approximate levels fetched. Check them against the site.`); }
      catch (err) { ctx.say('#levelmsg', err instanceof TypeError ? 'Could not reach the elevation server. Check the internet connection.' : err.message); }
      e.target.disabled = false; }
  });
  $('#levelbox').addEventListener('change', e => { if (e.target.id === 'levelfile') return importFile(e.target, '#levelmsg'); const k = e.target.dataset.k; if (!k) return; const v = parseFloat(e.target.value) || 0; setTimeout(() => commit({ [k]: v }), 0); });

  // ---------- drawing the Plot tab ----------
  function put(el, html) { if (el._h === html) return; el._h = html; const a = document.activeElement, id = a && el.contains(a) ? a.id : null; el.innerHTML = html; if (id) document.getElementById(id)?.focus({ preventScroll: true }); }
  function render() {
    const s = S();
    if (sel) { const [t, id] = sel.split(':'); if ((t === 'block' && !s.blocks.some(b => b.id === id)) || (t === 'area' && !s.areas.some(a => a.id === id)) || (t === 'level' && !s.levels[+id]) || (t === 'main' && s.mainOn === false)) sel = null; }
    document.querySelectorAll('#planmodes [data-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
    $('#planundo').disabled = !history.length;
    const hints = { move: 'Tap the building or a room, then drag it or use the arrows. Drag empty space to move the view, pinch to zoom.', plot: 'Tap each plot corner in order, starting with the two ends of the front side.', area: 'Choose a surface, then tap its corners.', corners: 'Drag a numbered corner. Drag a small dot to add a corner.', level: 'Tap a spot, then type its level.', scale: 'Tap two points on the picture whose real distance you know.' };
    $('#planhint').textContent = hints[mode];
    put($('#drawbar'), mode === 'plot' || mode === 'area' ? `${mode === 'area' ? `<select id="areakind" aria-label="Surface">${opt(C.AREAS, areaKind)}</select>` : ''}<button class="main" data-a="finish" ${draft.length < 3 ? 'disabled' : ''}>Finish (${draft.length})</button><button data-a="back" ${draft.length ? '' : 'disabled'}>Remove last</button><button data-a="cancel">Cancel</button>`
      : mode === 'scale' ? `<label class="note">Real distance (${U()}) <input id="scaled" type="number" step="any" min="0" inputmode="decimal" style="width:110px"></label><button class="main" data-a="scale" ${draft.length < 2 ? 'disabled' : ''}>Set scale</button><button data-a="cancel">Cancel</button>`
        : mode !== 'move' ? '<button class="main" data-a="cancel">Done</button>' : '');
    put($('#sel'), selPanel());
    const pl = C.placements(s);
    put($('#addbar'), `<div class="bar"><select id="newkind" aria-label="Room type">${opt(C.KINDS, newKind)}</select><button class="main" data-add="out">Add block on site</button><button data-add="in" ${s.mainOn === false ? 'disabled' : ''}>Add room inside main</button></div>${pl.blocks.some(k => !(k.b.level > 0)) ? `<div class="chips">${pl.blocks.filter(k => !(k.b.level > 0)).map(k => `<button data-pick="block:${k.b.id}" class="${sel === 'block:' + k.b.id ? 'on' : ''}${k.clash.length || k.outside || k.setback ? ' warn' : ''}">${esc(k.b.name)} <small>${sq(k.info.area)}${k.inside ? ' · inside' : ''}</small></button>`).join('')}</div>` : '<p class="note">Each room or block can have its own shape, size, heights, roof, walls and floor.</p>'}`);
    put($('#sizebody'), sizePanel());
    put($('#plotbody'), plotPanel());
    put($('#buildbody'), buildPanel());
    put($('#levelbody'), levelPanel());
    put($('#pictbody'), `<p class="note">Use a screenshot from a map app or a photo of the survey drawing, taken straight on, with north at the top. It stays on this device only.</p><div class="bar"><label class="file">${bg ? 'Change picture' : 'Add picture'}<input id="pictfile" type="file" accept="image/*"></label>${bg ? `<button id="pictscale">Set scale</button><button id="pictremove" class="danger">Remove</button><label class="note">Strength <input id="pictalpha" type="range" min="0.15" max="1" step="0.05" value="${bg.alpha ?? .75}"></label>` : ''}</div>`);
    const checks = [...C.siteLayout(s, null).checks.filter(c => c.bad)]; const f = C.fitSite(s);
    if (f && s.mainOn !== false) {
      if (f.manual && !(f.inside && f.clear)) checks.unshift({ m: 'The building is outside the plot or inside the setback.', fix: 'auto' });
      if (f.manual ? C.standing(s, autoPos(s)) < 2 : !f.fit) checks.unshift({ m: 'The building is too large for this plot at its present size.', fix: 'fill' });
    }
    put($('#plotchecks'), checks.map(c => `<li class="bad">${esc(c.m)}${c.fix ? ` <button class="mini" data-site="${c.fix}">${c.fix === 'fill' ? 'Fit to plot' : 'Auto place'}</button>` : ''}</li>`).join(''));
    ctx.pad(padName());
    planner.draw();
  }

  // ---------- Directions ----------
  const sun = { on: false, month: 4, hour: 15 };
  function directionsPane() {
    const s = S(), site = C.siteLayout(s, null), d = C.directions(s, site), F = site.frame, facing = C.plotFacing(s);
    // compass picture with north at the top
    const rad = s.north * C.D2R, turn = p => ({ x: p.x * Math.cos(rad) + p.y * Math.sin(rad), y: -p.x * Math.sin(rad) + p.y * Math.cos(rad) });
    const ground = d.ground.map(turn), main = s.mainOn !== false ? [[-s.W / 2, -s.L / 2], [s.W / 2, -s.L / 2], [s.W / 2, s.L / 2], [-s.W / 2, s.L / 2]].map(([x, z]) => turn(F.plot(x, z))) : null, blocks = site.blocks.filter(k => !k.inside).map(k => k.plot.map(turn));
    const q = C.bbox(ground), cx = (q.x0 + q.x1) / 2, cy = (q.y0 + q.y1) / 2, k = 150 / Math.max(...ground.map(p => Math.hypot(p.x - cx, p.y - cy)));
    const pts = P => P.map(p => `${(200 + (p.x - cx) * k).toFixed(1)},${(200 - (p.y - cy) * k).toFixed(1)}`).join(' ');
    let svg = `<circle cx="200" cy="200" r="168" style="fill:var(--s1);stroke:var(--line)" stroke-width="2"/>${C.DIRS.map((n, i) => { const a = i * 45 * C.D2R; return `<line x1="${200 + Math.sin(a) * 160}" y1="${200 - Math.cos(a) * 160}" x2="${200 + Math.sin(a) * 168}" y2="${200 - Math.cos(a) * 168}" style="stroke:var(--mut)" stroke-width="3"/><text x="${200 + Math.sin(a) * 186}" y="${204 - Math.cos(a) * 186}" text-anchor="middle" font-size="${n.length > 1 ? 13 : 17}" font-weight="700" style="fill:${n === 'N' ? 'var(--red)' : 'var(--ink)'}">${n}</text>`; }).join('')}<polygon points="${pts(ground)}" style="fill:var(--s2);stroke:var(--ink)" stroke-width="1.5"/>${blocks.map(b => `<polygon points="${pts(b)}" style="fill:var(--s3);stroke:var(--mut)"/>`).join('')}`;
    if (main) { const a = main[3], b = main[2], o = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, c = turn(F.plot(0, 0)), l = Math.hypot(o.x - c.x, o.y - c.y) || 1, tip = { x: o.x + (o.x - c.x) / l * 26 / k, y: o.y + (o.y - c.y) / l * 26 / k };
      svg += `<polygon points="${pts(main)}" style="fill:var(--s3);stroke:var(--ink)" stroke-width="2"/><polyline points="${pts([o, tip])}" style="stroke:var(--red)" stroke-width="4" fill="none"/><circle cx="${200 + (tip.x - cx) * k}" cy="${200 - (tip.y - cy) * k}" r="6" style="fill:var(--red)"/>`; }
    $('#dircompass').innerHTML = `<svg viewBox="0 0 400 400" role="img" aria-label="Compass with the plot and buildings" font-family="Space Mono,monospace">${svg}</svg>`;
    put($('#dircontrols'), `<div class="grid"><label><span>Front of plot faces</span><select id="dir_facing">${C.DIRS.map((n, i) => `<option value="${i * 45}" ${n === C.dirOf(facing) ? 'selected' : ''}>${C.DIRNAME[n]}</option>`).join('')}</select></label><label><span>Exact bearing, degrees from north</span><input id="dir_exact" type="number" step="any" inputmode="decimal" value="${+facing.toFixed(1)}"></label></div>${s.northSet ? '' : '<p class="warn">The direction has not been confirmed. Check it with a phone compass standing on the front side, facing out.</p><div class="bar"><button class="main" id="dirok">This direction is correct</button></div>'}<p>${d.front ? `Main door faces <b>${C.DIRNAME[d.front].toLowerCase()}</b> (red arrow). ` : ''}Front of the plot faces <b>${C.DIRNAME[d.plotFront].toLowerCase()}</b>.</p>`);
    $('#dirwalls').innerHTML = d.walls.length ? `<tr><th>Side</th><th>Faces</th><th>Wall</th><th>Sun and light</th></tr>` + d.walls.map(w => `<tr><td>${w.name}</td><td>${C.DIRNAME[w.dir]} (${w.bearing.toFixed(0)}°)</td><td>${esc(C.WALLS[w.wall])}</td><td>${w.note}</td></tr>`).join('') : '';
    $('#dirrooms').innerHTML = `<tr><th>Room or block</th><th>Where</th><th>Part</th><th>Front faces</th></tr>` + d.rows.map(r => `<tr><td>${esc(r.name)}</td><td>${r.where}</td><td>${C.DIRNAME[r.zone]}</td><td>${r.faces ? C.DIRNAME[r.faces] : '–'}</td></tr>`).join('');
    sunText();
  }
  function sunText() { const s = S(), p = C.sunAt(s.lat || 13, sun.month, sun.hour), h = Math.floor(sun.hour), m = Math.round((sun.hour - h) * 60);
    $('#sunhour_t').textContent = `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
    $('#sunout').textContent = p.el > 0 ? `Sun in the ${C.DIRNAME[C.dirOf(p.az)].toLowerCase()}, ${p.el.toFixed(0)}° above the horizon.` : 'The sun is below the horizon.';
    $('#sunnote').textContent = `Solar time, mid-month, latitude ${(s.lat || 13).toFixed(2)}°${s.lat ? '' : ' (assumed; enter yours under Plot)'}.`; }
  $('#sunmonth').innerHTML = MONTHS.map((m, i) => `<option value="${i + 1}" ${i + 1 === sun.month ? 'selected' : ''}>${m}</option>`).join('');
  const pushSun = () => ctx.setSun({ sun: sun.on, month: sun.month, hour: sun.hour });
  $('#sunmonth').onchange = e => { sun.month = +e.target.value; sun.on = true; pushSun(); sunText(); };
  $('#sunhour').oninput = e => { sun.hour = +e.target.value; sun.on = true; pushSun(); sunText(); };
  $('#sunsee').onclick = () => { sun.on = true; pushSun(); ctx.see3d(sun); };
  $('#dircontrols').addEventListener('change', e => { const v = parseFloat(e.target.value); if (Number.isFinite(v)) setTimeout(() => face(v), 0); });
  $('#dircontrols').addEventListener('click', e => { if (e.target.id === 'dirok') commit({ northSet: true }); });

  // ---------- Vastu ----------
  const ZONES = ['NW', 'N', 'NE', 'W', 'C', 'E', 'SW', 'S', 'SE'];
  const SHORT = { door: 'Door', kitchen: 'Kitchen', dining: 'Dining', toilet: 'Toilet', bedroom: 'Bedroom', living: 'Living', pooja: 'Pooja', store: 'Store', finished: 'Dispatch', machine: 'Machines', office: 'Office', cash: 'Cash', stair: 'Stair', electrical: 'Power', parking: 'Parking', tank: 'Top tank', sump: 'Sump', septic: 'Septic' };
  function vastuPane() {
    const s = S(), e = C.estimate(s, ctx.rates()), v = C.vastu(s, e.site, C.plotPoly(s));
    $('#vhead').innerHTML = `<div class="dial" style="--v:${v.score}"><b>${v.score}%</b></div><div><h2>Vastu guidance score</h2><p>${v.good} preferred · ${v.neutral} neutral · ${v.avoid} to avoid, from ${v.rows.length} items checked.</p>${s.northSet ? '' : '<p class="note"><b>Confirm the compass direction under Directions first.</b> Every result depends on it.</p>'}</div>`;
    $('#vauto').checked = s.vastuPlace;
    $('#vgrid').innerHTML = ZONES.map(z => { const pref = Object.entries(C.RULES).filter(([k, r]) => r.good.includes(z)).map(([k]) => SHORT[k]).filter(Boolean), here = v.rows.filter(r => r.zone === z && !['Main door faces', 'Ground falls toward'].includes(r.what));
      return `<div><b>${C.DIRNAME[z]}</b><small>${pref.length ? 'Suits: ' + pref.join(', ') : 'Keep open and light'}</small>${here.map(r => `<span class="${r.status}">${esc(r.what)}</span>`).join('')}</div>`; }).join('');
    const mark = { good: '✓ Preferred', neutral: '• Neutral', avoid: '✗ Avoid' };
    $('#vtable').innerHTML = `<tr><th>Item</th><th>Now in</th><th>Result</th><th>Guidance</th></tr>` + [...v.rows].sort((a, b) => ['avoid', 'neutral', 'good'].indexOf(a.status) - ['avoid', 'neutral', 'good'].indexOf(b.status)).map(r => `<tr class="v-${r.status}"><td>${esc(r.what)}<br><small>${r.where}</small></td><td>${r.zone ? C.DIRNAME[r.zone] : r.shown}</td><td>${mark[r.status]}</td><td>${r.advice}</td></tr>`).join('');
  }
  $('#vauto').onchange = e => commit({ vastuPlace: e.target.checked });
  $('#vsources').innerHTML = C.SOURCES.map(([t, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${t}</a></li>`).join('');

  return { render, nudge, selected: () => sel, deselect() { if (!sel && mode === 'move') return false; sel = null; mode = 'move'; draft = []; render(); return true; }, directionsPane, vastuPane, sun, setMode, forget() { history = []; sel = null; mode = 'move'; draft = []; method = null; planner.reset(); }, planner };
}
