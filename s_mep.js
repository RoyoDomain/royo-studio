// Services layouts on screen: pick a layout and a floor, tap a symbol and drag it, or add new ones.
import { MEP, POINTS, RUNS, pointsFor, tally, keepPoints, mark } from './mep.js';
import { services as sheet, makeFmt } from './drawings.js';
import { Drawing, toSVG } from './cad.js';
import { newId } from './blocks.js';
import { $, esc, icon, toast, put } from './ui.js';

const ZOOM = [1, 1.6, 2.4, 3.6, 5];

export function mepPane(app, box) {
  let sel = null, arm = '', zoom = 0, drag = null, drawn = '', scroll = [0, 0], fitted = 0;
  const S = () => app.S;
  let kind = app.mepKind || 'elec', level = app.mepLevel || 0;
  const key = () => `${kind}:${level}`;

  // a small picture of a symbol, for buttons and the list of counts
  const icons = new Map();
  function pic(t) {
    const k = kind + t; if (!icons.has(k)) { const D = new Drawing('', 1); D.u = .01; mark(D, kind, t, 0, 0); D.box = [-.2, -.13, .2, .13]; icons.set(k, toSVG(D, { background: null, cls: 'mesym' })); }
    return icons.get(k);
  }
  // change the layout of this floor; the first change keeps a copy of the automatic one
  function change(fn) {
    const e = app.estimate(), list = pointsFor(S(), e, level, kind).list.map(p => ({ ...p }));
    const picked = fn(list, list.find(p => p.id === sel));
    if (picked === false) return;
    const kept = keepPoints(e, list);
    sel = picked ? kept[list.indexOf(picked)]?.id ?? null : null;
    app.set({ mep: { own: { ...S().mep.own, [key()]: kept } } });
  }

  function html() {
    const e = app.estimate(), M = e.M, F = makeFmt(app.unit());
    level = Math.max(0, Math.min(level, M.levels.length - 1));
    const T = tally(S(), e, level, kind), p = T.list.find(q => q.id === sel);
    if (!p) sel = null;
    const chip = (attr, v, label, on) => `<button class="chip" data-${attr}="${v}" aria-pressed="${on}">${label}</button>`;
    const step = app.unit() === 'ft' ? '6 in' : '0.1 m';
    const water = p && (kind === 'drain' && p.t === 'out' ? ['Takes soil (WC or urinal)', ['wc', 'wc_in', 'urinal'].includes(p.f)] : kind === 'plumb' && p.t === 'tap' ? ['Needs hot water too', !['wc', 'wc_in', 'urinal', 'tap', 'trough'].includes(p.f)] : null);
    return `<div class="tile mebox">
        <div class="chips scroll">${Object.entries(MEP).map(([k, [name]]) => chip('mk', k, name, kind === k)).join('')}</div>
        ${M.levels.length > 1 ? `<div class="chips scroll">${M.levels.map((l, i) => chip('ml', i, esc(l.name), level === i)).join('')}</div>` : ''}
        <div class="label">${arm ? `Tap the plan to place: ${POINTS[kind][arm]}` : p ? 'Drag the ringed symbol to move it' : 'Tap a symbol to choose it'}</div>
        <div class="meplan${arm ? ' arm' : ''}" id="meplan"></div>
        <div class="row spread"><div class="row"><button class="round" data-me="out" aria-label="Zoom out" ${zoom ? '' : 'disabled'}>−</button><button class="round" data-me="in" aria-label="Zoom in" ${zoom < ZOOM.length - 1 ? '' : 'disabled'}>+</button></div><span class="mono small">${T.own ? 'Edited by you' : 'Placed automatically'}</span></div>
      </div>
      ${p ? `<div class="tile mesel"><div class="row spread"><b>${esc(POINTS[kind][p.t])}</b><button class="pill sm ghost" data-me="done">Done</button></div>
          <div class="mepad"><span></span><button class="pill" data-nudge="0,-1" aria-label="Move up">▲</button><span></span><button class="pill" data-nudge="-1,0" aria-label="Move left">◀</button><span class="mono small">${step}</span><button class="pill" data-nudge="1,0" aria-label="Move right">▶</button><span></span><button class="pill" data-nudge="0,1" aria-label="Move down">▼</button><span></span></div>
          ${water ? `<label class="switch"><input type="checkbox" data-me="water" ${water[1] ? 'checked' : ''}><span>${water[0]}</span></label>` : ''}
          <div class="two"><button class="pill" data-me="copy">Duplicate</button><button class="pill red" data-me="del">Delete</button></div></div>` : ''}
      <div class="tile"><div class="label">Add to this floor</div><div class="meadd">${Object.entries(POINTS[kind]).map(([t, name]) => `<button class="chip" data-add="${t}" aria-pressed="${arm === t}">${pic(t)}<span>${name}</span></button>`).join('')}</div>${arm ? '<div class="row"><button class="pill solid" data-me="stop">Finished adding</button></div>' : ''}</div>
      <div class="cols"><div class="tile"><div class="label">On this floor</div>${T.list.length ? `<dl class="melist">${Object.entries(POINTS[kind]).filter(([t]) => T.count[t]).map(([t, name]) => `<div><dt>${pic(t)}${name}</dt><dd>${T.count[t]}</dd></div>`).join('')}${Object.entries(T.len).map(([t, m]) => `<div><dt>${esc(RUNS[t][0])}, plan length</dt><dd>${F.len(m).replace(/ \[.*/, '')}</dd></div>`).join('')}${kind === 'elec' ? `<div><dt>Circuits</dt><dd>${T.circuits.length}</dd></div>` : ''}</dl>` : '<p class="note">Nothing is placed on this floor for this layout. Add points above.</p>'}</div>
        <div class="tile status"><b class="mono">LAYOUT ONLY: NOT CHECKED</b>${kind === 'plumb' || kind === 'drain' ? '<p class="note">Water points follow the toilets, sinks and wet rooms drawn on the Plan screen. Draw them there first.</p>' : ''}<p class="note">Positions and routes are for planning and discussion. Cable, pipe and duct sizes, loads, slopes and approvals need qualified engineers. The cost sheet keeps its planning allowances and does not count these points.</p>
          <div class="row">${T.own ? '<button class="pill sm" data-me="auto">Back to automatic</button>' : ''}<button class="pill sm solid" data-me="sheets">Open drawing sheets</button></div></div></div>`;
  }

  function plan() {
    const host = $('#meplan', box); if (!host || !host.clientWidth) return;
    const e = app.estimate(), stamp = `${app.version}:${key()}:${app.unit()}`;
    if (!host.firstChild || drawn !== stamp) {
      drawn = stamp; const D = sheet(S(), e, kind, level, { unit: app.unit(), bare: true });
      host.innerHTML = toSVG(D); host._points = pointsFor(S(), e, level, kind).list; host._u = D.u;
    }
    const svg = host.firstElementChild, [, , w, h] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
    // on a short screen the plan keeps a usable width and scrolls up and down
    fitted = Math.min(host.clientWidth, Math.max(host.clientHeight * w / h, host.clientWidth * .6));
    const wide = fitted * ZOOM[zoom]; svg.setAttribute('width', wide); svg.setAttribute('height', wide * h / w);
    // ring round the chosen symbol
    svg.querySelector('.mering')?.remove();
    const p = host._points.find(q => q.id === sel);
    if (p) { const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); c.setAttribute('class', 'mering'); c.setAttribute('cx', p.x); c.setAttribute('cy', p.z); c.setAttribute('r', Math.max(host._u * 15, 22 * w / wide)); svg.append(c); }
    host.scrollLeft = scroll[0]; host.scrollTop = scroll[1];
    host.onscroll = () => { scroll = [host.scrollLeft, host.scrollTop]; };
  }
  function paint() { put(box, html()); plan(); requestAnimationFrame(plan); }
  const again = () => { box._h = null; paint(); };

  // where a finger is, in model metres, and how many metres one screen pixel covers
  function where(ev) {
    const svg = ev.target.closest?.('#meplan')?.firstElementChild; if (!svg) return null;
    const m = svg.getScreenCTM(); if (!m) return null; const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(m.inverse());
    return { x: q.x, z: q.y, px: 1 / m.a, svg, host: svg.parentElement };
  }
  const nearest = (at, reach) => at.host._points.reduce((best, p) => { const d = Math.hypot(p.x - at.x, p.z - at.z); return d <= reach * at.px && (!best || d < best.d) ? { p, d } : best; }, null)?.p;
  const snap = v => Math.round(v * 20) / 20;

  function click(ev) {
    const b = ev.target.closest('button, input[data-me]');
    if (b) {
      const d = b.dataset;
      if (d.mk) { kind = app.mepKind = d.mk; sel = null; arm = ''; scroll = [0, 0]; return again(); }
      if (d.ml != null) { level = app.mepLevel = +d.ml; sel = null; scroll = [0, 0]; return again(); }
      if (d.add) { arm = arm === d.add ? '' : d.add; sel = null; again(); if (arm) $('#meplan', box)?.scrollIntoView({ block: 'center' }); return; }
      if (d.nudge) { const [i, k] = d.nudge.split(',').map(Number), step = app.unit() === 'ft' ? .1524 : .1; return change((list, p) => { if (!p) return false; p.x += i * step; p.z += k * step; return p; }); }
      if (d.me === 'in' || d.me === 'out') {
        const host = $('#meplan', box), was = ZOOM[zoom]; zoom = Math.max(0, Math.min(ZOOM.length - 1, zoom + (d.me === 'in' ? 1 : -1)));
        // keep the middle of the view, or the chosen symbol, where it is
        const r = ZOOM[zoom] / was, cx = host.scrollLeft + host.clientWidth / 2, cy = host.scrollTop + host.clientHeight / 2; scroll = [Math.max(0, cx * r - host.clientWidth / 2), Math.max(0, cy * r - host.clientHeight / 2)]; return again();
      }
      if (d.me === 'done') { sel = null; return again(); }
      if (d.me === 'stop') { arm = ''; return again(); }
      if (d.me === 'copy') return change((list, p) => { if (!p) return false; if (list.length >= 500) { toast('This floor is full.'); return false; } const q = { ...p, id: newId(), x: p.x + .5, z: p.z + .5 }; list.push(q); return q; });
      if (d.me === 'del') { change((list, p) => { if (!p) return false; list.splice(list.indexOf(p), 1); return null; }); return toast('Removed.', [{ label: 'Undo', run: () => app.undo() }]); }
      if (d.me === 'water') { const on = b.checked; return change((list, p) => { if (!p) return false; p.f = kind === 'drain' ? (on ? 'wc' : 'basin') : (on ? 'basin' : 'tap'); return p; }); }
      if (d.me === 'auto') { const own = { ...S().mep.own }; delete own[key()]; sel = null; app.set({ mep: { own } }); return toast('Automatic layout restored.', [{ label: 'Undo', run: () => app.undo() }]); }
      if (d.me === 'sheets') { app.go('deliver', 'drawings'); return; }
      return;
    }
    const at = where(ev); if (!at) return;
    if (at.moved) return;
    if (arm) { const t = arm; if (at.host._points.length >= 500) return toast('This floor is full.'); return change(list => { list.push({ id: newId(), t, x: snap(at.x), z: snap(at.z) }); return null; }); }
    const p = nearest(at, 26); if ((p?.id ?? null) !== sel) { sel = p?.id ?? null; again(); }
  }
  // only the chosen symbol can be dragged, so scrolling the plan never moves anything by accident
  const onChosen = at => { const p = at && sel && !arm && at.host._points.find(q => q.id === sel); return p && Math.hypot(p.x - at.x, p.z - at.z) <= 30 * at.px ? p : null; };
  function down(ev) {
    const at = where(ev), p = onChosen(at); if (!p || drag) return;
    drag = { id: ev.pointerId, p, svg: at.svg, from: [ev.clientX, ev.clientY], dx: p.x - at.x, dz: p.z - at.z, to: null };
    try { at.host.setPointerCapture(ev.pointerId); } catch {} ev.preventDefault();
  }
  function move(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    if (!drag.to && Math.hypot(ev.clientX - drag.from[0], ev.clientY - drag.from[1]) < 6) return;
    const q = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(drag.svg.getScreenCTM().inverse()); drag.to = [snap(q.x + drag.dx), snap(q.y + drag.dz)];
    const ring = drag.svg.querySelector('.mering'); ring?.setAttribute('cx', drag.to[0]); ring?.setAttribute('cy', drag.to[1]); ring?.classList.add('moving');
  }
  let justDragged = 0;
  function up(ev) {
    if (!drag || ev.pointerId !== drag.id) return; const d = drag; drag = null;
    if (!d.to) return;
    justDragged = Date.now();
    if (ev.type === 'pointercancel') { drawn = ''; return again(); }
    change((list, p) => { if (!p) return false; p.x = d.to[0]; p.z = d.to[1]; return p; });
  }
  const tap = ev => { if (Date.now() - justDragged < 350 && ev.target.closest?.('#meplan')) return; click(ev); };
  const touch = ev => { if (ev.touches.length !== 1) return; const t = ev.touches[0]; if (onChosen(where({ target: ev.target, clientX: t.clientX, clientY: t.clientY }))) ev.preventDefault(); };

  const stop = new AbortController(), o = { signal: stop.signal };
  box.addEventListener('click', tap, o); box.addEventListener('pointerdown', down, o); box.addEventListener('pointermove', move, o);
  box.addEventListener('pointerup', up, o); box.addEventListener('pointercancel', up, o); box.addEventListener('touchstart', touch, { passive: false, signal: stop.signal });
  let width = 0; const watch = new ResizeObserver(() => { if (!drag && box.clientWidth !== width) { width = box.clientWidth; plan(); } }); watch.observe(box);
  return { paint, destroy() { watch.disconnect(); stop.abort(); } };
}
