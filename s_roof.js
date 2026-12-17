// Roof & rain: drag downpipes along the gutters, enter the design rainfall, and see what each pipe has to carry.
import { analyse, along, spaced, widestGap, PIPE_DIA, SPACING } from './drain.js';
import { labelPoint } from './blocks.js';
import { $, esc, icon, toast, sheet, chips, put } from './ui.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ends = g => Math.min(.1 / (g.len || 1), .4);

export function roofRain(app, box) {
  let sel = app.roofSel || null, drag = null, view = null;
  const data = () => { const e = app.estimate(); return { e, A: analyse(e.M.drain, app.S.drain, app.area) }; };
  const byId = (A, id) => A.gutters.find(g => g.id === id);
  const vertical = g => Math.abs(g.b[2] - g.a[2]) >= Math.abs(g.b[0] - g.a[0]);
  const endName = g => vertical(g) ? 'top' : 'left';
  const save = patch => app.set({ drain: { ...app.S.drain, ...patch } });
  // keep the chosen pipe chosen after the list is put back in order
  function place(g, list, t) {
    const ts = [...list].sort((a, b) => a - b); sel = app.roofSel = { id: g.id, i: t === null ? -1 : ts.indexOf(t) };
    save({ pipes: { ...app.S.drain.pipes, [g.id]: ts } });
  }
  const sorted = g => [...g.ts].sort((a, b) => a - b);

  // ---------- the drawing ----------
  function plan(e, A) {
    const M = e.M, faces = [], ridges = [], arrows = [], pts = [];
    if (M.main) {
      for (const f of e.g.faces) {
        faces.push(f.map(p => [p[0], p[2]]));
        let n = null; for (let i = 1; i < f.length - 1 && !n; i++) { const a = f[i].map((v, k) => v - f[0][k]), b = f[i + 1].map((v, k) => v - f[0][k]), c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; if (Math.hypot(...c) > 1e-6) n = c[1] < 0 ? c.map(v => -v) : c; }
        const h = n && Math.hypot(n[0], n[2]); if (app.S.roof !== 'flat' && h > 1e-5) arrows.push([f.reduce((a, p) => a + p[0], 0) / f.length, f.reduce((a, p) => a + p[2], 0) / f.length, n[0] / h, n[2] / h]);
      }
      for (const [a, b] of [...e.g.hips, ...e.g.ridges]) ridges.push([[a[0], a[2]], [b[0], b[2]]]);
    }
    for (const r of M.roofs) for (const f of r.faces) {
      const q = f.map(p => [p[0], p[2]]); faces.push(q);
      if (r.kind === 'flat') continue;
      const c = labelPoint(q.map(([x, y]) => ({ x, y }))), k = r.kind === 'gable' ? Math.sign(r.plane.P([c.x, c.y]) - r.plane.mid) || 1 : 1;
      arrows.push([c.x, c.y, r.dir[0] * k, r.dir[1] * k]);
      if (r.kind === 'gable') { const m = f.filter(p => Math.abs(r.plane.P([p[0], p[2]]) - r.plane.mid) < .002); if (m.length >= 2) ridges.push([[m[0][0], m[0][2]], [m[m.length - 1][0], m[m.length - 1][2]]]); }
    }
    for (const f of faces) pts.push(...f); for (const g of A.gutters) pts.push([g.a[0], g.a[2]], [g.b[0], g.b[2]]);
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    const W = Math.max(260, Math.min(760, (box.clientWidth || 380) - 34)), pad = 46, k = Math.min((W - pad * 2) / Math.max(1, x1 - x0), 440 / Math.max(1, z1 - z0)), H = Math.max(220, (z1 - z0) * k + pad * 2);
    const ox = (W - (x1 - x0) * k) / 2 - x0 * k, oz = (H - (z1 - z0) * k) / 2 - z0 * k, X = v => +(v * k + ox).toFixed(1), Z = v => +(v * k + oz).toFixed(1);
    view = { W, H, X, Z, lines: new Map() };
    let svg = `<svg class="roofplan" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Roof plan with gutters and downpipes">`;
    svg += faces.map(f => `<polygon class="rf" points="${f.map(([x, z]) => `${X(x)},${Z(z)}`).join(' ')}"/>`).join('');
    svg += ridges.map(([a, b]) => `<line class="rr" x1="${X(a[0])}" y1="${Z(a[1])}" x2="${X(b[0])}" y2="${Z(b[1])}"/>`).join('');
    svg += arrows.map(([x, z, dx, dz]) => { const a = [X(x) - dx * 20, Z(z) - dz * 20], b = [X(x) + dx * 20, Z(z) + dz * 20]; return `<path class="ra" d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}M${b[0] - dx * 9 - dz * 7} ${b[1] - dz * 9 + dx * 7}L${b[0]} ${b[1]}L${b[0] - dx * 9 + dz * 7} ${b[1] - dz * 9 - dx * 7}"/>`; }).join('');
    for (const g of A.gutters) {
      const a = [X(g.a[0]), Z(g.a[2])], b = [X(g.b[0]), Z(g.b[2])]; view.lines.set(g.id, [a, b]);
      const on = sel?.id === g.id, mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, up = vertical(g);
      const out = up ? g.a[0] - g.pa[0] : g.a[2] - g.pa[2], side = Math.abs(out) > .01 ? Math.sign(out) : up ? (mx < W / 2 ? -1 : 1) : (my < H / 2 ? -1 : 1), tx = up ? mx + side * 22 : mx, ty = up ? my : my + side * 24 + 4;
      svg += `<line class="rg${on ? ' on' : ''}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/><line class="hit" data-g="${esc(g.id)}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/><text class="rl${on ? ' on' : ''}" data-g="${esc(g.id)}" x="${tx}" y="${ty}" ${up ? `transform="rotate(${side < 0 ? -90 : 90} ${tx} ${ty})"` : ''}>${g.name}</text>`;
    }
    for (const g of A.gutters) sorted(g).forEach((t, i) => {
      const p = along(g, t, true), on = sel?.id === g.id && sel.i === i;
      svg += `<g class="rp${on ? ' on' : ''}" data-p="${i}" data-g="${esc(g.id)}" transform="translate(${X(p[0])},${Z(p[2])})"><circle class="grab" r="23"/>${on ? '<circle class="halo" r="21"/>' : ''}<circle class="dot" r="11"/></g>`;
    });
    return svg + '<g class="tip" hidden><rect x="-46" y="-13" width="92" height="26" rx="13"/><text y="4"></text></g></svg>';
  }

  // ---------- words under the drawing ----------
  const sizeText = g => g.size.dia ? `${g.size.dia} mm` : { rain: 'Enter rainfall', storm: 'Above the table', big: 'Add pipes', none: 'No pipe' }[g.size.why];
  function card(g) {
    return `<article class="tile gcard${sel?.id === g.id ? ' on' : ''}" data-card="${esc(g.id)}"><div class="row spread"><div><div class="label">${g.name} roof area</div><b class="dm big">${app.area(g.area)}</b></div><span class="mono count">${g.pipes.length} pipe${g.pipes.length === 1 ? '' : 's'}</span></div>
      <dl><div><dt>Gutter length</dt><dd>${app.fmtLen(g.len)}</dd></div><div><dt>Most roof to one pipe</dt><dd data-v="worst">${g.pipes.length ? app.area(g.worst) : '—'}</dd></div><div><dt>Water at design rain</dt><dd>${g.flow ? `${Math.round(g.flow).toLocaleString('en-IN')} L a minute` : '—'}</dd></div><div><dt>Pipe from table</dt><dd data-v="size">${sizeText(g)}</dd></div></dl>
      ${g.warn.map(w => `<p class="warn">${esc(w)}</p>`).join('')}
      <div class="row"><button class="pill sm" data-rr="space" data-g="${esc(g.id)}">Space about ${app.fmtLen(SPACING)} apart</button>${g.custom ? `<button class="pill sm ghost" data-rr="auto" data-g="${esc(g.id)}">Starting positions</button>` : ''}</div></article>`;
  }
  function selected(A) {
    const g = sel && byId(A, sel.id); if (!g) return '<p class="note">Tap a gutter or a white dot to choose it.</p>';
    const t = sorted(g)[sel.i];
    if (t === undefined) return `<div class="label">${g.name} chosen. Tap + Downpipe to add a pipe to it.</div>`;
    const v = vertical(g);
    return `<div class="label">Selected pipe on ${g.name} · <span data-v="at">${app.fmtLen(t * g.len)}</span> from the ${endName(g)} end of ${app.fmtLen(g.len)}</div><div class="three"><button class="pill" data-rr="back">${v ? '▲' : '◀'} Move</button><button class="pill" data-rr="on">${v ? '▼' : '▶'} Move</button><button class="pill" data-rr="type">Type distance</button></div>`;
  }
  function html() {
    const { e, A } = data(), s = app.S, d = s.drain;
    if (!A.gutters.length) return `<div class="tile"><h3>No gutters yet</h3><p class="note">Turn the main building on, or give a room a sloping roof. Flat roofs need outlets, which are not drawn here yet.</p></div>`;
    if (sel && !byId(A, sel.id)) sel = app.roofSel = null;
    const notes = [];
    if (s.mainOn !== false && s.canopy > 0) notes.push(`The front canopy roof (${app.area(s.W * s.canopy)}) is not counted in any gutter.`);
    if (e.M.roofs.some(r => r.kind === 'flat')) notes.push('Flat room roofs need their own outlets and are not counted here.');
    return `<div class="cols"><div class="stack"><div class="tile roofbox"><div class="label">Drag a white dot along the gutter</div><div class="roofsvg">${plan(e, A)}</div><div class="two"><button class="pill red" data-rr="add">+ Downpipe</button><button class="pill" data-rr="remove" ${sel && sel.i >= 0 ? '' : 'disabled'}>Remove selected</button></div></div>
      <div class="tile pick">${selected(A)}</div>
      <div class="tile rain"><div><div class="label">Design rainfall, mm per hour</div><b class="dm big">${d.rain || '— —'}</b></div><button class="pill solid" data-rr="rain">${d.rain ? 'Change' : 'Enter'}</button></div>
      <p class="note">Use the figure your engineer or local rain data gives for a heavy hour. It is not the yearly rainfall.</p>
      <div class="tile"><div class="label">Pipe size you want to use</div>${chips('rdia', [[0, 'Not chosen'], ...PIPE_DIA.map(v => [v, `${v} mm`])], d.dia, 'scroll')}</div></div>
      <div class="stack">${A.gutters.map(card).join('')}
      <div class="tile status ${A.checked ? 'ok' : ''}"><b class="mono">${A.checked ? `Pipe sizes checked by ${esc(A.checked)}` : 'GUTTER AND PIPE SIZE: NOT CHECKED'}</b><p class="note">Pipe sizes are read from IS 2527:1984, Table 3, using an online scan. Compare them with the printed standard. Gutter sizes are not worked out here. A qualified engineer must approve both. Any change to rain, pipes or roof removes the check.</p><div class="row"><button class="pill sm" data-rr="check" ${d.rain ? '' : 'disabled'}>Engineer has checked this</button><button class="pill sm ghost" data-rr="all">Space all gutters</button></div></div>
      ${notes.map(n => `<p class="note">${esc(n)}</p>`).join('')}</div></div>`;
  }
  function paint() { put(box, html()); }

  function ask(title, label, value, done, type = 'number', help = '') {
    const sh = sheet({ title, body: `<div class="stack"><label class="askfield"><span>${label}</span><input id="rr_in" type="${type}" ${type === 'number' ? 'step="any" inputmode="decimal"' : 'maxlength="60"'} value="${esc(value)}"></label>${help ? `<p class="note">${help}</p>` : ''}</div>`, actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'solid', run: () => { const v = $('#rr_in', sh.el).value.trim(); return done(v) === false ? true : false; } }] });
    setTimeout(() => $('#rr_in', sh.el)?.focus(), 60);
  }

  const click = e => {
    const dia = e.target.closest('[data-chips=rdia] [data-v]'); if (dia) return save({ dia: +dia.dataset.v });
    const b = e.target.closest('[data-rr]'); if (!b) return;
    const { A } = data(), act = b.dataset.rr, g = b.dataset.g ? byId(A, b.dataset.g) : sel && byId(A, sel.id);
    if (act === 'rain') return ask('Design rainfall', 'Millimetres in one hour', app.S.drain.rain || '', v => { const n = parseFloat(v); if (!(n >= 0 && n <= 500)) { toast('Enter a figure from 0 to 500 mm per hour.'); return false; } save({ rain: n }); });
    if (act === 'add') {
      // without a chosen gutter, the pipe goes where one pipe has the most roof
      const to = g || [...A.gutters].sort((p, q) => (q.worst || q.area * 2) - (p.worst || p.area * 2))[0], t = widestGap(to);
      if (to.ts.some(v => Math.abs(v - t) * to.len < .1) || to.ts.length >= 60) return toast('There is no room for another pipe on this gutter.');
      return place(to, [...to.ts, t], t);
    }
    if (act === 'remove') { if (!g || sel.i < 0) return; const ts = sorted(g); ts.splice(sel.i, 1); place(g, ts, null); return toast(`Pipe removed from ${g.name}.`, [{ label: 'Undo', run: () => app.undo() }]); }
    if (act === 'back' || act === 'on') {
      const ts = sorted(g), step = (app.unit() === 'ft' ? .3048 : .25) / g.len, t = Math.round(clamp(ts[sel.i] + (act === 'on' ? step : -step), ends(g), 1 - ends(g)) * 10000) / 10000;
      ts[sel.i] = t; return place(g, ts, t);
    }
    if (act === 'type') {
      const ts = sorted(g), f = app.fac(), now = +(ts[sel.i] * g.len / f).toFixed(2);
      return ask(`Pipe on ${g.name}`, `Distance from the ${endName(g)} end (${app.unit()})`, now, v => { const n = parseFloat(v) * f; if (!(n >= 0 && n <= g.len + 1e-6)) { toast(`Enter a distance from 0 to ${app.fmtLen(g.len)}.`); return false; } const t = Math.round(clamp(n / g.len, 0, 1) * 10000) / 10000; ts[sel.i] = t; place(g, ts, t); });
    }
    if (act === 'space') { sel = app.roofSel = { id: g.id, i: -1 }; save({ pipes: { ...app.S.drain.pipes, [g.id]: spaced(g.len) } }); return; }
    if (act === 'all') { save({ pipes: { ...app.S.drain.pipes, ...Object.fromEntries(A.gutters.map(q => [q.id, spaced(q.len)])) } }); return toast('Pipes spaced on every gutter.', [{ label: 'Undo', run: () => app.undo() }]); }
    if (act === 'auto') { const pipes = { ...app.S.drain.pipes }; delete pipes[g.id]; sel = app.roofSel = { id: g.id, i: -1 }; return save({ pipes }); }
    if (act === 'check') return ask('Engineer check', 'Name of the engineer who checked these sizes', A.checked, v => { if (v.length < 3) { toast('Enter the engineer’s name.'); return false; } save({ ok: { by: v, sig: A.sig } }); }, 'text', 'Enter a name only after that engineer has compared the sizes with IS 2527 and approved them.');
  };

  // ---------- dragging ----------
  const point = (svg, e) => { const r = svg.getBoundingClientRect(); return [(e.clientX - r.left) * view.W / r.width, (e.clientY - r.top) * view.H / r.height]; };
  const down = e => {
    const svg = e.target.closest('svg.roofplan'); if (!svg || drag) return;
    const p = e.target.closest('[data-p]'), line = e.target.closest('[data-g]');
    if (p) {
      const g = byId(data().A, p.dataset.g), i = +p.dataset.p;
      drag = { g, i, el: p, svg, id: e.pointerId, ts: sorted(g), moved: false, from: point(svg, e) }; sel = app.roofSel = { id: g.id, i };
      try { svg.setPointerCapture(e.pointerId); } catch {}
      e.preventDefault();
    } else if (line) { drag = { tap: line.dataset.g, id: e.pointerId, from: [e.clientX, e.clientY] }; }
  };
  const move = e => {
    if (!drag || drag.tap || e.pointerId !== drag.id) return;
    const at = point(drag.svg, e); if (!drag.moved && Math.hypot(at[0] - drag.from[0], at[1] - drag.from[1]) < 6) return;
    drag.moved = true;
    const { g } = drag, [a, b] = view.lines.get(g.id), vx = b[0] - a[0], vy = b[1] - a[1];
    let t = clamp(((at[0] - a[0]) * vx + (at[1] - a[1]) * vy) / (vx * vx + vy * vy || 1), ends(g), 1 - ends(g));
    t = Math.round(clamp(Math.round(t * g.len / .05) * .05 / g.len, ends(g), 1 - ends(g)) * 10000) / 10000;
    drag.t = t;
    const x = a[0] + vx * t, y = a[1] + vy * t; drag.el.setAttribute('transform', `translate(${x},${y})`);
    const tip = drag.svg.querySelector('.tip'); tip.removeAttribute('hidden'); tip.setAttribute('transform', `translate(${clamp(x, 50, view.W - 50)},${y < 56 ? y + 40 : y - 40})`); tip.querySelector('text').textContent = app.fmtLen(t * g.len);
    // the figures follow the finger
    const ts = [...drag.ts]; ts[drag.i] = t; const live = analyse([{ ...g, ts }], app.S.drain).gutters[0], card = box.querySelector(`[data-card="${CSS.escape(g.id)}"]`);
    if (card) { card.querySelector('[data-v=worst]').textContent = app.area(live.worst); card.querySelector('[data-v=size]').textContent = sizeText(live); }
    const lab = box.querySelector('[data-v=at]'); if (lab) lab.textContent = app.fmtLen(t * g.len);
  };
  const up = e => {
    if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null;
    if (e.type === 'pointercancel') { box._h = null; return paint(); }
    if (d.tap) { if (Math.hypot(e.clientX - d.from[0], e.clientY - d.from[1]) < 10) { sel = app.roofSel = { id: d.tap, i: -1 }; paint(); } return; }
    box._h = null;
    if (!d.moved) return paint();
    const ts = [...d.ts]; ts[d.i] = d.t; place(d.g, ts, d.t);
  };
  // a finger on a pipe moves the pipe; anywhere else it scrolls the page as usual
  const touch = e => { if (e.target.closest?.('svg.roofplan [data-p]')) e.preventDefault(); };
  box.addEventListener('click', click); box.addEventListener('pointerdown', down); box.addEventListener('pointermove', move);
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up); box.addEventListener('touchstart', touch, { passive: false });
  let width = 0; const watch = new ResizeObserver(() => { if (!drag && box.clientWidth !== width) { width = box.clientWidth; paint(); } }); watch.observe(box);
  return { paint, destroy() { watch.disconnect(); } };
}
