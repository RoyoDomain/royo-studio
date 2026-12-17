// Presentation boards, drawn on canvas from the 3D model and the drawings.
// Three layouts: a concept board, a minimal presentation sheet and a design-analysis sheet.
import { USES, FLOORS, WALLS, ROOFS, ROOF_SHAPES, SQFT, CENT, polyArea, floorsText, lakh } from './core.js';
import { toCanvas } from './cad.js';
import { PdfCanvas } from './pdfcanvas.js';
import { sitePlan, floorPlan, section, elevation, roofPlan, makeFmt } from './drawings.js';
import { plotFacing } from './site.js';
import { gridText, FRAME_TYPES } from './steel.js';
import { dirOf, DIRNAME } from './vastu.js';
import { STYLES } from './styles.js';
import * as T from './textures.js';

export const BOARDS = { studio: ['Concept board', 3600, 2400], minimal: ['Presentation sheet', 2400, 3400], analytical: ['Design analysis', 2400, 3000] };
const SANS = "'Space Grotesk', Helvetica, Arial, sans-serif", SERIF = "Georgia, 'Times New Roman', 'Noto Serif', serif", MONO = "'Space Mono', 'Courier New', monospace";
export const loadImg = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('picture failed to load')); i.src = src; });
const TYPES = /\b(retail mall|shopping mall|mall|shopping complex|commercial complex|clinic|school|hostel|apartment|villa|gym|showroom)\b/i;
const useName = s => { const m = String(s.project).match(TYPES) || String(s.request).match(TYPES); return m ? cap(m[1].toLowerCase()) : USES[s.use].label.split(' /')[0]; };
const subtitle = s => [s.place, s.client].filter(v => v && !s.project.toLowerCase().includes(v.toLowerCase()));
const cap = t => t.charAt(0).toUpperCase() + t.slice(1);

// ---------- facts shared with the documents ----------
export function areaStatement(s, e) {
  const M = e.M, rows = [];
  M.levels.forEach((l, i) => {
    let a = M.main && i < M.nMain ? s.W * s.L : 0;
    for (const r of M.rooms) if (r.level === i && !r.inside) a += r.area;
    if (a > 0) rows.push({ name: l.name, area: a, stilt: !!l.stilt });
  });
  const total = rows.reduce((x, r) => x + r.area, 0), counted = rows.reduce((x, r) => x + (r.stilt ? 0 : r.area), 0);
  const plot = e.site.real ? e.site.area || polyArea(e.site.poly) : 0;
  let ground = M.main ? s.W * s.L : 0; for (const r of M.rooms) if (r.level === 0 && !r.inside) ground += r.area;
  return { rows, total, counted, plot, ground, cover: plot ? ground / plot * 100 : 0, far: plot ? counted / plot : 0, height: Math.max(M.main ? e.g.top + s.plinth : 0, ...M.roofs.flatMap(r => r.heights.map(h => h + s.plinth))) };
}

export function narrative(s, e) {
  const A = areaStatement(s, e), F = makeFmt('ft'), style = (STYLES[s.style]?.label || cap(s.style)).toLowerCase(), use = useName(s).toLowerCase(), M = e.M;
  const where = s.place ? ` at ${s.place}` : '', facing = DIRNAME[dirOf(plotFacing(s))].toLowerCase(), an = /^[aeiou]/.test(style) ? 'an' : 'a';
  const levels = s.stilt ? `stilt-plus-${s.storeys}-floor` : s.storeys > 1 ? `G+${s.storeys - 1}` : 'single-storey';
  const wallNames = [...new Set(['front', 'back', 'left', 'right'].map(k => s[k]).filter(v => v !== 'open'))].map(v => WALLS[v].toLowerCase());
  const open = ['front', 'back', 'left', 'right'].filter(k => s[k] === 'open' || s[k] === 'half');
  const rooms = e.M.rooms.filter(r => r.outside && !r.zone);
  const climate = (e.M.main ? [
    s.canopy > 0 ? `A ${F.len(s.canopy)} front canopy provides a shaded entrance.` : '',
    open.length ? `The ${open.join(' and ')} elevation${open.length > 1 ? 's remain' : ' remains'} open to promote cross-ventilation.` : '',
    [s.front, s.back, s.left, s.right].includes('jaali') ? 'Brick jaali screens admit filtered daylight and air movement.' : '',
    s.insulation !== 'none' || s.roofMat === 'puf' ? 'Roof insulation limits solar heat gain.' : '',
    s.vent === 'turbo' ? 'Roof-mounted ventilators exhaust warm air.' : '', s.solarKW > 0 ? `Provision is made for ${s.solarKW} kW of rooftop solar generation.` : '', s.rwh ? 'Rainwater harvesting is provided on site.' : ''] : [
    e.M.walls.some(w => w.ext && ['jaali', 'louvre', 'mesh', 'half'].includes(w.mat)) || e.M.rooms.some(r => r.wall === 'open') ? 'Open and screened sides promote cross-ventilation.' : '',
    e.M.gutters.runs.length ? 'Gutters and downpipes carry roof water away from the rooms.' : '', s.solarKW > 0 ? `Provision is made for ${s.solarKW} kW of rooftop solar generation.` : '', s.rwh ? 'Rainwater harvesting is provided on site.' : '']).filter(Boolean);
  return {
    concept: M.main ? `The proposal is ${an} ${style} ${use}${where}: a ${levels} structural steel building providing ${F.area(A.total)} of built-up area. The principal frontage faces ${facing}${s.northSet ? '' : ' (orientation to be confirmed by site survey)'}.`
      : `The proposal is ${/^[aeiou]/i.test(use) ? 'an' : 'a'} ${use}${where}: ${rooms.length} room${rooms.length === 1 ? '' : 's'} providing ${F.area(rooms.reduce((a, r) => a + r.area, 0))} of floor area, arranged around open ground.`,
    structure: M.main ? `${s.steel.type === 'portal' ? 'Bolted steel portal frames' : `Steel columns supporting ${FRAME_TYPES[s.steel.type].replace(' truss', '')} roof trusses`} arranged in ${gridText(e.g, F.len)}, with a maximum clear span of ${F.len(M.steel.span)}${M.nMain > 1 ? ' and composite deck floors on steel beams' : ''}. Estimated structural steel: ${(e.steelKg / 1000).toFixed(1)} tonnes.` : M.rframe.columns.length ? `One shared structural steel frame: ${M.rframe.columns.length} columns, with adjoining rooms using the same columns and beams. Estimated structural steel: ${(e.steelKg / 1000).toFixed(1)} tonnes.` : 'Light framed rooms with their own roofs.',
    envelope: !M.main ? `Room roofs finished in ${ROOFS[s.roofMat === 'deck' ? 'sheet' : s.roofMat].toLowerCase().replace(/\bpuf\b/g, 'PUF')}${M.roofs.some(r => r.kind === 'flat') ? ', with flat slabs where shown' : ''}. External walls: ${[...new Set(M.walls.filter(w => w.ext && WALLS[w.mat]).map(w => WALLS[w.mat].toLowerCase().replace(/\bpuf\b/g, 'PUF')))].join(', ') || 'open frame'}.` : `${ROOF_SHAPES[s.roof]} roof finished in ${ROOFS[s.roofMat].toLowerCase()}. External walls: ${wallNames.join(', ') || 'open frame'}. Principal floor finish: ${FLOORS[s.floor].toLowerCase()}.`,
    climate: climate.join(' ') || 'Openings are positioned on the longer elevations for daylight and natural ventilation.',
    tagline: ({ industrial: 'Engineered steel, built to perform', farmhouse: 'Shade, breeze and open landscape', contemporary: 'Clear lines and open floors', minimalist: 'Refined structure, generous space', traditional: 'Familiar materials, steel strength', colonial: 'Deep verandahs and composed symmetry', mediterranean: 'Warm surfaces and cool courts', tropical: 'Designed for sun and monsoon', rustic: 'Stone, timber and steel', corporate: 'A confident address' })[s.style] || 'Designed around the way you work',
  };
}

export function features(s, e) {
  const M = e.M, out = [], add = (icon, title, text) => out.push({ icon, title, text }), n = M.nMain;
  if (M.main && s.stilt) add('car', 'Stilt parking', `${M.furniture.filter(f => f.level === 0 && f.type === 'car').length} car bays under the building`);
  else if (s.cars > 0) add('car', 'Parking', `${e.site.placed.car || 0} cars and ${e.site.placed.bike || 0} two-wheelers on site`);
  if (n > 1) add('floors', floorsText(s) + ' steel frame', `${n} levels linked by ${M.stairs.filter(q => q.level === 0).length || 1} stair`);
  else if (M.main) add('frame', 'Column-free span', `Clear span of ${makeFmt('ft').len(e.M.steel.span)}`);
  else if (M.rframe.columns.length) add('frame', 'One shared steel frame', `${M.rframe.columns.length} columns carry ${M.rooms.filter(r => r.outside && !r.zone).length} rooms; adjoining rooms share them`);
  if (M.lifts.length) add('lift', 'Passenger lift', 'Step-free access to every floor');
  if (M.voids.length) add('atrium', 'Daylit atrium', 'A double-height void brings light inside');
  if (M.main && s.canopy > 0) add('canopy', 'Shaded entrance', `${makeFmt('ft').len(s.canopy)} canopy across the front`);
  if (s.solarKW > 0) add('sun', 'Rooftop solar', `${s.solarKW} kW allowance`);
  if (s.rwh) add('drop', 'Rainwater harvesting', 'Roof water led to recharge pits');
  if (s.cooling !== 'none') add('air', 'Cooling', e.sv.tr ? `About ${e.sv.tr} TR of air conditioning` : 'Evaporative cooling'); else add('air', 'Natural ventilation', 'Openings arranged for through draught');
  if (e.site.placed.tree > 0) add('tree', 'Landscape', `${e.site.placed.tree} trees${s.ground !== 'natural' ? ' and finished ground' : ''}`);
  if (s.fireAlarm) add('shield', 'Fire and safety', 'Detection and alarm allowance');
  if (s.cctv > 0) add('eye', 'Security', `${s.cctv} camera points`);
  return out.slice(0, 8);
}

// ---------- canvas helpers ----------
const canvas = (w, h, bg) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); } return [c, g]; };
let rs = 11; const rnd = () => (rs = (rs * 16807) % 2147483647) / 2147483647;
function grain(g, x, y, w, h, alpha = .08) {
  if (g.isPdf) return; // paper grain is only a screen effect
  const [t, q] = canvas(220, 220), d = q.createImageData(220, 220);
  for (let i = 0; i < d.data.length; i += 4) { const v = rnd() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  q.putImageData(d, 0, 0); g.save(); g.globalAlpha = alpha; g.globalCompositeOperation = 'overlay'; g.fillStyle = g.createPattern(t, 'repeat'); g.fillRect(x, y, w, h); g.restore();
}
// paints with `fn` straight onto a canvas; in a PDF the effect is painted as one picture in the same place
function layer(g, x, y, w, h, scale, fn) {
  if (!g.isPdf) return fn(g);
  const [c, q] = canvas(Math.ceil(w * scale), Math.ceil(h * scale)); q.scale(scale, scale); q.translate(-x, -y); fn(q); g.drawImage(c, x, y, w, h);
}
function cover(g, img, x, y, w, h, fy = .5) {
  const k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k;
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) * fy, sw, sh, x, y, w, h);
}
function wrap(g, t, width) {
  const out = []; let line = '';
  for (const word of String(t).split(/\s+/)) { const n = line ? line + ' ' + word : word; if (line && g.measureText(n).width > width) { out.push(line); line = word; } else line = n; }
  if (line) out.push(line); return out;
}
// returns the y below the last line
function text(g, t, x, y, { size = 28, font = SANS, weight = 400, color = '#1b1b1b', width = 0, lead = 1.38, align = 'left', max = 99, spacing = 0, italic = false } = {}) {
  g.save(); g.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${font}`; g.fillStyle = color; g.textAlign = align; g.textBaseline = 'alphabetic';
  if (spacing && 'letterSpacing' in g) g.letterSpacing = spacing + 'px';
  const lines = width ? wrap(g, t, width) : [String(t)];
  for (const l of lines.slice(0, max)) { y += size; g.fillText(l, x, y); y += size * (lead - 1); }
  g.restore(); return y;
}
// largest size at which one line fits the width
function fitText(g, t, x, y, width, size, opts = {}) {
  g.save(); let n = size; for (; n > 14; n -= 2) { g.font = `${opts.weight || 400} ${n}px ${opts.font || SANS}`; if (g.measureText(t).width * (1 + (opts.spacing || 0) / n * .8) <= width) break; } g.restore();
  return text(g, t, x, y, { ...opts, size: n });
}
const line = (g, x1, y1, x2, y2, color = '#222', w = 2, dash = null) => { g.save(); g.strokeStyle = color; g.lineWidth = w; if (dash) g.setLineDash(dash); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); g.restore(); };
const dot = (g, x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
const draw = (g, D, x, y, w, h, mono = false) => toCanvas(g, D, x, y, w, h, { mono });

function icon(g, name, x, y, r, color) { layer(g, x - r, y - r, r * 2, r * 2, 5, q => iconPaint(q, name, x, y, r, color)); }
function iconPaint(g, name, x, y, r, color) {
  g.save(); g.translate(x, y); g.scale(r / 24, r / 24); g.strokeStyle = color; g.lineWidth = 2.4; g.lineCap = g.lineJoin = 'round';
  const P = d => g.stroke(new Path2D(d));
  const I = {
    car: 'M-14 4 L-11-5 Q-10-8-6-8 H6 Q10-8 11-5 L14 4 V10 H-14 Z M-14 4 H14 M-9 10 v3 M9 10 v3', floors: 'M-13 12 H13 M-13 12 V-12 H13 V12 M-13-4 H13 M-13 4 H13 M0-12 V12',
    frame: 'M-14 12 V-4 L0-12 L14-4 V12 M-14-4 H14', lift: 'M-11-14 H11 V14 H-11 Z M-5-3 L0-8 L5-3 M-5 3 L0 8 L5 3', atrium: 'M-14 14 V-8 H-5 V14 M5 14 V-8 H14 V14 M-5-12 L0-16 L5-12',
    canopy: 'M-15-6 H15 L11-12 H-11 Z M-11-6 V13 M11-6 V13', sun: 'M0-7 A7 7 0 1 1-.1-7 M0-15 v3 M0 12 v3 M-15 0 h3 M12 0 h3 M-11-11 l2 2 M9 9 l2 2 M11-11 l-2 2 M-9 9 l-2 2',
    drop: 'M0-14 C6-5 10 0 10 5 A10 10 0 1 1-10 5 C-10 0-6-5 0-14 Z', air: 'M-14-6 H6 a4 4 0 1 0-4-4 M-14 1 H10 a5 5 0 1 1-5 5 M-14 8 H-2', tree: 'M0 14 V2 M0 6 L-5 1 M0 3 L5-2 M0-15 a9 9 0 1 1-.1 0',
    shield: 'M0-14 L12-9 V0 Q10 10 0 15 Q-10 10-12 0 V-9 Z M-5 0 l4 4 l7-8', eye: 'M-15 0 Q0-14 15 0 Q0 14-15 0 Z M0-4 a4 4 0 1 1-.1 0',
  };
  P(I[name] || I.frame); g.restore();
}

// ---------- pictures from the 3D viewer ----------
const SHARP = 1.5; // 3D pictures are taken larger than their place on the board
function makeShots(viewer, s) {
  const cache = new Map();
  viewer.build(s);
  return async (view, w, h, extra = {}) => {
    const key = [view, w, h, JSON.stringify(extra)].join('|'); let img = cache.get(key);
    if (!img) { await new Promise(r => setTimeout(r)); const q = Math.min(SHARP, 3200 / Math.max(w, h)); cache.set(key, img = await loadImg(viewer.snapshot(view, Math.round(w * q), Math.round(h * q), extra))); }
    return img;
  };
}
// floors worth showing from inside, largest room first
function insideLevels(e) {
  const by = e.M.levels.map((l, i) => ({ i, a: Math.max(0, ...e.M.rooms.filter(r => r.level === i && r.inside && r.kind !== 'parking').map(r => r.area)), stilt: l.stilt })).filter(q => !q.stilt && q.i < Math.max(1, e.M.nMain));
  by.sort((a, b) => b.a - a.a); const out = by.map(q => q.i); while (out.length < 2) out.push(out[0] ?? 0); return out;
}
const inside = (shots, level, w, h) => shots('inside', w, h, { eye: level, floor: null });
// painted area of a transparent picture, as fractions
function bounds(img) {
  const w = 200, h = Math.max(1, Math.round(200 * img.height / img.width)), [, g] = canvas(w, h); g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 > x0 ? { x0: x0 / w, y0: y0 / h, x1: (x1 + 1) / w, y1: (y1 + 1) / h } : { x0: 0, y0: 0, x1: 1, y1: 1 };
}
// draws only the painted part of a transparent picture into a box
function place(g, img, x, y, w, h, alignY = .5) {
  const b = bounds(img), sx = b.x0 * img.width, sy = b.y0 * img.height, sw = (b.x1 - b.x0) * img.width, sh = (b.y1 - b.y0) * img.height, k = Math.min(w / sw, h / sh);
  const r = { x: x + (w - sw * k) / 2, y: y + (h - sh * k) * alignY, w: sw * k, h: sh * k }; g.drawImage(img, sx, sy, sw, sh, r.x, r.y, r.w, r.h); return r;
}

function swatches(s, e) {
  const used = new Set([s.front, s.back, s.left, s.right]), out = [];
  const flat = col => { const [c, g] = canvas(256, 256, col); grain(g, 0, 0, 256, 256, .25); return c; };
  const img = tex => tex.image;
  if (e.M.main) { out.push(['Steel frame', flat(s.steelColor)]);
    out.push([ROOFS[s.roofMat], s.roofMat === 'tile' || s.roofMat === 'shingle' ? img(T.tileTex(s.roofColor, s.roofMat === 'shingle')) : s.roofMat === 'deck' ? flat('#b9b5ad') : img(T.ribTex(s.roofColor))]); }
  if (used.has('brick')) out.push(['Brick', img(T.brickTex())]);
  if (used.has('jaali')) { const [c, g] = canvas(256, 256, '#3a2a22'); g.drawImage(img(T.jaaliTex()), 0, 0, 256, 256); out.push(['Brick jaali', c]); }
  if (used.has('stone')) out.push(['Stone cladding', img(T.stoneTex())]);
  if (used.has('timber')) out.push(['Timber', img(T.timberTex())]);
  if (used.has('sheet')) out.push(['Wall sheeting', img(T.ribTex(s.sheetColor, 8))]);
  if (used.has('acp')) out.push(['Cladding panel', img(T.panelTex(s.sheetColor))]);
  if (used.has('board') || used.has('half')) out.push(['Painted board', flat(s.sheetColor)]);
  if (used.has('glass')) { const [c, g] = canvas(256, 256); const q = g.createLinearGradient(0, 0, 256, 256); q.addColorStop(0, '#d7ecef'); q.addColorStop(.5, '#8fb6c2'); q.addColorStop(1, '#c4e0e6'); g.fillStyle = q; g.fillRect(0, 0, 256, 256); out.push(['Glass', c]); }
  out.push([FLOORS[s.floor], img(T.floorTex(s.floor))]);
  return out.slice(0, 6);
}

function areaTable(g, s, e, x, y, w, h, unit, color) {
  const A = areaStatement(s, e), F = makeFmt(unit), rows = [...A.rows.map(r => [r.name, F.area(r.area)]), ['Total built-up', F.area(A.total)]];
  if (A.plot) rows.push(['Plot area', F.area(A.plot)], ['Plot in cents', (A.plot / CENT).toFixed(2)], ['Ground coverage', `${A.cover.toFixed(0)} %`], ['Floor area ratio', A.far.toFixed(2)]);
  rows.push(['Height', F.len(A.height)]);
  g.fillStyle = color; g.fillRect(x, y, w, 46); text(g, 'AREA STATEMENT', x + w / 2, y + 6, { size: 24, weight: 700, color: '#fff', align: 'center' });
  const rh = Math.min(34, (h - 46) / rows.length), fs = Math.min(21, rh * .66);
  rows.forEach(([a, b], i) => { const t = y + 46 + i * rh, strong = a === 'Total built-up'; if (strong) { g.fillStyle = 'rgba(0,0,0,.07)'; g.fillRect(x, t, w, rh); }
    text(g, a, x + 12, t + (rh - fs) / 2 - 3, { size: fs, weight: strong ? 700 : 400 }); text(g, b, x + w - 12, t + (rh - fs) / 2 - 3, { size: fs, align: 'right', weight: strong ? 700 : 400 }); line(g, x, t + rh, x + w, t + rh, 'rgba(0,0,0,.18)', 1); });
  g.strokeStyle = color; g.lineWidth = 2; g.strokeRect(x, y, w, 46 + rows.length * rh);
}

async function brandBlock(g, ctx, right, y, color) {
  const logo = ctx.logo ? await loadImg(ctx.logo).catch(() => null) : null; let x = right;
  if (logo) { const k = Math.min(230 / logo.width, 70 / logo.height); g.drawImage(logo, right - logo.width * k, y - 4, logo.width * k, logo.height * k); x -= logo.width * k + 24; }
  const b = text(g, ctx.brand || 'Studio', x, y - 2, { size: 30, weight: 700, align: 'right', color });
  if (ctx.contact) text(g, ctx.contact.split('\n').join('  ·  '), x, b - 4, { size: 18, align: 'right', color: '#555' });
}
const NOTE = 'Preliminary design issued for discussion. Not for construction. Structure, foundations, services and approvals require design and verification by qualified professionals.';

// ---------- 1. concept board ----------
async function studio(ctx, shots) {
  const { s, e, unit } = ctx, M = e.M, [c, g] = ctx.surface(3600, 2400, '#f4efe3'), red = '#6f1d27', N = narrative(s, e), A = areaStatement(s, e), F = makeFmt(unit);
  // title
  let y = 80;
  y = text(g, 'PROPOSED', 70, y, { size: 54, font: SERIF, color: red, spacing: 8 });
  y = text(g, useName(s).toUpperCase(), 70, y + 6, { size: 84, font: SERIF, weight: 700, color: red, width: 930, lead: 1.12, max: 3 });
  let title = s.project.replace(/^proposed\s+/i, ''); if (title.toLowerCase().startsWith(useName(s).toLowerCase())) title = title.slice(useName(s).length).trim();
  if (title && title !== 'New project') y = text(g, title, 70, y + 8, { size: 36, font: SERIF, width: 930, max: 2 });
  if (s.place && !s.project.toLowerCase().includes(s.place.toLowerCase())) y = text(g, s.place, 70, y, { size: 30, font: SERIF, width: 930, max: 2 });
  line(g, 70, y + 18, 560, y + 18, red, 4);
  y = text(g, `${M.main ? floorsText(s) : 'Separate blocks'}  ·  ${F.area(A.total)}${s.client ? '  ·  for ' + s.client : ''}`, 70, y + 34, { size: 28, width: 930, max: 2 });
  y = text(g, `CONCEPT ${ctx.concept || '01'}`, 70, y + 10, { size: 36, weight: 700, color: red, spacing: 3 });
  y = text(g, N.tagline, 70, y + 4, { size: 30, font: SERIF, italic: true, width: 930, max: 2, color: '#4a4038' });
  // site plan
  draw(g, sitePlan(s, e, { unit }), 60, y + 30, 960, 1390 - y - 40);
  // hero
  cover(g, await shots('hero', 1760, 1260), 1070, 70, 1760, 1260);
  g.strokeStyle = red; g.lineWidth = 3; g.strokeRect(1070, 70, 1760, 1260);
  // features
  let fy = 78; fy = text(g, 'DESIGN FEATURES', 2890, fy, { size: 34, font: SERIF, weight: 700, color: red, spacing: 3 }) + 22;
  const list = features(s, e), step = Math.min(150, (1330 - fy) / list.length);
  list.forEach((f, i) => { const t = fy + i * step; g.strokeStyle = red; g.lineWidth = 2.5; g.beginPath(); g.arc(2935, t + 48, 44, 0, 7); g.stroke(); icon(g, f.icon, 2935, t + 48, 30, red);
    const b = text(g, f.title.toUpperCase(), 3005, t + 8, { size: 24, weight: 700, width: 525, max: 1 }); text(g, f.text, 3005, b - 2, { size: 22, width: 525, max: 2, color: '#444' }); });
  // plans and section in one row, each as wide as its shape needs
  line(g, 70, 1410, 3530, 1410, red, 3);
  const plans = M.levels.map((_, i) => floorPlan(s, e, i, { unit })).slice(0, 5);
  if (plans.length < 3) plans.push(roofPlan(s, e, { unit }));
  plans.push(M.main ? section(s, e, { unit }) : elevation(s, e, 'front', { unit, people: true }));
  const shape = plans.map(D => { const b = D.bounds(); return b.w / b.h; }), sum = shape.reduce((a, b) => a + b, 0), ph = Math.min(565, (3460 - 20 * plans.length) / sum), gap = (3460 - ph * sum) / plans.length;
  let px = 70 + gap / 2; plans.forEach((D, i) => { draw(g, D, px, 1425 + (565 - ph) / 2, ph * shape[i], ph); px += ph * shape[i] + gap; });
  line(g, 70, 2005, 3530, 2005, red, 3);
  // views, materials, areas
  const lv = insideLevels(e);
  const views = [await inside(shots, lv[0], 700, 400), lv[1] !== lv[0] ? await inside(shots, lv[1], 700, 400) : await shots('front', 700, 400, {}), await shots('aerial', 700, 400, { roofOff: true })];
  const names = [`Inside, ${M.levels[lv[0]].name.toLowerCase()}`, lv[1] !== lv[0] ? `Inside, ${M.levels[lv[1]].name.toLowerCase()}` : 'Front', 'Roof off, from above'];
  views.forEach((v, i) => { const x = 70 + i * 750; cover(g, v, x, 2028, 732, 258); text(g, names[i].toUpperCase(), x, 2290, { size: 19, weight: 700, color: red }); });
  text(g, 'MATERIAL PALETTE', 2350, 2018, { size: 22, weight: 700, color: red });
  swatches(s, e).forEach(([n, img], i) => { const x = 2350 + (i % 3) * 188, t = 2056 + Math.floor(i / 3) * 128; g.drawImage(img, x, t, 172, 88); g.strokeStyle = '#0003'; g.lineWidth = 1; g.strokeRect(x, t, 172, 88); text(g, n, x, t + 90, { size: 15, width: 176, max: 2, lead: 1.1 }); });
  areaTable(g, s, e, 2945, 2026, 585, 290, unit, red);
  text(g, NOTE, 70, 2345, { size: 18, color: '#6b6258' });
  await brandBlock(g, ctx, 3530, 2328, red);
  grain(g, 0, 0, 3600, 2400, .05);
  return c;
}

// ---------- 2. minimal presentation sheet ----------
function sky(g, x, y, w, h) { layer(g, x, y, w, h, .8, q => skyPaint(q, x, y, w, h)); }
function skyPaint(g, x, y, w, h) {
  const q = g.createLinearGradient(0, y, 0, y + h); q.addColorStop(0, '#6d8497'); q.addColorStop(.55, '#a9bac4'); q.addColorStop(1, '#dadfde'); g.fillStyle = q; g.fillRect(x, y, w, h);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  for (let i = 0; i < 90; i++) { const cx = x + rnd() * w, cy = y + rnd() * h * .75, r = 60 + rnd() * 240; const k = g.createRadialGradient(cx, cy, 0, cx, cy, r), light = rnd() > .45; k.addColorStop(0, light ? 'rgba(240,243,244,.16)' : 'rgba(70,92,112,.12)'); k.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = k; g.save(); g.translate(cx, cy); g.scale(1.9, .6); g.translate(-cx, -cy); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.restore(); }
  g.restore(); grain(g, x, y, w, h, .5);
}
function disc(g, img, cx, cy, r, ring = '#111') { g.save(); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.clip(); cover(g, img, cx - r, cy - r, r * 2, r * 2); g.restore(); g.strokeStyle = ring; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke(); }

async function minimal(ctx, shots) {
  const { s, e, unit } = ctx, M = e.M, [c, g] = ctx.surface(2400, 3400, '#f8f8f6'), N = narrative(s, e), A = areaStatement(s, e), F = makeFmt(unit);
  sky(g, 50, 50, 1580, 1390);
  const hero = await shots('corner', 1580, 1100, { clear: true, island: true });
  g.save(); g.shadowColor = 'rgba(20,30,40,.35)'; g.shadowBlur = 50; g.shadowOffsetY = 30; place(g, hero, 100, 330, 1480, 1040, .85); g.restore();
  let y = fitText(g, s.project.toUpperCase(), 100, 96, 1400, 74, { color: '#fff', weight: 400, spacing: 4 });
  text(g, [...subtitle(s), M.main ? floorsText(s) : ''].filter(Boolean).join('  /  '), 100, y + 4, { size: 30, color: '#eef2f3', width: 1480, max: 1 });
  // axonometric
  text(g, 'AXONOMETRIC', 1690, 50, { size: 26, weight: 700, spacing: 4 });
  place(g, await shots('axo', 900, 1000, { style: 'white', clear: true, island: true, explode: M.nMain > 1 ? .55 : .35 }), 1690, 110, 660, 800);
  y = 940;
  for (const [h, t] of [['Concept', N.concept], ['Structure', N.structure], ['Envelope', N.envelope]]) { y = text(g, h.toUpperCase(), 1690, y, { size: 20, weight: 700, spacing: 3 }); y = text(g, t, 1690, y + 2, { size: 20, width: 660, max: 6, color: '#333' }) + 16; }
  // circular master plan with picture callouts
  text(g, 'MASTER PLAN', 50, 1490, { size: 26, weight: 700, spacing: 4 });
  const cx = 520, cy = 2090, r = 430;
  disc(g, await shots('master', 1000, 1000, {}), cx, cy, r);
  for (const k of [1.07, 1.12]) { g.strokeStyle = '#0003'; g.lineWidth = 1; g.setLineDash(k > 1.1 ? [3, 9] : []); g.beginPath(); g.arc(cx, cy, r * k, 0, 7); g.stroke(); g.setLineDash([]); }
  const lv = insideLevels(e), calls = [[await shots('front', 500, 500, {}), 'Street face', 1010, 1720, -.62], [await inside(shots, lv[0], 500, 500), 'Inside', 1040, 2100, 0], [await shots('corner', 500, 500, { night: true }), 'Evening', 1000, 2480, .62]];
  for (const [img, name, x, t, a] of calls) { const px = cx + Math.cos(a) * r * .55, py = cy + Math.sin(a) * r * .55; line(g, px, py, x, t, '#111', 2); dot(g, px, py, 8, '#111'); disc(g, img, x, t, 130); text(g, name.toUpperCase(), x, t + 136, { size: 18, align: 'center', weight: 700 }); }
  line(g, 50, 2640, 1180, 2640, '#111', 2);
  y = text(g, 'CLIMATE AND SITE', 50, 2660, { size: 20, weight: 700, spacing: 3 });
  y = text(g, N.climate, 50, y + 4, { size: 22, width: 540, max: 7, color: '#333' }) + 20;
  for (const f of features(s, e).slice(0, Math.max(0, Math.floor((3120 - y) / 36)))) { dot(g, 58, y + 14, 5, '#111'); y = text(g, f.title, 78, y, { size: 21, width: 520, max: 1 }) + 5; }
  const nums = [[F.area(A.total), 'built-up area'], [A.plot ? `${(A.plot / CENT).toFixed(2)} cents` : '—', 'plot'], [F.len(A.height), 'height'], [`${(e.steelKg / 1000).toFixed(1)} t`, 'steel, planning figure']];
  nums.forEach(([a, b], i) => { const t = 2668 + i * 110; fitText(g, a, 650, t, 520, 52, { weight: 400 }); text(g, b.toUpperCase(), 650, t + 62, { size: 17, color: '#777', spacing: 2 }); });
  // numbered plans, 2 × 2
  const plans = M.levels.map((l, i) => [l.name, () => floorPlan(s, e, i, { unit })]);
  plans.push(['Roof', () => roofPlan(s, e, { unit })], [M.main ? 'Section A-A' : 'Side view', () => M.main ? section(s, e, { unit }) : elevation(s, e, 'right', { unit })], ['Front elevation', () => elevation(s, e, 'front', { unit, people: true })], ['Side elevation', () => elevation(s, e, 'right', { unit, people: true })]);
  const show = plans.slice(0, M.levels.length > 4 ? Math.min(6, M.levels.length) : 4), cols = 2, rows = Math.ceil(show.length / 2), pw = 560, ph = 1180 / rows;
  show.forEach(([name, make], i) => { const x = 1230 + (i % cols) * pw, t = 1490 + Math.floor(i / cols) * ph; text(g, String(i + 1).padStart(2, '0'), x, t - 6, { size: 52, font: MONO }); text(g, name.toUpperCase(), x + 84, t + 18, { size: 18, weight: 700, spacing: 2 }); draw(g, make(), x, t + 66, pw - 20, ph - 80, true); });
  // interior and thumbnails
  cover(g, await inside(shots, lv[1], 1120, 440), 1230, 2680, 1120, 440);
  const thumbs = []; for (const [v, o] of [['front', {}], ['aerial', {}], ['back', {}], ['left', {}], ['corner', { structure: true }], ['floor', { floor: lv[0], solo: true, landscape: false }]]) thumbs.push(await shots(v, 750, 320, o));
  const tn = ['Front', 'From above', 'Rear', 'Side', 'Steel frame', 'Floor cut'];
  thumbs.forEach((img, i) => { const x = 50 + i * 385; cover(g, img, x, 3160, 375, 160); text(g, tn[i].toUpperCase(), x, 3322, { size: 15, color: '#666', spacing: 1 }); });
  line(g, 50, 3356, 2350, 3356, '#111', 2);
  text(g, NOTE, 50, 3362, { size: 15, color: '#777', width: 1600, max: 1 });
  text(g, ctx.brand || 'Studio', 2350, 3360, { size: 24, weight: 700, align: 'right' });
  return c;
}

// ---------- 3. design analysis ----------
function tree(g, x, y, h, color) {
  const branch = (x, y, len, a, w, d) => { const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len; line(g, x, y, x2, y2, color, w); if (d <= 0) return; const n = d > 3 ? 3 : 2; for (let i = 0; i < n; i++) branch(x2, y2, len * (.66 + rnd() * .16), a + (rnd() - .5) * 1.5, w * .66, d - 1); };
  branch(x, y, h * .34, -Math.PI / 2 + (rnd() - .5) * .12, Math.max(2, h / 55), 5);
}
function person(g, x, y, h, color) {
  g.save(); g.fillStyle = color; g.beginPath(); g.arc(x, y - h * .92, h * .072, 0, 7); g.fill();
  g.beginPath(); g.moveTo(x - h * .12, y - h * .82); g.lineTo(x + h * .12, y - h * .82); g.lineTo(x + h * .08, y - h * .45); g.lineTo(x - h * .08, y - h * .45); g.closePath(); g.fill();
  const step = (rnd() - .5) * h * .22; line(g, x - h * .04, y - h * .46, x - h * .07 - step, y, color, h * .055); line(g, x + h * .04, y - h * .46, x + h * .07 + step, y, color, h * .055); g.restore();
}

async function analytical(ctx, shots) {
  const { s, e, unit } = ctx, M = e.M, [c, g] = ctx.surface(2400, 3000, '#f1ece0'), pink = '#e2486b', ink = '#1d1c1a', N = narrative(s, e), A = areaStatement(s, e), F = makeFmt(unit);
  let y = text(g, useName(s).toUpperCase() + ' / DESIGN ANALYSIS', 90, 70, { size: 24, font: MONO, color: pink });
  y = text(g, s.project, 90, y + 6, { size: 58, font: SERIF, width: 620, lead: 1.14, max: 4, color: ink });
  y = text(g, subtitle(s).join('  ·  '), 90, y + 6, { size: 22, font: MONO, width: 560, max: 2 });
  const up = await shots('axo', 1300, 1500, { style: 'lines', clear: true, landscape: false, island: false, explode: M.nMain > 2 ? .85 : 1.2, furniture: true });
  const down = await shots('corner', 2000, 900, { style: 'lines', clear: true, landscape: false, island: true });
  const top = place(g, up, 640, 140, 1180, 1500, .5);
  const base = place(g, down, 330, 1720, 1740, 640, 1);
  // ground line, trees and people
  const gy = base.y + base.h * .86, ppm = Math.max(14, Math.min(60, base.w / (Math.max(s.W, s.L) * 1.9)));
  line(g, 90, gy + 80, 2310, gy + 80, ink, 2);
  rs = 29; for (const [x, k] of [[160, 1], [300, .72], [430, .5], [2010, .62], [2150, 1.05], [2270, .7]]) tree(g, x, gy + 80, 330 * k, 'rgba(30,28,24,.8)');
  for (let i = 0; i < 12; i++) { const x = 480 + rnd() * 1440; person(g, x, gy + 80 - rnd() * 4, ppm * 1.7, ink); }
  // guide lines tie the lifted parts to the building below
  const xs = [.02, .3, .68, .98].map(k => top.x + top.w * k);
  xs.forEach((x, i) => { line(g, x, 110 + (i % 2) * 90, x, gy + 120, pink, 1.6, i % 2 ? [10, 8] : null); dot(g, x, top.y + top.h * (.15 + i * .22), 7, pink); dot(g, x, gy + 80, 7, pink); });
  for (const [dx, dy] of [[1950, 180], [2060, 1560]]) for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) dot(g, dx + i * 30, dy + j * 30, 3, (i + j) % 7 ? '#a8a294' : pink);
  // level tags beside the exploded view
  const n = Math.max(1, M.nMain), tags = ['Roof', ...M.levels.slice(0, n).map(l => l.name).reverse()];
  tags.forEach((t, i) => { const ty = top.y + top.h * (i + .5) / tags.length, x = Math.min(1930, top.x + top.w + 40); line(g, top.x + top.w * .9, ty, x, ty, pink, 1.4, [3, 6]); dot(g, x, ty, 9, ink); text(g, t.toUpperCase(), x + 22, ty - 20, { size: 21, font: MONO }); });
  // text columns
  const col = (h, t, x, y) => { line(g, x, y, x + 48, y, pink, 5); y = text(g, h.toUpperCase(), x, y + 14, { size: 21, weight: 700, spacing: 3 }); return text(g, t, x, y + 6, { size: 21, font: SERIF, width: 390, max: 11, color: '#3b3833' }) + 40; };
  let l = Math.max(420, y + 50); for (const [h, t] of [['Concept', N.concept], ['Structure', N.structure], ['Envelope', N.envelope], ['Climate', N.climate]]) l = col(h, t, 90, l);
  // bottom columns
  const facts = [['01', 'Built-up', F.area(A.total)], ['02', 'Plot', A.plot ? `${F.area(A.plot)} · ${A.cover.toFixed(0)}% covered` : 'Not entered'], ['03', 'Height', F.len(A.height)], ['04', 'Frame', M.main ? gridText(e.g, F.len) : 'Separate blocks'], ['05', 'Budget guide', lakh(e.total)]];
  facts.forEach(([a, b, d], i) => { const x = 90 + i * 450; line(g, x, 2430, x + 400, 2430, ink, 1.5); text(g, a, x, 2442, { size: 22, font: MONO, color: pink }); text(g, b.toUpperCase(), x + 54, 2442, { size: 20, weight: 700, spacing: 2 }); fitText(g, d, x + 54, 2478, 346, 27, { font: SERIF }); });
  // diagram strip
  const lv = insideLevels(e);
  const strip = [['Ground', { floor: 0, solo: true, style: 'white' }], ['Frame', { structure: true, style: 'white' }], [M.nMain > 1 ? 'Upper floor' : 'Layout', { floor: M.nMain > 1 ? M.nMain - 1 : 0, solo: true, style: 'lines' }], ['Envelope', { style: 'lines' }], ['Massing', { style: 'white' }]];
  for (let i = 0; i < strip.length; i++) { const [name, extra] = strip[i], x = 90 + i * 450; place(g, await shots('axo', 500, 400, { clear: true, landscape: false, island: true, ...extra }), x, 2580, 400, 300, 1); text(g, name.toUpperCase(), x + 200, 2894, { size: 19, font: MONO, align: 'center' }); if (i) line(g, x - 25, 2590, x - 25, 2900, pink, 1.2, [3, 7]); }
  line(g, 90, 2940, 2310, 2940, ink, 1.5);
  text(g, NOTE, 90, 2950, { size: 16, color: '#6b665d', width: 1650, max: 1 });
  text(g, ctx.brand || 'Studio', 2310, 2948, { size: 24, weight: 700, align: 'right' });
  grain(g, 0, 0, 2400, 3000, .12);
  return c;
}

const MAKE = { studio, minimal, analytical };
// ctx: {s, e, viewer, brand, contact, logo, unit, concept}. Returns a canvas for one board,
// or with `pdf` set, one sharp vector page for it.
export async function renderBoard(kind, ctx, shots, { pdf = false } = {}) {
  await document.fonts?.ready;
  rs = 11;
  const surface = pdf ? (w, h, bg) => { const p = new PdfCanvas(w, h, bg); return [p, p]; } : canvas;
  const out = await MAKE[kind]({ unit: 'ft', ...ctx, surface }, shots || makeShots(ctx.viewer, ctx.s));
  return pdf ? out.finish() : out;
}
export const boardShots = (viewer, s) => makeShots(viewer, s);
