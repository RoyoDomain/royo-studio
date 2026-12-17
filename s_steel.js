// The steel panel: frame type, truss, grid lines, gable posts, bracing and section sizes, all editable.
import * as C from './core.js';
import { esc, icon, options, ask, toast } from './ui.js';
import { secPick, secChange, columnRole } from './steelui.js';
import { frameOps, isRoomKey, RSECS, roomFrameTotals } from './rframe.js';
import { foundSection, foundPanel, foundEvent } from './s_found.js';

const TRUSS = ['pratt', 'howe', 'fink', 'warren'];
const roleName = r => C.ROLES[r] || r;
// every part of the frame, with the role that sets its size
const parts = M => [
  ...M.members.map(m => ({ role: m.role, sec: m.sec, len: C.lengthOf(m), kind: m.kind })),
  ...M.beams.map(m => ({ role: m.role, sec: m.sec, len: C.lengthOf(m), kind: m.kind })),
  ...M.columns.filter(c => c.kind !== 'placed' && c.kind !== 'room').map(c => ({ role: columnRole(c), sec: c.sec, len: c.y1 - c.y0, kind: 'column', own: c.own })),
];
// the size the app would choose for a role (shown beside "Automatic")
const autoOf = (s, list, role) => s.steel.secs[role] ? '' : list.find(p => p.role === role && !p.own && p.kind !== 'haunch')?.sec || '';

export function steelSummary(app) {
  const e = app.estimate(), M = e.M, rows = M.main ? C.steelTakeoff(M, app.S.plinth) : [], rooms = roomFrameTotals(M.rframe).kg, kg = rows.reduce((a, r) => a + r.kg, 0) + rooms;
  const floor = (M.main ? app.S.W * app.S.L * M.nMain : 0) + M.rooms.filter(r => r.outside).reduce((a, r) => a + r.area, 0);
  return { kg, rooms, rate: floor ? kg / floor : 0 };
}
// the frame shared by the separate rooms
function roomSection(app, M, open) {
  const s = app.S, F = s.rframe, T = roomFrameTotals(M.rframe), outside = M.rooms.some(r => r.outside && !r.zone);
  if (!outside && !F.links.length) return '';
  const sw = `<label class="switch"><span>Steel frame for separate rooms</span><input data-rf="on" id="rf_on" type="checkbox" ${F.on ? 'checked' : ''}><i></i></label>`;
  const gone = [...F.rm.map(k => [k, 'column']), ...F.rmB.map(k => [k, 'beam'])];
  return `<details class="fold" data-fold="rooms" ${open.rooms ?? !M.main ? 'open' : ''}><summary>Room frame (shared columns)</summary><div class="in">${sw}
    ${F.on ? `<p class="note">${M.rframe.columns.length} columns, ${new Set(M.rframe.beams.map(b => b.key)).size} beams, ${(T.kg / 1000).toFixed(2)} t. Where rooms meet they share one column. Tap a column or beam in the model to move, resize or remove it.</p>
    <div class="grid2"><label><span>Longest gap between columns (${app.unit()})</span><input data-rf="bay" id="rf_bay" type="number" step="any" inputmode="decimal" value="${+(F.bay / app.fac()).toFixed(2)}"></label>${Object.entries(RSECS).map(([k, [label, d]]) => secPick('data-rfsec', k === 'col' ? 'column' : k === 'pur' ? 'purlin' : 'rafter', F[k] === d ? undefined : F[k], d, label).replace(`id="sec_`, `data-key="${k}" id="rf_${k}_`)).join('')}</div>` : ''}
    ${gone.length ? `<div class="row">${gone.slice(0, 14).map(([k, what], i) => `<button class="pill sm" data-rrestore="${esc(k)}">${icon('undo', 16)}Restore ${what} ${i + 1}</button>`).join('')}</div>` : ''}
    <button class="pill sm" data-rf-a="reset">Put the room frame back to automatic</button></div></details>`;
}

export function steelPanel(app, sel, open) {
  const s = app.S, e = app.estimate(), M = e.M, st = s.steel, g = C.geom(s), list = parts(M), unit = app.unit();
  const len = (f, label, v) => `<label><span>${label} (${unit})</span><input data-st="${f}" id="st_${f}" type="number" step="any" inputmode="decimal" value="${+(v / app.fac()).toFixed(2)}"></label>`;
  const pick = (f, label, o, v, cls = '') => `<label class="${cls}"><span>${label}</span><select data-st="${f}" id="st_${f}">${options(o, v)}</select></label>`;
  const sw = (f, label, v) => `<label class="switch"><span>${label}</span><input data-st="${f}" id="st_${f}" type="checkbox" ${v ? 'checked' : ''}><i></i></label>`;
  const head = (title, sub) => `<div class="row spread nowrap"><div class="grow"><div class="dm" style="font-size:19px">${esc(title)}</div><div class="label">${sub}</div></div><button class="round" data-a="deselect" aria-label="Close">${icon('close', 18)}</button></div>`;
  const bayRow = side => {
    const n = side === 'left' || side === 'right' ? g.nb : g.cols.length - 1, on = new Set(C.bayList(st.brace[side], n));
    return `<div class="chips scroll" role="group" aria-label="Braced bays, ${esc(C.SIDES[side])}">${Array.from({ length: n }, (_, i) => `<button class="chip" data-bay="${side}:${i}" aria-pressed="${on.has(i)}">Bay ${i + 1}</button>`).join('')}</div>`;
  };

  if (sel?.t === 'footing' || sel?.t === 'tie') return foundPanel(app, M, sel);
  if (sel?.t === 'rbeam') {
    const mine = M.rframe.beams.filter(b => b.key === sel.key); if (!mine.length) return null;
    return head('Beam', `${esc(app.fmtLen(mine.reduce((a, b) => a + C.lengthOf(b), 0)))} · ${esc(mine[0].sec)}`) + `<div class="grid2">${secPick('data-rbsec', 'rafter', s.rframe.sec[sel.key], mine[0].sec, 'Section')}</div><button class="pill sm" data-rf-a="delbeam" style="color:var(--red)">${icon('trash', 16)}Remove this beam</button>`;
  }
  if (sel?.t === 'rlink') {
    const m = M.rframe.members.find(q => q.id === sel.id), l = s.rframe.links.find(q => q.id === sel.id); if (!m || !l) return null;
    return head('Your member', `${esc(app.fmtLen(C.lengthOf(m)))} · ${esc(m.sec)}`) + `<div class="grid2">${secPick('data-rlsec', 'rafter', l.sec || undefined, m.sec, 'Section')}</div><button class="pill sm" data-rf-a="dellink" style="color:var(--red)">${icon('trash', 16)}Delete this member</button>`;
  }
  if (sel?.t === 'rframe') {
    const k = sel.kind, mine = M.rframe.members.filter(q => q.kind === k); if (!mine.length) return null;
    return head(RSECS[k][0], `${mine.length} pieces · ${esc(app.fmtLen(mine.reduce((a, b) => a + C.lengthOf(b), 0)))}`) + `<div class="grid2">${secPick('data-rfsec', k === 'pur' ? 'purlin' : 'rafter', s.rframe[k] === RSECS[k][1] ? undefined : s.rframe[k], RSECS[k][1], 'Section for all of these').replace(`id="sec_`, `data-key="${k}" id="rf_${k}_`)}</div>`;
  }
  if (sel?.t === 'bay') {
    const r = st.brace[sel.side];
    return head(`${C.SIDES[sel.side]} bracing`, `Bay ${sel.bay + 1}`) + `<div class="grid2">${pick('btype:' + sel.side, 'Bracing type', C.BRACE_TYPES, r.type)}${pick('bmode:' + sel.side, 'Where', C.BAY_MODES, r.mode)}${secPick('data-sec', 'brace', st.secs.brace, autoOf(s, list, 'brace'), 'Bracing section (all sides)')}</div>${bayRow(sel.side)}<button class="pill sm" data-bay="${sel.side}:${sel.bay}" style="color:var(--red)">${icon('trash', 16)}Remove from this bay</button>`;
  }
  if (sel?.t === 'steel') {
    const mine = list.filter(p => p.role === sel.role), total = mine.reduce((a, p) => a + p.len, 0), kg = mine.reduce((a, p) => a + p.len * (C.parseSec(p.sec)?.kgm || 0), 0);
    if (!mine.length) return null;
    return head(roleName(sel.role), `${mine.length} pieces · ${esc(app.fmtLen(total))} · about ${(kg / 1000).toFixed(2)} t`) + `<div class="grid2">${secPick('data-sec', sel.role, st.secs[sel.role], autoOf(s, list, sel.role), 'Section for all of these')}</div><p class="note">All highlighted parts take this size.</p>`;
  }
  if (sel?.t === 'member') {
    const c = st.custom.find(q => q.id === sel.id), m = M.members.find(q => q.id === sel.id); if (!c || !m) return null;
    return head('Your member', `${esc(app.fmtLen(C.lengthOf(m)))} · ${esc(m.sec)}`) + `<div class="grid2">${secPick('data-msec', 'web', c.sec === 'auto' ? undefined : c.sec, '', 'Section')}</div><button class="pill sm" data-st-a="delmember" style="color:var(--red)">${icon('trash', 16)}Delete this member</button>`;
  }

  const sum = steelSummary(app);
  if (!M.main) return `<div class="row spread nowrap"><div class="grow"><div class="dm" style="font-size:19px">Steel frame</div><div class="label">${(sum.kg / 1000).toFixed(2)} t · ${sum.rate.toFixed(1)} kg per sq m</div></div></div>${roomSection(app, M, open) || '<p class="note">Add rooms on the Plot tab and their frame appears here.</p>'}${foundSection(app, M, open)}<p class="note">Automatic sizes are starting values only. A structural engineer must design and confirm the frame before fabrication.</p>`;
  const roles = Object.keys(C.ROLES).filter(r => list.some(p => p.role === r));
  const fold = (k, title, body) => `<details class="fold" data-fold="${k}" ${open[k] ? 'open' : ''}><summary>${title}</summary><div class="in">${body}</div></details>`;
  const warn = M.steel?.warnings || [], removed = M.steel?.removed || [];
  const posts = k => pick('posts:' + k, `${k === 'front' ? 'Front' : 'Back'} end posts`, [['auto', `Automatic (${g.endPosts[k].length} now)`], ['none', 'None: clear opening'], ...[1, 2, 3, 4, 5, 6].map(n => [n, `${n} post${n > 1 ? 's' : ''}`])], st.posts[k]);
  const positions = (a, size) => a.map(v => +((v + size / 2) / app.fac()).toFixed(2)).join(', ');
  return `<div class="row spread nowrap"><div class="grow"><div class="dm" style="font-size:19px">Steel frame</div><div class="label">${(sum.kg / 1000).toFixed(2)} t · ${sum.rate.toFixed(1)} kg per sq m</div></div></div>
    <p class="note">Tap any column, rafter, truss, purlin or brace to change it.</p>
    ${warn.length ? `<div class="warns">${warn.map(w => `<p class="note">▲ ${esc(w)}</p>`).join('')}</div>` : ''}
    ${removed.length ? `<div class="row">${removed.slice(0, 12).map(c => `<button class="pill sm" data-restore="${esc(c.key)}">${icon('undo', 16)}Restore ${c.kind === 'post' ? `${c.end} post` : c.kind === 'canopy' ? 'canopy post' : c.kind === 'floor' ? 'floor column' : `column ${c.i + 1}/${c.j + 1}`}</button>`).join('')}</div>` : ''}
    ${roomSection(app, M, open)}
    ${foundSection(app, M, open)}
    ${fold('type', 'Frame and top truss', `<div class="grid2">${pick('type', 'Frame type', C.FRAME_TYPES, st.type, 'wide')}${TRUSS.includes(st.type) ? len('heel', 'Truss depth at the eaves', st.heel) + len('panel', 'Truss panel length', st.panel) : sw('haunch', 'Haunches at the eaves', st.haunch)}${len('eave', 'Eave height', s.eave)}${len('bay', 'Frame spacing (largest)', s.bay)}<label><span>Spans across the width</span><input data-st="spans" id="st_spans" type="number" min="1" max="12" step="1" value="${g.cols.length - 1}"></label></div>`)}
    ${fold('grid', 'Column and frame positions', `<div class="grid2"><label class="wide"><span>Frames, measured from the back wall (${unit})</span><input data-st="frames" id="st_frames" type="text" inputmode="decimal" value="${positions(g.zs, s.L)}"></label><label class="wide"><span>Column lines, measured from the left wall (${unit})</span><input data-st="lines" id="st_lines" type="text" inputmode="decimal" value="${positions(g.cols, s.W)}"></label></div><p class="note">Separate the figures with commas. The two ends always stay at the walls.</p>`)}
    ${fold('posts', 'Gable end posts (front columns)', `<div class="grid2">${posts('front')}${posts('back')}</div><p class="note">These are the posts that stand across the front and back walls. Remove them all, set their number, or tap one in the model and move it.</p>`)}
    ${fold('brace', 'Side and roof bracing', Object.keys(C.SIDES).map(side => `<div class="grid2">${pick('btype:' + side, C.SIDES[side], C.BRACE_TYPES, st.brace[side].type)}${st.brace[side].type === 'none' ? '<span></span>' : pick('bmode:' + side, 'Bays', C.BAY_MODES, st.brace[side].mode)}</div>${st.brace[side].type === 'none' ? '' : bayRow(side)}`).join('') + sw('roofBrace', 'Roof bracing', st.roofBrace))}
    ${fold('secs', 'I-beam and section sizes', `<div class="grid2">${roles.map(r => secPick('data-sec', r, st.secs[r], autoOf(s, list, r), roleName(r))).join('')}</div>`)}
    ${fold('sheet', 'Purlins and girts', `<div class="grid2">${len('purlinGap', 'Purlin spacing', st.purlinGap)}${len('girtGap', 'Girt spacing', st.girtGap)}</div>`)}
    <button class="pill sm" data-st-a="reset">Put columns and grid back to automatic</button>
    <p class="note">Automatic sizes are starting values only. A structural engineer must design and confirm the frame before fabrication.</p>`;
}

export function steelEvent(app, sel, e, select, repaint) {
  const s = app.S, g = C.geom(s), st = s.steel, ops = C.steelOps, t = e.target;
  if (foundEvent(app, sel, e, select)) return true;
  const set = (change, extra = {}) => app.set({ steel: ops.set(s, change), ...extra });
  const rf = rframe => app.set({ rframe });
  if (e.type === 'change') {
    if (t.matches('[data-rfsec]')) { const k = t.dataset.key, d = RSECS[k][1]; secChange(t, s.rframe[k], v => app.set({ rframe: frameOps.set(app.S, { [k]: v === 'auto' ? d : v }) }), () => { t.value = s.rframe[k] === d ? 'auto' : s.rframe[k]; }); return true; }
    if (t.matches('[data-rbsec]')) { const own = s.rframe.sec[sel.key]; secChange(t, own, v => app.set({ rframe: frameOps.section(app.S, sel.key, v) }), () => { t.value = own || 'auto'; }); return true; }
    if (t.matches('[data-rlsec]')) { const own = s.rframe.links.find(q => q.id === sel.id)?.sec; secChange(t, own, v => app.set({ rframe: frameOps.linkSection(app.S, sel.id, v) }), () => { t.value = own || 'auto'; }); return true; }
    if (t.matches('[data-rf]')) { const k = t.dataset.rf, v = k === 'on' ? t.checked : parseFloat(t.value) * app.fac(); if (k === 'on' || Number.isFinite(v)) setTimeout(() => rf(frameOps.set(app.S, { [k]: v })), 0); return true; }
    if (t.matches('[data-sec]')) { const role = t.dataset.role; secChange(t, st.secs[role], v => app.set({ steel: ops.section(app.S, role, v) }), () => { t.value = st.secs[role] || 'auto'; }); return true; }
    if (t.matches('[data-msec]')) { const c = st.custom.find(q => q.id === sel.id); secChange(t, c?.sec, v => app.set({ steel: ops.memberSection(app.S, sel.id, v) }), () => { t.value = c?.sec || 'auto'; }); return true; }
    const f = t.dataset.st; if (!f) return false;
    const num = parseFloat(t.value), metres = num * app.fac(), flag = t.type === 'checkbox';
    setTimeout(() => {
      if (f === 'type') return set({ type: t.value });
      if (f === 'haunch' || f === 'roofBrace') return set({ [f]: t.checked });
      if (f.startsWith('btype:')) { const side = f.slice(6); return app.set({ steel: ops.brace(s, side, { type: t.value }) }); }
      if (f.startsWith('bmode:')) { const side = f.slice(6), n = side === 'left' || side === 'right' ? g.nb : g.cols.length - 1; return app.set({ steel: ops.brace(s, side, t.value === 'pick' ? { mode: 'pick', pick: C.bayList(st.brace[side], n) } : { mode: t.value }) }); }
      if (f.startsWith('posts:')) { const side = f.slice(6), v = t.value === 'auto' || t.value === 'none' ? t.value : +t.value; const cols = Object.fromEntries(Object.entries(st.cols).filter(([k]) => !k.startsWith('p' + side[0] + '.'))); return set({ posts: { ...st.posts, [side]: v }, cols }); }
      if (f === 'frames' || f === 'lines') {
        const v = t.value.split(/[,; ]+/).filter(Boolean).map(Number); if (!v.length || !v.every(Number.isFinite)) { toast('Type positions as numbers separated by commas.'); return repaint(); }
        return app.set({ steel: ops.grid(s, g, f, v.map(q => q * app.fac())) });
      }
      if (!flag && !Number.isFinite(num)) return repaint();
      // a new spacing or number of spans lays the grid out afresh
      if (f === 'bay') return set({ frames: null, cols: {} }, { bay: metres });
      if (f === 'spans') return set({ lines: null, cols: {} }, { spans: Math.max(1, Math.min(12, Math.round(num))) });
      if (f === 'eave') return app.set({ eave: metres });
      return set({ [f]: metres });
    }, 0);
    return true;
  }
  const rr = t.closest('[data-rrestore]'); if (rr) { rf(frameOps.restore(s, rr.dataset.rrestore)); return true; }
  const ra = t.closest('[data-rf-a]')?.dataset.rfA;
  if (ra === 'delbeam') { const key = sel.key; select(null); rf(frameOps.removeBeam(s, key)); toast('Beam removed.', [{ label: 'Undo', run: () => app.undo() }]); return true; }
  if (ra === 'dellink') { const id = sel.id; select(null); rf(frameOps.removeLink(s, id)); return true; }
  if (ra === 'reset') { ask('Reset the room frame', 'Put every room column back to its automatic place, restore removed columns and beams, and remove the ones you added?', 'Reset', true).then(y => { if (y) { select(null); rf(frameOps.reset(app.S)); } }); return true; }
  const bay = t.closest('[data-bay]');
  if (bay) { const [side, i] = bay.dataset.bay.split(':'), n = side === 'left' || side === 'right' ? g.nb : g.cols.length - 1; if (sel?.t === 'bay' && sel.bay === +i && !bay.classList.contains('chip')) select(null); app.set({ steel: ops.toggleBay(s, g, side, +i, n) }); return true; }
  const back = t.closest('[data-restore]'); if (back) { app.set({ steel: ops.homeColumn(s, back.dataset.restore) }); return true; }
  const a = t.closest('[data-st-a]')?.dataset.stA;
  if (a === 'delmember') { select(null); app.set({ steel: ops.removeMember(s, sel.id) }); return true; }
  if (a === 'reset') { ask('Reset the grid', 'Put every column and frame back to its automatic place, and remove the columns and members you added? Frame type, bracing and section sizes are kept.', 'Reset', true).then(y => { if (y) { select(null); app.set({ steel: ops.reset(app.S) }); } }); return true; }
  return false;
}
