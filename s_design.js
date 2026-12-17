// The design: size and roof, architectural style, materials and the services.
import * as C from './core.js';
import * as ops from './ops.js';
import { roofGeom } from './roof.js';
import { mepPane } from './s_mep.js';
import { roofRain } from './s_roof.js';
import { archPane } from './s_arch.js';
import { $, $$, esc, icon, toast, field, readField, chips, put } from './ui.js';

const VALLEY = ['butterfly', 'multi', 'sawtooth'];
const KEEP = ['unit', 'viewAng', 'viewLock', 'client', 'project', 'place', 'sign', 'budget', 'extras', 'request', 'mainOn', 'mainPos', 'blocks', 'areas', 'levels', 'openings', 'items', 'manual', 'levelOpts', 'furnishAuto', 'storeys', 'stilt', 'plotPts', 'frontEdge', 'north', 'northSet', 'lat', 'lon', 'vastuPlace', 'steel', 'drain', 'surround', 'grid', 'facade', 'cuts', 'mep', 'plotShape', 'plotW', 'plotD', 'triA', 'triB', 'triC', 'setFront', 'setOther', 'line', 'lineClear'];
const O = C.OPTS;
const GROUPS = {
  building: [
    ['Client requirement', [['client', 'Client name'], ['project', 'Project name'], ['place', 'Location'], ['use', 'Building type', 'select', C.USES], ['budget', 'Client budget in ₹ (0 = none)', 'number']]],
    ['Size and floors', [['mainOn', 'Include the main steel building', 'check'], ['W', 'Front width', 'len'], ['L', 'Depth', 'len'], ['storeys', 'Floors (1 = ground only)', 'number'], ['floorH', 'Floor to floor height', 'len'], ['stilt', 'Stilt parking below', 'check'], ['stiltH', 'Stilt height', 'len'], ['plinth', 'Floor raised above ground', 'len']]],
    ['Roof and frame', [['roof', 'Roof shape', 'select', O.roof], ['dado', 'AAC wall height (AAC + PUF walls)', 'len'], ['seatH', 'Built-in seat height (0 = none)', 'len'], ['bay', 'Maximum frame spacing', 'len'], ['spans', 'Spans across width', 'number'], ['canopy', 'Front canopy / verandah depth', 'len'], ['ridge', 'Ridge ventilator', 'check']]],
  ],
  materials: [
    ['Walls, roof and floor', [['front', 'Front wall', 'select', O.front], ['back', 'Back wall', 'select', O.back], ['left', 'Left wall', 'select', O.left], ['right', 'Right wall', 'select', O.right], ['roofMat', 'Roof material', 'select', O.roofMat], ['floor', 'Floor finish', 'select', O.floor], ['steelColor', 'Steel colour', 'color'], ['roofColor', 'Roof colour', 'color'], ['sheetColor', 'Sheet / panel colour', 'color'], ['sign', 'Signboard text']]],
    ['Automatic doors and windows', [['doors', 'Front doors', 'number'], ['doorW', 'Door width', 'len'], ['windows', 'Windows', 'number'], ['winType', 'Window type', 'select', O.winType], ['vents', 'Ventilators', 'number']]],
    ['Spaces inside (used until rooms are drawn)', [['zones', 'One per line, front to back: name, share %', 'area', 6]]],
    ['Landscape and outdoor', [['ground', 'Ground surface', 'select', O.ground], ['boundary', 'Boundary', 'select', O.boundary], ['gate', 'Gate', 'check'], ['gateW', 'Gate width', 'len'], ['path', 'Walkway to door', 'check'], ['trees', 'Trees', 'number'], ['treeType', 'Tree type', 'select', O.treeType], ['shrubs', 'Shrubs / planters', 'number'], ['cars', 'Car bays', 'number'], ['bikes', 'Two-wheeler bays', 'number'], ['trucks', 'Truck bays', 'number'], ['olights', 'Outdoor lights', 'number'], ['benches', 'Benches', 'number'], ['tablesets', 'Outdoor table sets', 'number'], ['waterBody', 'Water feature', 'select', O.waterBody], ['pergola', 'Pergola', 'check'], ['cabin', 'Security cabin', 'check'], ['flag', 'Flag pole', 'check'], ['pylon', 'Entrance sign board', 'check']]],
    ['Extra cost items', [['extras', 'One per line: item, amount in ₹', 'area', 4]]],
  ],
  services: [
    ['Electrical', [['power', 'Power supply', 'select', O.power], ['lightType', 'Main light fitting', 'select', O.lightType], ['lux', 'Brightness wanted (lux)', 'number'], ['lightCount', 'Number of lights (0 = work it out)', 'number'], ['fanType', 'Fans', 'select', O.fanType], ['sockets', 'Power points (0 = estimate)', 'number'], ['equipKW', 'Machines and appliances, kW', 'number'], ['backup', 'Backup power', 'select', O.backup], ['solarKW', 'Rooftop solar, kW', 'number'], ['cctv', 'CCTV cameras', 'number'], ['fireAlarm', 'Fire alarm', 'check'], ['arrester', 'Lightning protection', 'check']]],
    ['Plumbing and water', [['water', 'Water source', 'select', O.water], ['people', 'People (0 = estimate)', 'number'], ['toilets', 'Toilet units', 'number'], ['basins', 'Wash basins', 'number'], ['sinks', 'Sinks', 'number'], ['showers', 'Showers', 'number'], ['drainage', 'Drainage', 'select', O.drainage], ['rwh', 'Rainwater recharge', 'check'], ['rain', 'Yearly rainfall, mm', 'number']]],
    ['Heating and hot water', [['hotWater', 'Hot water', 'select', O.hotWater], ['hotLitres', 'Hot water litres (0 = estimate)', 'number'], ['heating', 'Space heating', 'select', O.heating]]],
    ['Air conditioning and ventilation', [['cooling', 'Cooling', 'select', O.cooling], ['cooledPct', 'Share of floor cooled, %', 'number'], ['vent', 'Ventilation', 'select', O.vent], ['insulation', 'Roof insulation', 'select', O.insulation], ['hood', 'Kitchen hood', 'check']]],
  ],
};

export function designScreen(app, root) {
  const sub = app.route.sub.design || 'building';
  root.innerHTML = `<div class="page"><div class="in" id="design"></div>${sub === 'services' ? '<div class="in" id="mep"></div><div class="in" id="servrest"></div>' : ''}</div>`;
  const box = $('#design', root);
  const open = app.designOpen ||= new Set(['Client requirement', 'Size and floors']);
  let flatFrom = '', autoSpan = false, mep = null;

  const folds = groups => groups.map(([title, fields]) => `<details class="fold" data-fold="${esc(title)}" ${open.has(title) ? 'open' : ''}><summary>${title}</summary><div class="in">${title === 'Roof and frame' ? roofHeights() : ''}<div class="grid2">${fields.map(f => {
    const s = app.S; if (s.mainOn === false && ['W', 'L', 'storeys', 'floorH', 'stilt', 'stiltH'].includes(f[0])) return ''; if (f[0] === 'stiltH' && !s.stilt) return '';
    return field(f, s[f[0]], app.unit(), app.fac()); }).join('')}</div></div></details>`).join('');
  // roof heights are typed as lengths; the slope follows from them
  const riseOf = s => roofGeom(s).top - s.eave;
  function slopeFor(s, rise) {
    let a = .5, b = 60; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (riseOf({ ...s, slope: m }) < rise) a = m; else b = m; }
    return Math.round((a + b) / 2 * 1000) / 1000;
  }
  function roofHeights() {
    const s = app.S; if (s.mainOn === false) return '<p class="note">The main building is off. Each room has its own roof direction and heights: tap the room on the Plot or Plan screen.</p>';
    const rise = riseOf(s), L = v => +(v / app.fac()).toFixed(2), U = app.unit();
    const box = (k, label, v) => `<label><span>${label} (${U})</span><input id="roof_${k}" data-roof="${k}" type="number" step="any" inputmode="decimal" value="${L(v)}"></label>`;
    return `<div class="grid2">${box('eave', 'Top floor: floor to eave', s.eave)}${s.roof === 'flat' ? '' : box('rise', 'Eave to top', rise) + box('top', 'Top floor: floor to top', s.eave + rise)}</div>
      ${s.roof === 'flat' ? '' : `<p class="note">Roof slope works out to ${(+s.slope).toFixed(1)}° (1 in ${(1 / Math.tan(s.slope * Math.PI / 180)).toFixed(1)}).</p>`}
      <div class="row"><button class="pill sm solid" data-turnroof="1">${icon('rotate', 16)}Turn roof direction 90°</button></div>
      <p class="note">Turning keeps the building, rooms and doors where they are on the plot. The side now on the right becomes the front, and the steel grid is laid out again.</p>`;
  }
  const kpis = list => `<div class="stats">${list.map(([a, b, c = '']) => `<div class="stat ${c}"><div class="label">${a}</div><b>${b}</b></div>`).join('')}</div>`;
  const checks = list => list.length ? `<ul class="checks">${list.map(c => `<li class="${c.bad ? 'bad' : 'ok'}">${esc(c.m)}</li>`).join('')}</ul>` : '';

  function buildingPane() {
    const s = app.S, e = app.estimate(), m = C.styleMatch(s), cap = s.mainOn ? C.capacity(s) : null;
    return kpis([['Built-up area', app.area(e.floor)], ['Rough steel', `${(e.steelKg / 1000).toFixed(1)} t`], ['Rough cost', C.lakh(e.total), 'red'], [`${esc(C.STYLES[s.style].label)} match`, `${m.score}%`, 'inv']]) +
      `<div class="cols"><div class="stack">${folds(GROUPS.building)}</div><div class="stack">${checks(C.checks(s, app.rates(), e).sort((a, b) => b.bad - a.bad))}${cap ? `<p class="note">Capacity guide: about <b>${cap.people}</b> people (${cap.per} sq m each; confirm against rules and exits).</p>` : ''}</div></div>`;
  }
  function stylePane() {
    const s = app.S, m = C.styleMatch(s), y = C.STYLES[s.style];
    return `<div class="stylehead"><div class="dial" style="--v:${m.score}"><b>${m.score}%</b></div><div class="stack" style="gap:6px"><h2>${esc(y.label)}</h2><p class="small">${esc(y.about)}</p><p class="note">${m.score >= 85 ? 'The design reads clearly as this style.' : m.score >= 60 ? 'Partly this style. See the rows marked in red.' : 'The design does not read as this style yet.'}</p></div></div>
      <div class="row"><button class="pill red" data-apply="${s.style}" ${m.score === 100 ? 'disabled' : ''}>Apply ${esc(y.label)} to the design</button></div>
      <div class="tw"><table><tr><th></th><th>Check</th><th>Your design</th><th>This style uses</th></tr>${m.items.map(i => `<tr><td class="${i.ok ? '' : 'redtxt'}">${i.ok ? '✓' : '✗'}</td><td>${i.label}</td><td>${esc(i.now)}</td><td>${esc(i.want)}</td></tr>`).join('')}</table></div>
      <div class="label">All styles against this design</div><div class="cards">${C.rankStyles(s).map(r => `<article class="tile opt"><div class="row spread"><b>${esc(C.STYLES[r.key].label)}</b><span class="mono">${r.score}%</span></div><div class="meter"><i style="width:${r.score}%"></i></div><p class="note">${esc(C.STYLES[r.key].about)}</p><div class="row"><button class="pill sm" data-pick="${r.key}" ${r.key === s.style ? 'disabled' : ''}>Compare</button><button class="pill sm solid" data-apply="${r.key}">Apply</button></div></article>`).join('')}</div>
      <p class="note">Style rules are general design conventions to guide the discussion with your client, not a standard or an approval.</p>`;
  }
  function servicesPane() {
    const e = app.estimate(), v = e.sv, s = app.S;
    const rooms = !s.mainOn;
    return (rooms ? '<p class="note">Sized from the rooms on your plot. The cost sheet counts wiring and batten lights for each room; add other equipment under Extra cost items.</p>' : '') + kpis([['People planned', v.people], ['Water a day', `${Math.round(v.demand).toLocaleString('en-IN')} L`], ['Power demand', `${v.maxDemand.toFixed(1)} kW`], ['Cooling', v.tr ? `${v.tr} TR` : v.coolers ? `${v.coolers} cooler(s)` : 'None']]) +
      `<div class="cols"><div class="stack">${folds(GROUPS.services)}</div><div class="stack">${checks(v.checks)}</div></div>`;
  }
  function servicesTables() {
    const v = app.estimate().sv;
    return `<div class="cols">${Object.entries(v.schedule).map(([name, rows]) => `<div class="stack"><div class="label">${esc(name)}</div><div class="tw"><table>${rows.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')}</table></div></div>`).join('')}</div>
      <p class="note">Planning figures from rules of thumb, for discussion and budgeting. Have the electrical, plumbing, fire and air-conditioning design done by qualified professionals.</p>`;
  }
  let rain = null, arch = null;
  function paint() {
    if (sub === 'roof') return (rain ||= roofRain(app, box)).paint();
    if (sub === 'arch') return (arch ||= archPane(app, box)).paint();
    const html = sub === 'building' ? buildingPane() : sub === 'style' ? stylePane() : sub === 'materials' ? `<div class="cols"><div class="stack">${folds(GROUPS.materials.slice(0, 3))}</div><div class="stack">${folds(GROUPS.materials.slice(3))}</div></div>` : servicesPane();
    put(box, html);
    if (sub === 'services') { (mep ||= mepPane(app, $('#mep', root))).paint(); put($('#servrest', root), servicesTables()); }
  }
  function change(k, el) {
    const s = app.S;
    if (k === 'use') { const d = C.defaults(el.value); for (const f of KEEP) d[f] = s[f]; return app.replace(d); }
    let v = readField(el, app.fac());
    if (typeof v === 'number' && !Number.isFinite(v)) { box._h = null; return paint(); }
    if (k === 'storeys') { let n = Math.max(1, Math.min(8, Math.round(v))), next = { ...s }; while (next.storeys > n) next = { ...next, ...ops.removeTop(next) }; while (next.storeys < n) next = { ...next, ...ops.addFloor(next) }; return app.replace(next); }
    if (k === 'stilt') return app.set(ops.setStilt(s, v));
    const next = { [k]: v };
    if (k === 'roof') { // roofs with a valley need a column line under it
      if (VALLEY.includes(v) && s.spans < 2) { next.spans = 2; autoSpan = true; } else if (!VALLEY.includes(v) && autoSpan) { next.spans = 1; autoSpan = false; }
      if (v === 'flat') { if (s.roofMat !== 'deck') flatFrom = s.roofMat; next.roofMat = 'deck'; } else if (s.roofMat === 'deck') next.roofMat = flatFrom || 'puf';
      if (v === 'monitor') next.ridge = false;
    }
    if (k === 'spans') autoSpan = false;
    // a new spacing or number of spans lays the steel grid out afresh
    const grid = {}; if ('bay' in next) grid.frames = null; if ('spans' in next) grid.lines = null;
    if (Object.keys(grid).length) next.steel = { ...s.steel, ...grid, cols: {} };
    app.set(next);
  }
  function roofHeight(k, v) {
    const s = app.S; if (!Number.isFinite(v)) { box._h = null; return paint(); }
    if (k === 'eave') { const rise = riseOf(s), next = { ...s, eave: Math.min(15, Math.max(2.1, v)) }; return app.set({ eave: next.eave, ...(s.roof === 'flat' ? {} : { slope: slopeFor(next, rise) }) }); }
    const rise = k === 'top' ? v - s.eave : v;
    if (!(rise > 0)) { toast('The top must be higher than the eave.'); box._h = null; return paint(); }
    const slope = slopeFor(s, rise), got = riseOf({ ...s, slope });
    if (Math.abs(got - rise) > .03) toast(`This roof shape allows ${app.fmtLen(got)} from eave to top here.`);
    box._h = null; app.set({ slope });
  }
  box.addEventListener('change', e => { const r = e.target.dataset.roof; if (r) { const v = parseFloat(e.target.value) * app.fac(); return void setTimeout(() => roofHeight(r, v), 0); } });
  box.addEventListener('change', e => { const k = e.target.dataset.k; if (!k) return; const el = e.target; setTimeout(() => { try { change(k, el); } catch (err) { toast(err.message); box._h = null; paint(); } }, 0); });
  box.addEventListener('toggle', e => { const k = e.target.dataset?.fold; if (k) e.target.open ? open.add(k) : open.delete(k); }, true);
  box.addEventListener('click', e => {
    const a = e.target.closest('[data-apply]')?.dataset.apply, p = e.target.closest('[data-pick]')?.dataset.pick;
    if (a) { app.replace(C.applyStyle(app.S, a)); toast(`${C.STYLES[a].label} applied.`, [{ label: 'Undo', run: () => app.undo() }]); $('.page', root).scrollTop = 0; }
    if (e.target.closest('[data-turnroof]')) { try { app.set(ops.turnRoof(app.S, app.estimate().M)); toast('Roof turned a quarter turn.', [{ label: 'Undo', run: () => app.undo() }]); } catch (err) { toast(err.message); } return; }
    if (p) { app.set({ style: p }); $('.page', root).scrollTop = 0; }
  });
  return { update: paint, destroy() { rain?.destroy(); arch?.destroy(); mep?.destroy(); }, header: () => ({ subnav: [['roof', 'Roof & rain'], ['building', 'Building'], ['arch', 'Architecture'], ['style', 'Style'], ['materials', 'Materials'], ['services', 'Services']] }) };
}
