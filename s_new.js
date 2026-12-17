// New project, plot first: 1 length and breadth, 2 shape and measurements, 3 the building on it.
import * as C from './core.js';
import { $, esc, icon, put, chips, field, readField, toast } from './ui.js';

const SHAPES = [['rect', 'Rectangle'], ['quad', '4 unequal sides'], ['L', 'L-shape'], ['tri', 'Triangle'], ['coords', 'Corner points']];
const COMMON = [[20, 30], [30, 40], [30, 50], [40, 60], [60, 90], [100, 150]]; // breadth × length in feet
const STEPS = ['Plot size', 'Plot shape', 'Building'];

const fresh = () => ({
  step: 0, B: 30 * C.FT, L: 50 * C.FT, shape: 'rect', facing: '', corner: 'br', cutB: 10 * C.FT, cutL: 15 * C.FT, quad: null, tri: null, coords: '',
  use: 'office', storeys: 1, stilt: false, size: 'fill', W: 0, D: 0, setFront: null, setOther: null, project: '', client: '', place: '',
});

// The design described by the answers so far. Returns { s, error, fit }.
export function plotDesign(v, fac) {
  const base = C.defaults(v.use), small = v.B < 11 || v.L < 15;
  const s = { ...base, project: v.project.trim() || `New ${C.USES[v.use].label.split(' /')[0].toLowerCase()}`, client: v.client, place: v.place, storeys: v.storeys, stilt: v.stilt,
    setFront: v.setFront ?? (small ? 1.5 : 3), setOther: v.setOther ?? (small ? .75 : 1.5), canopy: small ? Math.min(base.canopy, .9) : base.canopy, mainPos: null };
  if (v.storeys > 1 || v.stilt) s.eave = Math.min(base.eave, 3.6);
  let error = '';
  const poly = pts => { const r = C.cleanRing(pts); if (r.length < 3 || !C.isSimple(r)) return false; Object.assign(s, { plotShape: 'poly', plotPts: r, frontEdge: 0 }); return true; };
  Object.assign(s, { plotShape: 'rect', plotW: v.B, plotD: v.L });
  if (!(v.B >= 3 && v.L >= 3 && v.B <= 500 && v.L <= 500)) error = `Enter a length and breadth between ${(3 / fac).toFixed(0)} and ${(500 / fac).toFixed(0)}.`;
  else if (v.shape === 'quad') { const q = quadOf(v), P = C.fromQuad(q.f, q.r, q.b, q.l, q.d); if (!P || !poly(P)) error = 'Those five lengths do not close into a plot. Check the diagonal: it runs from the front-left corner to the back-right corner.'; }
  else if (v.shape === 'L') poly(C.lShape(v.B, v.L, v.corner, v.cutB, v.cutL));
  else if (v.shape === 'tri') { const t = triOf(v); if (t.a + t.b <= t.c || t.a + t.c <= t.b || t.b + t.c <= t.a) error = 'Those three sides do not make a triangle.'; else Object.assign(s, { plotShape: 'tri', triA: t.a, triB: t.b, triC: t.c }); }
  else if (v.shape === 'coords') { const pts = v.coords.split('\n').map(l => l.split(/[,; \t]+/).filter(Boolean).map(Number)).filter(r => r.length >= 2 && r.every(Number.isFinite)).map(r => ({ x: r[0] * fac, y: r[1] * fac })); if (!poly(pts)) error = 'Enter at least three corners in order, one per line, with sides that do not cross.'; }
  const fit = error ? null : C.buildable(C.sanitize(s), fac === C.FT ? C.FT / 2 : .1);
  if (v.size === 'own' && v.W > 0 && v.D > 0) Object.assign(s, { W: v.W, L: v.D });
  else if (fit) Object.assign(s, { W: fit.W, L: fit.L, mainPos: fit.mainPos });
  if (v.facing !== '') { const now = C.plotFacing(s); Object.assign(s, { north: ((s.north + +v.facing - now) % 360 + 360) % 360, northSet: true }); }
  return { s: C.sanitize(s), error, fit };
}
const quadOf = v => v.quad || { f: v.B, r: v.L, b: v.B, l: v.L, d: Math.hypot(v.B, v.L) };
const triOf = v => v.tri || { a: v.B, b: v.L, c: v.L };

// the plot with its side lengths, setbacks and the building, drawn to scale
export function plotPicture(s, fac, building = true) {
  const P = C.plotPoly(s); if (!P) return '<div class="plotpic empty"><span class="label">The outline is not complete yet</span></div>';
  const pts = P.map(([x, y]) => ({ x, y })), q = C.bbox(pts), span = Math.max(q.x1 - q.x0, q.y1 - q.y0, 1), u = span / 260, pad = 30 * u;
  const path = r => 'M' + r.map(p => `${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`).join('L') + 'Z', turn = Math.sign(C.signedArea(pts)) || 1;
  let out = `<path d="${path(pts)}" class="pp-plot"/>`;
  if (building) {
    const f = C.fitSite(s), F = C.frameFor(s, f), main = C.placements(s, f, F).mainPts;
    if (main) { const c = F.plot(0, 0), bad = f && (f.manual ? !(f.inside && f.clear) : !f.fit), front = [F.plot(-s.W / 2, s.L / 2), F.plot(s.W / 2, s.L / 2)];
      out += `<path d="${path(main)}" class="pp-main${bad ? ' bad' : ''}"/><path d="M${front[0].x} ${-front[0].y}L${front[1].x} ${-front[1].y}" class="pp-front"/><text x="${c.x}" y="${-c.y}" font-size="${14 * u}" text-anchor="middle" dominant-baseline="middle" class="pp-name">${(s.W / fac).toFixed(1)} × ${(s.L / fac).toFixed(1)}</text>`; }
  }
  pts.forEach((p, i) => { const r = pts[(i + 1) % pts.length], dx = r.x - p.x, dy = r.y - p.y, len = Math.hypot(dx, dy); if (len < 26 * u) return;
    const x = (p.x + r.x) / 2 + dy / len * turn * 13 * u, y = (p.y + r.y) / 2 - dx / len * turn * 13 * u; let a = -Math.atan2(dy, dx) / C.D2R; if (a > 90.01) a -= 180; if (a < -90.01) a += 180;
    out += `<text x="${x}" y="${-y}" font-size="${13 * u}" text-anchor="middle" dominant-baseline="middle" transform="rotate(${a} ${x} ${-y})" class="${i ? 'pp-dim' : 'pp-dim front'}">${(len / fac).toFixed(1)}${i ? '' : ' FRONT'}</text>`; });
  return `<div class="plotpic"><svg viewBox="${q.x0 - pad} ${-q.y1 - pad} ${q.x1 - q.x0 + 2 * pad} ${q.y1 - q.y0 + 2 * pad}" role="img" aria-label="The plot and building to scale">${out}</svg></div>`;
}

export function newScreen(app, root) {
  const v = app.route.wizard ||= fresh();
  root.innerHTML = `<div class="page dotbg"><div class="in wizard"><ol class="steps" id="n_steps"></ol><div class="cols"><div class="stack side"><div id="n_pic"></div><p class="note" id="n_sum"></p></div><div class="tile stack"><div id="n_form" class="stack"></div><p class="warn" id="n_err" role="alert" hidden></p><div class="row spread nowrap" id="n_nav"></div></div></div></div></div>`;
  const form = $('#n_form', root), fac = () => app.fac(), U = () => app.unit();
  const len = (k, label, value) => field([k, label, 'len'], value, U(), fac());
  const sq = a => `${Math.round(a * C.SQFT).toLocaleString('en-IN')} sq ft · ${a.toFixed(0)} sq m`;
  const fitText = d => d.fit ? `Largest building inside the setbacks: <b>${(d.fit.L / fac()).toFixed(1)} × ${(d.fit.W / fac()).toFixed(1)} ${U()}</b> (length × breadth).` : 'No building fits inside these setbacks.';
  function formHtml(d) {
    if (v.step === 0) return `<h3><i class="rdot"></i>How big is the plot?</h3>${chips('unit', [['ft', 'Feet'], ['m', 'Metres']], U())}
      <div class="grid2">${len('L', 'Plot length, front to back', v.L)}${len('B', 'Plot breadth, along the road', v.B)}</div>
      <div><div class="label">Common sizes (breadth × length, ft)</div>${chips('size', COMMON.map(([b, l]) => [`${b}x${l}`, `${b} × ${l}`]), `${Math.round(v.B / C.FT)}x${Math.round(v.L / C.FT)}`)}</div>
      <p class="note">Irregular plot? Enter the longest length and breadth here. Its exact shape comes next.</p>`;
    if (v.step === 1) {
      let body = '<p class="note">All four corners square, using the length and breadth you entered.</p>';
      if (v.shape === 'quad') { const q = quadOf(v); body = `<p class="note">Measure all four sides and one diagonal, from the front-left corner to the back-right corner.</p><div class="grid2">${len('q.f', 'Front side', q.f)}${len('q.r', 'Right side', q.r)}${len('q.b', 'Back side', q.b)}${len('q.l', 'Left side', q.l)}${len('q.d', 'Diagonal', q.d)}</div>`; }
      if (v.shape === 'L') body = `<p class="note">The rectangle with one corner cut away.</p><div><div class="label">Which corner is missing?</div>${chips('corner', [['bl', 'Back left'], ['br', 'Back right'], ['fl', 'Front left'], ['fr', 'Front right']], v.corner)}</div><div class="grid2">${len('cutB', 'Cut breadth', v.cutB)}${len('cutL', 'Cut length', v.cutL)}</div>`;
      if (v.shape === 'tri') { const t = triOf(v); body = `<div class="grid2">${len('t.a', 'Front side', t.a)}${len('t.b', 'Left side', t.b)}${len('t.c', 'Right side', t.c)}</div>`; }
      if (v.shape === 'coords') body = `<p class="note">One corner per line, going round, starting with the two ends of the front side: across, back (${U()}). Take them from the survey drawing.</p><label class="wide"><span>across, back</span><textarea id="f_coords" data-k="coords" rows="6" placeholder="0, 0&#10;40, 0&#10;48, 55&#10;0, 60">${esc(v.coords)}</textarea></label>`;
      return `<h3><i class="rdot"></i>What shape is it?</h3>${chips('shape', SHAPES, v.shape)}${body}
        <label><span>The front of the plot faces</span><select id="f_facing" data-k="facing"><option value="">Not confirmed yet</option>${C.DIRS.map((n, i) => `<option value="${i * 45}" ${v.facing !== '' && +v.facing === i * 45 ? 'selected' : ''}>${C.DIRNAME[n]}</option>`).join('')}</select></label>
        <p class="note">You can also draw the outline, trace a survey picture or open a map file on the Plot tab afterwards.</p>`;
    }
    const f = d.fit;
    return `<h3><i class="rdot"></i>The building on this plot</h3><div class="grid2">${len('setFront', 'Open space in front (setback)', d.s.setFront)}${len('setOther', 'Open space on other sides', d.s.setOther)}</div>
      <div><div class="label">Building size</div>${chips('fill', [['fill', 'Fit to plot automatically'], ['own', 'My own size']], v.size)}</div>
      ${v.size === 'own' ? `<div class="grid2">${len('D', 'Building length', v.D || d.s.L)}${len('W', 'Building breadth', v.W || d.s.W)}</div>` : f ? `<p class="note" id="n_fit">${fitText(d)}</p>` : '<p class="warn">No building fits inside these setbacks. Reduce them, or enter your own size.</p>'}
      <div class="grid2">${field(['use', 'Building type', 'select', C.USES], v.use)}${field(['storeys', 'Floors (1 = ground only)', 'number'], v.storeys)}${field(['project', 'Project name'], v.project)}${field(['client', 'Client name'], v.client)}${field(['place', 'Location'], v.place)}</div>${field(['stilt', 'Stilt parking below', 'check'], v.stilt)}
      <p class="note">Nothing here is fixed. Size, position, shape and steel can all be changed later.</p>`;
  }
  // typing: while the cursor is still in a box the form is left alone, only the drawing and notes follow
  function paint(typing) {
    if (!form.isConnected) return;
    const d = plotDesign(v, fac());
    put($('#n_steps', root), STEPS.map((t, i) => `<li><button data-step="${i}" aria-current="${i === v.step ? 'step' : 'false'}" class="${i < v.step ? 'done' : ''}"><b>${i + 1}</b><span>${t}</span></button></li>`).join(''));
    if (!typing) put(form, formHtml(d));
    else if ($('#n_fit', form)) $('#n_fit', form).innerHTML = fitText(d);
    const P = d.error ? null : C.plotPoly(d.s);
    put($('#n_pic', root), d.error ? '<div class="plotpic empty"><span class="label">Waiting for measurements</span></div>' : plotPicture(d.s, fac(), v.step === 2 && (v.size === 'own' || !!d.fit)));
    $('#n_sum', root).textContent = P ? `Plot area ${sq(C.polyArea(P))}${v.step === 2 && d.fit && v.size === 'fill' ? ` · building covers ${Math.round(d.s.W * d.s.L / C.polyArea(P) * 100)}%` : ''}` : '';
    const err = $('#n_err', root), over = v.step === 2 && !d.error && v.size === 'own' && (() => { const f = C.fitSite(d.s); return f && !f.fit; })();
    err.hidden = !(d.error || over); err.textContent = d.error || (over ? 'This size is larger than the space inside the setbacks. It will be marked on the Plot tab.' : '');
    put($('#n_nav', root), `<button class="pill" data-nav="-1">${v.step ? 'Back' : 'Cancel'}</button>${v.step < 2 ? `<button class="pill red grow" data-nav="1" ${d.error ? 'disabled' : ''}>Next: ${STEPS[v.step + 1].toLowerCase()}</button>` : `<button class="pill red grow" data-nav="create" ${d.error || (v.size === 'fill' && !d.fit) ? 'disabled' : ''}>${icon('plus', 18)}Create project</button>`}`);
  }
  function set(k, el) {
    const [group, key] = k.split('.');
    const value = k === 'coords' || el.tagName === 'SELECT' || el.type === 'text' ? el.value : readField(el, fac());
    if (typeof value === 'number' && !Number.isFinite(value)) return;
    if (group === 'q') v.quad = { ...quadOf(v), [key]: value };
    else if (group === 't') v.tri = { ...triOf(v), [key]: value };
    else if (k === 'storeys') v.storeys = Math.max(1, Math.min(8, Math.round(value) || 1));
    else if (k === 'W' || k === 'D') { const d = plotDesign(v, fac()); v.W ||= d.s.W; v.D ||= d.s.L; v[k] = value; }
    else v[k] = value;
    if (k === 'B' || k === 'L') v.quad = v.tri = null;
  }
  form.addEventListener('change', e => { const k = e.target.dataset.k; if (!k) return; set(k, e.target); setTimeout(() => paint(document.activeElement?.tagName === 'INPUT' && form.contains(document.activeElement) && !['check', 'checkbox'].includes(document.activeElement.type)), 0); });
  form.addEventListener('focusout', () => setTimeout(() => { if (form.isConnected && !form.contains(document.activeElement)) paint(); }, 200));
  form.addEventListener('input', e => { const k = e.target.dataset.k; if (k === 'project' || k === 'client' || k === 'place') v[k] = e.target.value; });
  // on the wizard itself: the container outlives this screen
  root.firstElementChild.addEventListener('click', e => {
    const c = e.target.closest('[data-chips] [data-v]');
    if (c) {
      const name = c.parentElement.dataset.chips, to = c.dataset.v;
      if (name === 'unit') app.setting({ unit: to });
      if (name === 'size') { const [b, l] = to.split('x').map(Number); v.B = b * C.FT; v.L = l * C.FT; v.quad = v.tri = null; }
      if (name === 'shape') { v.shape = to; if (to === 'L') { v.cutB = Math.min(v.cutB, v.B / 2); v.cutL = Math.min(v.cutL, v.L / 2); } }
      if (name === 'corner') v.corner = to;
      if (name === 'fill') { if (to === 'own' && !v.W) { const d = plotDesign(v, fac()); v.W = d.s.W; v.D = d.s.L; } v.size = to; }
      return paint();
    }
    const step = e.target.closest('[data-step]');
    if (step) { const i = +step.dataset.step; if (i <= v.step || !plotDesign(v, fac()).error) { v.step = i; paint(); } return; }
    const nav = e.target.closest('[data-nav]')?.dataset.nav; if (!nav) return;
    if (nav === 'create') { const d = plotDesign(v, fac()); if (d.error) return toast(d.error); app.route.wizard = null; app.route.plotSel = 'main'; 
      // outdoor things that cannot fit beside the building are left out rather than reported as missing
      const placed = C.siteLayout(d.s, null).placed;
      for (const [key, kind] of [['cars', 'car'], ['bikes', 'bike'], ['trucks', 'truck'], ['trees', 'tree'], ['shrubs', 'shrub'], ['olights', 'olight'], ['benches', 'bench']]) if (d.s[key] > (placed[kind] || 0)) d.s[key] = placed[kind] || 0;
      app.create(d.s, undefined, 'site'); return; }
    if (+nav < 0 && !v.step) { app.route.wizard = null; return app.home(); }
    v.step = Math.max(0, Math.min(2, v.step + +nav)); paint(); $('.page', root).scrollTop = 0;
  });
  return {
    update: () => paint(),
    back() { if (!v.step) { app.route.wizard = null; return false; } v.step--; paint(); return true; },
    header: () => ({ title: 'New project', label: 'Plot first, then the building' }),
  };
}
