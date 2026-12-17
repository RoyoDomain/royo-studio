// The floor plan screen: floors along the top, tools along the bottom, details beside or below.
import * as C from './core.js';
import * as ops from './ops.js';
import { makeEditor } from './editor.js';
import { $, $$, esc, icon, sheet, ask, toast, field, options, chips, put } from './ui.js';
import { makeInspector } from './inspect.js';
import { viewTurn } from './viewturn.js';
import { angOf } from './ops.js';
import { movePad } from './pad.js';

const TOOLS = [['select', 'Select', 'cursor'], ['room', 'Room', 'room'], ['door', 'Door', 'door'], ['window', 'Window', 'window'], ['wall', 'Wall', 'wall'], ['path', 'Path', 'path'], ['stair', 'Stairs', 'stair'], ['furn', 'Furnish', 'chair'], ['rail', 'Railing', 'rail'], ['pipe', 'Pipes', 'path']];
const DOORS = ['door', 'double', 'main', 'sliding', 'shutter', 'opening', 'arch'], WINDOWS = ['window', 'win_tall', 'win_arched', 'win_ribbon', 'win_wood', 'vent'];
const GROUPS = [...new Set(Object.values(C.FURN).map(f => f[4]))];
const short = k => C.KINDS[k][0].split(' /')[0];

export function planScreen(app, root) {
  if (app.planState?.id !== app.project.id) app.planState = { id: app.project.id, level: C.levelsOf(app.S)[0]?.stilt ? 1 : 0, tool: 'select', choice: { room: 'office', door: 'door', window: 'window', wall: 'brick', path: 1.5, stair: 'stair', furn: 'table4', rail: 'rail', pipe: 'water' }, group: 'Seating', show: { ghost: true, furniture: true, names: true, dims: true }, view: null };
  const st = app.planState; let sel = null;
  root.innerHTML = `<div class="work"><div class="view"><div class="eh" style="position:absolute;inset:0"></div>
    <div class="over tl" style="right:66px"><div class="chips scroll" id="floors" role="tablist" aria-label="Floors"></div></div>
    <div class="over tr" style="top:58px"><button class="round" data-v="layers" aria-label="What to show">${icon('layers')}</button><button class="round" data-v="fit" aria-label="Fit the plan">${icon('fit')}</button><button class="round" data-v="in" aria-label="Zoom in">${icon('plus')}</button><button class="round" data-v="out" aria-label="Zoom out">${icon('minus')}</button></div>
    <div class="strip" id="strip" hidden></div>
    <div class="dock" id="dock" role="toolbar" aria-label="Drawing tools">${TOOLS.map(([k, l, i]) => `<button data-tool="${k}" aria-pressed="false">${icon(i, 21)}<span>${l}</span></button>`).join('')}</div>
    </div><div class="panel" id="panel"></div></div>`;
  const panel = $('#panel', root);
  const M = () => app.estimate().M;
  const level = () => Math.min(st.level, M().levels.length - 1);
  const toolKind = () => ['wall', 'path', 'rail', 'pipe'].includes(st.tool) ? 'line' : st.tool;
  const choice = () => st.tool === 'wall' ? 'wall' : st.tool === 'path' ? 'path' : st.tool === 'rail' ? 'rail' : st.tool === 'pipe' ? 'pipe' : st.choice[st.tool];

  const editor = makeEditor($('.eh', root), {
    S: () => app.S, model: M, site: () => app.estimate().site, level: () => st.level, unit: app.unit, fmt: app.fmtLen,
    tool: toolKind, choice, selected: () => sel, show: () => st.show,
    lineExtra: () => st.tool === 'wall' ? { mat: st.choice.wall, w: { brick: .23, stone: .23, half: .23 }[st.choice.wall] || .12 } : st.tool === 'path' ? { w: +st.choice.path } : st.tool === 'pipe' ? { use: st.choice.pipe || 'water' } : {},
    turned: viewAng => app.set({ viewAng }, { undo: false }),
    select(v) { sel = v; paintPanel(); paintPad(); editor.draw(); },
    commit(patch, next) { if (next !== null && next !== undefined) sel = next; app.set(patch); },
    say: toast, onDraft: () => paintStrip(), placed(id) { st.last = id; paintPanel(); },
    finished() { if (st.tool === 'wall') { const at = level(); toast('Wall saved.', [{ label: 'See it in 3D', run: () => { app.show3d = { level: at }; app.go('model'); } }]); } },
  });
  const insp = makeInspector(app, { sel: () => sel, level, panel: () => panel, goLevel: i => setLevel(i),
    select(v, quiet) { sel = v; if (!quiet) { paintPanel(); paintPad(); editor.draw(); } } });
  const pad = movePad($('.view', root), { unit: app.unit, move: (ax, ay, d, first) => insp.move(ax, ay, d, first, { right: editor.dir([1, 0]), up: editor.dir([0, -1]) }) });
  const turner = viewTurn($('.view', root), null, { S: () => app.S, rest: () => angOf(M()), set: patch => app.set(patch, { undo: false }),
    target: () => { const b = sel?.t === 'room' ? app.S.blocks.find(q => q.id === sel.id) : null; return b ? { name: 'room', ang: b.rot } : { name: 'building', ang: angOf(M()) }; } });
  function paintPad() {
    const name = sel && insp.padName(); if (name) pad.show(name); else pad.hide();
  }
  if (st.view) editor.setView(st.view); else requestAnimationFrame(() => editor.fit());

  const act = fn => { try { fn(); } catch (e) { toast(e.message || 'That could not be done.'); } };
  function setTool(t) { editor.cancel(); st.tool = t; if (t !== 'select') sel = null; paint(); }
  function setLevel(i) { editor.cancel(); st.level = i; sel = null; paint(); editor.draw(); }

  function paintFloors() {
    const m = M(), main = app.S.mainOn !== false;
    put($('#floors', root), m.levels.map((l, i) => `<button class="chip" role="tab" data-level="${i}" aria-pressed="${i === level()}" title="${esc(l.name)}">${i === level() ? esc(l.name) : esc(l.short || 'L' + i)}</button>`).join('') + (main ? `<button class="chip" data-level="add" aria-label="Add a floor">${icon('plus', 16)}</button>` : ''));
  }
  function paintStrip() {
    const el = $('#strip', root), n = editor.draftLength;
    const run = n === 1 ? 'Tap the next point' : `${n} points · saved`;
    const hint = { room: 'Drag out a room, or tap to drop one', door: 'Tap a wall to put a door', window: 'Tap a wall to put a window or ventilator', wall: n ? run : 'Tap where the wall starts', path: n ? run : 'Tap where the path starts', rail: n ? run : 'Tap where the railing starts', stair: 'Tap to place', furn: 'Tap to place', pipe: n ? run : 'Tap where the run starts' }[st.tool];
    el.hidden = !hint; $('.view', root).classList.toggle('raised', !!hint);
    put(el, hint ? `<div><span>${hint}</span>${n ? `<button class="pill sm" data-s="back">${icon('undo', 16)}</button><button class="pill sm red" data-s="finish" ${n < 2 ? 'disabled' : ''}>Finish</button>` : ''}<button class="pill sm" data-s="done">${n ? icon('close', 16) : 'Done'}</button></div>` : '');
    const done = el.querySelector('[data-s=done]'); done?.setAttribute('aria-label', 'Done');
  }

  // ---------- the panel ----------
  const lenField = (k, label, v) => field([k, label, 'len'], v, app.unit(), app.fac()).replace('data-k=', 'data-f=');
  const pick = (k, label, o, v) => `<label><span>${label}</span><select data-f="${k}" id="p_${k}">${options(o, v)}</select></label>`;
  const text = (k, label, v) => `<label class="wide"><span>${label}</span><input data-f="${k}" id="p_${k}" type="text" maxlength="40" value="${esc(v)}"></label>`;
  const flag = (k, label, v) => `<label class="switch"><span>${label}</span><input data-f="${k}" id="p_${k}" type="checkbox" ${v ? 'checked' : ''}><i></i></label>`;
  const otherFloors = () => M().levels.map((l, i) => [i, l.name]).filter(([i]) => i !== level());

  function floorPanel() {
    const s = app.S, m = M(), L = level(), lv = m.levels[L], main = s.mainOn !== false && L < m.nMain, o = s.levelOpts.find(q => q.level === L) || {};
    const rooms = m.rooms.filter(r => r.level === L);
    const walls = { '': 'Same as building', ...C.WALLS };
    const wsel = k => pick('lv_' + k, `${k[0].toUpperCase() + k.slice(1)} wall`, walls, o[k] || '');
    return `<div class="row spread nowrap"><div class="grow"><div class="dm" style="font-size:19px">${esc(lv.name)}</div><div class="label">${rooms.length} room${rooms.length === 1 ? '' : 's'}${main ? ` · ${esc(app.area(s.W * s.L))}` : ''}</div></div>${s.mainOn !== false ? `<button class="pill sm solid" data-a="addfloor">${icon('plus', 16)}Floor</button>` : ''}</div>
      ${rooms.length ? `<div class="chips scroll">${rooms.map(r => `<button class="chip" data-room="${esc(r.id)}" data-zone="${r.zone ? 1 : ''}">${esc(r.name)}</button>`).join('')}</div>` : '<p class="note">No rooms on this floor yet. Pick Room below and drag on the plan.</p>'}
      ${otherFloors().length ? `<div class="row nowrap"><select id="copyfloor" aria-label="Floor to copy to">${options(otherFloors(), L + 1 < m.levels.length ? L + 1 : '')}</select><button class="pill sm" data-a="copyfloor">Copy this floor to</button></div>` : ''}
      ${s.mainOn !== false ? '<p class="note">Tap a red steel column on the plan to move or remove it.</p>' : ''}
      ${main ? `<details class="fold" ${st.openFloor ? 'open' : ''} data-fold="openFloor"><summary>This floor</summary><div class="in"><div class="grid2">${text('lv_name', 'Floor name', o.name || lv.name)}${lv.top ? lenField('eave', 'Height to the eaves', s.eave) : lenField('lv_h', 'Floor to floor', lv.h)}${pick('lv_floor', 'Floor finish', C.FLOORS, lv.floor)}${['front', 'right', 'back', 'left'].map(wsel).join('')}</div>
        <div class="row"><button class="pill sm" data-a="clearfloor" style="color:var(--red)">Clear this floor</button>${s.storeys > 1 ? '<button class="pill sm" data-a="removetop" style="color:var(--red)">Remove top floor</button>' : ''}</div></div></details>` : ''}
      <details class="fold" ${st.openBuilding ? 'open' : ''} data-fold="openBuilding"><summary>Building</summary><div class="in"><div class="grid2">${flag('mainOn', 'Main steel building', s.mainOn !== false)}${s.mainOn !== false ? lenField('W', 'Front width', s.W) + lenField('L', 'Depth', s.L) + `<label><span>Floors above ground${s.stilt ? ' stilt' : ''}</span><input data-f="storeys" id="p_storeys" type="number" min="1" max="8" step="1" value="${s.storeys}"></label>` + lenField('floorH', 'Usual floor height', s.floorH) + flag('stilt', 'Stilt parking below', s.stilt) : ''}${flag('furnishAuto', 'Furnish rooms automatically', s.furnishAuto)}</div></div></details>`;
  }
  function toolPanel() {
    const t = st.tool, c = st.choice;
    const title = TOOLS.find(q => q[0] === t)[1];
    let body = '';
    if (t === 'room') body = chips('room', Object.keys(C.KINDS).map(k => [k, short(k)]), c.room);
    if (t === 'door') body = chips('door', DOORS.map(k => [k, C.OPENINGS[k][0]]), c.door);
    if (t === 'window') body = chips('window', WINDOWS.map(k => [k, C.OPENINGS[k][0]]), c.window);
    if (t === 'wall') body = chips('wall', Object.entries(C.WALLMATS), c.wall) + '<p class="note">Tap point after point. Each stretch is saved as you draw and stands in 3D at once. Doors and windows go into these walls too.</p>';
    if (t === 'path') body = chips('path', [1, 1.2, 1.5, 2, 3].map(w => [w, app.fmtLen(w)]), c.path) + '<p class="note">Pathways and corridors, indoors or across the site.</p>';
    if (t === 'rail') body = '<p class="note">Railings for balconies, voids and terraces. Tap point after point. Each stretch is saved as you draw.</p>';
    if (t === 'pipe') body = chips('pipe', Object.entries(C.PIPES).map(([k, p]) => [k, p[0]]), c.pipe || 'water') + '<p class="note">Water, drain, rainwater, gas, conduit and gutter runs. Tap point after point, then Finish. Select a run to set its size and height. Lengths go into the bill of quantities.</p>';
    if (t === 'stair') body = chips('stair', ['stair', 'lift', 'ramp', 'void', 'column'].map(k => [k, C.ITEMS[k][0]]), c.stair) + '<p class="note">Stairs and lifts cut the floors above them.</p>';
    if (t === 'furn') body = chips('group', GROUPS.map(g => [g, g]), st.group, 'scroll') + chips('furn', Object.entries(C.FURN).filter(([, f]) => f[4] === st.group).map(([k, f]) => [k, f[0]]), c.furn);
    const last = t === 'furn' && app.S.items.find(i => i.id === st.last);
    if (last) body = `<div class="row"><button class="pill sm solid" data-a="grid">Make a line or grid of the last ${esc(C.typeInfo(last.type).label.toLowerCase())}</button></div>` + body;
    return `<div class="row spread nowrap"><div class="dm" style="font-size:19px">${title}</div>${sel ? `<div class="row nowrap"><button class="pill sm" data-a="edit">Edit last</button><button class="round" data-a="del" aria-label="Delete the last one">${icon('trash', 18)}</button></div>` : ''}</div>${body}`;
  }
  function paintPanel() {
    let html = null;
    if (st.tool !== 'select') html = toolPanel();
    else { if (sel) { html = insp.html(); if (html === null) sel = null; } if (!sel) html = floorPanel(); }
    if (put(panel, html)) { panel.classList.toggle('tall', st.tool === 'select' && !!sel); }
  }
  function paint() {
    if (st.level >= M().levels.length) st.level = M().levels.length - 1;
    paintFloors(); $$('#dock [data-tool]', root).forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === st.tool)); paintStrip(); paintPanel(); paintPad();
  }

  // ---------- changes to floors and the building ----------
  function edit(f, el) {
    const s = app.S, L = level();
    const isFlag = el.type === 'checkbox', num = parseFloat(el.value), v = isFlag ? el.checked : el.dataset.t === 'len' ? num * app.fac() : el.type === 'number' ? num : el.value;
    if (!isFlag && (el.type === 'number') && !Number.isFinite(num)) return paintPanel();
    if (f === 'stilt') return act(() => app.set(ops.setStilt(s, v)));
    if (f === 'storeys') return act(() => { let n = Math.max(1, Math.min(8, Math.round(v))), next = { ...s }; while (next.storeys > n) next = { ...next, ...ops.removeTop(next) }; while (next.storeys < n) next = { ...next, ...ops.addFloor(next) }; app.replace(next); });
    if (f.startsWith('lv_')) { const key = f.slice(3); return app.set(ops.setLevelOpt(s, L, key, key === 'floor' && v === s.floor ? '' : v)); }
    return app.set({ [f]: v });
  }
  function doAction(a) {
    const s = app.S, m = M(), L = level();
    if (a === 'edit') { st.tool = 'select'; return paint(); }
    if (a === 'grid') { editor.cancel(); st.tool = 'select'; sel = { t: 'item', id: st.last }; insp.openArrange(); paint(); editor.draw(); return panel.querySelector('details.arrange')?.scrollIntoView({ block: 'nearest' }); }
    if (a === 'addfloor') return act(() => { app.set(ops.addFloor(s)); setLevel(M().nMain - 1); toast('Floor added. Copy a floor onto it, or draw new rooms.', [{ label: 'Copy floor below', run: () => act(() => { const top = M().nMain - 1; app.set(ops.copyFloor(app.S, M(), top - 1, top)); }) }]); });
    if (a === 'copyfloor') return act(async () => { const to = +$('#copyfloor', panel).value, has = s.blocks.some(b => (b.level || 0) === to) || s.items.some(i => i.level === to); if (has && !(await ask('Replace floor', `${m.levels[to].name} already has rooms or items. Replace them?`, 'Replace', true))) return; act(() => { app.set(ops.copyFloor(app.S, M(), L, to)); toast(`Copied to ${M().levels[to].name}.`, [{ label: 'Go there', run: () => setLevel(to) }]); }); });
    if (a === 'clearfloor') return ask('Clear floor', `Remove every room, wall, opening and item on ${m.levels[L].name}?`, 'Clear', true).then(y => y && app.set(ops.clearFloor(app.S, L)));
    if (a === 'removetop') return ask('Remove top floor', `Remove ${m.levels[m.nMain - 1].name} and everything on it?`, 'Remove', true).then(y => y && act(() => app.set(ops.removeTop(app.S))));
  }
  panel.addEventListener('change', e => { if (insp.change(e)) return; const f = e.target.dataset.f; if (f) { const el = e.target; setTimeout(() => act(() => edit(f, el)), 0); } });
  panel.addEventListener('click', e => {
    if (insp.click(e)) return;
    const a = e.target.closest('[data-a]')?.dataset.a; if (a) return doAction(a);
    const c = e.target.closest('[data-chips] [data-v]'); if (c) { const name = c.parentElement.dataset.chips; if (name === 'group') { st.group = c.dataset.v; st.choice.furn = Object.entries(C.FURN).find(([, f]) => f[4] === st.group)[0]; } else { editor.cancel(); st.choice[name] = c.dataset.v; } return paintPanel(); }
    const r = e.target.closest('[data-room]'); if (r) { sel = { t: r.dataset.zone ? 'zone' : 'room', id: r.dataset.room }; paintPanel(); editor.draw(); }
  });
  panel.addEventListener('toggle', e => { const k = e.target.dataset?.fold; if (k) st[k] = e.target.open; }, true);
  $('#dock', root).addEventListener('click', e => { const t = e.target.closest('[data-tool]')?.dataset.tool; if (t) setTool(t === st.tool && t !== 'select' ? 'select' : t); });
  $('#floors', root).addEventListener('click', e => { const l = e.target.closest('[data-level]')?.dataset.level; if (l === undefined) return; if (l === 'add') { sel = null; return doAction('addfloor'); } setLevel(+l); });
  $('#strip', root).addEventListener('click', e => { const a = e.target.closest('[data-s]')?.dataset.s; if (a === 'finish') editor.finishLine(); if (a === 'back') editor.undoPoint(); if (a === 'done') { editor.finishLine(); setTool('select'); } });
  $('.over.tr', root).addEventListener('click', e => { const v = e.target.closest('[data-v]')?.dataset.v; if (v === 'fit') editor.fit(); if (v === 'in') editor.zoom(1.35); if (v === 'out') editor.zoom(.74);
    if (v === 'layers') { const sh = sheet({ title: 'Show', body: `<div class="grid2">${[['ghost', 'The floor below, faintly'], ['furniture', 'Furniture'], ['names', 'Room names and sizes'], ['dims', 'Outside dimensions']].map(([k, l]) => `<label class="switch"><span>${l}</span><input type="checkbox" data-show="${k}" ${st.show[k] ? 'checked' : ''}><i></i></label>`).join('')}</div>` }); sh.body.addEventListener('change', ev => { st.show[ev.target.dataset.show] = ev.target.checked; editor.draw(); }); } });

  return {
    update() { paint(); turner.paint(); editor.draw(); },
    destroy() { st.view = editor.view(); turner.destroy(); pad.destroy(); editor.destroy(); },
    back() { if (editor.draftLength) { editor.finishLine(); return true; } if (st.tool !== 'select') { setTool('select'); return true; } if (sel) { insp.action('deselect'); return true; } return false; },
    key(e) {
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); insp.remove(); }
      if (e.key === 'Enter') editor.finishLine(); if (e.key.toLowerCase() === 'r' && sel && sel.t !== 'opening') insp.action('r90');
      const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (way && sel) { e.preventDefault(); insp.move(...way, app.unit() === 'ft' ? .0254 : .025, true, { right: editor.dir([1, 0]), up: editor.dir([0, -1]) }); }
    },
    header: () => ({}),
  };
}
