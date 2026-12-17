// Pure design rules: geometry, take-off, cost, checks. No DOM here.
import { FT, SQFT, CENT, USES, ROOF_SHAPES, WALLS, ROOFS, FLOORS, RATES, RATE_LABELS, defaults, sanitize } from './catalog.js';
import { roofGeom, polyArea3, len3, needsValleyColumns } from './roof.js';
import { parseList, zoneRects, capacity } from './spaces.js';
import { services, grid } from './services.js';
import { plotPoly, polyArea, fitSite, siteLayout } from './site.js';
import { STYLES, styleMatch, rankStyles, applyStyle } from './styles.js';
import { plotFacing, frameFor, placements, keepsSetbacks } from './site.js';
import { levelsOf, floorsText } from './elements.js';
import { buildModel, modelQuantities, polyAreaXZ } from './model.js';
import { facadeParts, FACADE_RATE } from './arch.js';
import { roomFrameTotals } from './rframe.js';
import { steelGrid, steelTakeoff } from './steel.js';
import { segDist } from './geo.js';
import { surroundChecks, earthworks } from './surround.js';
export * from './elements.js';
export { STAIRS, STAIRSIZE, stairSteps } from './arch.js';
export * from './fit.js';
export * from './steel.js';
export * from './model.js';
export * from './geo.js';
export * from './blocks.js';
export * from './terrain.js';
export * from './vastu.js';
export { plotFacing, frameFor, placements, keepsSetbacks };
export * from './catalog.js';
export { parseList, zoneRects, capacity, services, grid, plotPoly, polyArea, fitSite, siteLayout, STYLES, styleMatch, rankStyles, applyStyle, needsValleyColumns };

// outlines of the buildings in plot coordinates
export function plotBuildings(s, site) {
  const main = s.mainOn === false ? [] : [{ name: 'Main building', pts: [[-s.W / 2, -s.L / 2], [s.W / 2, -s.L / 2], [s.W / 2, s.L / 2 + s.canopy], [-s.W / 2, s.L / 2 + s.canopy]].map(([x, z]) => { const p = site.frame.plot(x, z); return [p.x, p.y]; }) }];
  return [...main, ...site.blocks.filter(k => !k.inside).map(k => ({ name: k.b.name, pts: k.plot.map(p => [p.x, p.y]) }))];
}
export function geom(s) {
  const levels = levelsOf(s), H = levels[levels.length - 1].y + levels[levels.length - 1].h;
  const r = roofGeom({ ...s, eave: H });
  const canopyY = (levels.length > 1 ? levels[0].h : s.eave) - .45;
  return { ...r, eave: H, levels, canopyY, ...steelGrid({ ...s, eave: H }) };
}

export function takeoff(s, g = geom(s), M = null) {
  M ||= buildModel(s, g);
  const rows = M.main ? steelTakeoff(M, s.plinth) : [];
  const net = rows.reduce((a, r) => a + r.kg, 0);
  const columns = M.main ? M.columns.filter(c => c.kind !== 'placed' && c.kind !== 'room').length : 0;
  return { rows, net, columns, g };
}

export function areas(s, g = geom(s)) {
  const floor = s.W * s.L;
  const roof = g.faces.reduce((a, f) => a + polyArea3(f), 0) + (s.canopy > 0 ? s.W * s.canopy : 0);
  const clerestory = g.glaze.reduce((a, f) => a + polyArea3(f), 0);
  return { floor, builtUp: floor * g.levels.length, roof, clerestory };
}

export function estimate(s, R) {
  const g = geom(s), a = areas(s, g), items = [], main = s.mainOn !== false;
  const sv = services(s, g, a.roof), site = siteLayout(s, main ? sv : null), M = buildModel(s, g, site), mq = modelQuantities(M), tk = takeoff(s, g, M);
  const add = (key, qty, group) => {
    if (!(qty > 0) || !RATE_LABELS[key]) return;
    const [name, unit, grp] = RATE_LABELS[key], to = group || grp, had = items.find(i => i.key === key && i.group === to);
    if (had) { had.qty += qty; had.amt = had.qty * had.rate; } else items.push({ key, name, unit, group: to, qty, rate: R[key], amt: qty * R[key] });
  };
  const mainSteel = main ? tk.net * (1 + R.conn / 100) : 0;
  if (main) {
    add('steel', mainSteel); add('footing', M.found.on ? 0 : tk.columns); add('plinth', a.floor * s.plinth); add('roof_' + s.roofMat, a.roof);
    const byType = { ...(mq.walls.main || {}) };
    if (a.clerestory > 0) byType.glass = (byType.glass || 0) + a.clerestory;
    for (const [t, v] of Object.entries(byType)) add('wall_' + t, v);
    for (const q of M.slabs) if (q.main) add('floor_' + q.mat, polyAreaXZ(q.pts) - q.holes.reduce((x, h) => x + polyAreaXZ(h), 0));
    add('ridge', s.ridge ? g.ridges.reduce((x, [p, q]) => x + len3(p, q), 0) : 0);
    add('gutter', M.drain.filter(q => q.main).reduce((x, q) => x + q.len + q.ts.length * (q.eaveY + s.plinth), 0));
    add('parapet', s.roof === 'flat' ? 2 * (s.W + s.L) : 0);
    add('toilet', s.toilets);
  }
  if (M.found.on) for (const [k, v] of Object.entries(M.found.q)) add('fnd_' + k, v, 'Foundations and tie beams');
  for (const g of M.found.raised) { add('fill', g.fill, 'Raised ground'); add('retain', g.wall, 'Raised ground'); }
  if (s.surround.cost) { const w = earthworks(s, plotPoly(s)); add('excav_site', w.excav, 'Lowered plot'); add('retain', w.wall, 'Lowered plot'); add('ramp', w.ramp, 'Lowered plot'); }
  for (const [k, v] of Object.entries(mq.pipes)) add(k, v, 'Pipe and gutter runs on the plan');
  if (main) for (const [k, v] of Object.entries(facadeParts(s, M.levels.slice(0, M.nMain).map(l => l.y), g.eave).areas)) add(FACADE_RATE[k], v, 'Facade treatment');
  add('escalator', mq.escalators);
  add('slab', mq.slabs); add('stair', mq.flights); add('liftbase', mq.lifts); add('liftstop', mq.stops); add('rail', mq.rail); add('ramp', mq.ramps);
  for (const [k, v] of Object.entries(mq.openings)) add(k, v, 'Doors and windows');
  for (const [t, v] of Object.entries(mq.walls.partition || {})) add('wall_' + t, v, 'Partitions');
  for (const [t, v] of Object.entries(mq.walls.block || {})) add('wall_' + t, v, 'Site rooms and blocks');
  const blk = blockQuantities(s, R, site, M);
  for (const [k, q] of Object.entries(blk.q)) add(k, q, 'Site rooms and blocks');
  if (main) for (const [k, q] of sv.items) add(k, q);
  for (const [k, q] of site.quantities) add(k, q);
  for (const p of parseList(s.extras)) {
    const amt = parseFloat(p[p.length - 1]); if (p.length > 1 && Number.isFinite(amt)) items.push({ key: null, name: p.slice(0, -1).join(', '), unit: 'LS', group: 'Extra items', qty: 1, rate: amt, amt });
  }
  const groups = [];
  for (const i of items) { let q = groups.find(x => x.name === i.group); if (!q) groups.push(q = { name: i.group, items: [], amt: 0 }); q.items.push(i); q.amt += i.amt; }
  const sub = items.reduce((x, i) => x + i.amt, 0);
  const cont = sub * R.contingency / 100, margin = (sub + cont) * R.margin / 100, gst = (sub + cont + margin) * R.gst / 100;
  const total = sub + cont + margin + gst;
  const floor = (main ? a.builtUp : 0) + blk.floor, steelKg = mainSteel + (blk.q.steel || 0);
  return { items, groups, sub, cont, margin, gst, total, steelKg, mainSteel, blockSteel: blk.q.steel || 0, floor, kgm2: floor ? steelKg / floor : 0, perSqft: floor ? total / (floor * SQFT) : 0, tk, a, g, sv, site, M, mq };
}

// sheeting of one room roof, with a 300 mm overhang along its outline
export const roofArea = r => r.faces.reduce((a, f) => a + polyArea3(f), 0) + (r.kind === 'flat' ? 0 : r.pts.reduce((a, p, i) => { const q = r.pts[(i + 1) % r.pts.length]; return a + Math.hypot(q[0] - p[0], q[1] - p[1]) * .3; }, 0));
// Floors, plinth and fittings of rooms placed on the site, and the frame and roofs they share. Walls and openings come from the model.
export function blockQuantities(s, R, site, M) {
  const q = {}, add = (k, v) => { if (v > 0) q[k] = (q[k] || 0) + v; };
  let floor = 0;
  for (const k of site.blocks) {
    const b = k.b, i = k.info;
    if (b.kind === 'toilet') add('toilet', Math.max(1, Math.round(i.area / 4)));
    if (b.kind === 'kitchen' || b.kind === 'wash') add('sink', 1);
    if (k.inside) continue;
    floor += i.area;
    add('floor_' + b.floor, i.area);
    if (!b.level) add('plinth', i.area * b.fl);
    add('wiring', i.area); add('light_batten', Math.ceil(i.area / 10));
  }
  // steel and footings are counted from the shared frame, so a column between two rooms is counted once
  add('steel', roomFrameTotals(M.rframe).kg * (1 + R.conn / 100));
  add('footing', M.found.on ? 0 : M.rframe.columns.filter(c => !c.level).length);
  for (const r of M.roofs) add(r.kind === 'flat' ? 'roof_deck' : 'roof_' + (s.roofMat === 'deck' ? 'sheet' : s.roofMat), roofArea(r));
  add('gutter', M.gutters.runs.reduce((a, g) => a + g.len, 0) + M.gutters.pipes.reduce((a, p) => a + p.y1 - p.y0, 0));
  return { q, floor };
}

const MIN_SLOPE = { sheet: 6, puf: 5, standing: 3, tile: 22, shingle: 18, poly: 5, deck: 0 };
export function checks(s, R, e = estimate(s, R)) {
  const g = e.g, out = [], f = v => v.toFixed(1) + ' m', main = s.mainOn !== false;
  const bad = m => out.push({ bad: true, m }), ok = m => out.push({ bad: false, m });
  const site = fitSite(s);
  if (s.plotShape !== 'none') {
    if (!site) bad(s.plotShape === 'tri' ? 'The three plot sides do not form a triangle. Check the lengths.' : 'The plot outline is not complete. On the Plot tab, enter at least three corners whose sides do not cross.');
    else if (!main) { /* only separate blocks */ }
    else if (site.manual) (site.inside && site.clear ? ok : bad)(site.inside && site.clear ? 'Main building, as positioned, is inside the setbacks.' : `Main building as placed is ${site.inside ? 'inside the setback' : 'outside the plot'}. Move it on the Plot tab or tap Auto place.`);
    else if (site.fit) ok('Building fits inside the setbacks.');
    else bad(`Building does not fit. Largest same-shape size is about ${f(s.W * site.k)} × ${f(s.L * site.k)} (canopy scaled too).`);
  }
  out.push(...surroundChecks(s, site ? plotPoly(s) : null, site ? plotBuildings(s, e.site) : [], f));
  if (!main) {
    if (!e.site.blocks.length) bad('The main building is switched off and no rooms or blocks are placed yet.');
    else ok('Main building is off: only the placed blocks and the site are costed. Water, drainage and power networks are not included; add them as extra items.');
    if (s.line > 0) lineCheck();
    out.push(...e.site.checks);
    budget(); return out;
  }
  const m = styleMatch(s);
  (m.score >= 80 ? ok : bad)(`${STYLES[s.style].label} style match ${m.score}%.${m.score < 100 ? ' See the Style tab for what differs.' : ''}`);
  if (g.span > 24) bad(`Clear span ${f(g.span)} is heavy. Try more spans across the width.`);
  if (g.spMin < 4 && g.nb > 1) bad(`Frame spacing ${f(g.spMin)} is close; wider bays may save steel.`);
  if (g.sp > 8) bad(`Frame spacing ${f(g.sp)} is wide; purlins will need a proper design.`);
  if (s.roof === 'flat') { if (s.roofMat !== 'deck') bad('A flat roof needs a deck slab with waterproofing (or a designed drainage fall). Profiled sheets and tiles will leak.'); }
  else if (s.roofMat === 'deck') bad('Deck slab is meant for flat roofs. Choose another material for a sloping roof.');
  else { const eff = s.roof === 'curved' ? 0 : s.slope; if (s.roof !== 'curved' && eff < MIN_SLOPE[s.roofMat]) bad(`Slope ${s.slope}° is low for ${ROOFS[s.roofMat].toLowerCase()} (plan at least ${MIN_SLOPE[s.roofMat]}°). Check the supplier's minimum.`); }
  if (s.roof === 'curved' && ['tile', 'shingle'].includes(s.roofMat)) bad('Tiles and shingles do not suit a curved roof.');
  if (needsValleyColumns(s.roof)) { if (g.cols.length < 3) bad(`${ROOF_SHAPES[s.roof]} roof needs a column line under the valley. Set spans to 2 or more.`); bad('Valley gutters carry a lot of water. Have their size and overflow designed.'); }
  if (s.eave < 3) bad('Eave height under 3 m will feel low and hot.');
  if (s.line > 0) lineCheck();
  floorChecks(s, e, ok, bad);
  for (const w of e.M.steel?.warnings || []) bad(w);
  out.push(...e.sv.checks, ...e.site.checks);
  budget(); return out;
  function lineCheck() {
    const tops = e.site.blocks.filter(k => !k.inside).map(k => k.info.top + .45 + (k.base || 0) + (k.b.lift || 0)); if (main) tops.push(g.top + s.plinth);
    if (!tops.length) return;
    const top = Math.max(...tops), gap = s.line - top;
    if (gap < s.lineClear) bad(`Overhead line: highest roof is ${f(top)}, gap ${f(gap)}, you require ${f(s.lineClear)}. Lower the roof or resolve with the electricity authority.`);
    else ok(`Vertical gap to overhead line ${f(gap)}. Side clearance and the authority's approval still need checking.`);
  }
  function budget() { if (s.budget > 0) e.total > s.budget ? bad(`Estimate is ${lakh(e.total - s.budget)} over budget.`) : ok(`Estimate is ${lakh(s.budget - e.total)} within budget.`); }
}
// Planning checks for buildings with more than one floor, and for rooms without doors.
function floorChecks(s, e, ok, bad) {
  const M = e.M, g = e.g, n = g.levels.length;
  if (n > 1) {
    const missing = g.levels.slice(0, -1).filter(l => !M.stairs.some(q => q.level === l.i));
    if (missing.length) bad(`No staircase going up from: ${missing.map(l => l.name).join(', ')}. Add one on the Design tab.`);
    else { ok(`${floorsText(s)}: a staircase serves every floor.`);
      if (s.W * s.L > 500 && M.stairs.filter(q => q.level === 0).length < 2) bad('Floors over about 500 sq m normally need a second exit stair. Confirm with the fire rules.'); }
    const height = g.top + s.plinth;
    if (height > 15 && !M.lifts.length) bad(`Building is about ${height.toFixed(1)} m high. Above 15 m a lift and fire clearance are normally required.`);
    else if (n >= 4 && !M.lifts.length) bad('Four or more levels without a lift will be hard to let or use. Consider adding one.');
    const low = g.levels.filter(l => !l.stilt && l.h < 2.75); if (low.length) bad(`${low.map(l => l.name).join(', ')}: floor height under 2.75 m is below the usual minimum for rooms.`);
    if (s.stilt) ok(`Stilt floor shows ${M.furniture.filter(f => f.level === 0 && f.type === 'car').length} car bay(s). Check driveway turning space and column positions.`);
    ok('Floor beam and column sizes are planning allowances; multi-floor steel needs a structural design.');
  }
  const near = (o, r) => r.pts.some((p, i) => { const q = r.pts[(i + 1) % r.pts.length]; return segDist(o.at[0], o.at[1], { x: p[0], y: p[1] }, { x: q[0], y: q[1] }) < .22; });
  const doorless = M.rooms.filter(r => !r.zone && r.wall !== 'open' && r.kind !== 'parking' && r.kind !== 'stair' && !M.openings.some(o => o.door && !o.loose && o.level === r.level && near(o, r)));
  if (doorless.length) bad(`No door drawn for: ${doorless.slice(0, 6).map(r => r.name).join(', ')}${doorless.length > 6 ? ` and ${doorless.length - 6} more` : ''}.`);
  const loose = M.openings.filter(o => o.loose).length; if (loose) bad(`${loose} door(s) or window(s) are not on any wall. Move or delete them.`);
}
export const inr = v => '₹' + Math.round(v).toLocaleString('en-IN');
export const lakh = v => v >= 1e7 ? '₹' + (v / 1e7).toFixed(2) + ' Cr' : '₹' + (v / 1e5).toFixed(2) + ' L';
