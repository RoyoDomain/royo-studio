// Everything about one room beyond its name and size: sides and corners, each wall on its own, heights, roof and shared roofs.
// Used by the Plot screen and by the Plan and 3D inspector.
import * as C from './core.js';
import * as ops from './ops.js';
import { esc } from './ui.js';
import { SIDEWALLS, BROOFS, FALLS, sideParts, localPts, reshape, planeOf, newId } from './blocks.js';
import { ROOFKINDS } from './broof.js';
import { flipRoom, mirrorCopy, repeatRoom } from './arrange.js';
import { bbox, round2, D2R } from './geo.js';

// what is open and picked stays that way while the panel is redrawn
const state = { open: new Set(), room: null, corner: 0, side: 0, rep: { cols: 3, rows: 1, gapX: 0, gapY: 0 } };
export const SWATCHES = [['#1f5fa8', 'Blue'], ['#a8322a', 'Red'], ['#2f6b45', 'Green'], ['#d9a31f', 'Yellow'], ['#8a9298', 'Grey'], ['#3a4046', 'Charcoal'], ['#eef1f2', 'White'], ['#9c5a3c', 'Terracotta']];

let shown = '';
export function showSide(id, edge) { const k = `${id}:${edge}`; if (k === shown && state.room === id) return; shown = k; state.room = id; state.side = edge; state.open.add('walls'); }

const lenOf = (P, i) => { const p = P[i], q = P[(i + 1) % P.length]; return Math.hypot(q.x - p.x, q.y - p.y); };
// which way a side faces, in the room's own axes (counter-clockwise outline)
export function sideName(P, i) {
  const p = P[i], q = P[(i + 1) % P.length], l = lenOf(P, i) || 1, nx = (q.y - p.y) / l, ny = -(q.x - p.x) / l;
  return ny < -.71 ? 'Front' : ny > .71 ? 'Back' : nx > .7 ? 'Right' : nx < -.7 ? 'Left' : 'Angled';
}

const fold = (id, title, body) => `<details class="fold" ${state.open.has(id) ? 'open' : ''}><summary data-fold="${id}">${title}</summary><div class="in">${body}</div></details>`;
const attrs = o => Object.entries(o).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
const num = (ctx, label, r, v, extra = {}, id = '') => `<label><span>${label} (${ctx.unit()})</span><input id="rm_${r}${id}" ${attrs({ r, t: 'len', ...extra })} type="number" step="any" inputmode="decimal" value="${+(v / ctx.fac()).toFixed(2)}"></label>`;
const select = (label, r, o, v, extra = {}, id = '') => `<label><span>${label}</span><select id="rm_${r}${id}" ${attrs({ r, ...extra })}>${Object.entries(o).map(([k, l]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
const button = (label, ra, extra = {}, cls = '') => `<button type="button" class="pill sm ${cls}" ${attrs({ ra, ...extra })}>${label}</button>`;
const chip = (label, on, ra, extra = {}) => `<button type="button" class="chip" aria-pressed="${!!on}" ${attrs({ ra, ...extra })}>${label}</button>`;
const tick = (label, r, on, extra = {}, id = '') => `<label class="tick"><input id="rm_${r}${id}" ${attrs({ r, ...extra })} type="checkbox" ${on ? 'checked' : ''}> ${esc(label)}</label>`;
const colours = (value, ra, extra = {}) => `<div class="row swatches">${SWATCHES.map(([c, n]) => `<button type="button" class="swatch${c === value ? ' on' : ''}" style="background:${c}" aria-label="${n}" aria-pressed="${c === value}" ${attrs({ ra, c, ...extra })}></button>`).join('')}</div>`;
const fallChips = (value, ra, extra, label) => `<div class="stack"><span class="label">${label}</span><div class="chips">${FALLS.map(([d, n]) => chip(n, Math.abs(value - d) < .5, ra, { ...extra, d })).join('')}</div></div>`;

function cornersPart(ctx, b, P) {
  const L = v => +(v / ctx.fac()).toFixed(2), U = ctx.unit(), n = P.length, c = Math.min(state.corner, n - 1), q = bbox(P);
  const sides = `<div class="grid2">${P.map((p, i) => num(ctx, `${i + 1} · ${sideName(P, i)}`, 'len', lenOf(P, i), { i }, i)).join('')}</div><p class="note">Changing a side moves the corner at its far end. Sides run round the room, starting at the front-left corner.</p>`;
  const four = n === 4 ? fold('quad', 'Set all four sides at once', `<p class="note">Measure the four sides and one diagonal, from the front-left corner to the back-right corner. Four sides alone do not fix a shape.</p><div class="grid2">${['Front', 'Right', 'Back', 'Left', 'Diagonal'].map((name, i) => `<label><span>${name} (${U})</span><input id="rm_q${i}" data-free="1" type="number" step="any" inputmode="decimal" value="${L(i < 4 ? lenOf(P, i) : Math.hypot(P[2].x - P[0].x, P[2].y - P[0].y))}"></label>`).join('')}</div>${button('Apply these sides', 'quad', {}, 'solid')}`) : '';
  const arrows = [['←', -1, 0, 'left'], ['↑', 0, 1, 'back'], ['↓', 0, -1, 'front'], ['→', 1, 0, 'right']].map(([t, x, y, w]) => `<button type="button" class="round" aria-label="Move corner ${w}" ${attrs({ ra: 'nudge', x, y })}>${t}</button>`).join('');
  return sides + four + `<span class="label">Move a corner</span><div class="chips">${P.map((p, i) => chip(`Corner ${i + 1}`, i === c, 'corner', { i })).join('')}</div>
    <div class="grid2">${num(ctx, 'From the left', 'cx', P[c].x - q.x0)}${num(ctx, 'From the front', 'cy', P[c].y - q.y0)}</div>
    <div class="row">${arrows}</div><p class="note">Each arrow moves corner ${c + 1} by ${U === 'ft' ? '6 inches' : '10 cm'}. On the Plan screen you can also drag the corner dots.</p>
    <div class="row">${button(`Add a corner after ${c + 1}`, 'addc')}${n > 3 ? button(`Remove corner ${c + 1}`, 'delc') : ''}</div>`;
}

function wallsPart(ctx, b, P, adders = true) {
  const n = P.length, i = Math.min(state.side, n - 1), len = lenOf(P, i), own = b.sides?.[i], parts = sideParts(b, i, len), W = Object.fromEntries(SIDEWALLS.map(k => [k, C.WALLS[k]]));
  const rows = parts.map((p, j) => {
    const raw = own?.[p.k] || { mat: '', colour: '' }, k = p.k, last = j === parts.length - 1;
    return `<div class="part stack"><div class="row spread nowrap"><span class="label">${parts.length > 1 ? `Part ${j + 1} · ` : ''}${esc(ctx.fmtLen(p.from))} to ${esc(ctx.fmtLen(p.to))}</span>${parts.length > 1 ? button('Remove', 'delpart', { k }) : ''}</div>
      <div class="grid2">${select('Wall type', 'mat', { '': `Same as room (${C.WALLS[b.wall]})`, ...W }, own ? raw.mat : '', { k }, k)}${last ? '' : num(ctx, 'Length of this part', 'pw', p.to - p.from, { k }, k)}
      ${p.mat === 'pufglass' ? num(ctx, 'Glass starts above floor', 'sill', p.sill, { k }, k) + num(ctx, 'Glass top above floor', 'head', p.head, { k }, k) : ''}</div>
      ${['open', 'glass', 'brick', 'jaali', 'stone'].includes(p.mat) ? '' : `<span class="label">Colour</span>${colours(raw.colour, 'pcol', { k })}<div class="row"><label class="inline"><span class="label">Any colour</span><input id="rm_pick${k}" ${attrs({ r: 'pcol', k })} type="color" value="${raw.colour || '#8a9298'}"></label>${raw.colour ? button('Default colour', 'pcol', { k, c: '' }) : ''}</div>`}</div>`;
  }).join('');
  return `<div class="chips">${P.map((p, j) => chip(`${j + 1} · ${sideName(P, j)} ${esc(ctx.fmtLen(lenOf(P, j)))}${b.sides?.[j] ? ' ●' : ''}`, j === i, 'side', { i: j })).join('')}</div>${rows}
    <div class="row">${parts.length < 8 && len > .8 ? button('Split into two parts', 'split') : ''}${button('Use on all sides', 'allsides')}${own ? button('Back to room default', 'noside') : ''}</div>
    ${adders ? `<div class="row">${button('Add a door here', 'open', { type: 'door' }, 'solid')}${button('Add a window', 'open', { type: 'window' })}${button('Add view glass', 'open', { type: 'viewpanel' })}</div>` : ''}
    <p class="note">A wall type set here belongs to this side only. “PUF panel with glass” gives a viewing wall; split the side to put it beside plain sheet or an open stretch.</p>`;
}

function heightsPart(ctx, b, group) {
  const plane = planeOf(b), fl = num(ctx, 'Floor above ground', 'fl', b.fl) + num(ctx, 'Base height (rooftop or hill; minus for pit)', 'lift', b.lift || 0);
  if (group) return `<p class="note">This room is under the shared roof “${esc(group.name)}”. Set its height and direction below.</p><div class="grid2">${fl}</div>`;
  const pitched = b.roof === 'slope' || b.roof === 'gable';
  const heights = pitched ? num(ctx, 'Floor to eave', 'eave', b.h) + num(ctx, 'Eave to top', 'rise', b.h2 - b.h) + num(ctx, b.roof === 'gable' ? 'Floor to ridge' : 'Floor to top', 'top', b.h2) : num(ctx, b.roof === 'flat' ? 'Floor to roof' : 'Wall height', 'eave', b.h);
  const run = (plane.hi - plane.lo) / (b.roof === 'gable' ? 2 : 1), rise = b.h2 - b.h;
  return `<div class="grid2">${select('Roof', 'roof', BROOFS, b.roof)}${heights}${fl}</div>
    ${pitched ? fallChips(b.fall, 'fall', {}, 'Rain water runs off toward the room’s') + `<div class="grid2"><label><span>Other direction (degrees from front)</span><input id="rm_falldeg" data-r="falldeg" type="number" step="any" inputmode="decimal" value="${b.fall}"></label></div><p class="note">${rise > .01 ? `Roof slope works out to ${(Math.atan2(rise, run) / D2R).toFixed(1)}° (1 in ${(run / rise).toFixed(1)}).` : 'Eave and top are level, so water will not run off.'}${b.roof === 'gable' ? ' Two slopes fall both ways, along the line of the direction chosen.' : ''}</p>` : ''}`;
}

function groupPart(ctx, b, group) {
  const s = ctx.S(), m = ctx.model(), outside = s.blocks.filter(q => m.rooms.find(r => r.id === q.id)?.outside);
  if (!group) return `<p class="note">One roof can cover several rooms, with its own direction and heights.</p><div class="row">${button('Start a shared roof here', 'newgroup', {}, 'solid')}${(s.roofGroups || []).map(g => button(`Join “${esc(g.name)}”`, 'join', { g: g.id })).join('')}</div>`;
  const g = group, pitched = g.kind !== 'flat';
  return `<div class="grid2"><label class="wide"><span>Roof name</span><input id="rm_gname" data-r="gname" type="text" maxlength="30" value="${esc(g.name)}"></label></div>
    <span class="label">Rooms under this roof</span><div class="stack">${outside.map(q => tick(q.name, 'member', g.rooms.includes(q.id), { id: q.id }, q.id)).join('')}</div>
    <div class="grid2">${select('Roof', 'gkind', ROOFKINDS, g.kind)}${num(ctx, 'Floor to eave', 'geave', g.eave)}${pitched ? num(ctx, 'Eave to top', 'grise', g.top - g.eave) + num(ctx, g.kind === 'gable' ? 'Floor to ridge' : 'Floor to top', 'gtop', g.top) : ''}</div>
    ${pitched ? fallChips(g.fall, 'gfall', {}, 'Rain water runs off toward the plot’s') + `<div class="grid2"><label><span>Other direction (degrees from front)</span><input id="rm_gfalldeg" data-r="gfalldeg" type="number" step="any" inputmode="decimal" value="${g.fall}"></label></div>` : ''}
    ${tick('One sheet that also covers the gaps between the rooms', 'ghull', g.hull)}
    <span class="label">Roof colour</span>${colours(g.colour, 'gcol')}<p class="note">Heights are measured from the floor of the first room in the list.</p><div class="row">${button('Remove this shared roof', 'delgroup')}</div>`;
}

function arrangePart(ctx) {
  const v = state.rep, U = ctx.unit();
  const field = (k, label, val, step) => `<label><span>${label}</span><input id="rm_rep${k}" data-rep="${k}" data-free="1" type="number" step="${step}" inputmode="decimal" value="${val}"></label>`;
  return `<span class="label">Flip this room</span><div class="row">${button('Left ↔ right', 'flip', { axis: 'lr' })}${button('Front ↔ back', 'flip', { axis: 'fb' })}</div>
    <span class="label">Build a mirrored copy against the</span><div class="row">${[['left', 'Left side'], ['right', 'Right side'], ['front', 'Front'], ['back', 'Back']].map(([k, l]) => button(l, 'mcopy', { side: k })).join('')}</div>
    <span class="label">Repeat in a line or a grid</span><div class="grid2">${field('cols', 'Rooms across', v.cols, 1)}${field('rows', 'Rooms deep', v.rows, 1)}${field('gapX', `Gap across (${U})`, +(v.gapX / ctx.fac()).toFixed(2), 'any')}${field('gapY', `Gap deep (${U})`, +(v.gapY / ctx.fac()).toFixed(2), 'any')}</div>
    <div class="row">${button('Place the copies', 'repeat', {}, 'solid')}</div><p class="note">The counts include this room, which stays where it is. Rows grow toward the back; enter a minus count to grow left or forward. With no gap, neighbours share their wall and columns.</p>`;
}

export function roomEditor(ctx, b, only = '') {
  if (state.room !== b.id) { state.room = b.id; state.corner = 0; state.side = 0; }
  const m = ctx.model(), r = m.rooms.find(q => q.id === b.id), outside = !!r?.outside, P = localPts(b);
  if (only === 'walls') return `<div class="roomed stack">${wallsPart(ctx, b, P, false)}</div>`;
  const group = outside ? (ctx.S().roofGroups || []).find(g => g.rooms.includes(b.id)) : null;
  const heights = outside ? heightsPart(ctx, b, group) : `<div class="grid2">${num(ctx, 'Wall height', 'eave', b.h)}</div><p class="note">This room stands inside the main building, so the main roof covers it.</p>`;
  return `<div class="roomed stack">${fold('sides', `Sides and corners · ${P.length}`, cornersPart(ctx, b, P))}${fold('walls', 'Walls, side by side', wallsPart(ctx, b, P))}${fold('roof', outside ? 'Roof and heights' : 'Height', heights)}${outside ? fold('group', group ? `Shared roof · ${esc(group.name)}` : 'Shared roof over several rooms', groupPart(ctx, b, group)) : ''}${fold('arrange', 'Mirror and repeat', arrangePart(ctx))}${tick('Steel columns and beams for this room', 'frame', b.frame)}</div>`;
}

// ---------- changes of shape keep walls, doors and columns with their sides ----------
function remap(s, id, edge, corner) {
  const out = {};
  const openings = s.openings.map(o => { if (o.host !== id) return o; const e = edge(o.edge, o.t); return e ? { ...o, edge: e[0], t: e[1] } : o; });
  const key = k => { const a = k.split(':'); if (a[1] !== id || !['n', 'm'].includes(a[0])) return k; const i = a[0] === 'n' ? corner(+a[2]) : edge(+a[2], .25)?.[0]; if (i === null || i === undefined) return null; a[2] = i; return a.join(':'); };
  const rf = s.rframe;
  if (rf) out.rframe = { ...rf, rm: (rf.rm || []).map(key).filter(Boolean), mv: Object.fromEntries(Object.entries(rf.mv || {}).map(([k, v]) => [key(k), v]).filter(([k]) => k)), sec: Object.fromEntries(Object.entries(rf.sec || {}).map(([k, v]) => [key(k), v]).filter(([k]) => k)) };
  return { ...out, openings };
}
export function insertCorner(s, b, i) {
  const P = localPts(b), n = P.length, p = P[i], q = P[(i + 1) % n], mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
  const nb = reshape(b, [...P.slice(0, i + 1), mid, ...P.slice(i + 1)]); if (!nb || nb.pts.length !== n + 1) return null;
  const sides = {}; for (const [k, v] of Object.entries(b.sides || {})) { const e = +k; if (e < i) sides[e] = v; else if (e > i) sides[e + 1] = v; else { sides[e] = v.map(x => ({ ...x, w: x.w / 2 })); sides[e + 1] = v.map(x => ({ ...x, w: x.w / 2 })); } }
  return { block: { ...nb, sides }, patch: remap(s, b.id, (e, t) => e > i ? [e + 1, t] : e < i ? [e, t] : t < .5 ? [i, t * 2] : [i + 1, t * 2 - 1], v => v > i ? v + 1 : v) };
}
export function removeCorner(s, b, i) {
  const P = localPts(b), n = P.length; if (n <= 3) return null;
  const nb = reshape(b, P.filter((_, j) => j !== i)); if (!nb || nb.pts.length !== n - 1) return null;
  const prev = (i + n - 1) % n, at = v => v < i ? v : v - 1, merged = at(prev), la = lenOf(P, prev), lb = lenOf(P, i);
  const sides = {}; for (const [k, v] of Object.entries(b.sides || {})) { const e = +k; if (e === i) continue; sides[e === prev ? merged : at(e)] = v; }
  return { block: { ...nb, sides }, patch: remap(s, b.id, (e, t) => e === prev ? [merged, la * t / (la + lb)] : e === i ? [merged, (la + lb * t) / (la + lb)] : [at(e), t], v => v === i ? null : at(v)) };
}
// move one corner to a new place in the room's own axes
export function moveCorner(b, i, x, y) {
  const P = localPts(b), nb = reshape(b, P.map((p, j) => j === i ? { x, y } : p));
  return nb && nb.pts.length === P.length ? nb : null;
}
// the same, with the new place given on the plot (for dragging)
export function cornerTo(b, i, at) {
  const c = Math.cos(b.rot * D2R), n = Math.sin(b.rot * D2R), dx = at.x - b.x, dy = at.y - b.y;
  return moveCorner(b, i, dx * c + dy * n, -dx * n + dy * c);
}
export function pickCorner(id, i) { if (state.room !== id) { state.room = id; state.side = 0; } state.corner = i; state.open.add('sides'); }
export function setSide(b, i, len) {
  const P = localPts(b), p = P[i], q = P[(i + 1) % P.length], l = lenOf(P, i);
  if (!(len >= .5) || l < 1e-6) return null;
  return moveCorner(b, (i + 1) % P.length, p.x + (q.x - p.x) / l * len, p.y + (q.y - p.y) / l * len);
}
export function setQuad(b, v) {
  const Q = C.fromQuad(...v), P = localPts(b); if (!Q || P.length !== 4) return null;
  const a = Math.atan2(P[1].y - P[0].y, P[1].x - P[0].x), c = Math.cos(a), n = Math.sin(a);
  const nb = reshape(b, Q.map(p => ({ x: P[0].x + p.x * c - p.y * n, y: P[0].y + p.x * n + p.y * c })));
  return nb && nb.pts.length === 4 ? nb : null;
}

const CROSS = 'That would make the sides cross or bring two corners together. Try a different measurement.';

// returns true when the event belonged to the room editor
export function roomEvent(ctx, id, e) {
  const s = ctx.S(), b = s.blocks.find(q => q.id === id); if (!b) return false;
  const save = (block, patch = {}) => ctx.set({ ...patch, blocks: ctx.S().blocks.map(q => q.id === id ? block : q) });
  const shape = nb => nb ? save(nb) : (ctx.toast(CROSS), ctx.redraw());
  const P = localPts(b), n = P.length, i = Math.min(state.side, n - 1), len = lenOf(P, i), groups = s.roofGroups || [], group = groups.find(g => g.rooms.includes(id));
  const parts = () => (b.sides?.[i] || [{ mat: '', w: 0, colour: '', sill: .9, head: 2.4 }]).map(p => ({ ...p }));
  const sidesWith = list => { const sides = { ...b.sides }; if (list) sides[i] = list; else delete sides[i]; return { ...b, sides }; };
  const setGroup = change => ctx.set({ roofGroups: groups.map(g => g.id === group.id ? { ...g, ...change } : g) });

  if (e.type === 'click') {
    const f = e.target.closest('summary[data-fold]');
    if (f) { const k = f.dataset.fold; if (f.parentElement.open) state.open.delete(k); else state.open.add(k); return true; }
    const t = e.target.closest('[data-ra]'); if (!t) return false;
    const a = t.dataset.ra, d = t.dataset;
    if (a === 'corner') { state.corner = +d.i; ctx.redraw(); }
    else if (a === 'side') { state.side = +d.i; ctx.redraw(); ctx.pick?.(+d.i); }
    else if (a === 'nudge') { const c = Math.min(state.corner, n - 1), step = ctx.unit() === 'ft' ? C.FT / 2 : .1; shape(moveCorner(b, c, P[c].x + d.x * step, P[c].y + d.y * step)); }
    else if (a === 'addc' || a === 'delc') { const c = Math.min(state.corner, n - 1), r = a === 'addc' ? (n < 24 ? insertCorner(s, b, c) : null) : removeCorner(s, b, c); if (!r) ctx.toast(a === 'addc' ? 'No more corners can be added here.' : CROSS); else { state.corner = a === 'addc' ? c + 1 : Math.max(0, c - 1); state.side = 0; save(r.block, r.patch); } }
    else if (a === 'quad') { const v = [0, 1, 2, 3, 4].map(k => parseFloat(t.closest('.roomed').querySelector('#rm_q' + k).value) * ctx.fac()), nb = setQuad(b, v); if (nb) { save(nb); ctx.toast('Sides applied.'); } else ctx.toast('Those five lengths do not close. Check the diagonal.'); }
    else if (a === 'split') { const list = parts(), used = list.slice(0, -1).reduce((x, p) => x + p.w, 0), rest = len - used; if (rest > .6 && list.length < 8) { const last = list[list.length - 1]; last.w = round2(rest / 2); list.push({ ...last, w: 0 }); save(sidesWith(list)); } else ctx.toast('The last part is too short to split.'); }
    else if (a === 'delpart') { const list = parts().filter((_, k) => k !== +d.k); if (list.length) list[list.length - 1].w = 0; save(sidesWith(list.length ? list : null)); }
    else if (a === 'noside') save(sidesWith(null));
    else if (a === 'flip' || a === 'mcopy' || a === 'repeat') {
      try {
        if (a === 'flip') { ctx.set(flipRoom(s, ctx.model(), id, d.axis)); ctx.toast('Room flipped, with its walls, doors and furniture.'); return true; }
        const root = t.closest('.roomed');
        if (a === 'repeat') for (const k of ['cols', 'rows', 'gapX', 'gapY']) { const v = parseFloat(root.querySelector('#rm_rep' + k).value); state.rep[k] = Number.isFinite(v) ? (k.startsWith('gap') ? v * ctx.fac() : Math.round(v)) : state.rep[k]; }
        const r = a === 'mcopy' ? mirrorCopy(s, ctx.model(), id, d.side) : repeatRoom(s, ctx.model(), id, state.rep);
        if (!r) { ctx.toast('Enter at least 2 rooms across or deep.'); return true; }
        const made = r.patch.blocks.length - s.blocks.length;
        ctx.set(r.patch); ctx.toast(`${made} room${made === 1 ? '' : 's'} added. Undo removes ${made === 1 ? 'it' : 'them'}.`);
      } catch (err) { ctx.toast(err.message || 'That could not be done.'); }
    }
    else if (a === 'allsides') { const list = parts(), sides = {}; for (let k = 0; k < n; k++) sides[k] = list.length > 1 && k !== i ? list.map(p => ({ ...p, w: p.w ? round2(p.w * lenOf(P, k) / len) : 0 })) : list.map(p => ({ ...p })); save({ ...b, sides }); ctx.toast('All sides now match this one.'); }
    else if (a === 'pcol') { const list = parts(); list[+d.k].colour = d.c; save(sidesWith(list)); }
    else if (a === 'open') {
      const m = ctx.model(), room = m.rooms.find(q => q.id === id), seg = m.hosts.get(`${id}|${room.level}|${i}`); let last = null;
      for (const at of seg ? [.5, .3, .7, .15, .85, .4, .6] : []) {
        try { const r = ops.addOpeningAt(s, m, room.level, d.type, id, i, seg[0][0] + (seg[1][0] - seg[0][0]) * at, seg[0][1] + (seg[1][1] - seg[0][1]) * at); if (r) { ctx.set(r.patch); ctx.toast(`${C.OPENINGS[d.type][0]} added to side ${i + 1}. Drag it on the Plan screen.`); return true; } } catch (err) { last = err; }
      }
      ctx.toast(last?.message || 'That wall has no room for it.');
    }
    else if (a === 'fall') save({ ...b, fall: +d.d });
    else if (a === 'newgroup') { if (groups.length >= 30) ctx.toast('The limit is 30 shared roofs.'); else { state.open.add('group'); ctx.set({ roofGroups: [...groups, { id: newId(), name: `Roof ${groups.length + 1}`, rooms: [id], kind: b.roof === 'gable' ? 'gable' : 'slope', fall: (b.fall + b.rot) % 360, eave: b.h, top: Math.max(b.h2, b.h + .6), hull: false, colour: b.colour }] }); } }
    else if (a === 'join') ctx.set({ roofGroups: groups.map(g => g.id === d.g ? { ...g, rooms: [...g.rooms, id] } : g) });
    else if (a === 'gfall' && group) setGroup({ fall: +d.d });
    else if (a === 'gcol' && group) setGroup({ colour: d.c });
    else if (a === 'delgroup' && group) ctx.set({ roofGroups: groups.filter(g => g.id !== group.id) });
    return true;
  }

  const el = e.target, f = el.dataset.r;
  if (el.dataset.rep) { const k = el.dataset.rep, v = parseFloat(el.value); if (Number.isFinite(v)) state.rep[k] = k.startsWith('gap') ? v * ctx.fac() : Math.round(v); return true; }
  if (!f) return false;
  const raw = el.type === 'checkbox' ? el.checked : el.value, isLen = el.dataset.t === 'len', value = isLen ? parseFloat(raw) * ctx.fac() : raw, d = { ...el.dataset };
  // wait for the tap that ended the typing to land before the panel is drawn again
  setTimeout(() => {
    if (isLen && !Number.isFinite(value)) return ctx.redraw();
    if (f === 'len') shape(setSide(b, +d.i, value));
    else if (f === 'cx' || f === 'cy') { const c = Math.min(state.corner, n - 1), q = bbox(P); shape(moveCorner(b, c, f === 'cx' ? q.x0 + value : P[c].x, f === 'cy' ? q.y0 + value : P[c].y)); }
    else if (f === 'mat' || f === 'pw' || f === 'sill' || f === 'head' || f === 'pcol') {
      const list = parts(), k = +d.k, p = list[k]; if (!p) return;
      if (f === 'mat') p.mat = value; else if (f === 'pcol') p.colour = value; else if (f === 'pw') { const others = list.slice(0, -1).reduce((x, q, j) => x + (j === k ? 0 : q.w), 0); p.w = round2(Math.max(.2, Math.min(value, len - others - .2))); } else p[f] = value;
      save(sidesWith(list));
    }
    else if (f === 'roof') save({ ...b, roof: value, h2: (value === 'slope' || value === 'gable') && b.h2 - b.h < .05 ? b.h + (value === 'gable' ? 1.2 : .6) : b.h2 });
    else if (f === 'eave') save({ ...b, h: value, h2: b.roof === 'slope' || b.roof === 'gable' ? Math.max(b.h2, value) : value });
    else if (f === 'rise') save({ ...b, h2: b.h + Math.max(0, value) });
    else if (f === 'top') save({ ...b, h: Math.min(b.h, value), h2: value });
    else if (f === 'fl') save({ ...b, fl: Math.max(0, value) });
    else if (f === 'lift') save({ ...b, lift: value });
    else if (f === 'falldeg') { const v = parseFloat(value); if (Number.isFinite(v)) save({ ...b, fall: v }); else ctx.redraw(); }
    else if (f === 'frame') save({ ...b, frame: value });
    else if (group) {
      if (f === 'gname') setGroup({ name: value });
      else if (f === 'gkind') setGroup({ kind: value, top: value !== 'flat' && group.top - group.eave < .05 ? group.eave + .6 : group.top });
      else if (f === 'geave') setGroup({ eave: value, top: Math.max(group.top, value) });
      else if (f === 'grise') setGroup({ top: group.eave + Math.max(0, value) });
      else if (f === 'gtop') setGroup({ eave: Math.min(group.eave, value), top: value });
      else if (f === 'gfalldeg') { const v = parseFloat(value); if (Number.isFinite(v)) setGroup({ fall: v }); else ctx.redraw(); }
      else if (f === 'ghull') setGroup({ hull: value });
      else if (f === 'member') { const rooms = value ? [...group.rooms, d.id] : group.rooms.filter(x => x !== d.id); ctx.set({ roofGroups: rooms.length ? groups.map(g => g.id === group.id ? { ...g, rooms } : { ...g, rooms: g.rooms.filter(x => x !== d.id) }).filter(g => g.rooms.length) : groups.filter(g => g.id !== group.id) }); }
    }
  }, 0);
  return true;
}
