// Planning-level electrical, plumbing, heating and ventilation figures. For discussion and budgeting, not a services design.
import { LIGHTS, OPTS, SQFT } from './catalog.js';
import { capacity } from './spaces.js';
import { blockInfo, KINDS } from './blocks.js';
// Litres per person (or seat) per day. Restaurant, assembly seat, factory, office and shop-visitor figures follow NBC 2016; the rest are assumptions.
const WATER = { restaurant: 70, hall: 15, meditation: 15, farmhouse: 135, office: 45, warehouse: 45, workshop: 45, showroom: 15, shed: 30 };
// Air changes per hour, within NBC 2016 ranges where it lists the use; workshop, meditation, farm house and shed are assumptions.
const ACH = { restaurant: 10, hall: 6, meditation: 6, farmhouse: 6, office: 8, warehouse: 4.5, workshop: 8, showroom: 10, shed: 4 };
// Rule of thumb: square feet cooled by one ton.
export const TON = { restaurant: 100, hall: 110, meditation: 150, farmhouse: 150, office: 130, warehouse: 300, workshop: 200, showroom: 120, shed: 250 };
const up = (v, step) => Math.ceil(v / step - 1e-9) * step;
export function grid(n, W, L) {
  if (n < 1) return [];
  const nx = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * W / L)))), nz = Math.ceil(n / nx);
  return Array.from({ length: n }, (_, i) => { const row = Math.floor(i / nx), inRow = Math.min(nx, n - row * nx); return [-W / 2 + (i % nx + .5) * W / inRow, -L / 2 + (row + .5) * L / nz]; });
}

// With no main building, the figures come from the rooms placed on the plot, not from the hidden shed sizes.
function roomSizes(s) {
  const list = (s.blocks || []).filter(b => Object.hasOwn(KINDS, b.kind) && b.kind !== 'parking').map(b => ({ b, area: blockInfo(b).area }));
  const area = list.reduce((a, q) => a + q.area, 0), h = list.reduce((a, q) => a + q.area * (q.b.roof === 'flat' || q.b.roof === 'open' ? q.b.h : (q.b.h + q.b.h2) / 2), 0);
  return { area, floors: 1, avgH: area ? h / area : 3, roof: list.reduce((a, q) => a + (q.b.level || q.b.roof === 'open' ? 0 : q.area * 1.1), 0) };
}

export function services(s, g, roofArea) {
  const rooms = s.mainOn === false ? roomSizes(s) : null;
  if (rooms) roofArea = rooms.roof;
  const walled = g.levels.filter(l => !l.stilt), floors = rooms ? 1 : walled.length, topY = g.levels[g.levels.length - 1].y;
  const avgH = rooms ? rooms.avgH : (walled.slice(0, -1).reduce((a, l) => a + l.h, 0) + g.avgH - topY) / floors;
  const area = rooms ? rooms.area : s.W * s.L * floors, volume = area * avgH, cap = rooms ? null : capacity(s);
  const people = s.people || (cap?.people || 0) * floors || Math.max(1, Math.ceil(area / ({ farmhouse: 25, warehouse: 60, workshop: 14, shed: 50 }[s.use] || 20)));
  const items = [], checks = [], add = (key, qty) => { if (qty > 0) items.push([key, qty]); };
  const bad = m => checks.push({ bad: true, m });

  // water and drainage
  const demand = people * WATER[s.use] + s.showers * 20, wet = s.toilets + s.basins + s.sinks + s.showers > 0;
  const tank = wet ? up(Math.max(500, demand * .5), 500) : 0, sump = wet ? up(Math.max(1000, demand), 500) : 0;
  add('piping', wet ? area : 0); add('tank', tank); add('sump', sump);
  add('borewell', wet && (s.water === 'borewell' || s.water === 'both') ? 1 : 0); add('pump', wet ? (s.water === 'both' ? 2 : 1) : 0);
  add('basin', s.basins); add('sink', s.sinks); add('shower', s.showers);
  const stpKL = Math.max(1, Math.ceil(demand * .8 / 1000));
  if (wet) { if (s.drainage === 'septic') add('septic', 1); if (s.drainage === 'stp') add('stp', stpKL); if (s.drainage === 'sewer') add('sewer', 1); if (s.drainage === 'none') bad('There are water points but no drainage is selected.'); }
  if (s.drainage === 'septic' && demand > 5000) bad(`About ${demand.toLocaleString('en-IN')} L a day is a lot for a septic tank. Consider a treatment plant or sewer.`);
  const roofPlan = rooms ? rooms.roof : (s.W + .9) * (s.L + .6) + s.W * s.canopy, harvest = Math.round(roofPlan * s.rain * .8), pits = s.rwh ? Math.max(1, Math.ceil(roofPlan / 150)) : 0;
  add('rwh', pits);
  const hotL = s.hotWater === 'none' ? 0 : s.hotLitres || up(Math.max(100, s.showers * 60 + s.sinks * 50 + s.basins * 10), 100);
  if (hotL) add('hot_' + s.hotWater, hotL / 100);
  const heaters = s.heating === 'portable' ? Math.ceil(area / 20) : 0;
  add('heat_portable', heaters); add('heat_radiant', s.heating === 'radiant' ? area : 0); add('heat_fireplace', s.heating === 'fireplace' ? 1 : 0);

  // cooling and ventilation
  const insulated = s.insulation !== 'none' || s.roofMat === 'puf' || s.roofMat === 'deck';
  const cooled = area * s.cooledPct / 100, ac = ['split', 'cassette', 'ducted', 'vrf'].includes(s.cooling);
  const tr = ac ? up(cooled * SQFT / TON[s.use] * (insulated ? 1 : 1.15) * (1 + Math.max(0, avgH - 4) * .08), .5) : 0;
  const acUnits = ac ? Math.max(1, Math.ceil(tr / { split: 1.5, cassette: 3, ducted: 8.5, vrf: 8 }[s.cooling])) : 0;
  const coolers = s.cooling === 'evap' ? Math.max(1, Math.ceil(cooled * avgH * 25 / 18000)) : 0;
  if (ac) add('ac_' + s.cooling, tr); add('ac_evap', coolers);
  const flow = Math.round(volume * ACH[s.use]);
  const turbos = s.vent === 'turbo' ? Math.max(2, Math.ceil(flow / 2500)) : 0, exhausts = s.vent === 'exhaust' ? Math.max(1, Math.ceil(flow / 5000)) : 0;
  add('turbo', turbos); add('exhaust', exhausts); add('mech', s.vent === 'mechanical' ? Math.ceil(flow / 1000) : 0);
  if (s.insulation !== 'none') add('ins_' + s.insulation, roofArea);
  add('hood', s.hood ? 1 : 0);
  if (s.use === 'restaurant' && !s.hood) bad('A cooking area normally needs its own hood and exhaust.');
  if (!rooms && ac && ['front', 'back', 'left', 'right'].some(k => ['open', 'half', 'jaali', 'louvre'].includes(s[k]))) bad('Air conditioning is selected but some walls are open or perforated. Close them or use fans or coolers.');
  if (ac && !insulated) bad('Cooling an uninsulated roof wastes power. Add roof insulation or use insulated panels.');
  if (!rooms && s.vent === 'turbo' && g.hipped && s.roof === 'pyramid') bad('Check turbo ventilator fixing on a pyramid roof; there is little ridge length.');
  if (!rooms && s.vent === 'natural' && !ac && ['front', 'back', 'left', 'right'].filter(k => ['open', 'half', 'jaali', 'louvre'].includes(s[k])).length === 0 && s.windows + s.vents < area / 25) bad('Natural ventilation with closed walls and few openings will feel stuffy. Add openings or choose mechanical ventilation.');

  // electrical
  const [lightName, watt, lumen] = LIGHTS[s.lightType], lights = s.lightCount || Math.max(1, Math.ceil(s.lux * area / (lumen * .5)));
  const fans = s.fanType === 'ceiling' ? Math.ceil(area / 13) : s.fanType === 'wall' ? Math.ceil(area / 20) : s.fanType === 'hvls' ? Math.max(1, Math.ceil(area / 180)) : 0;
  const sockets = s.sockets || Math.max(4, Math.ceil(area / 9));
  add('wiring', area); add('light_' + s.lightType, lights); if (fans) add('fan_' + s.fanType, fans); add('socket', sockets);
  const parts = [['Lighting', lights * watt / 1000], ['Fans', fans * (s.fanType === 'hvls' ? 1 : .07)], ['Power points', sockets * .08], ['Air conditioning and coolers', tr * 1.2 + coolers * 1.1],
    ['Ventilation', exhausts * .35 + (s.vent === 'mechanical' ? flow / 1000 * .2 : 0) + (s.hood ? 1.5 : 0)], ['Water pumps', wet ? 1.1 * (s.water === 'both' ? 2 : 1) : 0],
    ['Water and space heating', (s.hotWater === 'electric' ? hotL / 100 * 2 : s.hotWater === 'heatpump' ? hotL / 100 * .6 : 0) + heaters * 1.5 + (s.heating === 'radiant' ? area * .08 : 0)], ['Equipment (stated load)', s.equipKW]].filter(p => p[1] > 0);
  const connected = parts.reduce((a, p) => a + p[1], 0), maxDemand = connected * .7;
  const phase = s.power === 'auto' ? (maxDemand > 7 ? 'three' : 'single') : s.power;
  if (phase === 'three') add('panel3', 1);
  if (s.power === 'single' && maxDemand > 7) bad(`Expected demand ${maxDemand.toFixed(1)} kW is high for single phase. Confirm with the electricity board.`);
  const backupKVA = s.backup === 'none' ? 0 : s.backup === 'dg' ? Math.max(5, up(maxDemand * .75 / .8, 5)) : Math.max(1, Math.ceil(Math.min(maxDemand * .25, 10) / .8));
  if (backupKVA) add(s.backup === 'dg' ? 'dg' : 'inverter', backupKVA);
  const panels = Math.ceil(s.solarKW / .55), solarArea = s.solarKW * 7.5;
  add('solar', s.solarKW);
  if (solarArea > roofArea * .55) bad(`${s.solarKW} kW of solar needs about ${Math.round(solarArea)} sq m, which is more than the roof can sensibly hold.`);
  add('cctv', s.cctv); add('firealarm', s.fireAlarm ? area : 0); add('arrester', s.arrester ? 1 : 0);
  if (s.lightType === 'highbay' && (rooms ? avgH : s.eave) < 4.5) bad('High bay lights are too strong for a low ceiling. Use battens or panels.');
  if (['panel', 'downlight', 'pendant'].includes(s.lightType) && (rooms ? avgH : s.eave) > 5.5) bad('Small fittings lose light from this height. Consider high bay lights.');
  if (s.fanType === 'ceiling' && (rooms ? avgH : s.eave) < 2.9) bad('Eave height is tight for ceiling fans.');
  if (s.fanType === 'hvls' && (s.eave < 4.5 || s.W < 10) && !rooms) bad('Large slow fans need about 4.5 m height and a wide clear space.');

  const n = v => Math.round(v).toLocaleString('en-IN');
  const schedule = {
    'Electrical': [['Supply', `${phase === 'three' ? 'Three' : 'Single'} phase; about ${connected.toFixed(1)} kW connected, ${maxDemand.toFixed(1)} kW expected demand`], ['Lighting', `${lights} × ${lightName} (${watt} W) for about ${s.lux} lux`], ['Fans', fans ? `${fans} × ${OPTS.fanType[s.fanType].toLowerCase()}` : 'None'], ['Power points', String(sockets)], ['Backup', backupKVA ? `${OPTS.backup[s.backup]}, about ${backupKVA} kVA` : 'None'], ['Solar', s.solarKW ? `${s.solarKW} kW, ${panels} panels, about ${n(s.solarKW * 1400)} units a year` : 'None'], ['Safety', [s.fireAlarm && 'fire alarm', s.cctv && `${s.cctv} cameras`, s.arrester && 'lightning protection', 'earthing'].filter(Boolean).join(', ')]],
    'Plumbing': wet ? [['Source', OPTS.water[s.water]], ['Water use', `${people} people, about ${n(demand)} L a day`], ['Storage', `Overhead ${n(tank)} L, sump ${n(sump)} L`], ['Fixtures', `${s.toilets} toilet units, ${s.basins} basins, ${s.sinks} sinks, ${s.showers} showers`], ['Drainage', OPTS.drainage[s.drainage] + (s.drainage === 'stp' ? `, ${stpKL} kL a day` : '')], ['Rainwater', s.rwh ? `${pits} recharge pit(s); roof can collect about ${n(harvest)} L a year` : 'Not included']] : [['Water points', 'None']],
    'Heating and hot water': [['Hot water', hotL ? `${OPTS.hotWater[s.hotWater]}, ${hotL} L` : 'None'], ['Space heating', OPTS.heating[s.heating] + (heaters ? ` × ${heaters}` : '')]],
    'HVAC and ventilation': [['Cooling', ac ? `${OPTS.cooling[s.cooling]}: about ${tr} TR in ${acUnits} unit(s) for ${n(cooled)} sq m` : coolers ? `${coolers} evaporative cooler(s)` : 'None'], ['Ventilation', `${OPTS.vent[s.vent]}${turbos ? ` × ${turbos}` : ''}${exhausts ? ` × ${exhausts}` : ''}; target ${ACH[s.use]} air changes an hour (${n(flow)} cu m/h)`], ['Roof insulation', OPTS.insulation[s.insulation]], ['Kitchen hood', s.hood ? 'Included' : 'Not included']],
  };
  return { people, demand, tank, sump, lights, fans, sockets, tr, acUnits, coolers, turbos, exhausts, flow, connected, maxDemand, phase, backupKVA, panels, hotL, pits, heaters, parts, items, checks, schedule, wet };
}
