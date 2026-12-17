// Surroundings: put roads, rail, water and neighbours round the plot, drag them, and set the clear distance to keep.
import { SURR, SIDES, EDGES, axes, shape, edgeSides, surroundChecks, gradient, cleanSurround } from './surround.js';
import { plotPoly, plotBuildings } from './core.js';
import { newId } from './blocks.js';
import { esc, icon, toast, chips, options, put } from './ui.js';

export function aroundPane(app, box) {
  let sel = app.surroundSel || null, drag = null, view = null;
  const S = () => app.S.surround;
  const save = patch => app.set({ surround: { ...S(), ...patch } });
  const change = (id, patch) => save({ list: S().list.map(f => f.id === id ? { ...f, ...patch } : f) });
  const len = v => +(v / app.fac()).toFixed(2), U = () => app.unit();

  function plan(P) {
    const A = axes(P), blds = plotBuildings(app.S, app.estimate().site);
    const all = S().list.map(f => ({ f, q: shape(A, f), zone: f.buffer && f.kind !== 'ramp' ? shape(A, f, f.buffer) : null }));
    const pts = [...P, ...all.flatMap(k => k.q.pts), ...blds.flatMap(b => b.pts)].map(A.to);
    let u0 = Math.min(...pts.map(p => p[0])), u1 = Math.max(...pts.map(p => p[0])), v0 = Math.min(...pts.map(p => p[1])), v1 = Math.max(...pts.map(p => p[1]));
    const m = Math.max(u1 - u0, v1 - v0) * .04 + 2; u0 -= m; u1 += m; v0 -= m; v1 += m;
    const W = Math.max(260, Math.min(760, (box.clientWidth || 380) - 34)), k = Math.min(W / (u1 - u0), 520 / (v1 - v0)), H = Math.max(240, (v1 - v0) * k);
    const ox = (W - (u1 - u0) * k) / 2, oy = (H - (v1 - v0) * k) / 2;
    const at = p => { const [s, t] = A.to(p); return [+((s - u0) * k + ox).toFixed(1), +(H - ((t - v0) * k + oy)).toFixed(1)]; };
    view = { W, H, k };
    const poly = (p, cls, extra = '') => `<polygon class="${cls}" points="${p.map(q => at(q).join(',')).join(' ')}" ${extra}/>`;
    let svg = `<svg class="aroundplan" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Plan of the plot and its surroundings">`;
    for (const { f, q, zone } of all) if (f.kind !== 'ramp') {
      svg += `<g class="sf sf-${f.kind}${f.id === sel ? ' on' : ''}" data-f="${esc(f.id)}">${zone ? poly(zone.pts, 'zone') : ''}${poly(q.pts, 'area')}`;
      if (f.kind === 'rail') for (const s of [-.8, .8]) { const a = at([q.a[0] + (q.pts[3][0] - q.pts[0][0]) / q.width * s, q.a[1] + (q.pts[3][1] - q.pts[0][1]) / q.width * s]), b = at([q.b[0] + (q.pts[3][0] - q.pts[0][0]) / q.width * s, q.b[1] + (q.pts[3][1] - q.pts[0][1]) / q.width * s]); svg += `<line class="track" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`; }
      if (f.kind === 'road' || f.kind === 'highroad' || f.kind === 'bridge') { const a = at(q.a), b = at(q.b); svg += `<line class="centre" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`; }
      svg += '</g>';
    }
    svg += poly(P, `site${S().drop > 0 ? ' low' : ''}`);
    for (const e of edgeSides(P)) if (S().drop > 0 && S().edges[e.side] === 'wall') { const a = at(e.a), b = at(e.b); svg += `<line class="retain" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`; }
    svg += blds.map(b => poly(b.pts, 'bld')).join('');
    for (const { f, q } of all) if (f.kind === 'ramp') { const a = at(q.a), b = at(q.b), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dx = (b[0] - a[0]) / d, dy = (b[1] - a[1]) / d;
      svg += `<g class="sf sf-ramp${f.id === sel ? ' on' : ''}" data-f="${esc(f.id)}">${poly(q.pts, 'area')}<path class="down" d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}M${b[0] - dx * 10 - dy * 6} ${b[1] - dy * 10 + dx * 6}L${b[0]} ${b[1]}L${b[0] - dx * 10 + dy * 6} ${b[1] - dy * 10 - dx * 6}"/></g>`; }
    // names last, so nothing hides them
    for (const { f, q } of all) { const c = at(q.c), x = Math.min(W - 60, Math.max(60, c[0])), y = Math.min(H - 12, Math.max(14, c[1])), tall = f.kind !== 'ramp' && (f.side === 'left' || f.side === 'right') && !f.turn;
      svg += `<text class="sn" data-f="${esc(f.id)}" x="${tall ? c[0] : x}" y="${(tall ? Math.min(H - 60, Math.max(60, c[1])) : y) + 4}" ${tall ? `transform="rotate(-90 ${c[0]} ${Math.min(H - 60, Math.max(60, c[1]))})"` : ''}>${esc(f.name)}${f.level ? ` ${f.level > 0 ? '+' : '−'}${len(Math.abs(f.level))} ${U()}` : ''}</text>`; }
    const front = at(A.from((A.u0 + A.u1) / 2, A.v0));
    svg += `<text class="sn you" x="${front[0]}" y="${front[1] - 8}">FRONT OF YOUR PLOT</text>`;
    return svg + '</svg>';
  }

  function panel() {
    const f = S().list.find(q => q.id === sel);
    if (!f) return '<p class="note">Add something with the buttons above, then drag it on the plan. Tap it to change its sizes.</p>';
    const ramp = f.kind === 'ramp';
    const n = (k, label, v = len(f[k])) => `<label><span>${label}</span><input id="sf_${k}" data-sf="${k}" type="number" step="any" inputmode="decimal" value="${v}"></label>`;
    return `<h3><i class="rdot"></i>${esc(f.name)}</h3><div class="grid2"><label class="wide"><span>Name</span><input id="sf_name" data-sf="name" type="text" maxlength="40" value="${esc(f.name)}"></label><label class="wide"><span>Side of your plot</span><select id="sf_side" data-sf="side">${options(SIDES, f.side)}</select></label>
      ${ramp ? '' : n('gap', `Distance from your plot (${U()})`)}${n('width', `Width (${U()})`)}${n('length', ramp ? `Length (${U()})` : `Length, 0 = whole side (${U()})`)}${n('along', `Shift along the side (${U()})`)}
      ${ramp ? '' : n('level', `Height above the ground outside, minus = lower (${U()})`)}${['industry', 'building', 'trees'].includes(f.kind) ? n('tall', `Height of what stands there (${U()})`) : ''}${ramp ? '' : n('turn', 'Turn, degrees', f.turn)}${ramp ? '' : n('buffer', `Keep buildings clear by (${U()})`)}</div>
      ${ramp ? `<p class="note">${S().drop > 0 ? `Falls ${len(S().drop)} ${U()}: ${gradient(S().drop, f.length)}.` : 'Set the level of the plot below, so the ramp has a height to climb.'}</p>` : '<p class="note">Enter the clear distance your local rule or authority asks for. Studio does not assume one.</p>'}
      <div class="row"><button class="pill sm" data-sa="copy">Copy</button><button class="pill sm ghost" data-sa="del">${icon('trash', 16)}Delete</button></div>`;
  }
  function html() {
    const P = plotPoly(app.S), s = S();
    if (!P) return '<div class="tile stack"><h3>Enter the plot first</h3><p class="note">Surroundings are placed from the sides of your plot.</p><button class="pill red" data-sa="plot">Go to Plot</button></div>';
    const list = surroundChecks(app.S, P, plotBuildings(app.S, app.estimate().site), v => app.fmtLen(v));
    return `<div class="cols"><div class="stack"><div class="tile roofbox"><div class="label">Drag anything around your plot</div><div class="chips scroll" data-chips="addsurr">${Object.entries(SURR).map(([k, v]) => `<button class="chip" data-v="${k}">+ ${v[0]}</button>`).join('')}</div><div class="roofsvg">${plan(P)}</div></div>
      <div class="tile stack">${panel()}</div></div>
      <div class="stack"><div class="tile stack"><h3><i class="rdot"></i>Plot below the ground outside</h3><div class="grid2"><label class="wide"><span>Your ground is lower than outside by (${U()}), 0 = level</span><input id="sd_drop" data-sd="drop" type="number" step="any" min="0" inputmode="decimal" value="${len(s.drop)}"></label>
        ${s.drop > 0 ? Object.entries(SIDES).map(([k, l]) => `<label><span>${l} edge</span><select id="se_${k}" data-se="${k}">${options(EDGES, s.edges[k])}</select></label>`).join('') : ''}${s.drop > 0 ? `<label class="switch"><span>Add digging, retaining wall and ramps to the cost</span><input id="sd_cost" data-sd="cost" type="checkbox" ${s.cost ? 'checked' : ''}><i></i></label>` : ''}</div>
        <p class="note">For a plot that stands higher than the road, use Raised ground in the foundation settings.</p></div>
      ${list.length ? `<ul class="checks">${[...list].sort((a, b) => b.bad - a.bad).map(c => `<li class="${c.bad ? 'bad' : 'ok'}">${esc(c.m)}</li>`).join('')}</ul>` : ''}
      <button class="pill solid" data-sa="see">See it in 3D</button></div></div>`;
  }
  function paint() { put(box, html()); }

  box.addEventListener('click', e => {
    const add = e.target.closest('[data-chips=addsurr] [data-v]')?.dataset.v;
    if (add) {
      if (S().list.length >= 60) return toast('That is the most surroundings one project can hold.');
      // each new one starts on a side that has nothing of its kind, a little way out
      const side = ['back', 'left', 'right', 'front'].find(k => !S().list.some(f => f.side === k)) || 'back';
      const want = add === 'road' || add === 'highroad' || add === 'bridge' ? 'front' : side;
      const gap = add === 'ramp' ? 0 : Math.max(0, ...S().list.filter(f => f.side === want && f.kind !== 'ramp').map(f => f.gap + f.width));
      const id = newId(); sel = app.surroundSel = id;
      const item = cleanSurround({ list: [{ id, kind: add, side: want, gap: gap ? gap + 1 : add === 'road' ? 0 : 2 }] }).list[0];
      save({ list: [...S().list, item] }); return toast(`${SURR[add][0]} added on the ${SIDES[want].toLowerCase()} side. Drag it or change its sizes.`);
    }
    const a = e.target.closest('[data-sa]')?.dataset.sa; if (!a) return;
    if (a === 'plot') return app.go('site', 'plot');
    if (a === 'see') { try { Object.assign(app.viewer().opt, { landscape: true, night: false, floor: null, solo: false }); app.nextView = 'around'; app.after3d(); } catch {} return app.go('model'); }
    const f = S().list.find(q => q.id === sel); if (!f) return;
    if (a === 'del') { sel = app.surroundSel = null; save({ list: S().list.filter(q => q.id !== f.id) }); return toast(`${f.name} removed.`, [{ label: 'Undo', run: () => app.undo() }]); }
    if (a === 'copy') { const id = newId(); sel = app.surroundSel = id; save({ list: [...S().list, { ...f, id, along: f.along + 5, gap: f.gap }] }); }
  });
  box.addEventListener('change', e => {
    const t = e.target; setTimeout(() => {
      if (t.dataset.sf) {
        const k = t.dataset.sf; if (k === 'name' || k === 'side') return change(sel, { [k]: t.value });
        const v = parseFloat(t.value); if (!Number.isFinite(v)) { box._h = null; return paint(); }
        box._h = null; return change(sel, { [k]: k === 'turn' ? v : v * app.fac() });
      }
      if (t.dataset.sd === 'cost') return save({ cost: t.checked });
      if (t.dataset.sd === 'drop') { const v = parseFloat(t.value) * app.fac(); box._h = null; return save({ drop: Number.isFinite(v) ? v : 0 }); }
      if (t.dataset.se) save({ edges: { ...S().edges, [t.dataset.se]: t.value } });
    }, 0);
  });

  // dragging moves a feature away from, toward or along its side
  const moved = (f, du, dv) => {
    const r = v => Math.round(v * 10) / 10, across = f.side === 'front' || f.side === 'back';
    const out = f.side === 'front' ? -dv : f.side === 'back' ? dv : f.side === 'left' ? -du : du;
    return { along: r(f.along + (across ? du : dv)), ...(f.kind === 'ramp' ? {} : { gap: r(Math.max(0, f.gap + out)) }) };
  };
  box.addEventListener('pointerdown', e => {
    const g = e.target.closest('svg.aroundplan [data-f]'); if (!g || drag) return;
    const svg = g.closest('svg'), f = S().list.find(q => q.id === g.dataset.f); if (!f) return;
    drag = { f, svg, id: e.pointerId, x: e.clientX, y: e.clientY, scale: view.W / svg.getBoundingClientRect().width / view.k };
    try { svg.setPointerCapture(e.pointerId); } catch {}
  });
  box.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (!drag.patch && Math.hypot(dx, dy) < 7) return;
    drag.patch = moved(drag.f, dx * drag.scale, -dy * drag.scale);
    // show where it will land, in screen steps that match the allowed movement
    const was = drag.f, now = { ...was, ...drag.patch }, across = was.side === 'front' || was.side === 'back', da = now.along - was.along, dg = (now.gap ?? 0) - (was.gap ?? 0);
    const du = across ? da : (was.side === 'left' ? -dg : dg), dv = across ? (was.side === 'front' ? -dg : dg) : da, px = view.k;
    for (const el of drag.svg.querySelectorAll(`[data-f="${CSS.escape(was.id)}"]`)) { if (el.tagName === 'g') el.setAttribute('transform', `translate(${du * px},${-dv * px})`); else el.style.translate = `${du * px}px ${-dv * px}px`; }
  });
  const up = e => {
    if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; box._h = null; sel = app.surroundSel = d.f.id;
    if (d.patch && e.type === 'pointerup') change(d.f.id, d.patch); else paint();
  };
  box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
  box.addEventListener('touchstart', e => { if (e.target.closest?.('svg.aroundplan [data-f]')) e.preventDefault(); }, { passive: false });
  let width = 0; const watch = new ResizeObserver(() => { if (!drag && box.clientWidth && box.clientWidth !== width) { width = box.clientWidth; paint(); } }); watch.observe(box);
  return { paint, destroy() { watch.disconnect(); } };
}
