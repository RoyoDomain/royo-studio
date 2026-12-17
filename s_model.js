// The 3D screen: look around, edit the building by touch, shape the steel frame, and play the build on site.
import * as C from './core.js';
import * as ops from './ops.js';
import { $, $$, esc, icon, toast, chips, put, readFile, loadImage, safeName } from './ui.js';
import { saveFile } from './platform.js';
import { makeTouch } from './s_edit3d.js';
import { makeInspector } from './inspect.js';
import { movePad } from './pad.js';
import { steelPanel, steelEvent } from './s_steel.js';
import { removeFound } from './s_found.js';
import { frameOps } from './rframe.js';

const BUILD = [['look', 'View', 'eye'], ['select', 'Select', 'cursor'], ['pull', 'Pull', 'open'], ['tape', 'Tape', 'rail'], ['door', 'Door', 'door'], ['window', 'Window', 'window'], ['wall', 'Wall', 'wall'], ['rect', 'Box', 'grid'], ['furn', 'Add', 'chair'], ['stair', 'Stair', 'stair'], ['place', 'Front', 'compass']];
const STEEL = [['select', 'Select', 'cursor'], ['addcol', 'Column', 'plus'], ['link', 'Connect', 'path']];
const DOORS = ['door', 'double', 'main', 'sliding', 'shutter', 'opening', 'arch'], WINDOWS = ['window', 'win_tall', 'win_arched', 'win_ribbon', 'win_wood', 'vent'];
const STAIRS = 'Stairs and columns';

const VIEWS = [['corner', 'Corner'], ['front', 'Front'], ['left', 'Left'], ['side', 'Right'], ['back', 'Back'], ['aerial', 'Aerial'], ['top', 'Top'], ['axo', 'Axon'], ['site', 'Site'], ['around', 'Around'], ['inside', 'Inside']];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const clock = h => `${Math.floor(h) % 12 || 12}:${h % 1 ? '30' : '00'} ${h < 12 ? 'am' : 'pm'}`;

export function modelScreen(app, root, mode = 'build') {
  const steel = mode === 'steel', TOOLS = steel ? STEEL : BUILD;
  const round = (k, label, i) => `<button class="round" data-v="${k}" aria-label="${label}" title="${label}">${icon(i)}</button>`;
  root.innerHTML = `<div class="work"><div class="view docked" style="background:var(--s2)"><div id="stagebox" style="position:absolute;inset:0;touch-action:none"></div>
    <div class="over tl" style="right:66px">${steel ? '<span class="tag">Steel frame</span>' : '<div class="chips scroll" id="floors3" aria-label="Floors"></div>'}</div>
    <div class="over tr" style="top:58px">${round('reset', 'Reset the view', 'fit')}${steel ? round('walls', 'Show walls with the frame', 'wall') + round('below', 'See below ground', 'layers') + round('topview', 'Look from above', 'grid') : round('xray', 'See through the outer walls', 'eye') + round('inside', 'Look from inside', 'room') + round('night', 'Evening light', 'moon') + round('roof', 'Lift the roof off', 'layers')}${round('full', 'Larger view', 'full')}</div>
    <div class="navpad" id="navpad" role="group" aria-label="Look around">${[['left', '⟲', 'Turn view left'], ['up', '▲', 'Look from higher'], ['right', '⟳', 'Turn view right'], ['panleft', '←', 'Slide left'], ['down', '▼', 'Look from lower'], ['panright', '→', 'Slide right'], ['in', '+', 'Zoom in'], ['panup', '↑', 'Slide up'], ['out', '−', 'Zoom out'], ['front', 'Front', 'See the front'], ['pandown', '↓', 'Slide down'], ['corner', 'Fit', 'See the whole building']].map(([k, t, l]) => `<button type="button" data-nav="${k}" aria-label="${l}" title="${l}">${t}</button>`).join('')}</div>
    <div class="strip" id="strip" hidden></div>
    <div class="strip" id="filmbar" hidden><div><span id="filmlabel"></span><button class="pill sm red" data-f="stop">${icon('stop', 16)}Stop</button></div></div>
    <div class="dock" id="dock" role="toolbar" aria-label="${steel ? 'Steel tools' : 'View and edit tools'}">${TOOLS.map(([k, l, i]) => `<button data-tool="${k}" aria-pressed="false">${icon(i, 21)}<span>${l}</span></button>`).join('')}</div>
    </div><div class="panel" id="panel"></div></div>`;
  const work = $('.work', root), panel = $('#panel', root), box = $('#stagebox', root);
  const wanted = !steel && app.nextView; app.nextView = null; // another screen may ask for a particular view
  let v = null, view = wanted || 'corner', level = null, filming = false, photo = null, full = false, seconds = 20, dead = false, seen = false, kept = null;
  try { v = app.viewer(); } catch (e) { box.innerHTML = `<div class="nogl"><p>3D could not start on this device.</p><p class="note">The floor plans, drawings, costs and documents still work.</p></div>`; panel.hidden = true; $$('.over,.dock', root).forEach(o => o.hidden = true); return { update() {}, destroy() { dead = true; }, header: () => ({}) }; }
  box.appendChild(app.stage);
  const st = { tool: steel ? 'select' : 'look', sel: null, choice: { door: 'door', window: 'window', wall: 'brick', furn: 'table4', stair: 'dog' }, group: 'Seating', open: {} };
  if (steel) { kept = {}; for (const k of ['structure', 'landscape', 'furniture', 'floor', 'solo', 'explode', 'roofOff', 'xray', 'photo', 'eye', 'names', 'below']) kept[k] = v.opt[k]; Object.assign(v.opt, { structure: true, landscape: false, furniture: false, floor: null, solo: false, explode: 0, roofOff: false, xray: false, photo: false, eye: null, names: false, below: false }); app.after3d(); }
  const editing = () => st.tool !== 'look';
  const opt = () => v.opt;
  const look = () => v.setView(view);
  const rebuild = (reframe) => { stopFilm(); app.rebuild3d(); if (reframe) look(); else v.draw(); };
  function stopFilm() { if (filming) v.stopFilm(); }
  // A chosen floor is shown alone and cut open; from inside, the whole building stands at full height.
  function setFloorOpts() {
    if (steel) return;
    const o = opt(), alone = level != null && view !== 'inside';
    Object.assign(o, { floor: alone ? level : null, solo: alone, eye: level, explode: level != null ? 0 : o.explode });
    if (level != null) o.photo = false;
  }
  function showFloor(f) {
    const had = level; level = f; touch.cancel(); st.sel = null;
    if (view !== 'inside') { if (f == null) view = 'corner'; else if (had == null || !['floor', 'top', 'axo'].includes(view)) view = 'floor'; }
    setFloorOpts(); rebuild(true);
  }

  // ---------- editing ----------
  const select = (s, quiet) => { st.sel = s; if (!quiet) { paint(); touch.mark(); } };
  const touch = makeTouch(app, { v, box, mode, active: () => editing() && !filming, tool: () => st.tool, level: () => level, sel: () => st.sel, select,
    choice: () => st.choice[st.tool], needLevel: () => level ?? 0, repaint: () => paint(), done: () => { st.tool = 'select'; paint(); } });
  const insp = makeInspector(app, { sel: () => st.sel, select, level: () => st.sel?.level ?? level ?? 0, panel: () => panel, goLevel: i => { showFloor(i); paint(); } });
  // ---------- right-click menu (mouse only; a right drag still slides the view) ----------
  let menu = null, rdown = null;
  const closeMenu = () => { menu?.remove(); menu = null; };
  function openMenu(x, y) {
    closeMenu();
    if (!steel && !['select', 'look'].includes(st.tool)) setTool('select');
    if (!steel) { if (st.tool === 'look') setTool('select'); touch.tapAt(x, y); }
    const has = a => !!panel.querySelector(`[data-a="${a}"]`);
    const list = [has('dup') && ['Copy', () => insp.action('dup')], st.sel && ['room', 'item'].includes(st.sel.t) && ['Turn 15°', () => insp.action('r15')], has('del') && ['Erase', () => insp.remove()],
      !steel && ['Push or pull', () => setTool('pull')], !steel && ['Tape measure', () => setTool('tape')], ['Fit the view', () => goNav('corner')]].filter(Boolean);
    menu = document.createElement('div'); menu.className = 'ctx';
    for (const [name, run] of list) { const q = document.createElement('button'); q.textContent = name; q.onclick = () => { closeMenu(); run(); }; menu.append(q); }
    document.body.append(menu);
    menu.style.left = Math.min(x, innerWidth - menu.offsetWidth - 6) + 'px'; menu.style.top = Math.min(y, innerHeight - menu.offsetHeight - 6) + 'px';
  }
  box.addEventListener('pointerdown', e => { closeMenu(); rdown = e.pointerType === 'mouse' && e.button === 2 ? [e.clientX, e.clientY] : null; }, true);
  box.addEventListener('pointerup', e => { if (rdown && e.button === 2 && Math.hypot(e.clientX - rdown[0], e.clientY - rdown[1]) < 5 && !filming) openMenu(e.clientX, e.clientY); rdown = null; }, true);
  box.addEventListener('contextmenu', e => e.preventDefault());
  const pad = movePad($('.view', root), { unit: app.unit, move: (ax, ay, d, first) => {
    const [fx, fz] = v.heading();
    return insp.move(ax, ay, d, first, { right: [-fz, fx], up: [fx, fz], tall: st.sel?.t === 'opening' });
  } });
  function setTool(t) {
    touch.cancel(); st.tool = t;
    if (t === 'look' || t === 'door' || t === 'window' || t === 'wall' || t === 'rect' || t === 'furn' || t === 'stair' || t === 'place' || t === 'pull' || t === 'tape' || t === 'addcol' || t === 'link') st.sel = null;
    // walls and furniture are placed on a floor, so show one
    if ((t === 'wall' || t === 'rect' || t === 'furn' || t === 'stair') && level == null) { const M = app.estimate().M, i = app.planState?.id === app.project.id ? app.planState.level : M.levels[0].stilt ? 1 : 0; showFloor(Math.min(i, M.levels.length - 1)); }
    if ((t === 'wall' || t === 'rect') && view !== 'top') { view = 'top'; setFloorOpts(); rebuild(true); }
    v.leftDrag('orbit');
    if (t !== 'look' && view === 'inside') { view = level != null ? 'floor' : 'corner'; setFloorOpts(); rebuild(true); }
    paint(); touch.mark();
  }
  function toolPanel() {
    const t = st.tool, c = st.choice, title = t => `<div class="dm" style="font-size:19px">${t}</div>`;
    const where = level != null ? esc(app.estimate().M.levels[Math.min(level, app.estimate().M.levels.length - 1)].name) : 'Whole building';
    if (t === 'select') return `${title('Select and move')}<p class="note">Tap a door, window, ventilator, wall, room, stair or piece of furniture. Drag it, or use the arrows. ${where}.</p><p class="note">To reach inner walls, pick a floor above the model or switch on the eye button.</p>`;
    if (t === 'door') return title('Add a door') + chips('door', DOORS.map(k => [k, C.OPENINGS[k][0]]), c.door) + '<p class="note">Tap any wall to put it there.</p>';
    if (t === 'window') return title('Add a window or ventilator') + chips('window', WINDOWS.map(k => [k, C.OPENINGS[k][0]]), c.window) + '<p class="note">Tap any wall. Then set its size and sill height, or drag it into place.</p>';
    if (t === 'rect') return title(`Box of walls · ${where}`) + chips('wall', Object.entries(C.WALLMATS), c.wall) + '<p class="note">Tap one corner, then the opposite corner: four walls stand up at once. Or after the first corner type width x depth, such as 12x10, and press Enter.</p>';
    if (t === 'wall') return title(`Draw walls · ${where}`) + chips('wall', Object.entries(C.WALLMATS), c.wall) + '<p class="note">Tap point after point on the floor. Each stretch is saved and stands up at once.</p>';
    if (t === 'furn') {
      const groups = [...new Set(Object.values(C.FURN).map(f => f[4])), STAIRS];
      const list = st.group === STAIRS ? ['stair', 'lift', 'ramp', 'void', 'column'].map(k => [k, C.ITEMS[k][0]]) : Object.entries(C.FURN).filter(([, f]) => f[4] === st.group).map(([k, f]) => [k, f[0]]);
      return title(`Add things · ${where}`) + chips('group', groups.map(g => [g, g]), st.group, 'scroll') + chips('furn', list, c.furn) + '<p class="note">Tap the floor to place it.</p>';
    }
    if (t === 'stair') return title(`Staircase · ${where}`) + chips('stair', Object.entries(C.STAIRS), c.stair) + '<p class="note">Tap the floor to set a staircase. Then drag it, turn it, and set its width, length and height to climb. Tap an existing staircase to work on it.</p>';
    if (t === 'place') return placePanel();
    if (t === 'pull') return title('Push or pull') + '<p class="note">Drag a wall of the main building in or out. The opposite wall stays where it is; steel, roof and costs follow. Drag the roof up or down to change the eave height.</p><p class="note">Or tap a wall, type the distance and press Enter. A minus value pushes in.</p>';
    if (t === 'tape') return title('Tape measure') + '<p class="note">Tap one point, then another. It catches corners (green) and middles (blue).</p>';
    if (t === 'addcol') return title('Add a steel column') + '<p class="note">Tap the floor or the roof where the new column should stand. A transfer beam is added where it is needed.</p>';
    return title('Connect two points') + '<p class="note">Dots mark the tops and feet of the columns and the ends of beams. Tap one dot, then another: a new steel member joins them. You can also tap anywhere along a column or beam.</p>';
  }
  // the building on its land: which way the front faces, and where it stands
  const BEARINGS = [[0, 'North'], [90, 'East'], [180, 'South'], [270, 'West']];
  const facing = () => { const M = app.estimate().M, [x, z] = [0, 1], a = M.frame.plot(0, 0), b = M.frame.plot(x, z); return ((app.S.north + Math.atan2(b.x - a.x, b.y - a.y) * 180 / Math.PI) % 360 + 360) % 360; };
  function placePanel() {
    if (app.S.mainOn === false) return '<div class="dm" style="font-size:19px">Front and position</div><p class="note">The main building is off. Tap a room with Select and drag it.</p>';
    const now = facing(), near = BEARINGS.find(([b]) => Math.abs(((now - b + 540) % 360) - 180) < 1), b = (p, l) => `<button class="pill sm" data-p="${p}">${l}</button>`;
    return `<div class="dm" style="font-size:19px">Front and position</div><p class="note">The front faces <b>${near ? near[1] : Math.round(now) + '°'}</b>.</p>
      <div class="label">Make the front face</div><div class="row">${BEARINGS.map(([d, l]) => b('face:' + d, l)).join('')}</div>
      <div class="label">Turn</div><div class="row">${b('turn:15', '⟲ 15°')}${b('turn:-15', '⟳ 15°')}${b('turn:90', 'Turn 90°')}</div>
      <div class="label">Move on the plot (${app.unit() === 'ft' ? '1 ft' : '0.5 m'} a press)</div><div class="row">${b('move:-1,0', '← Left')}${b('move:1,0', 'Right →')}${b('move:0,1', '↑ Back')}${b('move:0,-1', '↓ Forward')}</div>
      <label class="switch"><span>Keep inside the plot setbacks</span><input type="checkbox" data-keep ${app.S.keepInside ? 'checked' : ''}><i></i></label>
      <p class="note">Left, right, back and forward are as seen facing the front of the building. Arrange the plot itself on the Site screen.</p>`;
  }
  function place(cmd) {
    const [kind, val] = cmd.split(':'), s = app.S, M = app.estimate().M, F = M.frame, from = { x: F.cx, y: F.cy, rot: F.ang * 180 / Math.PI }, to = { ...from };
    if (kind === 'face') to.rot += ((facing() - +val + 540) % 360) - 180;
    if (kind === 'turn') to.rot += +val;
    if (kind === 'move') { const [ax, ay] = val.split(',').map(Number), d = app.unit() === 'ft' ? .3048 : .5, a = F.plot(0, 0), p = F.plot(ax * d, -ay * d); to.x += p.x - a.x; to.y += p.y - a.y; }
    const held = C.keepIn(s, from, to);
    if (Math.abs(held.x - from.x) < .002 && Math.abs(held.y - from.y) < .002 && Math.abs(held.rot - from.rot) < .01) { if (Math.abs(to.rot - from.rot) > .01 || kind === 'move') toast('No room inside the setbacks. Untick "Keep inside the plot setbacks", or make the building smaller.'); return; }
    const turn = held.rot - from.rot, dx = held.x - from.x, dy = held.y - from.y, co = Math.cos(F.ang), si = Math.sin(F.ang);
    app.set(ops.moveMain(s, M, dx, dy, turn)); v.follow(turn, dx * co + dy * si, -(-dx * si + dy * co)); v.draw(); paint();
  }
  // footings and tie beams have their own panel wherever they are tapped
  const under = () => ['footing', 'tie'].includes(st.sel?.t);
  const forSteel = () => under() || steel && !(st.sel && ['column', 'item'].includes(st.sel.t));
  function editPanel() {
    let html = null;
    if (st.sel) { html = under() || steel && ['bay', 'steel', 'member', 'rbeam', 'rlink', 'rframe'].includes(st.sel.t) ? steelPanel(app, st.sel, st.open) : insp.html(); if (html == null) st.sel = null; }
    if (st.sel) return html;
    return steel ? (st.tool === 'select' ? steelPanel(app, null, st.open) : toolPanel()) : toolPanel();
  }
  function paintChrome() {
    $$('#dock [data-tool]', root).forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === st.tool));
    const el = $('#strip', root), n = touch.points;
    const hint = filming ? '' : st.tool === 'wall' ? (n ? n === 1 ? 'Tap the next point' : `${n} points · saved` : 'Tap where the wall starts') : st.tool === 'rect' ? 'Tap two opposite corners' : st.tool === 'door' || st.tool === 'window' ? (st.sel ? '' : 'Tap a wall') : st.tool === 'link' ? (touch.linking ? 'Tap the second point' : 'Tap the first point') : st.tool === 'addcol' ? 'Tap to stand a column' : '';
    el.hidden = !hint; $('.view', root).classList.toggle('raised', !!hint);
    put(el, hint ? `<div><span>${hint}</span>${n ? `<button class="pill sm" data-s="back" aria-label="Remove the last point">${icon('undo', 16)}</button><button class="pill sm red" data-s="finish">Finish</button>` : ''}<button class="pill sm" data-s="done">Done</button></div>` : '');
    const name = editing() && !filming && st.sel && insp.padName(); if (name) pad.show(name); else pad.hide();
  }
  function paint() {
    const M = app.estimate().M, o = opt();
    if (!steel) put($('#floors3', root), `<button class="chip" data-floor="" aria-pressed="${level == null}">Whole building</button>` + M.levels.map((l, i) => `<button class="chip" data-floor="${i}" aria-pressed="${level === i}">${esc(l.short || l.name)}</button>`).join(''));
    const press = (k, on) => $(`.over [data-v=${k}]`, root)?.setAttribute('aria-pressed', !!on);
    press('below', o.below); press('night', o.night); press('roof', o.roofOff); press('inside', view === 'inside'); press('xray', o.xray); press('walls', !o.structure); press('topview', view === 'top');
    if (editing()) { put(panel, editPanel()); paintChrome(); return; }
    paintChrome();
    const sw = (k, l) => `<label class="switch"><span>${l}</span><input type="checkbox" id="o_${k}" data-o="${k}" ${o[k] ? 'checked' : ''}><i></i></label>`;
    const range = (k, label, min, max, step, val, shown) => `<label><span class="fieldlabel">${label}: <b id="r_${k}">${shown}</b></span><input type="range" id="o_${k}" data-o="${k}" min="${min}" max="${max}" step="${step}" value="${val}"></label>`;
    put(panel, `${level != null ? `<p class="note"><b>${esc(M.levels[Math.min(level, M.levels.length - 1)].name)}</b>${view === 'inside' ? ', seen from inside.' : ' shown on its own and cut open at 1.5 m. Pinch to zoom, drag to turn.'}</p>` : ''}
      <div class="chips scroll" data-chips="view">${(level != null ? [['floor', 'Floor'], ['top', 'Top'], ['axo', 'Axon'], ['inside', 'Inside']] : VIEWS.filter(([k]) => k !== 'around' || app.S.surround.list.length)).map(([k, l]) => `<button class="chip" data-v="${k}" aria-pressed="${view === k}">${l}</button>`).join('')}</div>
      <p class="note keys">Keys: Space select · P pull · T tape · L wall · R box of walls · Ctrl+C copy · D door · N window · M move · Q turn · E erase · O orbit · H pan · Z zoom · Shift+Z fit. Middle drag orbits, with Shift it slides.</p><div class="label">Look</div>${chips('style', [['real', 'Materials'], ['white', 'White model'], ['lines', 'Line drawing']], o.style)}
      <div class="grid2">${sw('names', 'Room names')}${sw('furniture', 'Furniture')}${level == null ? sw('landscape', 'Landscape and surroundings') : ''}${sw('services', 'Lights, fans and services')}${sw('structure', 'Steel frame only')}</div>
      <details class="fold" data-fold="film" ${open.film ? 'open' : ''}><summary>Building video</summary><div class="in"><p class="note">The building goes up in site order: foundations, steel columns and beams, floors, roof, walls, openings, fittings, landscape.</p>${chips('seconds', [[12, '12 s'], [20, '20 s'], [35, '35 s']], seconds)}<div class="row"><button class="pill solid sm" data-a="play">${icon('play', 18)}Play</button><button class="pill red sm" data-a="record" ${v.canRecord() ? '' : 'disabled'}>${icon('record', 18)}Record and save</button></div>${v.canRecord() ? '' : '<p class="note">This device can play the sequence but cannot record it. Use the screen recorder while it plays.</p>'}</div></details>
      <details class="fold" data-fold="light" ${open.light ? 'open' : ''}><summary>Sun and floors</summary><div class="in">${sw('sun', 'Real sun position for this site')}${o.sun ? range('month', 'Month', 1, 12, 1, o.month, MONTHS[o.month - 1]) + range('hour', 'Time', 6, 18.5, .5, o.hour, clock(o.hour)) : ''}${M.levels.length > 1 && level == null ? range('explode', 'Pull the floors apart', 0, 1, .05, o.explode, Math.round(o.explode * 100) + '%') : ''}</div></details>
      <details class="fold" data-fold="pic" ${open.pic ? 'open' : ''}><summary>Pictures and site photo</summary><div class="in"><div class="row"><button class="pill sm solid" data-a="save">${icon('camera', 18)}Save picture</button><label class="file sm">${photo ? 'Change photo' : 'Place on a site photo'}<input type="file" id="photo" accept="image/*"></label>${photo ? '<button class="pill sm" data-a="nophoto">Remove photo</button>' : ''}</div>${photo ? range('fov', 'Lens (match the photo)', 15, 80, 1, Math.round(v.camera.fov || 40), '') + '<p class="note">Drag to turn, pinch to size and drag with two fingers to slide the building into place on the photo.</p>' : ''}</div></details>`);
  }
  const open = { film: false, light: false, pic: false };

  async function play(record) {
    if (filming) return;
    filming = true; touch.mark(); paintChrome(); const bar = $('#filmbar', root), label = $('#filmlabel', root); bar.hidden = false; label.textContent = record ? 'Preparing the recording…' : 'Starting…';
    const wasView = view;
    try {
      const blob = await v.film({ seconds, record, title: app.S.project, brand: app.store.settings.brand, onFrame: (p, l) => { label.textContent = `${record ? 'Recording' : 'Playing'} ${Math.min(100, Math.round(p * 100))}% · ${l || 'Completed'}`; } });
      if (record && blob && blob.size > 1000) { label.textContent = 'Saving the video…'; const r = await saveFile(`${safeName(app.S.project)}_build_video.${/mp4/.test(blob.type) ? 'mp4' : 'webm'}`, blob); toast(r.msg); }
      else if (record && blob) toast('The recording came out empty on this device. Use the screen recorder while it plays.');
    } catch (e) { console.warn(e); toast(e.message || 'The video could not be made on this device.'); }
    filming = false; if (dead) return; bar.hidden = true; view = wasView; app.rebuild3d(); paint();
  }
  async function savePicture() {
    stopFilm(); v.draw();
    const src = v.renderer.domElement, c = document.createElement('canvas'); c.width = src.width; c.height = src.height; const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    if (photo) { const k = Math.max(c.width / photo.width, c.height / photo.height); g.drawImage(photo, (c.width - photo.width * k) / 2, (c.height - photo.height * k) / 2, photo.width * k, photo.height * k); }
    g.drawImage(src, 0, 0);
    const u = Math.max(11, c.width / 70); g.font = `500 ${u}px 'Space Grotesk',sans-serif`; const t = `${app.S.project} · ${app.store.settings.brand} · concept view`, w = g.measureText(t).width;
    g.fillStyle = 'rgba(0,0,0,.7)'; g.beginPath(); g.roundRect(u, c.height - u * 3.1, w + u * 2.6, u * 2.1, u * 1.05); g.fill(); g.fillStyle = '#d71921'; g.beginPath(); g.arc(u * 2, c.height - u * 2.05, u * .35, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillText(t, u * 2.8, c.height - u * 1.7);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/png')); if (!blob) return toast('The picture could not be made.');
    const r = await saveFile(`${safeName(app.S.project)}_${view}${level != null ? '_floor' + level : ''}.png`, blob); toast(r.msg);
  }

  panel.addEventListener('click', e => {
    if (editing()) {
      const p = e.target.closest('[data-p]'); if (p) return place(p.dataset.p);
      if (forSteel() && steelEvent(app, st.sel, e, select, paint)) return;
      if (e.target.closest('[data-a=deselect]')) return select(null);
      if (insp.click(e)) return;
      const c = e.target.closest('[data-chips] [data-v]');
      if (c) { const name = c.parentElement.dataset.chips, val = c.dataset.v; if (name === 'group') { st.group = val; st.choice.furn = val === STAIRS ? 'stair' : Object.entries(C.FURN).find(([, f]) => f[4] === val)[0]; } else if (name in st.choice) { touch.cancel(); st.choice[name] = val; } paint(); touch.mark(); }
      return;
    }
    const c = e.target.closest('[data-chips] [data-v]');
    if (c) { const name = c.parentElement.dataset.chips, val = c.dataset.v; stopFilm();
      if (name === 'view') { view = val; setFloorOpts(); rebuild(true); }
      if (name === 'style') { opt().style = val; rebuild(); }
      if (name === 'seconds') seconds = +val;
      return paint(); }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'play') play(false); if (a === 'record') play(true); if (a === 'save') savePicture();
    if (a === 'nophoto') { photo = null; app.stage.style.backgroundImage = ''; opt().photo = false; v.setFov(36); rebuild(true); paint(); }
  });
  panel.addEventListener('input', e => {
    if (editing()) return;
    const k = e.target.dataset.o; if (!k || e.target.type !== 'range') return; const val = +e.target.value, out = $('#r_' + k, panel);
    if (k === 'fov') return v.setFov(val);
    stopFilm(); opt()[k] = val; if (out) out.textContent = k === 'month' ? MONTHS[val - 1] : k === 'hour' ? clock(val) : Math.round(val * 100) + '%';
    panel._h = null; cancelAnimationFrame(panel._raf); panel._raf = requestAnimationFrame(() => rebuild(k === 'explode'));
  });
  panel.addEventListener('change', async e => {
    if (e.target.matches('[data-keep]')) return app.set({ keepInside: e.target.checked }); if (editing()) { if (forSteel() && steelEvent(app, st.sel, e, select, paint)) return; insp.change(e); return; }
    if (e.target.id === 'photo') { const f = e.target.files[0]; if (!f) return; try { const url = await readFile(f); photo = await loadImage(url); app.stage.style.backgroundImage = `url("${url}")`; level = null; view = 'corner'; setFloorOpts(); opt().photo = true; rebuild(true); open.pic = true; paint(); } catch { toast('That photo could not be read. Try a JPG or PNG.'); } return; }
    const k = e.target.dataset.o; if (!k || e.target.type !== 'checkbox') return; opt()[k] = e.target.checked; rebuild(); paint();
  });
  panel.addEventListener('toggle', e => { const k = e.target.dataset?.fold; if (k) (editing() ? st.open : open)[k] = e.target.open; }, true);
  $('#dock', root).addEventListener('click', e => { const t = e.target.closest('[data-tool]')?.dataset.tool; if (!t) return; stopFilm(); setTool(t === st.tool && t !== 'select' ? (steel ? 'select' : 'look') : t); });
  $('#strip', root).addEventListener('click', e => { const a = e.target.closest('[data-s]')?.dataset.s; if (a === 'finish') touch.endLine(); if (a === 'back') touch.backPoint(); if (a === 'done') setTool('select'); });
  $('#floors3', root)?.addEventListener('click', e => {
    const c = e.target.closest('[data-floor]'); if (!c) return; stopFilm(); showFloor(c.dataset.floor === '' ? null : +c.dataset.floor); paint();
  });
  $('.over.tr', root).addEventListener('click', e => {
    const k = e.target.closest('[data-v]')?.dataset.v; if (!k) return; stopFilm();
    if (k === 'reset') { view = level != null ? 'floor' : 'corner'; setFloorOpts(); rebuild(true); }
    if (k === 'inside') { view = view === 'inside' ? (level != null ? 'floor' : 'corner') : 'inside'; setFloorOpts(); rebuild(true); }
    if (k === 'night') { opt().night = !opt().night; rebuild(true); }
    if (k === 'roof') { opt().roofOff = !opt().roofOff; if (opt().roofOff && view === 'corner') view = 'aerial'; if (!opt().roofOff && view === 'aerial' && level == null) view = 'corner'; rebuild(true); }
    if (k === 'xray') { opt().xray = !opt().xray; rebuild(); }
    if (k === 'walls') { const show = opt().structure; Object.assign(opt(), { structure: !show, xray: show }); rebuild(); }
    if (k === 'below') { opt().below = !opt().below; rebuild(); }
    if (k === 'topview') { view = view === 'top' ? 'corner' : 'top'; rebuild(true); }
    if (k === 'full') { full = !full; panel.hidden = full; work.style.gridTemplateColumns = full ? '1fr' : ''; work.style.gridTemplateRows = full ? '1fr' : ''; e.target.closest('button').setAttribute('aria-pressed', full); requestAnimationFrame(() => { v.resize(); look(); }); }
    paint(); touch.mark();
  });
  const goNav = k => { if (filming) return; if (k === 'front' || k === 'corner') { view = level != null && k === 'corner' ? 'floor' : k; setFloorOpts(); rebuild(true); paint(); } else v.nav(k); };
  $('#navpad', root).addEventListener('click', e => { const k = e.target.closest('[data-nav]')?.dataset.nav; if (k) goNav(k); });
  $('#filmbar', root).addEventListener('click', e => { if (e.target.closest('[data-f=stop]')) v.stopFilm(); });
  // a change of shape of the window needs the building framed again
  let shape = ''; const watch = new ResizeObserver(() => { const s = window.innerWidth > window.innerHeight ? 'wide' : 'tall'; if (shape && s !== shape && !filming && !photo) requestAnimationFrame(() => { v.resize(); look(); }); shape = s; });
  watch.observe(box);

  return {
    update() {
      if (dead) return;
      const M = app.estimate().M, first = app.fresh3d, ask = !steel && app.show3d; app.show3d = null;
      if (first) { view = wanted || 'corner'; level = null; app.fresh3d = false; }
      else if (!seen && !steel) { level = opt().floor ?? null; if (level != null) view = 'floor'; }
      if (ask) { level = ask.level; view = 'floor'; }
      if (level != null && level >= M.levels.length) { level = null; view = 'corner'; }
      if (level != null) setFloorOpts(); else if (ask) setFloorOpts();
      // the panel is filled first, so that the building is framed in the space that is really left
      app.sync3d(); paint(); v.resize();
      if (first || !seen || ask) { look(); seen = true; } else v.draw();
      touch.mark();
    },
    destroy() { dead = true; closeMenu(); watch.disconnect(); stopFilm(); touch.destroy(); pad.destroy(); app.stage.style.backgroundImage = ''; if (photo) { opt().photo = false; v.setFov(36); app.after3d(); } if (kept) { Object.assign(opt(), kept); app.after3d(); } app.park(); },
    back() {
      if (filming) { v.stopFilm(); return true; }
      if (touch.points) { touch.endLine(); return true; }
      if (st.sel) { select(null); return true; }
      if (st.tool !== (steel ? 'select' : 'look')) { setTool(steel ? 'select' : 'look'); return true; }
      if (level != null) { $('[data-floor=""]', root).click(); return true; }
      return false;
    },
    key(e) {
      if ((e.ctrlKey || e.metaKey) && ['c', 'd'].includes(e.key.toLowerCase()) && st.sel && !String(getSelection())) { e.preventDefault(); return void insp.action('dup'); }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const arrows = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }[e.key];
      if (!filming && touch.sketch.typeKey(e)) return;
      const k = e.key.toLowerCase();
      if (k === 'z') { e.preventDefault(); if (e.shiftKey) return goNav('corner'); setTool('look'); return v.leftDrag('zoom'); }
      if (k === 'o' || k === 'h') { e.preventDefault(); setTool('look'); return v.leftDrag(k === 'h' ? 'pan' : 'orbit'); }
      const tool = !steel && { ' ': 'select', m: 'select', p: 'pull', t: 'tape', l: 'wall', r: 'rect', d: 'door', n: 'window' }[k];
      if (tool) { e.preventDefault(); return setTool(tool); }
      if (k === 'q' && st.sel) { e.preventDefault(); return void insp.action('r15'); }
      if (k === 'e' && st.sel) { e.preventDefault(); return void insp.remove(); }
      const pan = { '+': 'in', '=': 'in', '-': 'out' }[k] || arrows && (e.shiftKey ? 'pan' + arrows : !(editing() && st.sel) && arrows);
      if (pan) { e.preventDefault(); return goNav(pan); }
      if (!editing()) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && st.sel) { e.preventDefault(); if (st.sel.t === 'member') { const id = st.sel.id; select(null); app.set({ steel: C.steelOps.removeMember(app.S, id) }); } else if (st.sel.t === 'rlink') { const id = st.sel.id; select(null); app.set({ rframe: frameOps.removeLink(app.S, id) }); } else if (st.sel.t === 'rbeam') { const key = st.sel.key; select(null); app.set({ rframe: frameOps.removeBeam(app.S, key) }); } else if (under()) removeFound(app, st.sel, select); else insp.remove(); }
      if (e.key === 'Enter') touch.endLine();
      if (e.key === 'Escape') { closeMenu(); setTool('look'); }
      const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
      if (way && st.sel) { e.preventDefault(); const [fx, fz] = v.heading(); insp.move(...way, app.unit() === 'ft' ? .0254 : .025, true, { right: [-fz, fx], up: [fx, fz], tall: st.sel.t === 'opening' }); }
    },
    header: () => ({}),
  };
}
