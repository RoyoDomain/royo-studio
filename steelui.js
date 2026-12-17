// Choosing steel sections, and the details of one column. Used by the plan and by the steel screen.
import * as C from './core.js';
import { columnMarks } from './drawings.js';
import { frameOps, isRoomKey, RSECS } from './rframe.js';
import { $, $$, esc, icon, sheet, options, chips, toast } from './ui.js';

const kgm = code => { const p = C.parseSec(code); return p ? `${p.kgm} kg/m` : ''; };
// A select of stock sizes for a part. value 'auto' lets the app choose. attr names the field.
export function secPick(attr, role, value, autoCode, label = 'Section') {
  const shapes = C.ROLE_SHAPES[role] || Object.keys(C.SEC_SHAPES), cur = value || 'auto';
  const known = shapes.some(k => (C.STOCK[k] || []).includes(cur));
  const groups = shapes.filter(k => C.STOCK[k]).map(k => `<optgroup label="${esc(C.SEC_SHAPES[k])}">${C.STOCK[k].map(c => `<option value="${esc(c)}" ${c === cur ? 'selected' : ''}>${esc(c)} · ${kgm(c)}</option>`).join('')}</optgroup>`).join('');
  return `<label class="wide"><span>${esc(label)}</span><select ${attr} id="sec_${role}" data-role="${role}"><option value="auto" ${cur === 'auto' ? 'selected' : ''}>Automatic${autoCode ? ` (${esc(autoCode)})` : ''}</option>${cur !== 'auto' && !known ? `<option value="${esc(cur)}" selected>${esc(cur)} · ${kgm(cur)} (your size)</option>` : ''}<option value="custom">Type my own size…</option>${groups}</select></label>`;
}

// A sheet for any shape and size.
export function customSize(role, current, done) {
  const shapes = C.ROLE_SHAPES[role] || Object.keys(C.SHAPE_FIELDS);
  const now = C.parseSec(current);
  let shape = now && shapes.includes(now.kind) ? now.kind : shapes[0];
  const sh = sheet({ title: 'Your own section', actions: [{ label: 'Cancel' }, { label: 'Use this size', kind: 'solid', run: () => {
    let code;
    if (!C.SHAPE_FIELDS[shape]) code = $('[data-stock]', sh.body).value;
    else { const v = $$('[data-n]', sh.body).map(i => +i.value); if (v.some(n => !(n > 0))) { toast('Fill every size with a number above zero.'); return true; } code = C.composeSec(shape, v); }
    if (!C.parseSec(code)) { toast('That size does not work out. Check that the thickness is smaller than the section.'); return true; }
    done(code);
  } }] });
  const preview = () => { const out = $('[data-out]', sh.body); if (!out) return; const code = C.SHAPE_FIELDS[shape] ? C.composeSec(shape, $$('[data-n]', sh.body).map(i => +i.value)) : $('[data-stock]', sh.body).value, p = C.parseSec(code); out.textContent = p ? `${code} · about ${p.kgm} kg per metre` : 'Not a workable size yet'; };
  const paint = () => {
    const f = C.SHAPE_FIELDS[shape], from = now && now.kind === shape ? now.code.slice(shape.length + 1).split(/[x-]/).map(Number) : null;
    // square tube codes carry the side twice
    const start = from && shape === 'SHS' ? [from[0], from[2]] : from;
    sh.body.innerHTML = `${chips('shape', shapes.map(k => [k, C.SEC_SHAPES[k]]), shape)}<div class="grid2" style="margin-top:12px">${f ? f.map(([l, d], i) => `<label><span>${l} (mm)</span><input data-n type="number" inputmode="decimal" step="any" min="0" id="cs_${i}" value="${start?.[i] ?? d}"></label>`).join('') : `<label class="wide"><span>Rolled size (IS 808)</span><select data-stock>${options(C.STOCK[shape].map(c => [c, `${c} · ${kgm(c)}`]), current)}</select></label>`}</div><p class="note" data-out role="status"></p><p class="note">Sizes you choose are drawn and weighed as given. A structural engineer must confirm them before fabrication.</p>`;
    preview();
  };
  sh.body.addEventListener('click', e => { const c = e.target.closest('[data-chips=shape] [data-v]'); if (c) { shape = c.dataset.v; paint(); } });
  sh.body.addEventListener('input', preview); sh.body.addEventListener('change', preview);
  paint();
}

// Reads a section select: asks for a size when "own size" is picked.
export function secChange(el, current, apply, repaint) {
  if (el.value !== 'custom') return apply(el.value);
  const role = el.dataset.role; repaint?.(); customSize(role, current, apply);
}

export const columnRole = c => c.kind === 'floor' ? 'floorColumn' : c.kind === 'post' ? 'post' : c.kind === 'canopy' ? 'canopy' : 'column';
const KIND = { main: 'Main column', extra: 'Added column', post: 'Gable wind post', floor: 'Floor column', canopy: 'Canopy post' };

// A column of the frame shared by the separate rooms.
function roomColumnPanel(app, M, c) {
  const s = app.S, F = s.rframe, own = F.sec[c.key], mv = F.mv[c.key] || [0, 0], names = c.rooms.map(id => M.rooms.find(r => r.id === id)?.name).filter(Boolean);
  const len = (f, l, v) => `<label><span>${l} (${app.unit()})</span><input data-rcol="${f}" id="rcol_${f}" type="number" step="any" inputmode="decimal" value="${+(v / app.fac()).toFixed(2)}"></label>`;
  return `<div class="row spread nowrap"><div class="grow"><div class="dm" style="font-size:19px">Column ${esc(columnMarks(M).of(c))}</div><div class="label">${names.length ? esc(`${names.length > 1 ? 'Shared by ' : ''}${names.join(' + ')}`) : 'Added by you'}${c.moved ? ' · moved by you' : ''}</div></div><button class="round" data-a="deselect" aria-label="Close">${icon('close', 18)}</button></div>
    <p class="note">Drag it or use the arrows. Height ${esc(app.fmtLen(c.y1 - c.y0))}, set by the roof above it.</p>
    <div class="grid2">${c.added ? '' : len('x', 'Moved to the right', mv[0]) + len('y', 'Moved to the back', mv[1])}${secPick('data-rsec', 'column', own, c.sec)}</div>
    <div class="row">${c.moved ? '<button class="pill sm" data-rcol-a="home">Put back</button>' : ''}<button class="pill sm" data-rcol-a="copy">${icon('copy', 16)}Add one beside it</button><button class="pill sm" data-rcol-a="remove" style="color:var(--red)">${icon('trash', 16)}Remove</button></div>`;
}
function roomColumnEvent(app, M, c, e, select) {
  const s = app.S, t = e.target, set = rframe => app.set({ rframe });
  if (e.type === 'change') {
    if (t.matches('[data-rsec]')) { const own = s.rframe.sec[c.key]; secChange(t, own, sec => app.set({ rframe: frameOps.section(app.S, c.key, sec) }), () => { t.value = own || 'auto'; }); return true; }
    if (t.matches('[data-rcol]')) { const v = parseFloat(t.value) * app.fac(); if (!Number.isFinite(v)) return true; const [x, y] = s.rframe.mv[c.key] || [0, 0]; set(frameOps.shift(s, c.key, t.dataset.rcol === 'x' ? v - x : 0, t.dataset.rcol === 'y' ? v - y : 0)); return true; }
    return false;
  }
  const a = t.closest('[data-rcol-a]')?.dataset.rcolA; if (!a) return false;
  if (a === 'home') set(frameOps.home(s, c.key));
  if (a === 'copy') { const r = frameOps.add(s, M, c.x + 1.2, c.z, c.level); select({ t: 'column', key: r.key }); set(r.rframe); }
  if (a === 'remove') { select(null); set(frameOps.remove(s, c.key)); toast('Column removed. The beams stay.', [{ label: 'Undo', run: () => app.undo() }]); }
  return true;
}
export { isRoomKey, RSECS };

// The panel for one structural column. sel: { t:'column', key, scope }
export function columnPanel(app, M, sel) {
  const s = app.S, c = M.columns.find(q => q.key === sel.key); if (!c) return null;
  if (c.kind === 'room') return roomColumnPanel(app, M, c);
  const g = C.geom(s), mark = columnMarks(M).of(c), own = c.own;
  const where = c.kind === 'main' ? `Frame ${c.i + 1} of ${g.zs.length} · line ${c.j + 1} of ${g.cols.length}` : c.kind === 'post' ? `${c.end === 'front' ? 'Front' : 'Back'} end wall` : KIND[c.kind];
  const canLine = c.kind === 'main';
  const len = (f, l, v) => `<label><span>${l} (${app.unit()})</span><input data-col="${f}" id="col_${f}" type="number" step="any" inputmode="decimal" value="${+(v / app.fac()).toFixed(2)}"></label>`;
  return `<div class="row spread nowrap"><div class="grow"><div class="dm" style="font-size:19px">${esc(KIND[c.kind] || 'Column')} ${esc(mark)}</div><div class="label">${esc(where)}${c.moved ? ' · moved by you' : ''}</div></div><button class="round" data-a="deselect" aria-label="Close">${icon('close', 18)}</button></div>
    <p class="note">Use the arrows to move it, drag it, or type its exact place.</p>
    ${canLine ? chips('scope', [['one', 'This column'], ['frame', 'Whole frame'], ['line', 'Whole line']], sel.scope || 'one') : ''}
    <div class="grid2">${len('x', 'From the left wall', c.x + s.W / 2)}${len('z', 'From the back wall', c.z + s.L / 2)}${secPick('data-colsec', columnRole(c), own, c.sec)}</div>
    <div class="row">${c.moved && c.kind !== 'extra' ? '<button class="pill sm" data-col-a="home">Put back</button>' : ''}<button class="pill sm" data-col-a="copy">${icon('copy', 16)}Add one beside it</button><button class="pill sm" data-col-a="remove" style="color:var(--red)">${icon('trash', 16)}Remove</button></div>`;
}

// Handles clicks and changes inside the column panel. Returns true when it dealt with the event.
export function columnEvent(app, M, sel, e, select) {
  const s = app.S, c = M.columns.find(q => q.key === sel.key); if (!c) return false;
  if (c.kind === 'room') return roomColumnEvent(app, M, c, e, select);
  const t = e.target;
  if (e.type === 'change') {
    if (t.matches('[data-colsec]')) { secChange(t, c.own, sec => app.set({ steel: C.steelOps.columnSection(app.S, c.key, sec) }), () => { t.value = c.own || 'auto'; }); return true; }
    if (t.matches('[data-col]')) {
      const v = parseFloat(t.value) * app.fac(); if (!Number.isFinite(v)) return true;
      const x = t.dataset.col === 'x' ? v - s.W / 2 : c.x, z = t.dataset.col === 'z' ? v - s.L / 2 : c.z;
      app.set({ steel: C.steelOps.moveColumn(s, c.key, x, z) }); return true;
    }
    return false;
  }
  const scope = t.closest('[data-chips=scope] [data-v]'); if (scope) { select({ ...sel, scope: scope.dataset.v }); return true; }
  const a = t.closest('[data-col-a]')?.dataset.colA; if (!a) return false;
  if (a === 'home') app.set({ steel: C.steelOps.homeColumn(s, c.key) });
  if (a === 'copy') { const r = C.steelOps.addColumn(s, c.x + (c.x > 0 ? -1.2 : 1.2), c.z); select({ t: 'column', key: r.key }); app.set({ steel: r.steel }); }
  if (a === 'remove') { const name = KIND[c.kind] || 'Column'; select(null); app.set({ steel: C.steelOps.removeColumn(s, c.key) }); toast(`${name} removed.`, [{ label: 'Undo', run: () => app.undo() }]); }
  return true;
}
