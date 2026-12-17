// The details of whatever is selected, shared by the floor plan and the 3D screen: show it, change it, move it.
import * as C from './core.js';
import * as ops from './ops.js';
import { $, esc, icon, toast, field, options, chips } from './ui.js';
import { columnPanel, columnEvent } from './steelui.js';
import { frameOps, isRoomKey } from './rframe.js';
import { roomEditor, roomEvent, showSide } from './roomui.js';
import { repeatItem, mirrorItem } from './arrange.js';

const short = k => C.KINDS[k][0].split(' /')[0];

// host: { sel(), select(v), level(), panel(), goLevel(i) }
export function makeInspector(app, host) {
  const M = () => app.estimate().M;
  const rep = { cols: 4, rows: 1, px: 0, py: 0 };
  let arrangeOpen = false;
  const act = fn => { try { return fn(); } catch (e) { toast(e.message || 'That could not be done.'); return false; } };

  const lenField = (k, label, v) => field([k, label, 'len'], v, app.unit(), app.fac()).replace('data-k=', 'data-f=');
  const pick = (k, label, o, v) => `<label><span>${label}</span><select data-f="${k}" id="p_${k}">${options(o, v)}</select></label>`;
  const text = (k, label, v) => `<label class="wide"><span>${label}</span><input data-f="${k}" id="p_${k}" type="text" maxlength="40" value="${esc(v)}"></label>`;
  const flag = (k, label, v) => `<label class="switch"><span>${label}</span><input data-f="${k}" id="p_${k}" type="checkbox" ${v ? 'checked' : ''}><i></i></label>`;
  const head = (title, sub) => `<div class="row spread nowrap"><div class="grow"><div class="dm" style="font-size:19px">${esc(title)}</div><div class="label">${sub}</div></div><button class="round" data-a="deselect" aria-label="Close">${icon('close', 18)}</button></div>`;
  const tools = (extra = '') => `<div class="row">${extra}<button class="pill sm" data-a="dup">${icon('copy', 16)}Copy</button><button class="pill sm" data-a="del" style="color:var(--red)">${icon('trash', 16)}Delete</button></div>`;
  const turn = `<button class="pill sm" data-a="r15">${icon('rotate', 16)}15°</button><button class="pill sm" data-a="r90">90°</button>`;
  const otherFloors = L => M().levels.map((l, i) => [i, l.name]).filter(([i]) => i !== L);
  const repField = (k, label, v, step = 'any') => `<label><span>${label}</span><input id="p_rep${k}" data-rep="${k}" data-free="1" type="number" step="${step}" inputmode="decimal" value="${v}"></label>`;
  function arrange(i) {
    const U = app.unit(), len = v => +(v / app.fac()).toFixed(2), btn = (a, label, cls = '') => `<button type="button" class="pill sm ${cls}" data-a="${a}">${label}</button>`;
    const line = i.pts ? '' : `<span class="label">Place copies in a line or a grid</span><div class="grid2">${repField('cols', 'How many across', rep.cols, 1)}${repField('rows', 'How many rows', rep.rows, 1)}${repField('px', `Spacing across (${U})`, len(rep.px || i.w + .3))}${repField('py', `Spacing between rows (${U})`, len(rep.py || i.d + .3))}</div>
      <div class="row">${btn('repeat', 'Place the copies', 'solid')}</div><p class="note">Spacing is centre to centre, along this item's own width and depth. A minus count goes the other way.</p>`;
    return `<details class="fold arrange" ${arrangeOpen ? 'open' : ''}><summary data-arr="1">${i.pts ? 'Mirror' : 'Line, grid and mirror'}</summary><div class="in">${line}<span class="label">Mirrored copy on the other side of the room</span><div class="row">${btn('mlr', 'Left ↔ right')}${btn('mfb', 'Front ↔ back')}</div></div></details>`;
  }
  const opening = (sel, m) => m.openings.find(q => q.id === sel.id && q.level === (sel.level ?? host.level()));
  const roomId = sel => sel?.t === 'room' ? sel.id : sel?.t === 'side' && sel.host !== 'main' && app.S.blocks.some(b => b.id === sel.host) ? sel.host : null;
  const roomCtx = { S: () => app.S, unit: () => app.unit(), fac: () => app.fac(), fmtLen: v => app.fmtLen(v), set: p => act(() => { app.set(p); return true; }), toast: t => toast(t), model: M, redraw: () => app.refresh(),
    pick: edge => { const sel = host.sel(); if (sel?.t === 'side') host.select({ ...sel, edge }); } };

  // risers and treads of the chosen stair, from its own size
  function stairNote(m, i) {
    const q = m.stairs.find(q => q.id === i.id); if (!q) return '';
    const n = C.stairSteps(i.kind || 'dog', q.rise, i.w, i.d), mm = v => `${Math.round(v * 1000)} mm`;
    let shop = '';
    if (n && (i.kind || 'dog') !== 'spiral') { // sizes for the welder, from geometry only
      const dog = (i.kind || 'dog') === 'dog', steps = dog ? n.n / 2 : n.n, run = n.tread * steps, rise = n.riser * steps;
      shop = `<p class="note"><b>For fabrication:</b> ${dog ? '2 flights, each ' : ''}${steps} steps, going ${esc(app.fmtLen(run))}, slope ${Math.round(Math.atan2(rise, run) * 180 / Math.PI)}°, stringer length ${esc(app.fmtLen(Math.hypot(run, rise)))}${dog ? ' (2 stringers a flight), landing 1' : ' (2 stringers)'}. 2 risers + 1 tread = ${mm(2 * n.riser + n.tread)}. Stringer and tread sections are not designed here: the structural engineer fixes them.</p>`;
    }
    return shop + `<p class="note">${n ? `${n.n} risers of ${mm(n.riser)}, tread about ${mm(n.tread)}, climbing ${esc(app.fmtLen(q.rise))}. Not checked: confirm width, risers and treads against the National Building Code for this building's use.` : `Escalator for a ${esc(app.fmtLen(q.rise))} rise. The supplier fixes the pit, supports and slope. Not checked.`}</p>`;
  }
  function html() {
    const sel = host.sel(); if (!sel) return null;
    const s = app.S, m = M(), L = host.level();
    if (sel.t === 'room') {
      const b = s.blocks.find(q => q.id === sel.id); if (!b) return null;
      const r = m.rooms.find(q => q.id === b.id), inside = r?.inside, autoStair = m.stairs.some(q => q.auto && q.id === b.id);
      const dims = b.shape === 'rect' ? lenField('w', 'Width', b.w) + lenField('d', 'Depth', b.d) : b.shape === 'tri' ? lenField('w', 'Front side', b.w) + lenField('d', 'Left side', b.d) + lenField('w2', 'Right side', b.w2) : b.shape === 'trap' ? lenField('w', 'Front width', b.w) + lenField('w2', 'Back width', b.w2) + lenField('d', 'Depth', b.d) : b.shape === 'L' ? lenField('w', 'Width', b.w) + lenField('d', 'Depth', b.d) + lenField('w2', 'Cut width', b.w2) + lenField('d2', 'Cut depth', b.d2) : b.shape === 'round' ? lenField('w', 'Across', b.w) + lenField('d', 'Front to back', b.d) : b.shape === 'bow' ? lenField('w', 'Width', b.w) + lenField('d', 'Depth', b.d) + lenField('d2', 'Curve depth', b.d2) : '';
      const others = otherFloors(b.level || 0);
      return head(b.name, `${esc(app.area(r?.area || 0))} · ${inside ? 'inside the main building' : 'outside the main building'}`) +
        tools(turn) + `<div class="grid2">${text('name', 'Name', b.name)}${pick('kind', 'Used as', C.KINDS, b.kind)}${pick('shape', 'Shape', C.SHAPES, b.shape)}${dims}${pick('wall', 'Walls, all sides', C.WALLS, b.wall)}${pick('floor', 'Floor finish', C.FLOORS, b.floor)}${flag('bare', 'No automatic furniture', b.bare)}</div>
        ${roomEditor(roomCtx, b)}
        ${autoStair ? '<button class="pill sm" data-a="adoptstair">Edit the staircase in this room</button>' : ''}
        ${others.length ? `<div class="row nowrap"><select id="copyto" aria-label="Copy to floor">${options(others, '')}</select><button class="pill sm" data-a="copyroom">Copy to floor</button></div>` : ''}`;
    }
    if (sel.t === 'zone') {
      const r = m.rooms.find(q => q.id === sel.id); if (!r) return null;
      return head(r.name, `${esc(app.area(r.area))} · planned zone`) + `<p class="note">These zones come from the space list. Turn them into rooms to move, resize and rename them.</p><button class="pill solid" data-a="zones">Make the zones into rooms</button>`;
    }
    if (sel.t === 'item') {
      const i = s.items.find(q => q.id === sel.id); if (!i) return null; const info = C.typeInfo(i.type);
      const len = i.pts ? i.pts.slice(1).reduce((a, p, j) => a + Math.hypot(p.x - i.pts[j].x, p.y - i.pts[j].y), 0) : 0;
      const pipe = i.type === 'pipe' ? C.PIPES[i.use] : null, fz = C.FURN[i.type] ? m.furniture.find(q => q.id === i.id) : null;
      const body = pipe ? pick('use', 'Carries', Object.fromEntries(Object.entries(C.PIPES).map(([k, p]) => [k, p[0]])), i.use) + `<label><span>Size (mm)</span><input data-f="dia" id="p_dia" type="number" step="any" value="${i.dia}"></label>` + lenField('h', 'Height above floor', i.h ?? m.runs.find(q => q.id === i.id)?.h ?? pipe[3])
        : i.pts ? (i.type === 'wall' ? pick('mat', 'Wall of', C.WALLMATS, i.mat) + lenField('h', 'Height (0 = full)', i.h) + lenField('bulge', 'Curve: bow at middle (0 = straight)', i.bulge || 0) : '') + lenField('w', i.type === 'path' ? 'Path width' : 'Thickness', i.w)
        : lenField('w', 'Width', i.w) + lenField('d', 'Depth', i.d) + `<label><span>Turn (degrees)</span><input data-f="rot" id="p_rot" type="number" step="any" value="${+((i.rot - ops.angOf(m) + 360) % 360).toFixed(1)}"></label>` + (fz ? lenField('h', 'Height', fz.h) + lenField('up', 'Bottom above floor', fz.y - fz.floor) : '') + (i.type === 'stair' ? pick('kind', 'Stair type', C.STAIRS, i.kind || 'dog') + lenField('h', 'Height to climb (0 = one floor)', i.h || 0) : '') + (i.type === 'stair' || i.type === 'lift' ? flag('all', 'Serves every floor above', i.all) : '') + (i.type === 'void' ? flag('round', 'Round opening', i.round) + flag('all', 'Atrium: through every floor above', i.all) : '') + (C.FURN[i.type] || i.type === 'column' ? pick('type', 'Change to', C.FURN[i.type] ? Object.fromEntries(Object.entries(C.FURN).filter(([, f]) => f[4] === C.FURN[i.type][4]).map(([k, f]) => [k, f[0]])) : { column: C.ITEMS.column[0] }, i.type) : '');
      return head(pipe ? `${pipe[0]} run` : info.label, i.pts ? `${esc(app.fmtLen(len))} long` : `${esc(app.fmtLen(i.w))} × ${esc(app.fmtLen(i.d))}`) + tools(i.pts ? '' : turn) + `<div class="grid2">${body}</div>${i.type === 'stair' ? stairNote(m, i) : i.type === 'wall' ? '<p class="note">A plus or minus value bends the wall one way or the other. Each part between two points bows by the same amount.</p>' : ''}<p class="note">Use the arrows or drag it to move it.</p>${arrange(i)}`;
    }
    if (sel.t === 'opening') {
      const o = opening(sel, m); if (!o) return null;
      const w = o.width ?? o.w, h = o.y1 !== undefined ? o.y1 - o.y0 : o.h, sill = o.y0 ?? o.sill, family = C.isDoor(o.type);
      const types = Object.entries(C.OPENINGS).filter(([k]) => C.isDoor(k) === family).concat(Object.entries(C.OPENINGS).filter(([k]) => C.isDoor(k) !== family));
      return head(C.OPENINGS[o.type][0], `${esc(app.fmtLen(w))} × ${esc(app.fmtLen(h))}${o.auto ? ' · placed automatically' : ''}`) + tools() +
        chips('otype', types.map(([k, v]) => [k, v[0]]), o.type, 'scroll') + `<div class="grid2">${lenField('w', 'Width', w)}${lenField('h', 'Height', h)}${family ? '' : lenField('sill', 'Sill above floor', sill)}</div><p class="note">Drag it along any wall, or use the arrows${family ? '' : '. Up and down change the sill height in 3D'}.</p>`;
    }
    if (sel.t === 'side') {
      const w = m.walls.find(q => q.level === sel.level && q.host === sel.host && q.edge === sel.edge);
      const add = `<div class="row"><button class="pill sm solid" data-a="adddoor">${icon('door', 16)}Add a door</button><button class="pill sm solid" data-a="addwin">${icon('window', 16)}Add a window</button><button class="pill sm" data-a="addvent">Add a ventilator</button></div>`;
      if (sel.host === 'main') {
        const side = ['front', 'right', 'back', 'left'][sel.edge], o = s.levelOpts.find(q => q.level === sel.level) || {};
        return head(`${side[0].toUpperCase() + side.slice(1)} wall`, esc(m.levels[sel.level]?.name || '')) + add + `<div class="grid2">${pick('side', 'Wall type on this floor', { '': `Same as building (${C.WALLS[s[side]]})`, ...C.WALLS }, o[side] || '')}</div>`;
      }
      const b = s.blocks.find(q => q.id === sel.host); if (!b || !w) return null;
      showSide(b.id, sel.edge);
      return head(`Wall of ${b.name}`, `side ${sel.edge + 1} · ${esc(m.levels[sel.level]?.name || '')}`) + add + roomEditor(roomCtx, b, 'walls') + '<button class="pill sm" data-a="room">Whole room: corners, heights, roof</button>';
    }
    if (sel.t === 'column') return columnPanel(app, m, sel);
    return null;
  }

  function edit(f, el) {
    const sel = host.sel(), s = app.S, m = M();
    const isFlag = el.type === 'checkbox', num = parseFloat(el.value), v = isFlag ? el.checked : el.dataset.t === 'len' ? num * app.fac() : el.type === 'number' ? num : el.value;
    if (!isFlag && el.type === 'number' && !Number.isFinite(num)) return app.refresh();
    if (sel.t === 'room') return app.set({ blocks: s.blocks.map(b => {
      if (b.id !== sel.id) return b; const o = { ...b };
      o[f] = v;
      if (f === 'shape' && v === 'poly' && o.pts.length < 3) o.pts = C.toOrigin(C.localPts(b));
      if (f === 'shape' && v === 'bow' && b.shape !== 'bow') o.d2 = Math.round(o.d * 25) / 100;
      if (f === 'shape' && v === 'tri') { o.d = Math.max(o.d, o.w * .75); o.w2 = o.d; }
      if (f === 'kind' && b.name.startsWith(short(b.kind))) o.name = short(v);
      return o; }) });
    if (sel.t === 'item') return app.set({ items: s.items.map(i => { if (i.id !== sel.id) return i; if (f === 'type') { const [, w, d] = C.FURN[v] || C.ITEMS[v]; return { ...i, type: v, w, d, h: undefined, up: undefined }; } if (f === 'use') return { ...i, use: v, dia: undefined, h: undefined }; if (f === 'kind') { const [w, d] = C.STAIRSIZE[v]; return { ...i, kind: v, w, d }; } return { ...i, [f]: f === 'rot' ? v + ops.angOf(m) : v }; }) });
    if (sel.t === 'opening') {
      const o = opening(sel, m); if (!o) return;
      const own = ops.ownOpening(s, m, o.id, o.level), base = own.patch.openings || s.openings;
      host.select({ ...sel, id: own.id, level: o.level }, true);
      return app.set({ ...own.patch, openings: base.map(q => { if (q.id !== own.id) return q; if (f === 'type') { const [, w, h, sill] = C.OPENINGS[v]; return { ...q, type: v, w, h, sill }; } return { ...q, [f]: v }; }) });
    }
    if (sel.t === 'side') {
      if (f === 'side') return app.set(ops.setLevelOpt(s, sel.level, ['front', 'right', 'back', 'left'][sel.edge], v));
    }
  }

  function remove() {
    const sel = host.sel(); if (!sel || sel.t === 'side' || sel.t === 'zone') return false;
    const s = app.S, m = M();
    host.select(null, true);
    return act(() => { app.set(sel.t === 'column' ? isRoomKey(sel.key) ? { rframe: frameOps.remove(s, sel.key) } : { steel: C.steelOps.removeColumn(s, sel.key) } : ops.removeThing(s, m, sel.t === 'opening' ? { ...sel, level: sel.level ?? host.level() } : sel)); return true; });
  }

  // puts a new opening on the selected wall, in the first free place from the middle outwards
  function addOnWall(type) {
    const sel = host.sel(), s = app.S, m = M(), seg = m.hosts.get(`${sel.host}|${sel.level}|${sel.edge}`); if (!seg) return;
    let last = null;
    for (const t of [.5, .3, .7, .15, .85, .4, .6]) {
      try {
        const r = ops.addOpeningAt(s, m, sel.level, type, sel.host, sel.edge, seg[0][0] + (seg[1][0] - seg[0][0]) * t, seg[0][1] + (seg[1][1] - seg[0][1]) * t);
        if (r) { host.select({ t: 'opening', id: r.id, level: sel.level }, true); app.set(r.patch); return; }
      } catch (e) { last = e; }
    }
    toast(last?.message || 'That wall has no room for it.');
  }

  function action(a) {
    const sel = host.sel(), s = app.S, m = M(), panel = host.panel();
    if (a === 'deselect') { host.select(null); return true; }
    if (!sel) return false;
    if (a === 'del') { remove(); return true; }
    if (a === 'adddoor' || a === 'addwin' || a === 'addvent') { addOnWall(a === 'adddoor' ? 'door' : a === 'addwin' ? 'window' : 'vent'); return true; }
    if (a === 'room') { host.select({ t: 'room', id: sel.host }); return true; }
    if (a === 'r15' || a === 'r90') { const d = a === 'r15' ? 15 : 90; if (sel.t === 'room') app.set({ blocks: s.blocks.map(b => b.id === sel.id ? { ...b, rot: b.rot + d } : b) }); else if (sel.t === 'item') app.set({ items: s.items.map(i => i.id === sel.id ? { ...i, rot: i.rot + d } : i) }); return true; }
    if (a === 'repeat' && sel.t === 'item') { act(() => {
      const i = s.items.find(q => q.id === sel.id);
      for (const k of ['cols', 'rows', 'px', 'py']) { const v = parseFloat($('#p_rep' + k, panel)?.value); if (Number.isFinite(v)) rep[k] = k[0] === 'p' ? v * app.fac() : Math.round(v); }
      const r = repeatItem(s, m, i.id, rep);
      if (!r) return toast('Enter at least 2 across or 2 rows.');
      app.set(r.patch); toast(`${r.made} cop${r.made === 1 ? 'y' : 'ies'} placed. Undo removes them.`);
    }); return true; }
    if ((a === 'mlr' || a === 'mfb') && sel.t === 'item') { act(() => { const r = mirrorItem(s, m, sel.id, a === 'mlr' ? 'lr' : 'fb'); if (!r) return; host.select({ t: 'item', id: r.id }, true); app.set(r.patch); toast(r.room ? `Mirrored across ${r.room}.` : 'Mirrored across the building.'); }); return true; }
    if (a === 'dup') { act(() => {
      const shift = (x, y) => { const [mx, mz] = m.frame.model(x, y); return m.frame.plot(mx + .6, mz - .6); };
      if (sel.t === 'room') { const b = s.blocks.find(q => q.id === sel.id); if (s.blocks.length >= 240) throw new Error('The limit is 240 rooms.'); const id = C.newId(), [mx, mz] = m.frame.model(b.x, b.y), r = m.rooms.find(q => q.id === b.id), w = Math.max(...r.pts.map(p => p[0])) - Math.min(...r.pts.map(p => p[0])), p = m.frame.plot(mx + w, mz); const openings = s.openings.filter(o => o.host === b.id).map(o => ({ ...o, id: C.newId(), host: id })); host.select({ t: 'room', id }, true); app.set({ blocks: [...s.blocks, { ...b, id, name: (b.name + ' copy').slice(0, 40), x: p.x, y: p.y }], openings: [...s.openings, ...openings], manual: s.manual.includes(b.id) ? [...s.manual, id] : s.manual }); }
      if (sel.t === 'item') { const i = s.items.find(q => q.id === sel.id), id = C.newId(), c = i.pts ? { ...i, id, pts: i.pts.map(p => shift(p.x, p.y)) } : { ...i, id, ...shift(i.x, i.y) }; host.select({ t: 'item', id }, true); app.set({ items: [...s.items, c] }); }
      if (sel.t === 'opening') {
        const o = opening(sel, m); if (!o?.wall) return;
        const own = ops.ownOpening(s, m, o.id, o.level), base = own.patch.openings || s.openings, q = own.opening;
        const seg = m.hosts.get(`${q.host}|${o.level}|${q.edge}`), len = Math.hypot(seg[1][0] - seg[0][0], seg[1][1] - seg[0][1]), width = o.width, gap = (width + .4) / len;
        const mine = { ...m, openings: m.openings.map(p => p.id === o.id ? { ...p, auto: false } : p.host === o.host && p.level === o.level ? { ...p, auto: false } : p) };
        let t = null; for (const k of [1, -1, 2, -2, 3, -3]) { const v = q.t + k * gap; if (v > gap / 2 && v < 1 - gap / 2 && !ops.clash(mine, o.level, q.host, q.edge, v, width, o.y0, o.y1 - o.y0)) { t = v; break; } }
        if (t === null) throw new Error('There is no free place for a copy on this wall.');
        const id = C.newId(); host.select({ t: 'opening', id, level: o.level }, true); app.set({ ...own.patch, openings: [...base, { ...q, id, t, w: width }] });
      }
    }); return true; }
    if (a === 'copyroom') { act(() => { const to = +$('#copyto', panel).value, b = s.blocks.find(q => q.id === sel.id); if (s.blocks.length >= 240) throw new Error('The limit is 240 rooms.'); const id = C.newId(), openings = s.openings.filter(o => o.host === b.id).map(o => ({ ...o, id: C.newId(), host: id, level: to })); app.set({ blocks: [...s.blocks, { ...b, id, level: to }], openings: [...s.openings, ...openings], manual: s.manual.includes(b.id) ? [...s.manual, id] : s.manual }); toast(`Copied to ${m.levels[to].name}.`, [{ label: 'Go there', run: () => host.goLevel(to) }]); }); return true; }
    if (a === 'adoptstair') { act(() => { const r = ops.adoptStair(s, m, sel.id, host.level()); if (!r) return; host.select({ t: 'item', id: r.id }, true); app.set(r.patch); }); return true; }
    if (a === 'zones') { act(() => { const r = ops.zonesToRooms(s, m); host.select(null, true); app.set(r.patch); toast('Zones are now rooms.'); }); return true; }
    return false;
  }

  return {
    html, remove, action,
    openArrange() { arrangeOpen = true; },
    // true when the event belonged to the selection
    change(e) {
      const sel = host.sel(); if (!sel) return false;
      if (sel.t === 'column') return columnEvent(app, M(), sel, e, v => host.select(v, true));
      if (roomId(sel) && e.target.closest('.roomed')) { roomEvent(roomCtx, roomId(sel), e); return true; }
      if (e.target.dataset.rep) { const k = e.target.dataset.rep, v = parseFloat(e.target.value); if (Number.isFinite(v)) rep[k] = k[0] === 'p' ? v * app.fac() : Math.round(v); return true; }
      const f = e.target.dataset.f; if (!f) return false;
      const el = e.target; setTimeout(() => act(() => edit(f, el)), 0); return true;
    },
    click(e) {
      const sel = host.sel(); if (!sel) return false;
      if (sel.t === 'column' && columnEvent(app, M(), sel, e, v => host.select(v))) return true;
      if (roomId(sel) && e.target.closest('.roomed') && roomEvent(roomCtx, roomId(sel), e)) return true;
      const arr = e.target.closest('summary[data-arr]'); if (arr) { arrangeOpen = !arr.parentElement.open; return true; }
      const t = e.target.closest('[data-chips=otype] [data-v]');
      if (t && sel.t === 'opening') { act(() => edit('type', { type: 'select-one', value: t.dataset.v, dataset: {} })); return true; }
      const a = e.target.closest('[data-a]')?.dataset.a; return a ? action(a) : false;
    },
    // what the move pad would move
    padName() {
      const sel = host.sel(); if (!sel) return null;
      return sel.t === 'room' ? 'Room' : sel.t === 'column' ? (sel.scope === 'frame' ? 'Frame' : sel.scope === 'line' ? 'Column line' : 'Column') : sel.t === 'opening' ? 'Opening' : sel.t === 'item' ? C.typeInfo(app.S.items.find(i => i.id === sel.id)?.type)?.label.split(' ')[0] || null : null;
    },
    // basis: how the arrows lie in the building; tall: up and down raise a window instead of sliding it
    move(ax, ay, d, first, { right = [1, 0], up = [0, -1], tall = false } = {}) {
      const sel = host.sel(); if (!sel) return false;
      return act(() => {
        const s = app.S, m = M(); let r;
        const dx = (right[0] * ax + up[0] * ay) * d, dz = (right[1] * ax + up[1] * ay) * d;
        if (sel.t === 'opening') {
          const o = opening(sel, m); if (!o?.wall) return false;
          const u = [o.ux, o.uz], dot = v => v[0] * u[0] + v[1] * u[1];
          const du = tall ? ax * d * (Math.sign(Math.abs(dot(right)) > .3 ? dot(right) : dot(up)) || 1) : dx * u[0] + dz * u[1];
          const ds = tall && !o.door ? ay * d : 0;
          if (Math.abs(du) < 1e-6 && !ds) return true;
          r = ops.slideOpening(s, m, { ...sel, level: o.level }, du, ds);
          if (r?.blocked) { toast('Another door or window is in the way.'); return false; }
        } else r = ops.nudge(s, m, sel, dx, dz);
        if (!r) return false;
        if (r.sel) host.select(r.sel, true);
        app.set(r.patch, { undo: first });
        return true;
      });
    },
  };
}
