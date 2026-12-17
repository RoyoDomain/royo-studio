// Architecture: section cuts you drag on the plan, your own project grid, and facade treatments.
import { FACADES, facadeDefaults, readSpacings, gridLines, cutName, cutAt, extentOf } from './arch.js';
import { newItem } from './elements.js';
import { cutSection } from './drawings.js';
import { toSVG } from './cad.js';
import * as ops from './ops.js';
import { newId } from './blocks.js';
import { $, esc, icon, toast, chips, options, put, paperView } from './ui.js';

const SIDE = { front: 'Front', right: 'Right', back: 'Back', left: 'Left' };

export function archPane(app, box) {
  let cut = app.cutSel || null, side = 'front', floor = 'all', drag = null, view = null;
  const S = () => app.S, U = () => app.unit(), len = v => +(v / app.fac()).toFixed(2);
  const num = (id, label, v, data) => `<label><span>${label}</span><input id="${id}" data-ar="${data}" type="number" step="any" inputmode="decimal" value="${v}"></label>`;
  const selected = () => S().cuts.findIndex(c => c.id === cut);

  function plan() {
    const s = S(), M = app.estimate().M, E = extentOf(s, M), m = Math.max(E.x1 - E.x0, E.z1 - E.z0) * .14 + .8;
    const x = E.x0 - m, z = E.z0 - m, w = E.x1 - E.x0 + 2 * m, h = E.z1 - E.z0 + 2 * m;
    const W = Math.max(260, Math.min(620, (box.clientWidth || 380) - 34)), k = Math.min(W / w, 420 / h), u = 1 / k;
    view = { E, x, z, w, h };
    const pts = l => l.map(p => p.map(v => v.toFixed(2)).join(',')).join(' ');
    let out = `<svg class="cutplan" viewBox="${x} ${z} ${w} ${h}" width="${(w * k).toFixed(0)}" height="${(h * k).toFixed(0)}" role="img" aria-label="Plan with section cut lines">`;
    if (M.main) out += `<rect class="shell" x="${-s.W / 2}" y="${-s.L / 2}" width="${s.W}" height="${s.L}"/>`;
    // anything standing away from the building is left out, so that it is not shown cut in half
    const seen = l => l.every(([a, b]) => a >= x && a <= x + w && b >= z && b <= z + h);
    for (const r of M.rooms) if (!r.level && !r.zone && seen(r.pts)) out += `<polygon class="room" points="${pts(r.pts)}"/>`;
    for (const q of M.walls) if (!q.level && seen([q.a, q.b])) out += `<line class="wall" x1="${q.a[0]}" y1="${q.a[1]}" x2="${q.b[0]}" y2="${q.b[1]}"/>`;
    for (const q of M.stairs) if (!q.level && seen(q.corners)) out += `<polygon class="stair" points="${pts(q.corners)}"/>`;
    const G = gridLines(s);
    if (G) for (const [list, vert] of [[G.xs, true], [G.zs, false]]) for (const q of list) {
      const a = vert ? [q.at, G.z0] : [G.x0, q.at], b = vert ? [q.at, G.z1] : [G.x1, q.at];
      out += `<line class="gl" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/><text class="gn" x="${a[0] - (vert ? 0 : 9 * u)}" y="${a[1] - (vert ? 6 * u : -3.5 * u)}" font-size="${10 * u}">${q.name}</text>`;
    }
    s.cuts.forEach((c, i) => {
      const at = cutAt(s, M, c), across = c.axis === 'across', name = cutName(i)[0];
      const a = across ? [E.x0 - m * .55, at] : [at, E.z0 - m * .55], b = across ? [E.x1 + m * .55, at] : [at, E.z1 + m * .55];
      const end = p => { const d = across ? [0, -1] : [-1, 0], t = across ? [1, 0] : [0, 1], r = 10 * u; return `<path class="look" d="M${p[0] + d[0] * (r + 10 * u)} ${p[1] + d[1] * (r + 10 * u)}L${p[0] + d[0] * r + t[0] * 6 * u} ${p[1] + d[1] * r + t[1] * 6 * u}L${p[0] + d[0] * r - t[0] * 6 * u} ${p[1] + d[1] * r - t[1] * 6 * u}Z"/><circle cx="${p[0]}" cy="${p[1]}" r="${r}"/><text x="${p[0]}" y="${p[1] + 4 * u}" font-size="${12 * u}">${name}</text>`; };
      out += `<g class="cut${c.id === cut ? ' on' : ''}" data-cut="${esc(c.id)}" data-axis="${c.axis}"><line class="hit" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke-width="${28 * u}"/><line class="l" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>${end(a)}${end(b)}</g>`;
    });
    return out + `<text class="front" x="${(E.x0 + E.x1) / 2}" y="${E.z1 + m * .8}" font-size="${10 * u}">FRONT</text></svg>`;
  }

  function cutTile() {
    const s = S(), i = selected(), c = s.cuts[i];
    let panel = '<p class="note">Add a cut, then drag its line on the plan. Each cut becomes its own section sheet, in PDF and CAD.' + (s.mainOn ? ' Section A-A is already on sheet A-401.' : '') + '</p>';
    if (c) {
      const E = extentOf(s, app.estimate().M), across = c.axis === 'across', span = across ? E.z1 - E.z0 : E.x1 - E.x0;
      panel = `<div class="grid2">${num('ar_cut', `Section ${cutName(i)}: ${across ? 'behind the front' : 'from the left'} (${U()})`, len(span * c.t), 'cutAt')}</div>
        <div class="row"><button class="pill sm ghost" data-aa="delcut">${icon('trash', 16)}Delete ${cutName(i)}</button></div><div class="paperview short" id="cutpaper"></div>`;
    }
    return `<div class="tile stack roofbox"><div class="label">Section cuts: drag a line to move it</div><div class="chips scroll" data-chips="addcut"><button class="chip" data-v="across">+ Cut side to side</button><button class="chip" data-v="along">+ Cut front to back</button></div><div class="roofsvg">${plan()}</div>${panel}</div>`;
  }
  function gridTile() {
    const s = S(), g = s.grid, M = app.estimate().M, text = l => l.map(len).join(', '), G = gridLines(s);
    return `<div class="tile stack"><h3><i class="rdot"></i>Project grid</h3><label class="switch"><span>Use my own grid on plans</span><input id="ar_gridon" data-ar="gridOn" type="checkbox" ${g.on ? 'checked' : ''}><i></i></label>
      ${g.on ? `<div class="grid2"><label class="wide"><span>Bays across, left to right (${U()})</span><input id="ar_gx" data-ar="gx" type="text" value="${text(g.x)}" placeholder="20, 20, 24 or 4@20"></label><label class="wide"><span>Bays from the front to the back (${U()})</span><input id="ar_gz" data-ar="gz" type="text" value="${text(g.z)}" placeholder="5@20"></label>
        ${num('ar_ox', `First line from the left edge (${U()})`, len(g.ox), 'ox')}${num('ar_oz', `First line behind the front (${U()})`, len(g.oz), 'oz')}</div>
        <div class="row"><button class="pill sm" data-aa="fill">Fill from the building size</button></div>
        ${G ? `<div class="grid2"><label><span>Columns on</span><select id="ar_floor" data-ar="floor">${options([['all', 'Every floor'], ...M.levels.map((l, i) => [String(i), l.name])], floor)}</select></label></div><button class="pill solid" data-aa="columns">Place columns at every crossing</button>
        <p class="note">${G.xs.length} lines across (A to ${G.xs[G.xs.length - 1].name}) and ${G.zs.length} lines deep. These are plan columns: not sized, not checked, not in the steel quantity. The steel building keeps its own frame grid.</p>` : '<p class="note">Type the bay sizes. 4@6 means four bays of 6.</p>'}` : '<p class="note">For malls, campuses and other buildings with their own column grid. Walls and rooms snap to it.</p>'}</div>`;
  }
  function facadeTile() {
    const s = S(); if (!s.mainOn) return '<div class="tile stack"><h3><i class="rdot"></i>Facade</h3><p class="note">Facade treatments are drawn on the main building, which is switched off.</p></div>';
    const f = s.facade[side];
    return `<div class="tile stack"><h3><i class="rdot"></i>Facade</h3>${chips('fside', Object.entries(SIDE).map(([k, l]) => [k, `${l}${s.facade[k].type === 'none' ? '' : ' ●'}`]), side, 'scroll')}${chips('ftype', Object.entries(FACADES), f.type, 'scroll')}
      ${f.type === 'none' ? '<p class="note">Choose a treatment for this side.</p>' : `<div class="grid2">${num('ar_gap', `Spacing (${U()})`, len(f.gap), 'gap')}${num('ar_deep', `Depth from the wall (${U()})`, len(f.deep), 'deep')}<label><span>Colour</span><input id="ar_colour" data-ar="colour" type="color" value="${esc(s.facade.colour)}"></label></div>
        <label class="switch"><span>Start from the ground floor</span><input id="ar_ground" data-ar="ground" type="checkbox" ${f.ground ? 'checked' : ''}><i></i></label>
        <div class="row"><button class="pill sm" data-aa="allsides">Same on all four sides</button></div><p class="note">The cost sheet adds the treated area at a placeholder rate. Enter your own rate under Rates. Fixings and wind load are not checked. Doors behind fins or slats need your review.</p>`}
      <button class="pill solid" data-aa="see">See it in 3D</button></div>`;
  }
  const html = () => `<div class="cols"><div class="stack">${cutTile()}</div><div class="stack">${gridTile()}${facadeTile()}
    <div class="tile stack"><h3><i class="rdot"></i>Curves, stairs and atriums</h3><p class="note">On the plan: draw a wall and set its Curve. Select a room to make it round or curve its front. Select a staircase to make it straight, spiral or an escalator. Place a floor void and turn on Atrium to open it through every floor.</p><button class="pill" data-aa="plan">Open the plan</button></div></div></div>`;

  function preview() {
    const host = $('#cutpaper', box), i = selected(); if (!host || i < 0) return;
    const key = `${app.version}:${cut}`; if (host.dataset.key === key) return; host.dataset.key = key;
    try { paperView(host, toSVG(cutSection(S(), app.estimate(), i, { unit: U() }))); } catch (e) { host.textContent = 'This section could not be drawn.'; console.error(e); }
  }
  function paint() { put(box, html()); preview(); }
  const redo = () => { box._h = null; paint(); };
  const grid = patch => app.set({ grid: { ...S().grid, ...patch } });
  const facade = patch => app.set({ facade: { ...S().facade, [side]: { ...S().facade[side], ...patch } } });
  const setCut = (id, t) => app.set({ cuts: S().cuts.map(c => c.id === id ? { ...c, t: Math.min(1, Math.max(0, t)) } : c) });

  // equal bays no longer than the frame spacing, over the building or over everything drawn
  function fill() {
    const s = S(), E = extentOf(s, app.estimate().M), bays = d => { const n = Math.max(1, Math.ceil(d / Math.max(2, s.bay || 6) - .01)); return Array(Math.min(60, n)).fill(Math.round(d / n * 1000) / 1000); };
    grid({ x: bays(E.x1 - E.x0), z: bays(E.z1 - E.z0), ox: E.x0 + s.W / 2, oz: s.L / 2 - E.z1 });
  }
  function columns() {
    const s = S(), M = app.estimate().M, G = gridLines(s); if (!G) return;
    const levels = floor === 'all' ? M.levels.map((l, i) => i) : [+floor], room = Math.min(400, 1500 - s.items.length), add = [];
    let more = false;
    for (const L of levels) for (const a of G.xs) for (const b of G.zs) {
      const lv = M.levels[L]; if (!lv) continue;
      if (M.columns.some(c => c.y0 <= lv.y + .1 && c.y1 >= lv.y + lv.h * .5 && Math.hypot(c.x - a.at, c.z - b.at) < .4)) continue;
      if (add.length >= room) { more = true; continue; }
      const p = ops.toPlot(M, a.at, b.at); add.push(newItem('column', L, p.x, p.y, { rot: ops.angOf(M) }));
    }
    if (!add.length) return toast(more ? 'This project already holds the most items it can.' : 'Every crossing already has a column.');
    app.set({ items: [...s.items, ...add], ...ops.holdMain(s, M) });
    toast(`${add.length} columns placed.${more ? ' The limit was reached, so some crossings are still empty.' : ''}`, [{ label: 'Undo', run: () => app.undo() }]);
  }

  const on = {
    click: e => {
      const chip = e.target.closest('[data-chips] [data-v]');
      if (chip) {
        const kind = chip.parentElement.dataset.chips, v = chip.dataset.v;
        if (kind === 'addcut') { if (S().cuts.length >= 6) return toast('Six extra cuts is the most one project holds.'); cut = app.cutSel = newId(); return app.set({ cuts: [...S().cuts, { id: cut, axis: v, t: .35 }] }); }
        if (kind === 'fside') { side = v; return redo(); }
        if (kind === 'ftype') return facade({ type: v, ...facadeDefaults(v) });
      }
      const a = e.target.closest('[data-aa]')?.dataset.aa; if (!a) return;
      if (a === 'delcut') { const id = cut; cut = app.cutSel = null; app.set({ cuts: S().cuts.filter(c => c.id !== id) }); return toast('Section cut removed.', [{ label: 'Undo', run: () => app.undo() }]); }
      if (a === 'fill') return fill();
      if (a === 'columns') return columns();
      if (a === 'allsides') { const f = S().facade[side]; app.set({ facade: { ...S().facade, front: { ...f }, right: { ...f }, back: { ...f }, left: { ...f } } }); return toast('All four sides now match.', [{ label: 'Undo', run: () => app.undo() }]); }
      if (a === 'plan') return app.go('plan');
      if (a === 'see') { try { Object.assign(app.viewer().opt, { floor: null, solo: false, roofOff: false, structure: false, xray: false, night: false }); app.nextView = 'corner'; app.after3d(); } catch {} return app.go('model'); }
    },
    change: e => {
      const t = e.target, k = t.dataset.ar; if (!k) return;
      setTimeout(() => {
        box._h = null;
        if (k === 'floor') { floor = t.value; return paint(); }
        if (k === 'gridOn') { grid({ on: t.checked }); if (t.checked && !S().grid.x.length && !S().grid.z.length) fill(); return; }
        if (k === 'ground') return facade({ ground: t.checked });
        if (k === 'colour') return app.set({ facade: { ...S().facade, colour: t.value } });
        if (k === 'gx' || k === 'gz') { const list = readSpacings(t.value, app.fac()); if (!list) { toast('Type bay sizes like 6, 6, 7.5 or 4@6.'); return paint(); } return grid({ [k[1]]: list }); }
        const v = parseFloat(t.value) * app.fac(); if (!Number.isFinite(v)) return paint();
        if (k === 'ox' || k === 'oz') return grid({ [k]: v });
        if (k === 'gap' || k === 'deep') return facade({ [k]: v });
        if (k === 'cutAt') { const c = S().cuts[selected()]; if (!c) return; const E = extentOf(S(), app.estimate().M); return setCut(c.id, v / ((c.axis === 'across' ? E.z1 - E.z0 : E.x1 - E.x0) || 1)); }
      }, 0);
    },
    pointerdown: e => {
      const g = e.target.closest('svg.cutplan [data-cut]'); if (!g || drag) return;
      const svg = g.closest('svg');
      drag = { g, svg, id: e.pointerId, cut: g.dataset.cut, axis: g.dataset.axis, x: e.clientX, y: e.clientY, k: svg.getBoundingClientRect().width / view.w, t: null };
      try { svg.setPointerCapture(e.pointerId); } catch {}
    },
    pointermove: e => {
      if (!drag || e.pointerId !== drag.id) return;
      const across = drag.axis === 'across', d = (across ? e.clientY - drag.y : e.clientX - drag.x) / drag.k; if (drag.t === null && Math.abs(d * drag.k) < 6) return;
      const c = S().cuts.find(q => q.id === drag.cut); if (!c) return;
      const E = view.E, span = (across ? E.z1 - E.z0 : E.x1 - E.x0) || 1, t = Math.min(1, Math.max(0, c.t + (across ? -d : d) / span));
      drag.t = t; const moved = (across ? c.t - t : t - c.t) * span;
      drag.g.setAttribute('transform', across ? `translate(0,${moved})` : `translate(${moved},0)`);
    },
    pointerup: e => {
      if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; cut = app.cutSel = d.cut; box._h = null;
      if (d.t !== null && e.type === 'pointerup') setCut(d.cut, d.t); else paint();
    },
    touchstart: e => { if (e.target.closest?.('svg.cutplan [data-cut]')) e.preventDefault(); },
  };
  on.pointercancel = on.pointerup;
  // the page element outlives this pane, so every listener is taken off again when it closes
  const stop = new AbortController();
  for (const [type, fn] of Object.entries(on)) box.addEventListener(type, fn, { signal: stop.signal, passive: type !== 'touchstart' });
  let width = 0; const watch = new ResizeObserver(() => { if (!drag && box.clientWidth && box.clientWidth !== width) { width = box.clientWidth; redo(); } }); watch.observe(box);
  return { paint, destroy() { watch.disconnect(); stop.abort(); } };
}
