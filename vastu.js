// Compass directions, the sun, and traditional Vastu guidance.
import { D2R, bbox } from './geo.js';
import { kindOfName, labelPoint } from './blocks.js';
import { zoneRects } from './spaces.js';
import { siteLayout, plotFacing } from './site.js';

export const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const DIRNAME = { N: 'North', NE: 'North-east', E: 'East', SE: 'South-east', S: 'South', SW: 'South-west', W: 'West', NW: 'North-west', C: 'Centre' };
const norm = b => ((b % 360) + 360) % 360;
export const dirOf = bearing => DIRS[Math.round(norm(bearing) / 45) % 8];
// compass position (east, north) of a plot point
const compass = (s, p) => { const a = s.north * D2R; return { e: p.x * Math.cos(a) + p.y * Math.sin(a), n: -p.x * Math.sin(a) + p.y * Math.cos(a) }; };
// which of nine parts of an outline a point falls in
export function zoneOf(s, outline, p) {
  const C = outline.map(q => compass(s, q)).map(c => ({ x: c.e, y: c.n })), q = bbox(C), c = compass(s, p);
  const third = (v, a, b) => { const f = (v - a) / (b - a || 1); return f < 1 / 3 ? -1 : f > 2 / 3 ? 1 : 0; };
  const col = third(c.e, q.x0, q.x1), row = third(c.n, q.y0, q.y1);
  return ((row > 0 ? 'N' : row < 0 ? 'S' : '') + (col > 0 ? 'E' : col < 0 ? 'W' : '')) || 'C';
}
const modelBearing = (s, frame, x, z) => { const a = frame.plot(0, 0), b = frame.plot(x, z); return norm(s.north + Math.atan2(b.x - a.x, b.y - a.y) / D2R); };

const WALL_NOTE = { N: 'Soft, even light. A good side for large windows.', NE: 'Gentle morning light. Good for openings.', E: 'Morning sun. Good for entrance and windows.', SE: 'Sun for much of the day. Give windows a shade.', S: 'Strong sun in the cooler months. A canopy or chajja helps.', SW: 'The hottest side in the afternoon. Keep openings small and shaded.', W: 'Low afternoon sun. Shade, verandah or trees help.', NW: 'Evening sun in summer. Add shade to large windows.' };

// Every room and block with the part it sits in and the way its front faces.
export function directions(s, site = siteLayout(s, null)) {
  const F = site.frame, main = s.mainOn !== false, W = s.W, L = s.L;
  const mainOutline = main ? [[-W / 2, -L / 2], [W / 2, -L / 2], [W / 2, L / 2], [-W / 2, L / 2]].map(([x, z]) => F.plot(x, z)) : null;
  const ground = site.poly.map(([x, z]) => F.plot(x, z));
  const walls = main ? [['Front', 0, 1, 'front'], ['Right', 1, 0, 'right'], ['Back', 0, -1, 'back'], ['Left', -1, 0, 'left']].map(([name, x, z, key]) => { const d = dirOf(modelBearing(s, F, x, z)); return { name, key, dir: d, bearing: modelBearing(s, F, x, z), wall: s[key], note: WALL_NOTE[d] }; }) : [];
  const rows = [];
  if (main) {
    rows.push({ name: 'Main building', kind: 'main', where: 'On the plot', zone: zoneOf(s, ground, F.plot(0, 0)), faces: walls[0].dir, size: W * L });
    for (const z of zoneRects(s)) { const kind = kindOfName(z.name); const p = F.plot(-W / 2 + z.x + z.w / 2, L / 2 - z.d - z.depth / 2); rows.push({ name: z.name, kind, where: 'Inside main (space list)', zone: zoneOf(s, mainOutline, p), faces: null, size: z.area }); }
  }
  for (const k of site.blocks) {
    const c = labelPoint(k.plot), a = k.b.rot * D2R, front = norm(s.north + Math.atan2(Math.sin(a), -Math.cos(a)) / D2R);
    rows.push({ name: k.b.name, kind: k.b.kind, id: k.b.id, where: k.inside ? 'Room inside main' : 'Block on site', zone: zoneOf(s, k.inside ? mainOutline : ground, c), faces: dirOf(front), size: k.info.area });
  }
  return { walls, rows, ground, front: main ? walls[0].dir : null, plotFront: dirOf(plotFacing(s)), gate: s.gate ? zoneOf(s, ground, F.plot(site.gate.x, site.gate.z)) : null };
}

// Sun position for a date near the middle of the month, in local solar time.
export function sunAt(lat, month, hour) {
  const day = Math.round((month - .5) * 30.4), dec = 23.44 * D2R * Math.sin(2 * Math.PI * (284 + day) / 365), H = (hour - 12) * 15 * D2R, f = lat * D2R;
  const el = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H) * Math.cos(dec), Math.cos(f) * Math.sin(dec) - Math.sin(f) * Math.cos(dec) * Math.cos(H));
  return { el: el / D2R, az: norm(az / D2R) };
}

export const SOURCES = [
  ['JK Cement: Vastu for home', 'https://www.jkcement.com/vastu-shastra-for-home/amp/'],
  ['Square Yards: Vastu basics', 'https://www.squareyards.com/blog/vastu-shastra-vastuart'],
  ['RealtyNMore: industrial Vastu', 'https://realtynmore.com/?p=8579'],
  ['Housing.com: factory Vastu', 'https://housing.com/news/vastu-for-factory'],
  ['Office and shop Vastu (cash counter)', 'https://dhanbhumi.com/Office-vastu'],
  ['UltraTech: water tank Vastu', 'https://www.ultratechcement.com/for-homebuilders/home-building-explained-single/descriptive-articles/vastu-for-water-tank'],
  ['Brick&Bolt: borewell Vastu', 'https://www.bricknbolt.com/blogs-and-articles/home-design-guide/borewell-vastu-best-directions-tips'],
  ['JK Cement: septic tank Vastu', 'https://www.jkcement.com/septic-tank-vastu/amp/'],
  ['News24: factory parking', 'https://news24online.com/lifestyle/check-out-7-important-vastu-tips-for-factory/77384/'],
  ['Scribd: water, electrical and heat', 'https://www.scribd.com/doc/264667330/Vastu-for-Well-and-Tube'],
  ['HouseGyan: plot shape', 'https://www.housegyan.com/vastu-shastra/home-vastu/vastu-tips-for-plot-selection'],
  ['360 Realtors: plot slope', 'https://www.360realtors.com/blog/post/vastu-shastra-for-buying-plot-blid791'],
];
// preferred and avoided parts; anything else is treated as neutral
export const RULES = {
  door: { good: ['N', 'E', 'NE'], avoid: ['SW'] },
  entrance: { good: ['N', 'E', 'NE'], avoid: ['SW'] },
  kitchen: { good: ['SE', 'NW'], avoid: ['NE', 'SW'] },
  dining: { good: ['W', 'E'], avoid: [] },
  toilet: { good: ['NW', 'W'], avoid: ['NE', 'SE', 'SW'] },
  bedroom: { good: ['SW', 'W', 'S'], avoid: ['NE'] },
  living: { good: ['N', 'E'], avoid: [] },
  pooja: { good: ['NE', 'E', 'N'], avoid: ['S', 'SW'] },
  store: { good: ['S', 'SW', 'W'], avoid: ['NE'], note: 'Sources differ: some suggest east or south-east for raw material.' },
  finished: { good: ['NW'], avoid: ['NE'] },
  machine: { good: ['SW', 'S', 'W'], avoid: ['NE'] },
  office: { good: ['SW', 'W', 'S'], avoid: [] },
  cash: { good: ['N'], avoid: [] },
  stair: { good: ['S', 'SW', 'W'], avoid: ['NE'] },
  electrical: { good: ['SE'], avoid: ['NE'] },
  parking: { good: ['NW', 'SE'], avoid: ['NE'] },
  tank: { good: ['SW'], avoid: ['NE', 'SE'] },
  sump: { good: ['NE', 'N', 'E'], avoid: ['S', 'SW', 'SE'] },
  septic: { good: ['NW'], avoid: ['NE', 'SE', 'SW', 'S', 'C'] },
};
const ITEM = { tank: ['Overhead water tank', 'tank'], sump: ['Underground sump', 'sump'], septic: ['Septic tank', 'septic'], dg: ['Generator', 'electrical'], fountain: ['Fountain', 'sump'], pond: ['Lily pond', 'sump'] };
const list = a => a.map(d => DIRNAME[d].toLowerCase()).join(', ');

export function plotShapeKind(P) {
  if (!P) return null;
  if (P.length === 3) return 'triangle';
  if (P.length !== 4) return 'irregular';
  const square = P.every((p, i) => { const a = P[(i + 3) % 4], b = P[(i + 1) % 4], u = [a[0] - p[0], a[1] - p[1]], v = [b[0] - p[0], b[1] - p[1]]; return Math.abs((u[0] * v[0] + u[1] * v[1]) / (Math.hypot(...u) * Math.hypot(...v))) < .06; });
  return square ? 'rectangle' : 'irregular';
}
export function vastu(s, site, plotP) {
  const d = directions(s, site), out = [];
  const add = (what, kind, zone, where) => {
    const r = RULES[kind]; if (!r) return;
    const st = r.good.includes(zone) ? 'good' : r.avoid.includes(zone) ? 'avoid' : 'neutral';
    out.push({ what, where, zone, status: st, advice: `Preferred: ${list(r.good)}${r.avoid.length ? '. Avoid: ' + list(r.avoid) : ''}.${r.note ? ' ' + r.note : ''}` });
  };
  if (d.front) add('Main door faces', 'door', d.front, 'Main building');
  if (d.gate) add('Gate position', 'door', d.gate, 'Plot');
  for (const r of d.rows) if (r.kind !== 'main') add(r.name, r.kind, r.zone, r.where);
  for (const it of site.items) if (ITEM[it.t]) add(ITEM[it.t][0], ITEM[it.t][1], zoneOf(s, d.ground, site.frame.plot(it.x, it.z)), 'Plot');
  for (const a of site.areas) if (a.a.kind === 'water' || a.a.kind === 'parking') add(a.a.kind === 'water' ? 'Water body' : 'Parking yard', a.a.kind === 'water' ? 'sump' : 'parking', zoneOf(s, d.ground, labelPoint(a.plot)), 'Plot');
  const shape = plotShapeKind(plotP);
  if (shape) out.push({ what: 'Plot shape', where: 'Plot', zone: null, shown: shape, status: shape === 'rectangle' ? 'good' : 'avoid', advice: 'Square or rectangular plots are preferred; triangular and irregular plots are treated as unfavourable. Many consultants suggest building on a squared-off part.' });
  const t = site.terrain;
  if (t && t.surf.enough && t.surf.slope > .3) { const down = dirOf(s.north + Math.atan2(-t.surf.gx, -t.surf.gy) / D2R); out.push({ what: 'Ground falls toward', where: 'Plot', zone: down, status: ['N', 'NE', 'E'].includes(down) ? 'good' : ['S', 'SW'].includes(down) ? 'avoid' : 'neutral', advice: 'A fall toward north, north-east or east is preferred; toward south or south-west is avoided.' }); }
  const score = out.length ? Math.round(out.reduce((a, r) => a + (r.status === 'good' ? 1 : r.status === 'neutral' ? .6 : 0), 0) / out.length * 100) : 0;
  return { rows: out, score, good: out.filter(r => r.status === 'good').length, avoid: out.filter(r => r.status === 'avoid').length, neutral: out.filter(r => r.status === 'neutral').length };
}
// compass point where each room type is usually advised to go
export const preferred = kind => RULES[kind] ? RULES[kind].good : [];
