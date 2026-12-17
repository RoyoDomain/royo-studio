// What can be placed on a floor: openings in walls, stairs, lifts, paths, walls, voids and furniture.
import { round2 } from './geo.js';
import { newId } from './blocks.js';
import { STAIRS } from './arch.js';

// [label, width, height, sill, rate key]
export const OPENINGS = {
  door: ['Door', 1.0, 2.1, 0, 'door_int'],
  double: ['Double door', 1.8, 2.4, 0, 'door_double'],
  main: ['Main entrance', 3.0, 3.0, 0, 'door'],
  sliding: ['Sliding glass door', 2.4, 2.4, 0, 'door_slide'],
  shutter: ['Rolling shutter', 3.0, 3.0, 0, 'shutter'],
  opening: ['Plain opening', 1.5, 2.4, 0, null],
  arch: ['Arch opening', 1.8, 2.6, 0, 'arch'],
  window: ['Window', 1.5, 1.2, 0.9, 'window'],
  win_tall: ['Tall window', 1.0, 2.1, 0.3, 'win_tall'],
  win_arched: ['Arched window', 1.2, 1.9, 0.7, 'win_arched'],
  win_ribbon: ['Long ribbon window', 3.0, 0.8, 1.6, 'win_ribbon'],
  win_wood: ['Timber window', 1.3, 1.5, 0.75, 'win_wood'],
  vent: ['Ventilator', 0.9, 0.45, 2.3, 'vent'],
  viewpanel: ['View glass panel', 1.2, 1.5, 0.9, 'viewpanel'],
};
export const isDoor = t => ['door', 'double', 'main', 'sliding', 'shutter', 'opening', 'arch'].includes(t);

// [label, width, depth, height, group]
export const FURN = {
  ttable: ['Table tennis table', 1.525, 2.74, 0.76, 'Sports'],
  table2: ['Table for 2', 1.5, 0.8, 0.75, 'Dining'], table4: ['Table for 4', 1.8, 1.7, 0.75, 'Dining'], table6: ['Table for 6', 2.4, 1.8, 0.75, 'Dining'],
  round: ['Round table', 2.0, 2.0, 0.75, 'Dining'], counter: ['Counter', 2.4, 0.7, 1.05, 'Dining'], stool: ['Stool row', 2.0, 0.45, 0.65, 'Dining'],
  chairs: ['Chair row', 3.0, 0.65, 0.85, 'Seating'], sofa: ['Sofa', 2.2, 0.9, 0.8, 'Seating'], armchair: ['Armchair', 0.9, 0.9, 0.8, 'Seating'], bench: ['Bench', 1.8, 0.5, 0.45, 'Seating'], coffee: ['Coffee table', 1.0, 0.6, 0.4, 'Seating'], tv: ['TV unit', 1.8, 0.45, 1.2, 'Seating'],
  bed: ['Double bed', 1.8, 2.1, 0.55, 'Bedroom'], bed1: ['Single bed', 1.0, 2.0, 0.55, 'Bedroom'], wardrobe: ['Wardrobe', 1.8, 0.6, 2.1, 'Bedroom'], dresser: ['Dresser', 1.0, 0.45, 0.8, 'Bedroom'],
  desk: ['Work desk', 1.4, 1.4, 0.75, 'Office'], conference: ['Meeting table', 3.2, 2.2, 0.75, 'Office'], shelf: ['Shelving', 2.0, 0.5, 1.8, 'Office'], reception: ['Reception desk', 2.4, 0.9, 1.1, 'Office'],
  stove: ['Cooking range', 1.8, 0.8, 0.9, 'Kitchen'], dum: ['Dum / bulk stove', 1.2, 1.2, 0.6, 'Kitchen'], prep: ['Prep table', 1.8, 0.75, 0.9, 'Kitchen'], sink: ['Sink unit', 1.2, 0.65, 0.9, 'Kitchen'], fridge: ['Cold storage', 1.2, 0.8, 1.9, 'Kitchen'], hood: ['Exhaust hood', 2.0, 1.0, 0.4, 'Kitchen'],
  wc: ['WC', 0.5, 0.7, 0.45, 'Toilet'], basin: ['Wash basin', 0.6, 0.45, 0.85, 'Toilet'], shower: ['Shower area', 0.9, 0.9, 2.0, 'Toilet'], urinal: ['Urinal', 0.45, 0.35, 1.1, 'Toilet'],
  rack: ['Storage rack', 2.7, 1.0, 3.0, 'Industry'], pallet: ['Pallet stack', 1.2, 1.2, 1.2, 'Industry'], machine: ['Machine', 2.2, 1.4, 1.5, 'Industry'], workbench: ['Work bench', 2.4, 0.9, 0.9, 'Industry'],
  gondola: ['Display shelf', 2.4, 0.9, 1.5, 'Retail'], mannequin: ['Display stand', 0.9, 0.9, 1.7, 'Retail'],
  stage: ['Stage / platform', 5.0, 2.5, 0.6, 'Hall'], altar: ['Altar / shrine', 1.6, 0.8, 1.3, 'Hall'], mat: ['Floor mat row', 2.4, 0.7, 0.04, 'Hall'],
  car: ['Car', 2.0, 4.5, 1.5, 'Parking'], bike: ['Two-wheeler', 0.8, 1.9, 1.1, 'Parking'],
  wc_in: ['Indian WC (squatting)', 0.55, 0.75, 0.12, 'Toilet'], cubicle: ['Toilet cubicle', 1.0, 1.5, 2.0, 'Toilet'], basin_ct: ['Basin counter', 1.8, 0.55, 0.85, 'Toilet'], trough: ['Hand wash trough', 2.4, 0.45, 0.85, 'Toilet'],
  mirror: ['Wall mirror', 0.9, 0.05, 0.9, 'Toilet'], geyser: ['Water heater', 0.45, 0.4, 0.6, 'Toilet'], grabbar: ['Grab bar', 0.7, 0.1, 0.08, 'Toilet'], trap: ['Floor trap', 0.2, 0.2, 0.02, 'Toilet'],
  oh_tank: ['Water tank', 1.2, 1.2, 1.4, 'Plumbing'], tank_stand: ['Tank on steel stand', 1.8, 1.8, 5.0, 'Plumbing'], sump: ['Underground sump', 2.5, 2.0, 0.15, 'Plumbing'], pump: ['Water pump', 0.6, 0.35, 0.45, 'Plumbing'], ro: ['RO water plant', 1.2, 0.5, 1.6, 'Plumbing'], tap: ['Tap stand post', 0.2, 0.2, 0.9, 'Plumbing'],
  chamber: ['Inspection chamber', 0.6, 0.6, 0.08, 'Drainage'], grease: ['Grease trap', 0.9, 0.6, 0.12, 'Drainage'], septic: ['Septic tank', 2.5, 1.2, 0.15, 'Drainage'], soakpit: ['Soak pit', 1.5, 1.5, 0.1, 'Drainage'], draingrate: ['Drain with grating', 2.0, 0.3, 0.04, 'Drainage'], rainpit: ['Rain harvest pit', 1.2, 1.2, 0.12, 'Drainage'],
  downpipe: ['Rainwater downpipe', 0.16, 0.16, 3.5, 'Roofing'], hopper: ['Rain hopper and pipe', 0.35, 0.25, 3.5, 'Roofing'], turbo: ['Turbo ventilator', 0.6, 0.6, 0.55, 'Roofing'], chimney: ['Chimney / exhaust duct', 0.6, 0.6, 1.5, 'Roofing'], ridgevent: ['Ridge ventilator', 3.0, 0.6, 0.4, 'Roofing'],
  sink3: ['Three-bowl wash sink', 2.1, 0.7, 0.9, 'Kitchen'], tandoor: ['Tandoor', 0.9, 0.9, 0.95, 'Kitchen'], freezer: ['Deep freezer', 1.6, 0.75, 0.9, 'Kitchen'], coldroom: ['Cold room', 2.4, 2.4, 2.4, 'Kitchen'], grinder: ['Wet grinder', 0.8, 0.7, 1.0, 'Kitchen'], lpg: ['Gas cylinder bank', 1.8, 0.45, 1.25, 'Kitchen'],
  tube: ['Tube light', 1.2, 0.12, 0.07, 'Electrical'], cfan: ['Ceiling fan', 1.2, 1.2, 0.35, 'Electrical'], exfan: ['Exhaust fan', 0.45, 0.15, 0.45, 'Electrical'], dboard: ['Panel board', 0.8, 0.3, 1.2, 'Electrical'], dg: ['Generator set', 2.4, 1.1, 1.5, 'Electrical'], pole: ['Light pole', 0.35, 0.35, 5.0, 'Electrical'],
  sign: ['Pylon signboard', 2.0, 0.3, 4.5, 'Site'], bollard: ['Bollard', 0.25, 0.25, 0.85, 'Site'], bins: ['Waste bins', 1.3, 0.6, 1.1, 'Site'],
  plant: ['Planter', 0.6, 0.6, 1.1, 'Decor'], tree: ['Indoor tree', 1.4, 1.4, 2.6, 'Decor'], rug: ['Rug', 2.4, 1.6, 0.02, 'Decor'], person: ['Person', 0.5, 0.4, 1.7, 'Decor'],
};

// how far above the floor things hang or are fixed, unless you say otherwise
export const MOUNT = { mirror: 1.1, geyser: 2.0, grabbar: 0.8, tube: 2.8, cfan: 2.75, exfan: 2.3, dboard: 0.9 };
export const ONROOF = ['turbo', 'chimney', 'ridgevent'];
// pipe and service runs: [label, colour, size mm, height above floor (minus: underground), rate key, tag]
export const PIPES = {
  water: ['Cold water', '#1f74cf', 25, 2.4, 'pipe_water', 'CW'], hot: ['Hot water', '#d2542f', 20, 2.2, 'pipe_hot', 'HW'], drain: ['Waste and soil', '#7a5c3e', 110, -0.45, 'pipe_drain', 'SW'], rain: ['Rainwater drain', '#14897f', 110, -0.35, 'pipe_rain', 'RW'],
  gas: ['Kitchen gas', '#b58900', 20, 0.6, 'pipe_gas', 'GAS'], cable: ['Electrical conduit', '#7a4fb5', 40, 3.0, 'pipe_cable', 'EL'], gutter: ['Roof gutter', '#59666f', 150, 3.0, 'gutter', 'GUTTER'],
};

// Building elements. [label, width, depth, how it is placed]
export const ITEMS = {
  stair: ['Staircase', 2.4, 4.8, 'box'], lift: ['Lift', 2.0, 2.0, 'box'], ramp: ['Ramp', 1.8, 5.0, 'box'], void: ['Floor void / atrium', 5, 4, 'box'], column: ['Column', 0.3, 0.3, 'box'],
  wall: ['Wall', 0.12, 0, 'line'], path: ['Pathway / corridor', 1.5, 0, 'line'], rail: ['Railing', 0.05, 0, 'line'], pipe: ['Pipe run', 0.05, 0, 'line'],
};
export const WALLMATS = { brick: 'Brick', board: 'Board partition', glass: 'Glass', half: 'Half wall', jaali: 'Jaali', timber: 'Timber', acp: 'ACP', sheet: 'Sheet', stone: 'Stone', louvre: 'Louvre' };
export const typeInfo = t => ITEMS[t] ? { label: ITEMS[t][0], w: ITEMS[t][1], d: ITEMS[t][2], mode: ITEMS[t][3] } : FURN[t] ? { label: FURN[t][0], w: FURN[t][1], d: FURN[t][2], h: FURN[t][3], mode: 'box', furniture: true } : null;

const num = (v, a, b, d) => { v = parseFloat(v); return Number.isFinite(v) ? round2(Math.min(b, Math.max(a, v))) : d; };
const lvl = v => Math.max(0, Math.min(11, Math.round(+v) || 0));
const id = v => String(v || newId()).slice(0, 24);

export function cleanOpening(o) {
  if (!o || typeof o !== 'object' || !Object.hasOwn(OPENINGS, o.type)) return null;
  const [, w, h, sill] = OPENINGS[o.type];
  return { id: id(o.id), level: lvl(o.level), host: String(o.host || 'main').slice(0, 24), edge: Math.max(0, Math.min(63, Math.round(+o.edge) || 0)),
    t: Math.max(0, Math.min(1, Number.isFinite(+o.t) ? +o.t : .5)), type: o.type, w: num(o.w, .3, 30, w), h: num(o.h, .2, 8, h), sill: num(o.sill, 0, 8, sill) };
}
export function cleanItem(o) {
  const info = o && typeof o === 'object' && typeof o.type === 'string' && (Object.hasOwn(ITEMS, o.type) || Object.hasOwn(FURN, o.type)) ? typeInfo(o.type) : null;
  if (!info) return null;
  const out = { id: id(o.id), type: o.type, level: lvl(o.level) };
  if (info.mode === 'line') {
    const pts = (Array.isArray(o.pts) ? o.pts : []).slice(0, 60).map(p => ({ x: num(p?.x, -5000, 5000, NaN), y: num(p?.y, -5000, 5000, NaN) })).filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
    if (pts.length < 2) return null;
    out.pts = pts; out.w = num(o.w, .04, 12, info.w);
    if (o.type === 'wall') { out.mat = Object.hasOwn(WALLMATS, o.mat) ? o.mat : 'brick'; out.h = num(o.h, 0, 12, 0); const bulge = num(o.bulge, -50, 50, 0); if (bulge) out.bulge = bulge; }
    if (o.type === 'pipe') {
      out.use = Object.hasOwn(PIPES, o.use) ? o.use : 'water'; const P = PIPES[out.use];
      out.dia = num(o.dia, 12, 600, P[2]); out.w = Math.max(.05, out.dia / 1000);
      // a gutter with no height of its own hangs just under the roof
      if (Number.isFinite(parseFloat(o.h))) out.h = num(o.h, -5, 30, P[3]); else if (out.use !== 'gutter') out.h = P[3];
    }
  } else {
    out.x = num(o.x, -5000, 5000, 0); out.y = num(o.y, -5000, 5000, 0); out.rot = num(((+o.rot % 360) + 360) % 360, 0, 360, 0);
    out.w = num(o.w, .1, 80, info.w); out.d = num(o.d, .1, 80, info.d);
    if (o.type === 'stair' || o.type === 'lift') out.all = o.all !== false;
    if (o.type === 'stair' && o.kind !== 'dog' && Object.hasOwn(STAIRS, o.kind)) out.kind = o.kind;
    // a staircase may climb its own height (to a mezzanine, loft or roof) instead of one full floor
    if (o.type === 'stair' && parseFloat(o.h) > 0) out.h = num(o.h, .3, 30, 3);
    // an opening in the floor may be round, and may run up through every floor above
    if (o.type === 'void') { if (o.round) out.round = true; if (o.all) out.all = true; }
    if (info.furniture && Number.isFinite(parseFloat(o.h))) out.h = num(o.h, .02, 30, info.h);
    if (info.furniture && Number.isFinite(parseFloat(o.up))) out.up = num(o.up, -3, 40, 0);
  }
  return out;
}
export const cleanOpenings = l => (Array.isArray(l) ? l : []).slice(0, 800).map(cleanOpening).filter(Boolean);
export const cleanItems = l => (Array.isArray(l) ? l : []).slice(0, 1500).map(cleanItem).filter(Boolean);
export const newOpening = (type, level, host, edge, t, extra = {}) => cleanOpening({ type, level, host, edge, t, ...extra });
export const newItem = (type, level, x, y, extra = {}) => cleanItem({ type, level, x, y, ...extra });

// Per-floor choices. Empty values follow the building settings.
export function cleanLevelOpts(list) {
  const out = [];
  for (const o of Array.isArray(list) ? list : []) {
    if (!o || typeof o !== 'object') continue;
    const q = { level: lvl(o.level) };
    if (o.name) q.name = String(o.name).slice(0, 30);
    if (+o.h) q.h = num(o.h, 2.4, 12, 3);
    for (const k of ['floor', 'front', 'back', 'left', 'right']) if (typeof o[k] === 'string' && /^[a-z]+$/.test(o[k])) q[k] = o[k];
    if (!out.some(p => p.level === q.level)) out.push(q);
  }
  return out;
}

// The floors of the main building, bottom to top. y is the floor surface above the plinth.
export function levelsOf(s) {
  const n = Math.max(1, s.storeys || 1) + (s.stilt ? 1 : 0), out = []; let y = 0;
  const ORD = ['Ground', 'First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth'];
  for (let i = 0; i < n; i++) {
    const o = (s.levelOpts || []).find(q => q.level === i) || {}, stilt = s.stilt && i === 0, top = i === n - 1;
    const h = o.h || (top ? s.eave : stilt ? s.stiltH || 3 : s.floorH || 3.3);
    const name = o.name || (stilt ? 'Stilt' : s.stilt ? `${ORD[i]} floor` : `${ORD[i]} floor`);
    const wall = k => stilt ? (o[k] || 'open') : (o[k] || s[k]);
    out.push({ i, name, short: stilt ? 'S' : i === 0 ? 'G' : 'F' + i, y, h, stilt, top, floor: o.floor || (stilt ? 'concrete' : s.floor), walls: { front: wall('front'), right: wall('right'), back: wall('back'), left: wall('left') } });
    y += h;
  }
  return out;
}
export const eaveOf = s => { const l = levelsOf(s); return l[l.length - 1].y + l[l.length - 1].h; };
export const floorsText = s => s.stilt ? `Stilt + ${s.storeys} floor${s.storeys > 1 ? 's' : ''}` : s.storeys > 1 ? `G+${s.storeys - 1}` : 'Single storey';
