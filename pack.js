// The project pack: every document of a project, one by one, plus a single combined portfolio.
import { toIFC } from './ifc.js';
import { USES, FLOORS, WALLS, ROOFS, ROOF_SHAPES, RATE_LABELS, OPTS, SQFT, checks, inr, lakh, floorsText, plotPoly, vastu, SOURCES, DIRNAME } from './core.js';
import { PdfPage, pdfFile, textWidth, toDXF, Drawing } from './cad.js';
import { sheetList, openingMarks, makeFmt } from './drawings.js';
import { areaStatement, narrative, features, renderBoard, boardShots, BOARDS, loadImg } from './boards.js';
import { xlsx, zipFiles, Sheet, colName } from './xlsx.js';
import { gridText } from './steel.js';
import { roomFrameTotals } from './rframe.js';
import { INK, ACCENT, SOFT, RULE, PANEL, tiles, donut, bars, columns, gantt, gauge, clip } from './charts.js';

const NOTE = 'Preliminary design issued for discussion. Not for construction. Structural, foundation and services designs, and all statutory approvals, are to be prepared and verified by appropriately qualified professionals.';
const RATE_NOTE = 'Rates are indicative planning rates and do not constitute a quotation. They are to be confirmed against current supplier quotations before a commercial offer is issued.';
const PHASES = { D: 'design', P: 'supply', S: 'civil', F: 'civil', E: 'steel', K: 'steel', R: 'envelope', W: 'envelope', M: 'finish', N: 'finish', L: 'finish', H: 'handover' };
const PHASE = { design: ['Design and approvals', '#8a9bac'], supply: ['Procurement and fabrication', '#7a4f6d'], civil: ['Civil works', '#b98336'], steel: ['Steel structure', ACCENT], envelope: ['Roof and walls', '#3f5d78'], finish: ['Services and finishes', '#4f8069'], handover: ['Handover', INK] };
const PHASE_COLOURS = Object.fromEntries(Object.entries(PHASE).map(([k, v]) => [k, v[1]]));
// check messages are written for the screen; documents leave out the on-screen instructions
const formal = m => { const kept = String(m).split(/(?<=\.)\s+/).filter(q => !/\b(tab|tap|Tap|Move or delete)\b/.test(q)).join(' ').replace(' by you', '').replace(/\byou require\b/, 'the requirement is'); return kept || String(m); };
const today = () => new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
const useName = s => USES[s.use].label.split(' /')[0];
const safe = t => String(t).replace(/[^\w\-+. ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'project';
const n0 = v => Math.round(v).toLocaleString('en-IN');
const n2 = v => (Math.round(v * 100) / 100).toLocaleString('en-IN');

export function jpegOf(canvas, quality = .9) {
  const url = canvas.toDataURL('image/jpeg', quality), bin = atob(url.split(',')[1]), data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  return { data, w: canvas.width, h: canvas.height };
}
async function jpegFrom(url) { const img = await loadImg(url), c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0); return jpegOf(c); }

// ---------- quantities ----------
export function billOfMaterials(s, e) {
  const M = e.M, steel = e.tk.rows.filter(() => M.main).map(r => ({ name: r.name, sec: r.sec, nos: r.nos, len: r.total, kgm: r.kgm }));
  const rooms = roomFrameTotals(M.rframe);
  for (const r of rooms.rows) if (r.len > 0) steel.push({ name: `Rooms: ${r.group.toLowerCase()}`, sec: r.sec, nos: r.n, len: r.len, kgm: r.kg / r.len });
  const rows = [], add = (group, item, unit, net, waste, basis) => { if (net > 0) rows.push({ group, item: item.charAt(0).toUpperCase() + item.slice(1), unit, net, waste, basis }); };
  const qty = key => e.items.filter(i => i.key === key).reduce((a, i) => a + i.qty, 0);
  const keys = [...new Set(e.items.filter(i => i.key).map(i => i.key))];
  const net = (M.main ? e.tk.net : 0) + rooms.kg, all = e.mainSteel + e.blockSteel;
  const N = M.found, cols = (N.on ? 0 : e.tk.columns * (M.main ? 1 : 0)) + e.items.filter(i => i.key === 'footing' && (N.on || i.group !== 'Structure and envelope')).reduce((a, i) => a + i.qty, 0);
  if (N.on && N.footings.length) {
    add('Foundation', 'Anchor bolts, 4 per base', 'no', N.q.anchor * 4, 3, '4 for each column base'); add('Foundation', 'Base plates', 'no', N.q.anchor, 0, 'One for each column');
    const basis = { excav: 'Footing and tie beam pits as drawn', refill: 'Pits less concrete', pcc: 'Bed under footings and beams', rcc: 'Footings, pedestals and tie beams', steel: `${Math.round(s.found.rebar)} kg for each cu m`, form: 'Sides of footings, pedestals and beams' };
    for (const [k, text] of Object.entries(basis)) if (RATE_LABELS['fnd_' + k]) add('Foundation', RATE_LABELS['fnd_' + k][0], RATE_LABELS['fnd_' + k][1], N.q[k], ['pcc', 'rcc', 'steel'].includes(k) ? 5 : 0, text);
  }
  if (cols) { add('Foundation', N.on ? 'Anchor bolts for other footings' : 'Anchor bolts, 4 per base', 'no', cols * 4, 3, '4 for each column base'); add('Foundation', 'Footing concrete M25', 'cu m', cols * .85, 5, '0.85 cu m a footing; confirm after soil test'); add('Foundation', 'Footing reinforcement', 'kg', cols * .85 * 80, 5, '80 kg for each cu m'); if (!N.on) add('Foundation', 'Base plates', 'no', cols, 0, 'One for each column'); }
  add('Foundation', 'Plinth filling', 'cu m', qty('plinth'), 10, 'Floor area × plinth height');
  const mainSteel = all / 1000;
  if (mainSteel > 0) { add('Steel', 'High strength bolts (assorted)', 'no', mainSteel * 28, 5, 'About 28 for each tonne'); add('Steel', 'Primer and finish paint', 'litre', mainSteel * 6.5, 10, 'About 6.5 L for each tonne'); }
  const slab = qty('slab'); if (slab) { add('Upper floors', 'Profiled deck sheet', 'sq m', slab, 6, 'Upper floor area'); add('Upper floors', 'Deck concrete M25', 'cu m', slab * .12, 5, '120 mm average thickness'); add('Upper floors', 'Reinforcement mesh', 'kg', slab * 4.5, 8, '4.5 kg for each sq m'); add('Upper floors', 'Shear studs', 'no', slab * 3, 3, 'About 3 for each sq m'); }
  for (const k of keys) {
    if (k.startsWith('fnd_')) continue;
    const [label, unit, group] = RATE_LABELS[k], q = qty(k);
    if (k.startsWith('roof_')) add('Roofing', label.replace('Roof: ', '') + ' roofing', 'sq m', q, 8, 'Sloped roof area');
    else if (k.startsWith('wall_')) { const t = k.slice(5); add('Walls', label.replace('Wall: ', ''), 'sq m', q, 6, 'Wall area less openings');
      if (t === 'brick' || t === 'half') { add('Walls', `Bricks for ${t === 'half' ? 'half walls' : 'brick walls'} (230 mm)`, 'no', q * 112, 5, '112 modular bricks for each sq m'); add('Walls', `Cement, ${t === 'half' ? 'half wall' : 'brick wall'} mortar and plaster`, 'bag', q * .55, 5, '0.55 bag for each sq m'); add('Walls', `Sand, ${t === 'half' ? 'half wall' : 'brick wall'}`, 'cu m', q * .085, 10, '0.085 cu m for each sq m'); }
      if (t === 'jaali') add('Walls', 'Jaali bricks', 'no', q * 55, 7, '55 for each sq m'); }
    else if (k.startsWith('floor_')) { add('Flooring', label.replace('Floor: ', ''), 'sq m', q, 7, 'Floor area'); if (/tile|terracotta|athangudi|stone|wood/.test(k)) add('Flooring', `Bedding and grout, ${label.replace('Floor: ', '')}`, 'bag', q * .2, 5, '0.2 bag for each sq m'); }
    else if (group === 'Structure and envelope' && k !== 'steel' && k !== 'footing' && k !== 'plinth' && k !== 'slab') add('Building parts', label, unit, q, 0, 'From the model');
    else if (group !== 'Structure and envelope') add(group, label, unit, q, ['m', 'sq m', 'cu m'].includes(unit) ? 5 : 0, 'Design model and selections');
  }
  return { steel, total: all, conn: all && net ? (all / net - 1) * 100 : 0, rows };
}

export function programme(s, e) {
  const A = areaStatement(s, e), t = e.steelKg / 1000, a = A.total || e.floor || 50, floors = Math.max(1, e.M.nMain), up = x => Math.max(1, Math.ceil(x));
  const list = [];
  const add = (id, name, weeks, after = [], lag = 0) => { const start = after.length ? Math.max(...after.map(k => { const q = list.find(r => r.id === k); return q.start + q.weeks; })) + lag : 0; list.push({ id, name, weeks, after, lag, start: Math.max(0, start) }); };
  add('D', 'Design, structural drawings and approvals', up(4 + a / 600));
  add('S', 'Site clearing and setting out', 1, ['D']);
  add('F', 'Excavation, footings and plinth', up(3 + a / floors / 250), ['S']);
  add('P', 'Steel procurement and shop fabrication', up(2 + t / 8), ['D']);
  add('E', 'Steel erection and alignment', up(t / 10 + floors * .5), ['F', 'P']);
  if (floors > 1) add('K', 'Deck floors and concreting', up((floors - 1) * 1.5 + a / 900), ['E']);
  add('R', 'Roofing and gutters', up(1 + a / floors / 400), ['E']);
  add('W', 'Walls, doors, windows and cladding', up(2 + a / 200), [floors > 1 ? 'K' : 'R']);
  add('M', 'Electrical, plumbing and air conditioning', up(3 + a / 300), ['R']);
  add('N', 'Flooring, painting and finishes', up(2 + a / 250), ['W']);
  add('L', 'External works and landscaping', up(2), ['W']);
  add('H', 'Testing, snag list and handover', 2, ['N', 'M', 'L']);
  return { rows: list, weeks: Math.max(...list.map(r => r.start + r.weeks)) };
}

function roomRows(s, e) {
  return e.M.rooms.filter(r => r.id !== 'stilt' || e.M.rooms.length === 1).slice().sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)).map(r => ({ level: e.M.levels[r.level]?.name || '', name: r.name, area: r.area, floor: FLOORS[r.floor] || FLOORS[e.M.levels[r.level]?.floor] || FLOORS[s.floor] || '', where: r.inside ? 'Inside' : 'Separate' }));
}

// ---------- flowing report pages ----------
// document reference: studio initials, date of issue, document code
const docRef = (ctx, code) => { const d = new Date(), ini = String(ctx.brand || 'Studio').replace(/\b(private|pvt|limited|ltd|and)\b\.?/gi, '').split(/[^A-Za-z]+/).filter(Boolean).map(w => w[0].toUpperCase()).join('').slice(0, 4) || 'ST';
  return `${ini}-${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${code}`; };
// page numbers go on last, once the length of the whole document is known
function numberPages(pages) { pages.forEach((p, i) => { if (p.report) p.text(551, 820, `Page ${i + 1} of ${pages.length}`, { size: 7.5, bold: true, color: INK, align: 'right' }); }); return pages; }

class Report {
  constructor(ctx, title, code) { this.ctx = ctx; this.title = title; this.ref = docRef(ctx, code); this.pages = []; this.add(); this.masthead(); }
  add() {
    const p = this.p = new PdfPage(595.28, 841.89), ctx = this.ctx, logo = ctx.logoImage; p.report = true; this.pages.push(p);
    p.rect(0, 0, 595.28, 54, { stroke: null, fill: INK }); p.rect(0, 54, 595.28, 2.5, { stroke: null, fill: ACCENT });
    let x = 44;
    if (logo) { const k = Math.min(96 / logo.w, 32 / logo.h), w = logo.w * k, h = logo.h * k; p.rect(x, 9, w + 10, 36, { stroke: null, fill: '#ffffff' }); p.image(logo, x + 5, 9 + (36 - h) / 2, w, h); x += w + 22; }
    const brand = ctx.brand || 'Studio', room = 551 - Math.max(textWidth(this.title.toUpperCase(), 8, true), textWidth(this.ref, 7.5, false)) - 14 - x; let size = 10.5; while (size > 8.5 && textWidth(brand, size, true) > room) size -= .5;
    const lines = this.wrap(brand, room, size, true).slice(0, 2); lines.forEach((l, i) => p.text(x, (lines.length > 1 ? 26 : 31) + i * 12, l, { size, bold: true, color: '#ffffff' }));
    p.text(551, 25, this.title.toUpperCase(), { size: 8, bold: true, color: '#ffffff', align: 'right' }); p.text(551, 39, this.ref, { size: 7.5, color: '#b9c0ca', align: 'right' });
    p.line(44, 806, 551, 806, { stroke: RULE, w: .6 });
    p.text(44, 820, clip(`Confidential. Prepared for ${ctx.s.client || 'the client'}.`, 250, 7.5, false), { size: 7.5, color: SOFT }); p.text(330, 820, `Revision A  ·  ${today()}`, { size: 7.5, color: SOFT });
    this.y = 74;
  }
  masthead() {
    const s = this.ctx.s;
    this.para(this.title, { size: 22, bold: true, after: 1 }); this.para(s.project, { size: 11, color: SOFT, after: 8 });
    const cells = [['Prepared for', s.client || 'To be confirmed'], ['Location', s.place || 'To be confirmed'], ['Status', 'Preliminary, for review'], ['Date of issue', today()]], w = 507 / cells.length;
    this.p.rect(44, this.y, 507, 34, { stroke: null, fill: PANEL });
    cells.forEach(([k, v], i) => { const x = 44 + i * w; this.p.text(x + 8, this.y + 13, k.toUpperCase(), { size: 6.3, bold: true, color: SOFT }); this.p.text(x + 8, this.y + 26, clip(v, w - 14, 8.5, true), { size: 8.5, bold: true, color: INK }); });
    this.y += 46;
  }
  need(h) { if (this.y + h > 796) this.add(); }
  gap(h = 8) { this.y += h; }
  wrap(t, width, size, bold) {
    const out = [];
    for (const para of String(t ?? '').split('\n')) { let line = '';
      for (let word of para.split(/\s+/)) { const next = line ? line + ' ' + word : word; if (textWidth(next, size, bold) <= width) { line = next; continue; } if (line) out.push(line);
        while (textWidth(word, size, bold) > width && word.length > 1) { let k = word.length - 1; while (k > 1 && textWidth(word.slice(0, k), size, bold) > width) k--; out.push(word.slice(0, k)); word = word.slice(k); }
        line = word; }
      out.push(line); }
    return out;
  }
  para(t, { size = 9.5, color = 'ink', bold = false, x = 44, width = 507, after = 5, keep = false } = {}) { const lines = this.wrap(t, width, size, bold); if (keep) this.need(lines.length * size * 1.42 + 2); for (const l of lines) { this.need(size * 1.5); this.p.text(x, this.y + size, l, { size, color, bold }); this.y += size * 1.42; } this.y += after; }
  // a section heading; "room" keeps it on the same page as what follows
  h2(t, room = 92) { this.need(room); this.gap(6); this.p.rect(44, this.y + 2, 3.5, 11, { stroke: null, fill: ACCENT }); this.para(t.toUpperCase(), { size: 10, bold: true, color: INK, x: 53, width: 498, after: 2 }); this.p.line(44, this.y, 551, this.y, { stroke: RULE, w: .6 }); this.y += 7; }
  chart(height, draw, title) { if (title) this.h2(title, height + 40); else this.need(height + 8); draw(this.p, this.y); this.y += height + 10; }
  list(items) { for (const t of items) { const lines = this.wrap(t, 490, 9.2, false); this.need(lines.length * 13.1 + 3); this.p.rect(46, this.y + 5.5, 3.2, 3.2, { stroke: null, fill: ACCENT }); for (const l of lines) { this.p.text(57, this.y + 9.2, l, { size: 9.2, color: INK }); this.y += 13.1; } this.y += 3; } this.y += 5; }
  legend(keys) { this.need(16); let x = 44; for (const [label, colour] of keys) { const w = textWidth(label, 7.5, false) + 24; if (x + w > 551) { x = 44; this.y += 14; this.need(16); } this.p.rect(x, this.y + 3, 8, 8, { stroke: null, fill: colour }); this.p.text(x + 12, this.y + 10, label, { size: 7.5, color: SOFT }); x += w; } this.y += 18; }
  table(head, rows, widths, { right = [], bold = [], size = 8.6 } = {}) {
    const W = widths.map(w => w * 507);
    const row = (cells, isHead, strong) => {
      const lines = cells.map((c, i) => this.wrap(c, W[i] - 8, size, isHead || strong)), h = Math.max(...lines.map(l => l.length)) * size * 1.32 + 6;
      if (this.y + h > 796) { this.add(); if (!isHead && head) row(head, true); }
      if (isHead) this.p.rect(44, this.y, 507, h, { stroke: null, fill: INK }); else if (strong) this.p.rect(44, this.y, 507, h, { stroke: null, fill: '#e4e7eb' }); else if (this.stripe = !this.stripe) this.p.rect(44, this.y, 507, h, { stroke: null, fill: '#f7f8f9' });
      let x = 44; lines.forEach((ls, i) => { ls.forEach((l, j) => this.p.text(right.includes(i) ? x + W[i] - 4 : x + 4, this.y + size + 2 + j * size * 1.32, l, { size, bold: isHead || strong, color: isHead ? '#ffffff' : 'ink', align: right.includes(i) ? 'right' : 'left' })); x += W[i]; });
      this.y += h; this.p.line(44, this.y, 551, this.y, { stroke: RULE, w: .45 });
    };
    this.stripe = false; if (head) row(head, true);
    rows.forEach((r, i) => row(r.map(String), false, bold.includes(i)));
    this.y += 10;
  }
  kv(pairs, w = .3) { this.table(null, pairs.map(([a, b]) => [a, b]), [w, 1 - w]); }
  image(jpeg, height) { const k = Math.min(507 / jpeg.w, height / jpeg.h), w = jpeg.w * k, h = jpeg.h * k; this.need(h + 8); this.p.image(jpeg, 44 + (507 - w) / 2, this.y, w, h); this.y += h + 8; }
}

// ---------- drawing sheets ----------
function sheetPage(ctx, D, code, name) {
  const p = new PdfPage(), W = p.w, H = p.h, bx = W - 212, s = ctx.s;
  p.rect(18, 18, W - 36, H - 36, { stroke: 'ink', fill: null, w: 1.2 }); p.line(bx, 18, bx, H - 18, { stroke: 'ink', w: .8 });
  p.drawing(D, 30, 30, bx - 42, H - 60);
  const wrap = (t, y, size, bold, color = 'ink') => { let line = ''; const out = []; for (const w of String(t).split(/\s+/)) { const q = line ? line + ' ' + w : w; if (line && textWidth(q, size, bold) > 170) { out.push(line); line = w; } else line = q; } out.push(line); for (const l of out) { p.text(bx + 12, y, l, { size, bold, color }); y += size * 1.35; } return y; };
  let top = 46; const logo = ctx.logoImage; if (logo) { const k = Math.min(150 / logo.w, 40 / logo.h); p.image(logo, bx + 12, 28, logo.w * k, logo.h * k); top = 28 + logo.h * k + 18; }
  let y = wrap(ctx.brand || 'Studio', top, 13, true); if (ctx.contact) for (const l of ctx.contact.split('\n')) y = wrap(l, y + 1, 7.5, false, 'soft');
  const field = (label, value, size = 9.5, bold = false) => { y += 8; p.line(bx, y - 4, W - 18, y - 4, { stroke: 'faint', w: .5 }); p.text(bx + 12, y + 6, label.toUpperCase(), { size: 6.5, color: 'soft', bold: true }); y = wrap(value || '-', y + 19, size, bold); };
  field('Project', s.project, 10.5, true); field('Client', s.client || 'To be confirmed'); field('Place', s.place || 'To be confirmed'); field('Building', `${useName(s)}, ${ctx.e.M.main ? floorsText(s) : 'separate blocks'}`); field('Units', ctx.unit === 'm' ? 'Metres [feet-inches]' : 'Feet-inches [metres]'); field('Scale', 'Fitted to sheet. Refer to the scale bar and figured dimensions.', 8);
  y = H - 215; field('Date', today()); field('Revision and status', 'A. Preliminary, not for construction', 9, true); field('Drawing', name, 11, true);
  p.line(bx, H - 70, W - 18, H - 70, { stroke: 'ink', w: .8 }); p.text(bx + 97, H - 35, code, { size: 28, bold: true, align: 'center' }); p.text(bx + 97, H - 23, docRef(ctx, code), { size: 6.5, color: 'soft', align: 'center' });
  return p;
}

export function makePack(ctx0) {
  const ctx = { unit: 'ft', brand: '', contact: '', logo: '', ...ctx0 }, { s, e, viewer, unit } = ctx, F = makeFmt(unit), M = e.M, R = ctx.rates;
  const A = areaStatement(s, e), N = narrative(s, e), cache = {};
  // the logo is turned into a picture the PDF pages can hold, before any document is made
  const ready = () => memo('logo', async () => { if (ctx.logo) try { ctx.logoImage = await jpegFrom(ctx.logo); } catch (err) { console.warn(err); } });
  const cap1 = t => String(t).replace(/^./, c => c.toUpperCase());
  const money = v => lakh(v).replace('₹', 'Rs ');
  const costSplit = () => [...e.groups.map(g => [g.name, g.amt, money(g.amt)]), ['Contingency, margin and GST', e.total - e.sub, money(e.total - e.sub)]];
  const steelByMember = () => { const by = new Map(); for (const q of billOfMaterials(s, e).steel) by.set(q.name, (by.get(q.name) || 0) + q.len * q.kgm); return [...by].sort((a, b) => b[1] - a[1]); };
  const areaChart = r => { const rows = A.rows.map(q => [q.name, q.area * SQFT, `${n0(q.area * SQFT)} sq ft`]); if (rows.length > 1) r.chart(130, (p, y) => columns(p, 44, y, 507, 130, rows), 'Built-up area by level'); };
  const ganttChart = (r, rows, weeks, title) => { r.chart(rows.length * 19 + 18, (p, y) => gantt(p, 44, y, 507, rows, weeks, { colours: PHASE_COLOURS }), title); r.legend([...new Set(rows.map(q => q.phase))].map(k => PHASE[k])); };
  const memo = (k, fn) => cache[k] ||= fn();
  const sheets = () => memo('sheets', () => sheetList(s, e).map(q => ({ code: q.code, name: q.name, group: q.group, D: q.make({ unit }) })));
  const marks = () => memo('marks', () => openingMarks(M));
  const shots = () => memo('shots', () => boardShots(viewer, s));

  const boards = (onStep) => memo('boards', async () => {
    const out = [];
    for (const kind of Object.keys(BOARDS)) { onStep?.(BOARDS[kind][0]); const c = await renderBoard(kind, ctx, shots()); out.push({ kind, name: BOARDS[kind][0], jpeg: jpegOf(c, .9) }); c.width = c.height = 0; }
    return out;
  });
  // the same boards as vector pages: text and drawings stay sharp at any zoom
  const boardPage = (kind, onStep) => memo('page_' + kind, async () => { await ready(); onStep?.(BOARDS[kind][0]); return renderBoard(kind, ctx, shots(), { pdf: true }); });
  const boardPages = async onStep => { const out = []; for (const kind of Object.keys(BOARDS)) out.push(await boardPage(kind, onStep)); return out; };
  const boardsPdf = async (kind, onStep) => pdfFile(kind ? [await boardPage(kind, onStep)] : await boardPages(onStep));
  const renders = (onStep) => memo('renders', async () => {
    const list = [['Hero', 'hero', {}], ['Front', 'front', {}], ['Right_side', 'side', {}], ['Rear', 'back', {}], ['Left_side', 'left', {}], ['Aerial', 'aerial', {}], ['Evening', 'corner', { night: true }], ['Steel_frame', 'corner', { structure: true }], ['Roof_off', 'aerial', { roofOff: true }], ['Axonometric', 'axo', { style: 'white' }], ['Exploded', 'axo', { style: 'lines', landscape: false, explode: 1 }]];
    M.levels.slice(0, M.nMain).forEach((l, i) => { list.push([`Floor_view_${safe(l.name)}`, 'floor', { floor: i, solo: M.levels.length > 1, roofOff: true, landscape: false, names: true }]); if (!l.stilt) list.push([`Inside_${safe(l.name)}`, 'inside', { eye: i }]); });
    viewer.build(s); const out = [];
    for (const [name, view, extra] of list) { onStep?.(name.replace(/_/g, ' ')); await new Promise(r => setTimeout(r)); out.push({ name, jpeg: await jpegFrom(viewer.snapshot(view, 1600, 1000, extra)) }); }
    return out;
  });

  // ----- reports -----
  const summary = (hero) => { const r = new Report(ctx, 'Executive summary', 'ES'), P = programme(s, e);
    r.para(`${N.concept} ${M.main ? N.structure : ''}`, { size: 10.5, after: 10 });
    r.chart(62, (p, y) => tiles(p, 44, y, 507, [['Estimated value', money(e.total), 'Incl. contingency, margin, GST'], ['Built-up area', `${n0(A.total * SQFT)}`, `sq ft (${n0(A.total)} sq m)`], ['Structural steel', `${(e.steelKg / 1000).toFixed(1)} t`, 'Planning estimate'], ['Programme', `${P.weeks} weeks`, `About ${(P.weeks / 4.33).toFixed(1)} months`]]));
    if (hero) r.image(hero, 230);
    r.chart(Math.max(140, costSplit().filter(q => q[1] > 0).length * 19 + 8), (p, y) => donut(p, 44, y, 507, costSplit(), { centre: money(e.total), caption: 'estimated value' }), 'Investment overview');
    areaChart(r);
    const phases = Object.keys(PHASE).map(k => { const list = P.rows.filter(q => PHASES[q.id] === k); if (!list.length) return null; const start = Math.min(...list.map(q => q.start)); return { name: PHASE[k][0], start, weeks: Math.max(...list.map(q => q.start + q.weeks)) - start, phase: k }; }).filter(Boolean);
    ganttChart(r, phases, P.weeks, 'Programme at a glance');
    r.h2('Basis of this proposal', 90); r.list([`Scope: the works itemised in the accompanying bill of quantities, based on the plot and design information recorded to date.`, `Estimate: ${money(e.total)}, approximately Rs ${n0(e.perSqft)} per sq ft of built-up area. ${RATE_NOTE}`, 'Exclusions, unless listed in the bill of quantities: land, statutory fees, soil investigation, utility connection charges, loose furniture and equipment.']);
    r.h2('Recommended next steps', 90); r.list(['Confirm the requirement and verify the plot by measured survey.', 'Commission a soil investigation.', 'Complete structural and services design, and obtain statutory approvals.', 'Confirm rates with current quotations and issue the commercial offer.']);
    r.para(NOTE, { size: 7.8, color: SOFT });
    return r.pages; };
  const brief = () => { const r = new Report(ctx, 'Design brief', 'DB');
    r.kv([['Project', s.project], ['Client', s.client || '-'], ['Place', s.place || '-'], ['Building type', useName(s)], ['Floors', M.main ? floorsText(s) : 'Separate blocks'], ['Building size', M.main ? `${F.len(s.W)} wide × ${F.len(s.L)} deep` : '-'], ['Built-up area', F.area(A.total)], ['Plot', A.plot ? `${F.area(A.plot)} (${(A.plot / 40.4686).toFixed(2)} cents)` : 'Not entered'], ['Indicative value', `${money(e.total)}, including contingency, margin and GST`]]);
    if (s.request) { r.h2('Client requirement'); r.para(s.request); }
    for (const [h, t] of [['Design concept', N.concept], ['Structural system', N.structure], ['Building envelope', N.envelope], ['Climate and site response', N.climate]]) { r.h2(h); r.para(t); }
    r.h2('Key features'); r.table(['Feature', 'Detail'], features(s, e).map(f => [f.title, f.text]), [.3, .7]);
    areaChart(r); r.h2('Area statement'); r.table(['Level', 'Area', 'In sq ft'], [...A.rows.map(q => [q.name, `${n2(q.area)} sq m`, n0(q.area * SQFT)]), ['Total', `${n2(A.total)} sq m`, n0(A.total * SQFT)]], [.5, .25, .25], { right: [1, 2], bold: [A.rows.length] });
    const rooms = roomRows(s, e); if (rooms.length) { r.h2('Rooms by floor'); r.table(['Floor', 'Room', 'Area', 'Floor finish'], rooms.map(q => [q.level, q.name, F.area(q.area), q.floor]), [.2, .35, .18, .27], { right: [2] }); }
    return r.pages; };
  const specification = () => { const r = new Report(ctx, 'Outline specification', 'SP');
    if (M.main) { r.h2('Structure'); r.kv([['Frame', N.structure], ['Grid', `${gridText(e.g, F.len)}; largest clear span ${F.len(M.steel.span)}`], ['Primary sections', [...new Set(e.tk.rows.filter(q => ['main', 'rafter', 'chordT'].includes(q.kind)).map(q => `${q.name}: ${q.sec}`))].join('\n')], ['Heights', M.levels.slice(0, M.nMain).map(l => `${l.name} ${F.len(l.h)}`).join(', ') + `; plinth ${F.len(s.plinth)}`], ['Steel grade', 'E250 or E350 as designed by the structural engineer'], ['Foundations', M.found.on && M.found.footings.length ? `${M.found.footings.length} isolated RCC footings${M.found.ties.length ? ' joined by tie beams' : ''}, sized as shown on sheet S-001; to be designed to suit the soil report` : 'Isolated RCC footings with anchor bolts, to suit the soil report'], ['Protection', 'Surface preparation, primer and two finish coats; fire protection as the rules require']]);
      r.h2('Envelope and finishes'); r.kv([['Roof', `${ROOF_SHAPES[s.roof]}, ${ROOFS[s.roofMat]}${s.roof !== 'flat' ? `, slope ${s.slope}°` : ''}`], ['Front wall', WALLS[s.front]], ['Back wall', WALLS[s.back]], ['Left wall', WALLS[s.left]], ['Right wall', WALLS[s.right]], ['Floors', M.levels.slice(0, M.nMain).map(l => `${l.name}: ${FLOORS[l.floor] || FLOORS[s.floor]}`).join('\n')], ]); r.chart(40, (p, y) => [['Structural steel', s.steelColor], ['Roof finish', s.roofColor], ['Wall finish', s.sheetColor]].forEach(([label, c], i) => { const x = 44 + i * 172; p.rect(x, y, 38, 38, { stroke: RULE, fill: c, w: .8 }); p.text(x + 47, y + 16, label, { size: 8.5, bold: true, color: INK }); p.text(x + 47, y + 29, c.toUpperCase(), { size: 8, color: SOFT }); }), 'Colour scheme'); }
    if (marks().list.length) r.h2('Doors and windows'); if (marks().list.length) r.table(['Mark', 'Type', 'Width × height', 'Sill', 'Nos'], marks().list.map(q => [q.mark, q.name, `${F.len(q.w)} × ${F.len(q.h)}`, q.sill ? F.len(q.sill) : '-', q.qty]), [.1, .38, .28, .14, .1], { right: [4] });
    for (const [h, rows] of Object.entries(e.sv.schedule)) if (rows.length) { r.h2(h); r.kv(rows, .28); }
    return r.pages; };
  const boqReport = () => { const r = new Report(ctx, 'Bill of quantities', 'BQ');
    r.chart(62, (p, y) => tiles(p, 44, y, 507, [['Total estimate', money(e.total), 'Incl. contingency, margin, GST'], ['Works subtotal', money(e.sub), `${e.groups.length} work packages`], ['Rate per sq ft', `Rs ${n0(e.perSqft)}`, 'Built-up area']]));
    r.chart(Math.max(140, costSplit().filter(q => q[1] > 0).length * 19 + 8), (p, y) => donut(p, 44, y, 507, costSplit(), { centre: money(e.total), caption: 'total' }), 'Cost distribution');
    let k = 0; for (const g of e.groups) { r.h2(g.name); r.table(['No', 'Item', 'Unit', 'Quantity', 'Rate', 'Amount (Rs)'], [...g.items.map(i => [++k, i.name, i.unit, n2(i.qty), n0(i.rate), n0(i.amt)]), ['', 'Group total', '', '', '', n0(g.amt)]], [.06, .42, .09, .13, .12, .18], { right: [3, 4, 5], bold: [g.items.length] }); }
    r.h2('Summary'); r.table(['Head', 'Amount (Rs)'], [...e.groups.map(g => [g.name, n0(g.amt)]), ['Subtotal', n0(e.sub)], ['Contingency', n0(e.cont)], ['Margin', n0(e.margin)], ['GST', n0(e.gst)], ['Total', n0(e.total)]], [.7, .3], { right: [1], bold: [e.groups.length, e.groups.length + 4] });
    r.para(`Approximately ${inr(e.perSqft)} per sq ft of built-up area.`, { bold: true });
    r.h2('Commercial basis', 90); r.list([RATE_NOTE, 'Quantities are derived from the design model and are to be re-measured against construction drawings.', `Contingency ${R.contingency}%, margin ${R.margin}% and GST ${R.gst}% are applied as shown in the summary.`]);
    return r.pages; };
  const bomReport = () => { const r = new Report(ctx, 'Bill of materials', 'BM'), B = billOfMaterials(s, e);
    r.para('Quantities are planning figures derived from the design model. They are to be verified against structural and fabrication drawings before procurement.', { color: SOFT });
    const heavy = steelByMember().slice(0, 10); if (heavy.length) r.chart(heavy.length * 18, (p, y) => bars(p, 44, y, 507, heavy.map(([k, v]) => [k, v, `${n0(v)} kg`])), 'Steel weight by member');
    if (B.steel.length) { const net = B.steel.reduce((a, q) => a + q.len * q.kgm, 0); r.h2('Steel members'); r.table(['Member', 'Section', 'Nos', 'Length (m)', 'kg per m', 'Weight (kg)'], [...B.steel.map(q => [q.name, q.sec, q.nos, n2(q.len), n2(q.kgm), n0(q.len * q.kgm)]), ['Net steel', '', '', '', '', n0(net)], [`Plates and connections (${B.conn.toFixed(0)} %)`, '', '', '', '', n0(B.total - net)], ['Total steel', '', '', '', '', n0(B.total)]], [.28, .28, .08, .13, .1, .13], { right: [2, 3, 4, 5], bold: [B.steel.length + 2] }); }
    for (const group of [...new Set(B.rows.map(q => q.group))]) { r.h2(group); r.table(['Material', 'Unit', 'Net', 'Waste', 'Order', 'Basis'], B.rows.filter(q => q.group === group).map(q => [q.item, q.unit, n2(q.net), q.waste + ' %', n0(Math.ceil(q.net * (1 + q.waste / 100) - 1e-9)), q.basis]), [.32, .08, .12, .08, .11, .29], { right: [2, 3, 4] }); }
    return r.pages; };
  const programmeReport = () => { const P = programme(s, e), r = new Report(ctx, 'Construction programme', 'PG'), end = id => { const q = P.rows.find(v => v.id === id); return q ? q.start + q.weeks : 0; };
    r.para(`Indicative duration of ${P.weeks} weeks. Actual duration depends on approvals, weather, material supply and the payment schedule.`, { after: 9 });
    r.chart(62, (p, y) => tiles(p, 44, y, 507, [['Overall duration', `${P.weeks} weeks`, `About ${(P.weeks / 4.33).toFixed(1)} months`], ['Steel erection', `Week ${P.rows.find(q => q.id === 'E').start + 1}`, 'Planned start'], ['Roof complete', `Week ${end('R')}`, 'Planned'], ['Handover', `Week ${P.weeks}`, 'Planned']]));
    ganttChart(r, P.rows.map(q => ({ ...q, phase: PHASES[q.id] })), P.weeks, 'Programme chart');
    r.h2('Activity schedule', 80); r.table(['Activity', 'Start week', 'Weeks', 'End week'], P.rows.map(q => [q.name, q.start + 1, q.weeks, q.start + q.weeks]), [.58, .14, .14, .14], { right: [1, 2, 3] }); return r.pages; };
  const checksReport = () => { const r = new Report(ctx, 'Design review and Vastu', 'DR'), list = checks(s, R, e), V = vastu(s, e.site, plotPoly(s)), open = list.filter(q => q.bad).length;
    r.chart(74, (p, y) => { gauge(p, 112, y, 52, V.score, 'Vastu score out of 100'); tiles(p, 212, y, 339, [['Items to address', String(open), 'Planning review'], ['Satisfactory', String(list.length - open), 'Planning review']], 64); });
    r.h2('Planning review'); r.table(['Status', 'Observation'], [...list].sort((a, b) => b.bad - a.bad).map(q => [q.bad ? 'Action required' : 'Satisfactory', formal(q.m)]), [.18, .82]);
    r.h2('Vastu review'); r.table(['Item', 'Location', 'Assessment', 'Guidance'], V.rows.map(q => [q.what, cap1(q.shown || DIRNAME[q.zone] || '-'), ({ good: 'Preferred', avoid: 'To avoid', neutral: 'Neutral' })[q.status], q.advice]), [.2, .14, .13, .53], { size: 7.9 });
    if (!s.northSet) r.para('North has not been confirmed for this plot; orientation findings are provisional.', { bold: true });
    r.para('Vastu guidance reflects traditional practice summarised from public sources and is not an engineering requirement. Sources: ' + SOURCES.map(q => q[0]).join('; ') + '.', { size: 7, color: SOFT, keep: true }); return r.pages; };
  const servicesReport = () => { const r = new Report(ctx, 'Services report', 'SV'), v = e.sv;
    r.chart(62, (p, y) => tiles(p, 44, y, 507, [['Connected load', `${v.connected.toFixed(1)} kW`, `Demand ${v.maxDemand.toFixed(1)} kW`], ['Water demand', `${n0(v.demand)} L`, 'Per day'], ['Cooling', v.tr ? `${v.tr} TR` : 'None', 'Planning load'], ['Occupancy', String(v.people), 'People planned for']]));
    const loads = v.parts.filter(q => q[1] > 0).sort((a, b) => b[1] - a[1]); if (loads.length) r.chart(loads.length * 18, (p, y) => bars(p, 44, y, 507, loads.map(([k, kw]) => [k, kw, `${kw.toFixed(1)} kW`])), 'Electrical load distribution');
    r.kv([['Occupancy planned for', `${v.people} people`], ['Connected load', `${v.connected.toFixed(1)} kW`], ['Expected demand', `${v.maxDemand.toFixed(1)} kW, ${v.phase === 'three' ? 'three' : 'single'} phase`], ['Water use', `${n0(v.demand)} litres a day`], ['Overhead tank', `${n0(v.tank)} litres`], ['Sump', `${n0(v.sump)} litres`], ['Cooling', v.tr ? `${v.tr} TR` : '-'], ['Backup', v.backupKVA ? `${v.backupKVA} kVA` : 'None']]);
    r.h2('Electrical load'); r.table(['Load', 'kW'], [...v.parts.map(([a, b]) => [a, b.toFixed(1)]), ['Connected total', v.connected.toFixed(1)]], [.75, .25], { right: [1], bold: [v.parts.length] });
    for (const [h, rows] of Object.entries(v.schedule)) if (rows.length) { r.h2(h); r.kv(rows, .28); }
    if (v.checks.length) { r.h2('Observations'); r.list(v.checks.map(c => formal(c.m))); }
    r.para('Load, water and cooling figures are planning allowances. Cables, pipework and equipment are to be sized by a qualified services designer.', { color: SOFT }); return r.pages; };
  const schedulesReport = () => { const r = new Report(ctx, 'Schedules', 'SC');
    if (marks().list.length) { r.h2('Door and window schedule'); r.table(['Mark', 'Type', 'Width', 'Height', 'Sill', ...M.levels.map(l => l.short), 'Total'], marks().list.map(q => [q.mark, q.name, F.len(q.w), F.len(q.h), q.sill ? F.len(q.sill) : '-', ...M.levels.map((_, i) => q.levels[i] || '-'), q.qty]), [.07, .25, .1, .1, .1, ...M.levels.map(() => .3 / M.levels.length), .08]); }
    const rooms = roomRows(s, e); r.h2('Room and finish schedule'); if (rooms.length) r.table(['Floor', 'Room', 'Area', 'Floor finish'], rooms.map(q => [q.level, q.name, F.area(q.area), q.floor]), [.2, .35, .18, .27], { right: [2] }); else r.para('No individual rooms have been defined at this stage.');
    return r.pages; };
  const REPORTS = [['00_Executive_summary', summary], ['01_Design_brief', brief], ['02_Specification', specification], ['03_BOQ', boqReport], ['04_BOM', bomReport], ['05_Schedules', schedulesReport], ['06_Construction_programme', programmeReport], ['07_Design_review_and_Vastu', checksReport], ['08_Services', servicesReport]];
  const reportPdf = async make => { await ready(); return pdfFile(numberPages(make())); };

  // ----- Excel -----
  const T = v => String(v), cell = (v, s, f) => ({ v, s, f });
  // every sheet opens with the same letterhead and closes the same way
  function sheet(name, title, code, cols, landscape = false) {
    const q = new Sheet(name, cols, { landscape }), brand = ctx.brand || 'Studio', ref = docRef(ctx, code);
    q.footer = `${brand}  ·  ${ref}`;
    q.banner(brand, title, T(s.project), [`Prepared for: ${s.client || 'To be confirmed'}     Location: ${s.place || 'To be confirmed'}`, `Reference: ${ref}     Revision A     Date: ${today()}     Status: Preliminary`], ctx.logoImage);
    return q;
  }
  async function boqXlsx() {
    await ready();
    const boq = sheet('BOQ', 'Bill of quantities', 'BQ', [7, 52, 9, 13, 13, 17]), subRows = [];
    boq.head(['No', 'Description', 'Unit', 'Quantity', 'Rate (₹)', 'Amount (₹)'], [1]);
    let k = 0;
    for (const g of e.groups) {
      boq.merged([{ v: g.name.toUpperCase(), s: 'group' }], 20); boq.stripe = false; const a = boq.next;
      for (const i of g.items) { const y = boq.next, qty = +i.qty.toFixed(3); boq.row([cell(++k, 'mid'), cell(i.name, 'text'), cell(i.unit, 'mid'), cell(qty, 'edit'), cell(i.rate, 'editMoney'), cell(+(qty * i.rate).toFixed(2), 'money', `D${y}*E${y}`)]); }
      subRows.push(boq.add([cell('', 'stText'), cell(`Subtotal: ${g.name}`, 'stText'), cell('', 'stText'), cell('', 'stText'), cell('', 'stText'), cell(g.amt, 'stMoney', `SUM(F${a}:F${boq.next - 1})`)], 19));
    }
    boq.add([cell('', 'totText'), cell('Works subtotal, before contingency, margin and GST', 'totText'), cell('', 'totText'), cell('', 'totText'), cell('', 'totText'), cell(e.sub, 'totMoney', subRows.map(r => `F${r}`).join('+') || '0')], 24);
    boq.gap(); boq.note('Yellow cells are inputs: change a quantity or a rate and every total follows. ' + RATE_NOTE);

    const sum = sheet('Summary', 'Cost summary', 'CS', [7, 46, 22, 20]), area = +(e.floor * SQFT).toFixed(1);
    sum.merged([{ v: 'TOTAL ESTIMATE', s: 'kpiLabel', from: 0, to: 1 }, { v: 'RATE PER SQ FT', s: 'kpiLabel', from: 2, to: 2 }, { v: 'BUILT-UP AREA, SQ FT', s: 'kpiLabel', from: 3, to: 3 }], 20);
    const kpi = sum.merged([{ v: e.total, s: 'kpiMoney', from: 0, to: 1 }, { v: area ? e.total / area : 0, s: 'kpiMoney', from: 2, to: 2 }, { v: area, s: 'kpiInt', from: 3, to: 3 }], 34);
    sum.section('Cost by work package'); sum.gap(6);
    sum.head(['No', 'Work package', 'Amount (₹)', 'Share of works'], [1]); sum.titles = null; sum.freeze = 0;
    const g0 = sum.next, sy = g0 + Math.max(1, e.groups.length);
    e.groups.forEach((g, i) => { const y = sum.next; sum.row([cell(i + 1, 'mid'), cell(g.name, 'text'), cell(g.amt, 'money', `BOQ!F${subRows[i]}`), cell(e.sub ? g.amt / e.sub : 0, 'pct', `IF(C$${sy}>0,C${y}/C$${sy},0)`)]); });
    if (!e.groups.length) sum.row([cell('', 'mid'), cell('No priced work yet', 'text'), cell(0, 'money'), cell(0, 'pct')]);
    sum.bars.push(`D${g0}:D${sy - 1}`);
    sum.add([cell('', 'stText'), cell('Works subtotal', 'stText'), cell(e.sub, 'stMoney', `SUM(C${g0}:C${sy - 1})`), cell('Percent', 'stText')], 20);
    sum.row([cell('', 'mid'), cell('Contingency', 'text'), cell(e.cont, 'money', `C${sy}*D${sy + 1}/100`), cell(R.contingency, 'edit')]);
    sum.row([cell('', 'mid'), cell('Margin', 'text'), cell(e.margin, 'money', `(C${sy}+C${sy + 1})*D${sy + 2}/100`), cell(R.margin, 'edit')]);
    sum.row([cell('', 'mid'), cell('GST (rate to be confirmed)', 'text'), cell(e.gst, 'money', `(C${sy}+C${sy + 1}+C${sy + 2})*D${sy + 3}/100`), cell(R.gst, 'edit')]);
    sum.add([cell('', 'totText'), cell('Total estimate', 'totText'), cell(e.total, 'totMoney', `SUM(C${sy}:C${sy + 3})`), cell('', 'totText')], 26);
    sum.rows[kpi - 1][0] = { v: e.total, s: 'kpiMoney', f: `C${sy + 4}` }; sum.rows[kpi - 1][2] = { v: area ? e.total / area : 0, s: 'kpiMoney', f: `IF(D${kpi}>0,A${kpi}/D${kpi},0)` };
    sum.section('Basis of this estimate'); sum.gap(4);
    for (const t of [`Quantities are derived from the design model and the plot information recorded on ${today()}.`, RATE_NOTE, 'Excluded unless listed: land, statutory fees, soil investigation, utility connection charges, loose furniture and equipment.', NOTE]) sum.note(t);
    sum.signatures();
    return xlsx([sum, boq]);
  }
  async function bomXlsx() {
    await ready();
    const B = billOfMaterials(s, e), out = [];
    if (B.rows.length) {
      const mat = sheet('Materials', 'Bill of materials', 'BM', [44, 8, 14, 10, 15, 46], true);
      mat.head(['Material', 'Unit', 'Net quantity', 'Waste %', 'Order quantity', 'Basis'], [0, 5]);
      for (const group of [...new Set(B.rows.map(q => q.group))]) {
        mat.merged([{ v: group.toUpperCase(), s: 'group' }], 20); mat.stripe = false;
        for (const q of B.rows.filter(r => r.group === group)) { const y = mat.next, net = +q.net.toFixed(3); mat.row([cell(q.item, 'text'), cell(q.unit, 'mid'), cell(net, 'num'), cell(q.waste, 'edit'), cell(Math.ceil(net * (1 + q.waste / 100) - 1e-9), 'int', `ROUNDUP(C${y}*(1+D${y}/100),0)`), cell(q.basis, 'text')]); }
      }
      mat.gap(); mat.note('Planning quantities from the design model. Verify against structural and fabrication drawings before ordering.'); mat.signatures(); out.push(mat);
    }
    if (B.steel.length) {
      const st = sheet('Steel', 'Structural steel list', 'ST', [30, 24, 8, 15, 11, 15, 14]);
      st.head(['Member', 'Section', 'Nos', 'Total length (m)', 'kg per m', 'Weight (kg)', 'Share'], [0, 1]);
      const first = st.next, last = first + B.steel.length - 1, ny = last + 1, net = B.steel.reduce((a, q) => a + +q.len.toFixed(3) * +q.kgm.toFixed(3), 0);
      for (const q of B.steel) { const y = st.next, len = +q.len.toFixed(3), kgm = +q.kgm.toFixed(3); st.row([cell(q.name, 'text'), cell(q.sec, 'text'), cell(q.nos, 'int'), cell(len, 'edit'), cell(kgm, 'edit'), cell(len * kgm, 'num', `D${y}*E${y}`), cell(net ? len * kgm / net : 0, 'pct', `IF(F$${ny}>0,F${y}/F$${ny},0)`)]); }
      st.bars.push(`G${first}:G${last}`);
      const line = (label, v, f, pct) => st.add([cell(label, 'stText'), cell('', 'stText'), cell('', 'stText'), cell('', 'stText'), pct === undefined ? cell('', 'stText') : cell(pct, 'edit'), cell(v, 'stNum', f), cell('', 'stText')], 20);
      line('Net steel', net, `SUM(F${first}:F${last})`);
      line('Plates and connections, %', net * B.conn / 100, `F${ny}*E${ny + 1}/100`, +B.conn.toFixed(2));
      st.add([cell('Total steel (kg)', 'totText'), cell('', 'totText'), cell('', 'totText'), cell('', 'totText'), cell('', 'totText'), cell(net * (1 + B.conn / 100), 'totNum', `F${ny}+F${ny + 1}`), cell('', 'totText')], 24);
      st.gap(); st.note('Section sizes are selections or preliminary sizes. A structural engineer must confirm them before fabrication.'); st.signatures(); out.push(st);
    }
    if (!out.length) { const q = sheet('Materials', 'Bill of materials', 'BM', [60, 20]); q.note('No materials yet: add a building or rooms first.'); out.push(q); }
    return xlsx(out);
  }
  async function schedulesXlsx() {
    await ready();
    const lv = M.levels, n = lv.length, out = [], list = marks().list, rooms = roomRows(s, e);
    if (list.length) {
      const dw = sheet('Doors and windows', 'Door and window schedule', 'DW', [9, 30, 11, 11, 10, ...lv.map(() => 13), 10], true);
      dw.head(['Mark', 'Type', 'Width (m)', 'Height (m)', 'Sill (m)', ...lv.map(l => l.name), 'Total'], [1]);
      const a = dw.next;
      for (const q of list) { const y = dw.next; dw.row([cell(q.mark, 'strong'), cell(q.name, 'text'), cell(+q.w.toFixed(2), 'num'), cell(+q.h.toFixed(2), 'num'), cell(+q.sill.toFixed(2), 'num'), ...lv.map((_, i) => cell(q.levels[i] || 0, 'int')), cell(q.qty, 'int', `SUM(F${y}:${colName(4 + n)}${y})`)]); }
      const b = dw.next - 1;
      dw.add([cell('Total', 'stText'), cell('', 'stText'), cell('', 'stText'), cell('', 'stText'), cell('', 'stText'), ...[...lv.keys(), n].map(i => cell(list.reduce((t, q) => t + (i < n ? q.levels[i] || 0 : q.qty), 0), 'stInt', `SUM(${colName(5 + i)}${a}:${colName(5 + i)}${b})`))], 20);
      dw.gap(); dw.note('Confirm every opening size on site before ordering joinery or shutters.'); dw.signatures(); out.push(dw);
    }
    if (rooms.length) {
      const rm = sheet('Rooms', 'Room and finish schedule', 'RF', [18, 32, 14, 14, 30, 12], true);
      rm.head(['Floor', 'Room', 'Area (sq m)', 'Area (sq ft)', 'Floor finish', 'Position'], [0, 1, 4]);
      const a = rm.next;
      for (const q of rooms) { const y = rm.next, v = +q.area.toFixed(2); rm.row([cell(q.level, 'text'), cell(q.name, 'strong'), cell(v, 'num'), cell(v * 10.7639, 'num', `C${y}*10.7639`), cell(q.floor, 'text'), cell(q.where, 'mid')]); }
      const b = rm.next - 1;
      rm.add([cell('Total', 'stText'), cell('', 'stText'), cell(rooms.reduce((t, q) => t + +q.area.toFixed(2), 0), 'stNum', `SUM(C${a}:C${b})`), cell(rooms.reduce((t, q) => t + +q.area.toFixed(2) * 10.7639, 0), 'stNum', `SUM(D${a}:D${b})`), cell('', 'stText'), cell('', 'stText')], 20);
      rm.signatures(); out.push(rm);
    }
    const ar = sheet('Areas', 'Area statement', 'AS', [42, 18, 18, 16]);
    ar.head(['Level', 'Area (sq m)', 'Area (sq ft)', 'Share'], [0]);
    const a0 = ar.next, a1 = a0 + Math.max(1, A.rows.length) - 1, ty = a1 + 1;
    for (const q of A.rows.length ? A.rows : [{ name: 'No floors yet', area: 0 }]) { const y = ar.next, v = +q.area.toFixed(2); ar.row([cell(q.name, 'text'), cell(v, 'num'), cell(v * 10.7639, 'num', `B${y}*10.7639`), cell(A.total ? v / A.total : 0, 'pct', `IF(B$${ty}>0,B${y}/B$${ty},0)`)]); }
    ar.bars.push(`D${a0}:D${a1}`);
    ar.add([cell('Total built-up', 'totText'), cell(A.total, 'totNum', `SUM(B${a0}:B${a1})`), cell(A.total * 10.7639, 'totNum', `SUM(C${a0}:C${a1})`), cell('', 'totText')], 24);
    if (A.plot) { ar.section('Plot and coverage'); ar.gap(4); ar.stripe = false; const p = ar.next;
      ar.row([cell('Plot area (sq m, then sq ft)', 'text'), cell(+A.plot.toFixed(2), 'num'), cell(A.plot * 10.7639, 'num', `B${p}*10.7639`)]);
      ar.row([cell('Plot in cents', 'text'), cell(A.plot / 40.4686, 'num', `B${p}/40.4686`)]);
      ar.row([cell('Ground coverage %', 'text'), cell(A.cover, 'num', `${+A.ground.toFixed(2)}/B${p}*100`)]);
      ar.row([cell('Floor area ratio (stilt excluded)', 'text'), cell(A.far, 'num', `${+A.counted.toFixed(2)}/B${p}`)]); }
    ar.signatures(); out.push(ar);
    const P = programme(s, e), weeks = Math.min(150, P.weeks), pg = sheet('Programme', 'Construction programme', 'PG', [46, 9, 9, 9, ...Array(weeks).fill(3.4)], true), rowOf = {};
    pg.head(['Activity', 'Weeks', 'Start', 'End', ...Array.from({ length: weeks }, (_, i) => i + 1)], [0]);
    const head = pg.titles; pg.rows[head - 1] = pg.rows[head - 1].map((c, i) => i < 4 ? c : { v: i - 3, s: 'weekHead' });
    const p0 = pg.next;
    for (const q of P.rows) { const y = pg.next; rowOf[q.id] = y; pg.add([cell(q.name, 'text'), cell(q.weeks, 'edit'), q.after.length ? cell(q.start + 1, 'int', `MAX(${q.after.map(k => 'D' + rowOf[k]).join(',')})+1`) : cell(1, 'int'), cell(q.start + q.weeks, 'int', `C${y}+B${y}-1`), ...Array.from({ length: weeks }, () => cell('', 'week'))], 19); }
    pg.marks.push({ ref: `E${p0}:${colName(3 + weeks)}${pg.next - 1}`, formula: `AND(E$${head}>=$C${p0},E$${head}<=$D${p0})` });
    pg.gap(); pg.note('The bars follow the figures: change a duration and the chart moves. Actual duration depends on approvals, weather, supply and payments.'); out.push(pg);
    return xlsx(out);
  }

  // ----- drawings -----
  const drawingPages = () => sheets().map(q => sheetPage(ctx, q.D, q.code, q.name));
  const drawingsPdf = async () => { await ready(); return pdfFile(drawingPages()); };
  const dxfAll = () => toDXF(sheets().map(q => q.D));

  async function portfolio(onStep) {
    await ready();
    const sheetsOfBoards = await boardPages(onStep), V = await renders(onStep), pages = [];
    // cover
    onStep?.('Portfolio');
    const cover = new PdfPage(), hero = V[0].jpeg; cover.rect(0, 0, cover.w, cover.h, { stroke: null, fill: '#0b0b0c' });
    const hw = 790, hh = hw * hero.h / hero.w; cover.image(hero, cover.w - hw - 36, (cover.h - hh) / 2, hw, hh);
    let y = 120; const line = (t, size, color, bold) => { let row = ''; const out = []; for (const w of String(t).split(/\s+/)) { const q = row ? row + ' ' + w : w; if (row && textWidth(q, size, bold) > 290) { out.push(row); row = w; } else row = q; } out.push(row); for (const l of out) { cover.text(40, y, l, { size, color, bold }); y += size * 1.25; } };
    if (ctx.logoImage) { const l = ctx.logoImage, k = Math.min(170 / l.w, 52 / l.h); cover.rect(40, 36, l.w * k + 14, l.h * k + 14, { stroke: null, fill: '#ffffff' }); cover.image(l, 47, 43, l.w * k, l.h * k); y = 150; } line('PROJECT PORTFOLIO', 10, '#d71921', true); y += 20; line(s.project, 28, '#ffffff', true); y += 12; if (s.client) line('Prepared for ' + s.client, 12, '#cfcfcf'); if (s.place) line(s.place, 12, '#cfcfcf'); line(`${M.main ? floorsText(s) : 'Separate blocks'}, ${F.area(A.total)}`, 12, '#cfcfcf');
    y = cover.h - 128 - Math.max(0, (ctx.contact || '').split('\n').filter(Boolean).length - 1) * 11; line(ctx.brand || 'Studio', 13, '#ffffff', true); for (const c of (ctx.contact || '').split('\n').filter(Boolean)) line(c, 9, '#9a9a9a'); line(`${docRef(ctx, 'PF')}  ·  Revision A  ·  ${today()}`, 9, '#9a9a9a');
    let ny = cover.h - 44; for (const l of Report.prototype.wrap(NOTE, 330, 7, false)) { cover.text(40, ny, l, { size: 7, color: '#8a8a8a' }); ny += 10; }
    pages.push(cover);
    // contents
    const parts = [];
    parts.push(['Presentation boards', sheetsOfBoards]);
    const views = []; for (let i = 0; i < V.length; i += 4) { const p = new PdfPage(); p.text(36, 40, '3D views', { size: 18, bold: true }); V.slice(i, i + 4).forEach((v, j) => { const x = 36 + (j % 2) * 566, t = 56 + Math.floor(j / 2) * 386, w = 552, h = w * v.jpeg.h / v.jpeg.w; p.image(v.jpeg, x, t, w, h); p.text(x, t + h + 16, v.name.replace(/_/g, ' '), { size: 10, bold: true }); }); views.push(p); }
    parts.push(['3D views', views]);
    parts.push(['Design brief', brief()], ['Drawings', drawingPages()], ['Specification', specification()], ['Schedules', schedulesReport()], ['Bill of quantities', boqReport()], ['Bill of materials', bomReport()], ['Construction programme', programmeReport()], ['Design review and Vastu', checksReport()], ['Services', servicesReport()]);
    parts.unshift(['Executive summary', summary(V[0].jpeg)]);
    const contents = first => { const r = new Report(ctx, 'Contents', 'CT'); let at = first; r.table(['Section', 'Page'], parts.map(([name, p]) => { const row = [name, at]; at += p.length; return row; }), [.82, .18], { right: [1], size: 9.5 }); r.h2('Drawing register'); r.table(['Sheet', 'Drawing', 'Discipline'], sheets().map(q => [q.code, q.name, q.group]), [.15, .6, .25], { size: 7.4 }); return r.pages; };
    // the contents may run to a second page, which moves every page number after it
    let toc = contents(3); if (toc.length > 1) toc = contents(2 + toc.length); pages.push(...toc);
    for (const [, p] of parts) pages.push(...p);
    return pdfFile(numberPages(pages));
  }

  const readme = (files) => `${s.project}\n${ctx.brand || 'Studio'}\nDocument reference ${docRef(ctx, 'PK')}  ·  Revision A  ·  ${today()}\nStatus: Preliminary, for review\n\nCONTENTS OF THIS PACK\n01_Portfolio   Complete project portfolio (single PDF)\n02_Boards      Presentation boards (sharp PDF, one by one and together, plus JPEG)\n03_Drawings    Individual drawing sheets and a combined set (PDF)\n04_CAD         Drawing files in DXF format, units in metres\n05_3D          Three-dimensional model (OBJ, metres) and rendered views\n06_Excel       Bill of quantities, bill of materials and schedules, with formulas\n07_Reports     Executive summary, design brief, specification, BOQ, BOM, schedules, programme, design review and services\n${files.some(f => f.path.startsWith('08_')) ? '08_Video       Construction sequence animation\n' : ''}project.json    Project data, for reopening in the studio application\n\nDXF files open in AutoCAD, BricsCAD, LibreCAD and compatible software. Excel files open in Microsoft Excel, WPS Office or Google Sheets.\n\n${NOTE}\n${RATE_NOTE}\n`;

  // The full compressed pack. onStep(text, fraction)
  async function everything(onStep = () => {}, extra = {}) {
    const files = [], add = (path, data) => files.push({ path, data }), name = safe(s.project);
    let step = 0; const total = 70; const tick = t => onStep(t, Math.min(.95, ++step / total));
    const B = await boards(tick), V = await renders(tick);
    for (const b of B) add(`02_Boards/${safe(b.name)}.jpg`, b.jpeg.data);
    for (const kind of Object.keys(BOARDS)) add(`02_Boards/${safe(BOARDS[kind][0])}.pdf`, await boardsPdf(kind, tick));
    add('02_Boards/All_boards.pdf', await boardsPdf(null, tick));
    for (const v of V) add(`05_3D/Pictures/${v.name}.jpg`, v.jpeg.data);
    tick('Drawings'); await ready();
    for (const q of sheets()) { const file = `${q.code}_${safe(q.name)}`; add(`03_Drawings/${file}.pdf`, pdfFile([sheetPage(ctx, q.D, q.code, q.name)])); add(`04_CAD/${file}.dxf`, toDXF(q.D)); await new Promise(r => setTimeout(r)); }
    add('03_Drawings/All_drawings.pdf', await drawingsPdf()); add('04_CAD/All_sheets.dxf', dxfAll()); add(`04_CAD/${name}.ifc`, toIFC(s, M, e.g));
    tick('3D model'); viewer.build(s); add(`05_3D/${name}.obj`, viewer.obj());
    tick('Excel files'); add('06_Excel/BOQ.xlsx', await boqXlsx()); add('06_Excel/BOM.xlsx', await bomXlsx()); add('06_Excel/Schedules.xlsx', await schedulesXlsx());
    tick('Reports'); for (const [file, make] of REPORTS) add(`07_Reports/${file}.pdf`, await reportPdf(make));
    const book = await portfolio(tick); add(`01_Portfolio/${name}_Portfolio.pdf`, book);
    if (extra.video) add(`08_Video/Building_sequence.${extra.video.type.includes('mp4') ? 'mp4' : 'webm'}`, extra.video);
    add('project.json', JSON.stringify({ app: 'Royo Steel Studio', version: 4, brand: ctx.brand, contact: ctx.contact, rates: R, project: s }, null, 1));
    files.unshift({ path: 'README.txt', data: readme(files) });
    onStep('Compressing', .97);
    return { name: `${name}_project_pack.zip`, zip: await zipFiles(files), files: files.map(f => f.path) };
  }

  return { name: safe(s.project), sheets, boards, boardsPdf, renders, portfolio, everything, drawingsPdf, dxfAll, boqXlsx, bomXlsx, schedulesXlsx, reports: REPORTS.map(([file, make]) => ({ file, title: file.slice(3).replace(/_/g, ' '), pdf: () => reportPdf(make) })),
    sheetsPdf: async list => { await ready(); const q = sheets(); return pdfFile(list.map(i => sheetPage(ctx, q[i].D, q[i].code, q[i].name))); },
    sheetPdf: async i => { await ready(); const q = sheets()[i]; return pdfFile([sheetPage(ctx, q.D, q.code, q.name)]); }, sheetDxf: i => toDXF(sheets()[i].D) };
}
