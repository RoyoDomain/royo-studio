// Foundations, tie beams and ground levels: the controls shown on the Steel screen.
import { esc, icon, ask, toast } from './ui.js';
import { FOUND, cleanFound } from './found.js';
import { columnMarks } from './drawings.js';

const SIZES = ['len', 'wid', 'thk', 'depth'];
const set = (app, change) => app.set({ found: cleanFound({ ...app.S.found, ...change }) });
const lenBox = (app, attr, id, label, v) => `<label><span>${esc(label)} (${app.unit()})</span><input ${attr} id="${id}" type="number" step="any" inputmode="decimal" value="${+(v / app.fac()).toFixed(3)}"></label>`;
const sw = (k, label, v) => `<label class="switch"><span>${label}</span><input data-fnd="${k}" id="fnd_${k}" type="checkbox" ${v ? 'checked' : ''}><i></i></label>`;
const head = (title, sub) => `<div class="row spread nowrap"><div class="grow"><div class="dm" style="font-size:19px">${esc(title)}</div><div class="label">${sub}</div></div><button class="round" data-a="deselect" aria-label="Close">${icon('close', 18)}</button></div>`;
const NOTE = '<p class="note">These sizes are for planning, drawings and costing. A structural engineer must design the foundations from a soil report.</p>';

// every footing has a number, so that it can be found on the small plan and in lists
const numbered = N => new Map(N.footings.map((f, i) => [f.key, i + 1]));

// a small plan: tap a footing or a tie beam to change it
function miniPlan(N, sel) {
  const F = N.footings; if (!F.length) return '';
  const xs = F.map(f => f.x), zs = F.map(f => f.z), x0 = Math.min(...xs), z0 = Math.min(...zs), span = Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0, 4), pad = span * .08 + .8;
  const w = Math.max(...xs) - x0 + pad * 2, h = Math.max(...zs) - z0 + pad * 2, u = Math.max(w, h * 1.3) / 340, no = numbered(N);
  const ties = [...N.ties.map(t => [t, false]), ...N.cuts.map(t => [t, true])].map(([t, cut]) => {
    const on = sel?.t === 'tie' && sel.key === t.key, line = `x1="${t.a.x.toFixed(3)}" y1="${t.a.z.toFixed(3)}" x2="${t.b.x.toFixed(3)}" y2="${t.b.z.toFixed(3)}"`;
    return `<g data-found="tie" data-key="${esc(t.key)}" style="cursor:pointer"><line ${line} stroke="transparent" stroke-width="${14 * u}"/><line ${line} stroke="${on ? 'var(--red)' : 'currentColor'}" stroke-width="${(on ? 5 : 3) * u}" opacity="${cut ? .25 : .75}" ${cut ? `stroke-dasharray="${4 * u} ${4 * u}"` : ''}/></g>`;
  }).join('');
  const pads = F.map(f => { const on = sel?.t === 'footing' && sel.key === f.key, s = Math.max(f.len, 9 * u), d = Math.max(f.wid, 9 * u);
    return `<g data-found="footing" data-key="${esc(f.key)}" style="cursor:pointer"><circle cx="${f.x.toFixed(3)}" cy="${f.z.toFixed(3)}" r="${13 * u}" fill="transparent"/><rect x="${(f.x - s / 2).toFixed(3)}" y="${(f.z - d / 2).toFixed(3)}" width="${s.toFixed(3)}" height="${d.toFixed(3)}" transform="rotate(${(-f.rot).toFixed(2)} ${f.x.toFixed(3)} ${f.z.toFixed(3)})" fill="${on ? 'var(--red)' : 'currentColor'}"/>${F.length <= 90 ? `<text x="${(f.x + s / 2 + u).toFixed(3)}" y="${(f.z - d / 2).toFixed(3)}" font-size="${9 * u}" fill="currentColor">${no.get(f.key)}</text>` : ''}</g>`; }).join('');
  return `<svg viewBox="${(x0 - pad).toFixed(2)} ${(z0 - pad).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}" role="img" aria-label="Footing plan. Tap a footing or tie beam." style="width:100%;max-height:340px;display:block;border:1px solid currentColor;border-radius:14px">${ties}${pads}</svg>`;
}

export function foundSection(app, M, open) {
  const s = app.S, N = M.found, F = s.found, L = v => esc(app.fmtLen(v));
  const rooms = M.rooms.filter(r => r.outside && !r.zone && !r.level).map(r => s.blocks.find(b => b.id === r.id)).filter(Boolean).slice(0, 60);
  const gone = [...F.rm.map(k => ['footing', k]), ...F.cut.map(k => ['tie beam', k])];
  const std = k => lenBox(app, `data-fnd="${k}"`, `fnd_${k}`, FOUND[k][0], F[k]);
  const levels = `<div class="label">Ground and floor levels</div><div class="grid2">${lenBox(app, 'data-fnd="raise"', 'fnd_raise', 'Raise the whole plot by', F.raise)}${M.main ? lenBox(app, 'data-fnd="plinth"', 'fnd_plinth', 'Main floor above ground (plinth)', s.plinth) : ''}${rooms.map(b => lenBox(app, `data-fnd-room="${esc(b.id)}"`, `fndr_${esc(b.id)}`, `${b.name}: floor above ground`, b.fl || 0)).join('')}</div>
    ${F.raise ? sw('retain', 'Retaining wall around the raised plot', F.retain) : ''}
    ${N.raised.map(g => `<p class="note">${esc(g.name)}: raised ${L(g.h)}, ${g.fill.toFixed(1)} cu m of filling${g.retain ? `, ${g.wall.toFixed(1)} sq m of retaining wall` : ''}.</p>`).join('')}
    <p class="note">To raise only one part of the site, add a “Raised ground” area on the Plot tab.</p>`;
  const body = !F.on ? sw('on', 'Show footings and tie beams', false) + levels : `${sw('on', 'Show footings and tie beams', true)}
    <p class="note">${N.footings.length} footings, ${N.ties.length} tie beams · ${N.q.rcc.toFixed(1)} cu m of reinforced concrete · ${N.q.excav.toFixed(1)} cu m of digging. Use the layers button above the model to see below ground.</p>
    ${N.footings.length ? `${miniPlan(N, null)}<p class="note">Tap a square or a line on this plan to change that one footing or tie beam.</p>
    <div class="tw"><table><tr><th>Mark</th><th>Size</th><th>Depth</th><th class="r">Nos</th></tr>${N.schedule.map(r => `<tr><td>${r.mark}</td><td>${L(r.len)} × ${L(r.wid)} × ${L(r.thk)}</td><td>${L(r.depth)}</td><td class="r">${r.n}</td></tr>`).join('')}</table></div>` : '<p class="note">Footings appear under every column that stands on the ground.</p>'}
    <div class="label">Standard footing</div><div class="grid2">${['len', 'wid', 'thk', 'depth', 'ped', 'pcc'].map(std).join('')}</div>
    <div class="label">Tie beams</div>${sw('tie', 'Join the columns with tie beams', F.tie)}<div class="grid2">${F.tie ? std('span') : ''}${['tieW', 'tieD', 'tieTop'].map(std).join('')}<label><span>Reinforcement (kg per cu m)</span><input data-fnd="rebar" id="fnd_rebar" type="number" step="any" inputmode="decimal" value="${F.rebar}"></label></div>
    ${gone.length ? `<div class="row">${gone.slice(0, 16).map(([what, k], i) => `<button class="pill sm" data-found-a="restore" data-key="${esc(k)}">${icon('undo', 16)}Restore ${what} ${i + 1}</button>`).join('')}</div>` : ''}
    ${levels}
    <button class="pill sm" data-found-a="reset">Put every footing and tie beam back to standard</button>`;
  return `<details class="fold" data-fold="found" ${open.found ? 'open' : ''}><summary>Foundations, tie beams and ground levels</summary><div class="in">${body}${NOTE}</div></details>`;
}

export function foundPanel(app, M, sel) {
  const s = app.S, N = M.found, L = v => esc(app.fmtLen(v)), no = numbered(N);
  if (sel.t === 'tie') {
    const t = N.ties.find(q => q.key === sel.key), cut = !t && N.cuts.find(q => q.key === sel.key), x = t || cut; if (!x) return null;
    return head('Tie beam', `${L(x.len)} · between footing ${no.get(x.a.key)} and ${no.get(x.b.key)}${cut ? ' · removed' : ''}`) + miniPlan(N, sel)
      + `<p class="note">Section ${L(N.tieW)} × ${L(N.tieD)}. Change the size for all tie beams under Foundations.</p>
      ${cut ? `<button class="pill sm" data-found-a="restore" data-key="${esc(x.key)}">${icon('undo', 16)}Put it back</button>` : `<button class="pill sm" data-found-a="cut" style="color:var(--red)">${icon('trash', 16)}Remove this tie beam</button>`}${NOTE}`;
  }
  const f = N.footings.find(q => q.key === sel.key); if (!f) return null;
  const col = M.columns.find(c => c.key === f.key) || M.rframe.columns.find(c => c.key === f.key), mine = N.ties.filter(t => t.a === f || t.b === f), far = q => Math.hypot(q.x - f.x, q.z - f.z);
  const others = N.footings.filter(q => q !== f && !mine.some(t => t.a === q || t.b === q)).sort((a, b) => far(a) - far(b)).slice(0, 60);
  return head(`Footing ${no.get(f.key)} · ${f.mark}`, `${col ? `Under column ${esc(columnMarks(M).of(col) || '')} · ` : ''}${f.own ? 'your own size' : 'standard size'}`) + miniPlan(N, sel)
    + `<div class="grid2">${SIZES.map(k => lenBox(app, `data-fover="${k}"`, `fov_${k}`, FOUND[k][0], f[k])).join('')}
    ${others.length ? `<label class="wide"><span>Add a tie beam from here to</span><select data-ftie id="ftie"><option value="">Choose a footing…</option>${others.map(q => `<option value="${esc(q.key)}">Footing ${no.get(q.key)} · ${L(far(q))} away</option>`).join('')}</select></label>` : ''}</div>
    ${mine.length ? `<div class="row">${mine.map(t => `<button class="pill sm" data-found-a="cut" data-key="${esc(t.key)}">${icon('trash', 16)}Tie to ${no.get(t.a === f ? t.b.key : t.a.key)}</button>`).join('')}</div>` : ''}
    <div class="row">${f.own ? '<button class="pill sm" data-found-a="standard">Use the standard size</button><button class="pill sm" data-found-a="allsize">Make this the standard</button>' : ''}<button class="pill sm" data-found-a="remove" style="color:var(--red)">${icon('trash', 16)}Remove footing</button></div>${NOTE}`;
}

export function removeFound(app, sel, select, key = sel.key, kind = sel.t) {
  const F = app.S.found, undo = [{ label: 'Undo', run: () => app.undo() }];
  if (kind === 'footing') { select(null); set(app, { rm: [...F.rm, key] }); toast('Footing removed.', undo); return; }
  if (sel?.t === 'tie') select(null);
  // a tie you added yourself is simply taken off again
  const other = key.split('~').reverse().join('~');
  set(app, F.add.includes(key) || F.add.includes(other) ? { add: F.add.filter(k => k !== key && k !== other), cut: F.cut.filter(k => k !== key) } : { cut: [...F.cut, key] });
  toast('Tie beam removed.', undo);
}

export function foundEvent(app, sel, e, select) {
  const s = app.S, F = s.found, t = e.target;
  if (e.type === 'change') {
    if (t.matches('[data-ftie]')) { if (t.value && sel?.t === 'footing') { const key = [sel.key, t.value].sort().join('~'); set(app, { add: [...F.add.filter(k => k !== key), key], cut: F.cut.filter(k => k !== key), tie: F.tie }); toast('Tie beam added.', [{ label: 'Undo', run: () => app.undo() }]); } return true; }
    if (t.matches('[data-fover]')) { const v = parseFloat(t.value) * app.fac(); if (Number.isFinite(v) && sel?.t === 'footing') set(app, { over: { ...F.over, [sel.key]: { ...F.over[sel.key], [t.dataset.fover]: v } } }); return true; }
    if (t.matches('[data-fnd-room]')) { const v = parseFloat(t.value) * app.fac(), id = t.dataset.fndRoom; if (Number.isFinite(v)) setTimeout(() => app.set({ blocks: app.S.blocks.map(b => b.id === id ? { ...b, fl: Math.max(0, Math.min(3, v)) } : b) }), 0); return true; }
    if (t.matches('[data-fnd]')) {
      const k = t.dataset.fnd; if (t.type === 'checkbox') { const on = t.checked; setTimeout(() => set(app, { [k]: on }), 0); return true; }
      const v = parseFloat(t.value) * (k === 'rebar' ? 1 : app.fac()); if (!Number.isFinite(v)) return true;
      setTimeout(() => k === 'plinth' ? app.set({ plinth: Math.max(0, Math.min(3, v)) }) : set(app, { [k]: v }), 0); return true;
    }
    return false;
  }
  const tap = t.closest('[data-found]'); if (tap) { select({ t: tap.dataset.found, key: tap.dataset.key }); return true; }
  const b = t.closest('[data-found-a]'); if (!b) return false;
  const a = b.dataset.foundA, key = b.dataset.key;
  if (a === 'remove') removeFound(app, sel, select);
  if (a === 'cut') removeFound(app, sel, select, key || sel.key, 'tie');
  if (a === 'restore') set(app, { rm: F.rm.filter(k => k !== key), cut: F.cut.filter(k => k !== key) });
  if (a === 'standard') { const over = { ...F.over }; delete over[sel.key]; set(app, { over }); }
  if (a === 'allsize') { const own = F.over[sel.key] || {}, over = { ...F.over }; delete over[sel.key]; set(app, { ...own, over }); }
  if (a === 'reset') ask('Reset foundations', 'Give every footing the standard size, restore removed footings and tie beams, and remove the tie beams you added?', 'Reset', true).then(y => { if (y) { select(null); set(app, { over: {}, rm: [], cut: [], add: [] }); } });
  return true;
}
