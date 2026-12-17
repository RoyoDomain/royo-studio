// Rooms and blocks placed one by one on the site, and landscape areas.
import { D2R, round2, area, perimeter, cleanRing, bbox, centroid, pointIn, segDist, isSimple } from './geo.js';

// [label, width, depth, height, matching words for rooms listed inside the main building]
export const KINDS = {
  entrance: ['Entrance / reception', 5, 4, 3.6, /reception|entrance|lobby|foyer|billing area/i],
  dining: ['Dining / seating', 10, 8, 3.6, /dining|seating/i],
  kitchen: ['Kitchen', 6, 5, 4.2, /kitchen|cook|dum|tandoor/i],
  store: ['Store / raw material', 5, 4, 3.6, /raw|stor|pantry/i],
  finished: ['Finished goods / dispatch', 6, 5, 4.2, /finished|dispatch|packing/i],
  machine: ['Machines / production', 10, 8, 5, /machine|production|fabric|welding|assembly|workshop/i],
  office: ['Office / manager', 4, 3.5, 3, /office|manager|cabin|work area|meeting/i],
  cash: ['Cash / billing counter', 3, 2.5, 3, /cash|billing|account/i],
  toilet: ['Toilet / bath', 4, 3, 3, /toilet|bath|restroom|wc|washroom/i],
  wash: ['Hand wash / utility', 3, 2.5, 3, /wash|utility/i],
  living: ['Living / lounge', 5, 4.5, 3.2, /living|lounge|waiting/i],
  bedroom: ['Bedroom / staff rest', 4, 3.6, 3, /bed|staff|rest room/i],
  pooja: ['Prayer / pooja', 3, 2.5, 3, /pooja|puja|prayer|meditation|altar|stage/i],
  stair: ['Staircase', 3, 4, 3.6, /stair/i],
  electrical: ['Electrical / generator', 3.5, 3, 3, /electric|generator|panel|transformer/i],
  guard: ['Security cabin', 2.5, 2.5, 2.8, /guard|security/i],
  showroom: ['Shop / display', 8, 6, 3.6, /display|shop|sales|counter|juice|kiosk/i],
  hall: ['Hall', 12, 9, 4.5, /hall|auditorium/i],
  parking: ['Covered parking', 10, 5.5, 3, /parking/i],
  other: ['Other room', 4, 4, 3.2, null],
};
export const kindOfName = name => {
  // the more particular words are tried first
  for (const k of ['pooja', 'toilet', 'cash', 'finished', 'store', 'kitchen', 'dining', 'machine', 'electrical', 'guard', 'stair', 'office', 'entrance', 'bedroom', 'living', 'wash', 'showroom', 'hall', 'parking']) if (KINDS[k][4].test(name)) return k;
  return 'other';
};
export const SHAPES = { rect: 'Rectangle', tri: 'Triangle (3 sides)', trap: 'Trapezium', L: 'L shape', poly: 'Any shape', round: 'Round or oval', bow: 'Curved front' };
export const BROOFS = { flat: 'Flat', slope: 'One slope', gable: 'Two slopes', open: 'No roof' };
// the way rain water runs off, in degrees from the front, turning toward the right
export const FALLS = [[0, 'Front'], [90, 'Right'], [180, 'Back'], [270, 'Left']];
export const fallVec = deg => [Math.sin(deg * D2R), -Math.cos(deg * D2R)];
// A roof as a height over any outline: pts are [x, y] pairs, dir points the way the water runs (for two slopes, one of the two ways).
export function roofPlane(kind, eave, top, pts, dir) {
  const P = p => p[0] * dir[0] + p[1] * dir[1], all = pts.map(P), lo = Math.min(...all), hi = Math.max(...all), mid = (lo + hi) / 2, span = hi - lo || 1;
  const H = kind === 'slope' ? (x, y) => top - (top - eave) * Math.max(0, Math.min(1.08, (P([x, y]) - lo) / span))
    : kind === 'gable' ? (x, y) => top - (top - eave) * Math.min(1.08, Math.abs(P([x, y]) - mid) / (span / 2)) : () => eave;
  return { H, P, lo, hi, mid, kind, eave, top: kind === 'flat' || kind === 'open' ? eave : top };
}
// room-side walls, and the extra choices they have
export const SIDEWALLS = ['open', 'half', 'sheet', 'board', 'brick', 'jaali', 'stone', 'glass', 'timber', 'acp', 'louvre', 'puf', 'pufglass', 'mesh', 'aacpuf'];
export const AREAS = { // label, rate key, colour
  lawn: ['Lawn', 'a_lawn', '#9fcf7f'], paving: ['Paving', 'a_paving', '#d9c7b0'], parking: ['Parking yard', 'a_parking', '#aab3b9'], road: ['Internal road', 'a_road', '#8d969c'],
  gravel: ['Gravel yard', 'a_gravel', '#d4cdbd'], garden: ['Garden beds', 'a_garden', '#6fae62'], orchard: ['Orchard / plantation', 'a_orchard', '#7ba35a'],
  water: ['Water body', 'a_water', '#8fd4ea'], court: ['Play court', 'a_court', '#e59f6a'], solar: ['Solar yard', 'a_solar', '#6477ad'], reserve: ['Keep clear / future work', null, '#e9e3f7'], raised: ['Raised ground / platform', null, '#c7a679'],
};

let seq = 0;
export const newId = () => Date.now().toString(36) + (seq++).toString(36) + Math.floor(Math.random() * 1296).toString(36);
export function newBlock(kind, x, y, extra = {}) {
  const [label, w, d, h] = KINDS[kind] || KINDS.other;
  return cleanBlock({ id: newId(), name: label.split(' /')[0], kind, shape: 'rect', w, d, w2: w * .6, d2: d * .5, pts: [], x, y, rot: 0, h, h2: h - .6, roof: 'slope', wall: kind === 'parking' ? 'open' : kind === 'dining' ? 'half' : 'brick', colour: '#4a5258', floor: kind === 'parking' ? 'concrete' : 'tile', ...extra });
}
const num = (v, a, b, d) => { v = parseFloat(v); return Number.isFinite(v) ? round2(Math.min(b, Math.max(a, v))) : d; };
const WALLKEYS = SIDEWALLS;
const FLOORKEYS = ['concrete', 'epoxy', 'tile', 'terracotta', 'athangudi', 'stone', 'wood'];
export function cleanBlock(b) {
  if (!b || typeof b !== 'object') return null;
  const kind = Object.hasOwn(KINDS, b.kind) ? b.kind : 'other';
  const o = {
    id: String(b.id || newId()).slice(0, 24), name: String(b.name ?? '').slice(0, 40) || KINDS[kind][0], kind,
    shape: Object.hasOwn(SHAPES, b.shape) ? b.shape : 'rect',
    w: num(b.w, .8, 200, 4), d: num(b.d, .8, 200, 4), w2: num(b.w2, .3, 200, 3), d2: num(b.d2, .3, 200, 2),
    pts: cleanRing(Array.isArray(b.pts) ? b.pts : [], 24),
    x: num(b.x, -5000, 5000, 0), y: num(b.y, -5000, 5000, 0), rot: num(((+b.rot % 360) + 360) % 360, 0, 360, 0),
    h: num(b.h, 2.1, 15, 3), h2: num(b.h2, 2.1, 18, 3),
    roof: Object.hasOwn(BROOFS, b.roof) ? b.roof : 'slope',
    fl: num(b.fl, 0, 3, .45), // floor above the ground, for rooms outside the main building
    lift: num(b.lift, -30, 200, 0), // the whole room raised or sunk: rooftop, hillside, pit
    frame: b.frame !== false, // steel columns for this room
    sides: cleanSides(b.sides),
    level: Math.max(0, Math.min(11, Math.round(+b.level) || 0)),
    bare: !!b.bare, // no automatic furniture
    wall: WALLKEYS.includes(b.wall) ? b.wall : 'brick', colour: /^#[0-9a-f]{6}$/i.test(b.colour) ? b.colour : '#4a5258', floor: FLOORKEYS.includes(b.floor) ? b.floor : 'concrete',
  };
  if (o.shape === 'poly' && (o.pts.length < 3 || !isSimple(o.pts))) o.shape = 'rect';
  // h is always the eave (low edge) and h2 the top; older designs stored front and back heights
  if (b.fall === undefined) {
    const back = o.roof === 'slope' && o.h2 < o.h;
    if (o.h2 < o.h) { const t = o.h; o.h = o.h2; o.h2 = Math.max(t, o.h); if (o.roof !== 'slope') o.h2 = o.h; }
    o.fall = back ? 180 : 0;
  } else o.fall = num(((+b.fall % 360) + 360) % 360, 0, 360, 0);
  o.h2 = Math.max(o.h, Math.min(18, o.h2));
  return o;
}
export function cleanSides(list) {
  const out = {};
  for (const [k, parts] of Object.entries(list && typeof list === 'object' ? list : {})) {
    const i = Math.round(+k); if (!(i >= 0 && i < 40) || !Array.isArray(parts)) continue;
    const q = parts.slice(0, 8).filter(p => p && typeof p === 'object').map(p => ({ mat: SIDEWALLS.includes(p.mat) ? p.mat : '', w: num(p.w, 0, 200, 0),
      colour: /^#[0-9a-f]{6}$/i.test(p.colour) ? p.colour : '', sill: num(p.sill, 0, 4, .9), head: num(p.head, .6, 8, 2.4) }));
    if (q.length) out[i] = q;
  }
  return out;
}
// the stretches of one side, in metres from its start: [{ from, to, mat, colour, sill, head, set }]
export function sideParts(b, i, len) {
  const parts = b.sides?.[i];
  if (!parts) return [{ from: 0, to: len, mat: b.wall, colour: '', sill: .9, head: 2.4, set: false, k: 0 }];
  const out = []; let at = 0;
  parts.forEach((p, k) => { if (at >= len - .1) return; const to = k === parts.length - 1 || !p.w ? len : Math.min(len, at + p.w); out.push({ ...p, mat: p.mat || b.wall, from: at, to: len - to < .15 ? len : to, set: !!p.mat, k }); at = out[out.length - 1].to; });
  return out;
}
export const cleanBlocks = list => (Array.isArray(list) ? list : []).slice(0, 240).map(cleanBlock).filter(Boolean);
export const cleanAreas = list => (Array.isArray(list) ? list : []).slice(0, 40).map(a => { const pts = cleanRing(a?.pts, 40); return pts.length >= 3 && isSimple(pts) ? { id: String(a.id || newId()).slice(0, 24), kind: Object.hasOwn(AREAS, a.kind) ? a.kind : 'lawn', pts, ...(a.kind === 'raised' ? { h: num(a.h, .05, 5, .6), retain: a.retain !== false } : {}) } : null; }).filter(Boolean);
export const cleanLevels = list => (Array.isArray(list) ? list : []).slice(0, 200).map(p => { const x = parseFloat(p?.x), y = parseFloat(p?.y), z = parseFloat(p?.z); return [x, y, z].every(Number.isFinite) && Math.abs(x) <= 5000 && Math.abs(y) <= 5000 && z > -500 && z < 9000 ? { x: round2(x), y: round2(y), z: round2(z) } : null; }).filter(Boolean);

// Turns a room into free corners without moving it.
export function asPoly(b) {
  if (b.shape === 'poly') return b;
  return cleanBlock({ ...b, shape: 'poly', pts: localPts(b) });
}
// New corner points (in the room's own axes, any origin) that keep the other corners where they stand on the plot.
export function reshape(b, pts) {
  const q = bbox(pts), cx = (q.x0 + q.x1) / 2, cy = (q.y0 + q.y1) / 2, c = Math.cos(b.rot * D2R), n = Math.sin(b.rot * D2R);
  if (pts.length < 3 || !isSimple(pts)) return null;
  return cleanBlock({ ...b, shape: 'poly', pts: pts.map(p => ({ x: p.x - cx, y: p.y - cy })), x: b.x + cx * c - cy * n, y: b.y + cx * n + cy * c, w: q.x1 - q.x0, d: q.y1 - q.y0 });
}

// Is a triangle possible with front side w, left side d, right side w2?
export const triOK = b => b.w + b.d > b.w2 && b.w + b.w2 > b.d && b.d + b.w2 > b.w;
// Outline in the block's own axes (front = lowest y), centred on its bounding box. Counter-clockwise.
export function localPts(b) {
  const { w, d } = b; let P;
  if (b.shape === 'tri') {
    if (triOK(b)) { const x = (w * w + b.d * b.d - b.w2 * b.w2) / (2 * w), y = Math.sqrt(Math.max(.01, b.d * b.d - x * x)); P = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x, y }]; }
    else P = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w / 2, y: Math.max(d, 1) }];
  } else if (b.shape === 'round') {
    // no more than 24 corners, so that it can still be changed corner by corner
    const k = Math.max(8, Math.min(24, Math.floor(Math.PI * (w + d) / 2 / 1.3)));
    P = Array.from({ length: k }, (_, i) => { const t = -Math.PI / 2 - Math.PI / k + 2 * Math.PI * i / k; return { x: Math.cos(t) * w / 2, y: Math.sin(t) * d / 2 }; });
  } else if (b.shape === 'bow') {
    const h = Math.max(.1, Math.min(b.d2, d * .6, w / 2)), R = (w * w / 4 + h * h) / (2 * h), half = Math.atan2(w / 2, R - h), k = Math.max(4, Math.min(20, Math.floor(2 * half * R / 1.3)));
    P = [...Array.from({ length: k + 1 }, (_, i) => { const t = -half + 2 * half * i / k; return { x: w / 2 + R * Math.sin(t), y: R - R * Math.cos(t) }; }), { x: w, y: d }, { x: 0, y: d }];
  } else if (b.shape === 'trap') { const o = (w - b.w2) / 2; P = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w - o, y: d }, { x: o, y: d }]; }
  else if (b.shape === 'L') { const a = Math.min(b.w2, w - .3), c = Math.min(b.d2, d - .3); P = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d - c }, { x: w - a, y: d - c }, { x: w - a, y: d }, { x: 0, y: d }]; }
  else if (b.shape === 'poly' && b.pts.length > 2) P = b.pts;
  else P = [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: d }, { x: 0, y: d }];
  const q = bbox(P), cx = (q.x0 + q.x1) / 2, cy = (q.y0 + q.y1) / 2;
  return P.map(p => ({ x: p.x - cx, y: p.y - cy }));
}
export function toPlotPts(b, local = localPts(b)) {
  const c = Math.cos(b.rot * D2R), n = Math.sin(b.rot * D2R);
  return local.map(p => ({ x: b.x + p.x * c - p.y * n, y: b.y + p.x * n + p.y * c }));
}
// Roof height above the block floor, in the block's own axes.
export function planeOf(b) { return roofPlane(b.roof, b.h, b.h2, localPts(b).map(p => [p.x, p.y]), fallVec(b.fall || 0)); }
export function heightFn(b) { return planeOf(b).H; }
export const topOf = b => planeOf(b).top;
export function blockInfo(b) {
  const P = localPts(b), A = area(P), per = perimeter(P), H = heightFn(b);
  let wall = 0;
  P.forEach((p, i) => { const q = P[(i + 1) % P.length], l = Math.hypot(q.x - p.x, q.y - p.y), m = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }; wall += l * (H(p.x, p.y) + 2 * H(m.x, m.y) + H(q.x, q.y)) / 4; });
  const R = planeOf(b), rise = R.top - R.eave, D = (R.hi - R.lo) / (b.roof === 'gable' ? 2 : 1) || 1;
  const roof = b.roof === 'open' ? 0 : (A + (b.roof === 'flat' ? 0 : per * .3)) * Math.hypot(1, rise / D);
  return { local: P, area: A, perimeter: per, wallArea: wall, roofArea: roof, top: topOf(b), corners: P.length };
}
// A point well inside the shape, for labels.
export function labelPoint(P) {
  const c = centroid(P); if (pointIn(P, c.x, c.y)) return c;
  const q = bbox(P); let best = P[0], d = -1;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const x = q.x0 + (q.x1 - q.x0) * i / 12, y = q.y0 + (q.y1 - q.y0) * j / 12; if (!pointIn(P, x, y)) continue; const e = Math.min(...P.map((p, k) => segDist(x, y, p, P[(k + 1) % P.length]))); if (e > d) { d = e; best = { x, y }; } }
  return best;
}
