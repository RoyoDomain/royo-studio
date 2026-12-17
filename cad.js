// One drawing description, written out as SVG, canvas, vector PDF or DXF.
// Coordinates are metres, x to the right, y down the page. Sizes of lines and text are in "u" (about 1/900 of the drawing).
export const INK = {
  ink: '#141414', soft: '#555a5e', faint: '#a9aeb2', paper: '#ffffff', wall: '#202020', fill: '#f1f0ec', accent: '#d71921', glass: '#cfe6ee', water: '#bcdcef', green: '#cfe0bd', greenline: '#6f8f5c',
  ground: '#e9e4d8', plot: '#d71921', steel: '#37424a', road: '#d8d8d8', paving: '#e6ddd0', wood: '#dcc4a4', brick: '#e7cdbd', stone: '#d9d2c4', sheet: '#e7e4da', board: '#eceae4', timber: '#d2b08a', acp: '#dde6ea', elec: '#b06a00', plumb: '#1263a8', hvac: '#00857a',
};
// CAD layer → colour number used in DXF
export const LAYERS = { WALL: 7, WALLFILL: 8, DOOR: 1, WINDOW: 5, STAIR: 3, FURN: 8, ROOM: 7, DIM: 1, TEXT: 7, GRID: 9, COLUMN: 2, SITE: 8, PLOT: 1, SETBACK: 6, LANDSCAPE: 3, ROOF: 4, GROUND: 8, STEEL: 4, SECTION: 7, HATCH: 9, ELEC: 30, PLUMB: 5, HVAC: 4, TITLE: 7 };

const W_AVG = 0.55;
export class Drawing {
  constructor(title, extent, opts = {}) { this.title = title; this.u = Math.max(extent, 6) / 900; this.prims = []; this.box = [Infinity, Infinity, -Infinity, -Infinity]; Object.assign(this, opts); }
  _grow(x, y) { const b = this.box; if (!Number.isFinite(x) || !Number.isFinite(y)) return; if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
  poly(layer, pts, o = {}) { if (!pts || pts.length < 2) return this; for (const [x, y] of pts) this._grow(x, y); this.prims.push({ k: 'poly', layer, pts, closed: o.closed !== false, stroke: o.stroke === undefined ? 'ink' : o.stroke, fill: o.fill || null, w: o.w ?? 1, dash: o.dash || null, alpha: o.alpha, nodxf: o.nodxf }); return this; }
  line(layer, x1, y1, x2, y2, o = {}) { return this.poly(layer, [[x1, y1], [x2, y2]], { ...o, closed: false }); }
  rect(layer, x, y, w, h, o = {}) { return this.poly(layer, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], o); }
  circle(layer, x, y, r, o = {}) { this._grow(x - r, y - r); this._grow(x + r, y + r); this.prims.push({ k: 'circle', layer, x, y, r, stroke: o.stroke === undefined ? 'ink' : o.stroke, fill: o.fill || null, w: o.w ?? 1, dash: o.dash || null, alpha: o.alpha }); return this; }
  // angles in radians, measured clockwise on the page from the positive x direction
  arc(layer, x, y, r, a0, a1, o = {}) { for (let i = 0; i <= 8; i++) { const a = a0 + (a1 - a0) * i / 8; this._grow(x + r * Math.cos(a), y + r * Math.sin(a)); } this.prims.push({ k: 'arc', layer, x, y, r, a0, a1, stroke: o.stroke || 'ink', w: o.w ?? 1, dash: o.dash || null }); return this; }
  text(layer, x, y, t, o = {}) {
    const size = (o.size ?? 11) * this.u, str = String(t ?? ''); if (!str) return this;
    const wid = str.length * size * W_AVG, dx = o.anchor === 'start' ? 0 : o.anchor === 'end' ? -wid : -wid / 2, a = (o.rot || 0) * Math.PI / 180, c = Math.cos(a), n = Math.sin(a);
    for (const [px, py] of [[dx, -size], [dx + wid, -size], [dx, size * .3], [dx + wid, size * .3]]) this._grow(x + px * c - py * n, y + px * n + py * c);
    this.prims.push({ k: 'text', layer, x, y, t: str, size, anchor: o.anchor || 'middle', rot: o.rot || 0, bold: !!o.bold, fill: o.fill || 'ink', halo: !!o.halo }); return this;
  }
  // dimension line between two points, offset sideways by `off` metres
  dim(x1, y1, x2, y2, off, label) {
    const len = Math.hypot(x2 - x1, y2 - y1); if (len < 1e-3) return this;
    const nx = -(y2 - y1) / len, ny = (x2 - x1) / len, a = [x1 + nx * off, y1 + ny * off], b = [x2 + nx * off, y2 + ny * off], u = this.u, s = { stroke: 'soft', w: .7 };
    this.line('DIM', x1 + nx * 4 * u * Math.sign(off), y1 + ny * 4 * u * Math.sign(off), a[0] + nx * 4 * u * Math.sign(off), a[1] + ny * 4 * u * Math.sign(off), s).line('DIM', x2 + nx * 4 * u * Math.sign(off), y2 + ny * 4 * u * Math.sign(off), b[0] + nx * 4 * u * Math.sign(off), b[1] + ny * 4 * u * Math.sign(off), s).line('DIM', a[0], a[1], b[0], b[1], s);
    const tx = (x2 - x1) / len, ty = (y2 - y1) / len;
    for (const p of [a, b]) this.line('DIM', p[0] - (tx - ty) * 3.5 * u, p[1] - (ty + tx) * 3.5 * u, p[0] + (tx - ty) * 3.5 * u, p[1] + (ty + tx) * 3.5 * u, { stroke: 'ink', w: 1.3 });
    let ang = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI; if (ang > 90.01) ang -= 180; if (ang < -90.01) ang += 180;
    const r = ang * Math.PI / 180, ux = Math.sin(r), uy = -Math.cos(r);
    return this.text('DIM', (a[0] + b[0]) / 2 + ux * 3 * u, (a[1] + b[1]) / 2 + uy * 3 * u, label, { size: 10, rot: ang, fill: 'ink' });
  }
  bounds(pad = 14) { const [a, b, c, d] = this.box, p = pad * this.u; return Number.isFinite(a) ? { x: a - p, y: b - p, w: c - a + 2 * p, h: d - b + 2 * p } : { x: 0, y: 0, w: 1, h: 1 }; }
}

const col = c => !c ? 'none' : INK[c] || c;
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n = v => +v.toFixed(3);
export function toSVG(D, { width = 0, background = 'paper', cls = 'drawing' } = {}) {
  const b = D.bounds(), u = D.u;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(b.x)} ${n(b.y)} ${n(b.w)} ${n(b.h)}"${width ? ` width="${Math.round(width)}" height="${Math.round(width * b.h / b.w)}"` : ''} class="${cls}" role="img" aria-label="${esc(D.title)}" font-family="'Space Grotesk',Helvetica,Arial,sans-serif">`;
  if (background) out += `<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.w)}" height="${n(b.h)}" fill="${col(background)}"/>`;
  const sty = p => `stroke="${col(p.stroke)}" stroke-width="${n(p.w * u)}" fill="${col(p.fill)}"${p.dash ? ` stroke-dasharray="${p.dash.map(v => n(v * u)).join(' ')}"` : ''}${p.alpha != null ? ` opacity="${p.alpha}"` : ''}`;
  for (const p of D.prims) {
    if (p.k === 'poly') out += `<path d="M${p.pts.map(q => n(q[0]) + ' ' + n(q[1])).join('L')}${p.closed ? 'Z' : ''}" ${sty(p)} stroke-linejoin="round"/>`;
    else if (p.k === 'circle') out += `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="${n(p.r)}" ${sty(p)}/>`;
    else if (p.k === 'arc') { const a = [p.x + p.r * Math.cos(p.a0), p.y + p.r * Math.sin(p.a0)], z = [p.x + p.r * Math.cos(p.a1), p.y + p.r * Math.sin(p.a1)]; out += `<path d="M${n(a[0])} ${n(a[1])}A${n(p.r)} ${n(p.r)} 0 ${Math.abs(p.a1 - p.a0) > Math.PI ? 1 : 0} ${p.a1 > p.a0 ? 1 : 0} ${n(z[0])} ${n(z[1])}" ${sty({ ...p, fill: null })}/>`; }
    else out += `<text x="${n(p.x)}" y="${n(p.y)}" font-size="${n(p.size)}" text-anchor="${p.anchor}"${p.bold ? ' font-weight="700"' : ''} fill="${col(p.fill)}"${p.rot ? ` transform="rotate(${n(p.rot)} ${n(p.x)} ${n(p.y)})"` : ''}${p.halo ? ` stroke="#fff" stroke-width="${n(3 * u)}" paint-order="stroke"` : ''}>${esc(p.t)}</text>`;
  }
  return out + '</svg>';
}

// Draw into a canvas box, keeping proportions. Returns the transform used.
export function toCanvas(g, D, x, y, w, h, { background = null, font = "'Space Grotesk', Helvetica, Arial, sans-serif", mono = false, weight = 1 } = {}) {
  const b = D.bounds(), k = Math.min(w / b.w, h / b.h), ox = x + (w - b.w * k) / 2 - b.x * k, oy = y + (h - b.h * k) / 2 - b.y * k, u = D.u;
  const ink = c => { if (!c) return null; const v = col(c); if (!mono) return v; if (v === '#ffffff') return v; const m = parseInt(v.slice(1), 16), l = Math.round(((m >> 16) * .3 + ((m >> 8) & 255) * .59 + (m & 255) * .11)); return c === 'accent' || c === 'plot' ? v : `rgb(${l},${l},${l})`; };
  g.save(); if (background) { g.fillStyle = background; g.fillRect(x, y, w, h); }
  g.translate(ox, oy); g.scale(k, k); g.lineJoin = 'round';
  const paint = p => { if (p.alpha != null) g.globalAlpha = p.alpha; if (p.fill) { g.fillStyle = ink(p.fill); g.fill(); } if (p.stroke) { g.strokeStyle = ink(p.stroke); g.lineWidth = Math.max(p.w * u * weight, .45 / k); g.setLineDash(p.dash ? p.dash.map(v => v * u) : []); g.stroke(); } g.globalAlpha = 1; };
  for (const p of D.prims) {
    if (p.k === 'poly') { g.beginPath(); p.pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); if (p.closed) g.closePath(); paint(p); }
    else if (p.k === 'circle') { g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); paint(p); }
    else if (p.k === 'arc') { g.beginPath(); g.arc(p.x, p.y, p.r, p.a0, p.a1, p.a1 < p.a0); paint({ ...p, fill: null }); }
    else { if (p.size * k < 2.2 && !g.isPdf) continue; g.save(); g.translate(p.x, p.y); g.rotate(p.rot * Math.PI / 180); g.scale(1 / k, 1 / k); g.font = `${p.bold ? 700 : 400} ${p.size * k}px ${font}`; g.textAlign = p.anchor === 'middle' ? 'center' : p.anchor; g.textBaseline = 'alphabetic';
      if (p.halo) { g.strokeStyle = '#fff'; g.lineWidth = 3 * u * k; g.strokeText(p.t, 0, 0); } g.fillStyle = ink(p.fill); g.fillText(p.t, 0, 0); g.restore(); }
  }
  g.restore(); return { k, ox, oy };
}

// ---------- DXF (R12, metres) ----------
const ascii = t => String(t).replace(/₹/g, 'Rs ').replace(/[×✕]/g, 'x').replace(/[–—]/g, '-').replace(/·/g, '|').replace(/²/g, '2').replace(/[^\x20-\x7e]/g, ch => '\\U+' + ch.charCodeAt(0).toString(16).padStart(4, '0').toUpperCase());
export function toDXF(drawings) {
  const list = Array.isArray(drawings) ? drawings : [drawings];
  const out = [], put = (...p) => { for (let i = 0; i < p.length; i += 2) out.push(p[i], p[i + 1]); };
  put(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC');
  put(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LTYPE', 70, 2, 0, 'LTYPE', 2, 'CONTINUOUS', 70, 0, 3, 'Solid', 72, 65, 73, 0, 40, 0, 0, 'LTYPE', 2, 'DASHED', 70, 0, 3, 'Dashed', 72, 65, 73, 2, 40, '0.3', 49, '0.2', 49, '-0.1', 0, 'ENDTAB');
  put(0, 'TABLE', 2, 'LAYER', 70, Object.keys(LAYERS).length);
  for (const [name, c] of Object.entries(LAYERS)) put(0, 'LAYER', 2, name, 70, 0, 62, c, 6, 'CONTINUOUS');
  put(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  const v = x => (Math.abs(x) < 5e-5 ? 0 : +x.toFixed(4));
  let shift = 0;
  for (const D of list) {
    const b = D.bounds(), dx = shift - (list.length > 1 ? b.x : 0), dy = list.length > 1 ? -b.y : 0;
    const X = x => v(x + dx), Y = y => v(-(y + dy));
    for (const p of D.prims) {
      if (p.nodxf) continue;
      const layer = LAYERS[p.layer] !== undefined ? p.layer : '0', lt = p.dash ? [6, 'DASHED'] : [];
      if (p.k === 'poly') { if (!p.stroke) continue; const m = p.pts.length; for (let i = 0; i < (p.closed ? m : m - 1); i++) { const a = p.pts[i], c = p.pts[(i + 1) % m]; if (Math.hypot(c[0] - a[0], c[1] - a[1]) < 1e-4) continue; put(0, 'LINE', 8, layer, ...lt, 10, X(a[0]), 20, Y(a[1]), 30, 0, 11, X(c[0]), 21, Y(c[1]), 31, 0); } }
      else if (p.k === 'circle') put(0, 'CIRCLE', 8, layer, ...lt, 10, X(p.x), 20, Y(p.y), 30, 0, 40, v(p.r));
      else if (p.k === 'arc') { const deg = a => ((-a * 180 / Math.PI) % 360 + 360) % 360; put(0, 'ARC', 8, layer, 10, X(p.x), 20, Y(p.y), 30, 0, 40, v(p.r), 50, v(deg(Math.max(p.a0, p.a1))), 51, v(deg(Math.min(p.a0, p.a1)))); }
      else { const h = v(p.size * .78), j = p.anchor === 'middle' ? 1 : p.anchor === 'end' ? 2 : 0; put(0, 'TEXT', 8, layer, 10, X(p.x), 20, Y(p.y), 30, 0, 40, h, 1, ascii(p.t), 50, v(-p.rot)); if (j) put(72, j, 11, X(p.x), 21, Y(p.y), 31, 0); }
    }
    shift += b.w + 10;
  }
  put(0, 'ENDSEC', 0, 'EOF');
  return out.join('\n') + '\n';
}

// ---------- vector PDF ----------
const HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const WIN = { '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '…': 0x85, '€': 0x80 };
export const pdfText = t => String(t).replace(/₹\s?/g, 'Rs ').replace(/✓/g, 'OK').replace(/[⚠✗]/g, '!').replace(/→/g, '->');
export const winBytes = t => [...pdfText(t)].map(ch => { const c = ch.charCodeAt(0); return WIN[ch] ?? ((c >= 32 && c < 127) || (c >= 160 && c < 256) ? c : 63); });
export const textWidth = (t, size, bold) => winBytes(t).reduce((a, c) => a + (HW[c - 32] ?? 556), 0) / 1000 * size * (bold ? 1.06 : 1);
const pstr = t => '(' + winBytes(t).map(c => c === 40 || c === 41 || c === 92 ? '\\' + String.fromCharCode(c) : c < 127 ? String.fromCharCode(c) : '\\' + c.toString(8).padStart(3, '0')).join('') + ')';
const rgb = c => { const m = parseInt(col(c).slice(1), 16); return `${((m >> 16) / 255).toFixed(3)} ${(((m >> 8) & 255) / 255).toFixed(3)} ${((m & 255) / 255).toFixed(3)}`; };
// A page canvas in points, origin at the top left.
export class PdfPage {
  constructor(w = 1190.55, h = 841.89) { this.w = w; this.h = h; this.ops = []; this.images = []; this.fonts = new Map(); this.gstates = new Map(); }
  Y(y) { return this.h - y; }
  path(pts, closed, { stroke = 'ink', fill = null, w = .5, dash = null } = {}) { if (!stroke && !fill) return; let s = 'q '; if (stroke) s += `${rgb(stroke)} RG ${w.toFixed(3)} w ${dash ? `[${dash.map(v => v.toFixed(2)).join(' ')}] 0 d ` : ''}`; if (fill) s += `${rgb(fill)} rg `; s += pts.map((p, i) => `${p[0].toFixed(2)} ${this.Y(p[1]).toFixed(2)} ${i ? 'l' : 'm'}`).join(' ') + (closed ? ' h' : '') + (stroke && fill ? ' B' : fill ? ' f' : ' S') + ' Q'; this.ops.push(s); }
  rect(x, y, w, h, o) { this.path([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true, o); }
  line(x1, y1, x2, y2, o) { this.path([[x1, y1], [x2, y2]], false, o); }
  text(x, y, t, { size = 10, bold = false, color = 'ink', align = 'left', rot = 0 } = {}) { const wd = textWidth(t, size, bold), dx = align === 'center' || align === 'middle' ? -wd / 2 : align === 'right' || align === 'end' ? -wd : 0, a = -rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); this.ops.push(`BT /${bold ? 'F2' : 'F1'} ${size.toFixed(2)} Tf ${rgb(color)} rg ${c.toFixed(5)} ${s.toFixed(5)} ${(-s).toFixed(5)} ${c.toFixed(5)} ${(x + dx * c).toFixed(2)} ${(this.Y(y) + dx * s).toFixed(2)} Tm ${pstr(t)} Tj ET`); }
  // jpeg: {data: Uint8Array, w, h}
  image(jpeg, x, y, w, h) { const name = 'I' + this.images.length; this.images.push({ name, ...jpeg }); this.ops.push(`q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${(this.Y(y) - h).toFixed(2)} cm /${name} Do Q`); }
  drawing(D, x, y, w, h) {
    const b = D.bounds(), k = Math.min(w / b.w, h / b.h), ox = x + (w - b.w * k) / 2 - b.x * k, oy = y + (h - b.h * k) / 2 - b.y * k, u = D.u * k;
    const T = (px, py) => [ox + px * k, oy + py * k];
    for (const p of D.prims) {
      const o = { stroke: p.stroke, fill: p.fill, w: Math.max(.15, (p.w || 1) * u), dash: p.dash ? p.dash.map(v => v * u) : null };
      if (p.k === 'poly') this.path(p.pts.map(q => T(...q)), p.closed, o);
      else if (p.k === 'circle' || p.k === 'arc') { const a0 = p.k === 'arc' ? p.a0 : 0, a1 = p.k === 'arc' ? p.a1 : Math.PI * 2, steps = Math.max(6, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 12))); this.path(Array.from({ length: steps + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / steps; return T(p.x + p.r * Math.cos(a), p.y + p.r * Math.sin(a)); }), p.k === 'circle', p.k === 'arc' ? { ...o, fill: null } : o); }
      else { const [px, py] = T(p.x, p.y), size = p.size * k; if (p.halo) { const wd = textWidth(p.t, size, p.bold); if (!p.rot) this.rect(px - (p.anchor === 'middle' ? wd / 2 : 0) - 1, py - size * .85, wd + 2, size * 1.1, { stroke: null, fill: 'paper' }); } this.text(px, py, p.t, { size, bold: p.bold, color: p.fill, align: p.anchor, rot: p.rot }); }
    }
    return { k };
  }
}
// Pages may bring extra fonts (page.fonts: name -> font; with `ttf` it travels inside the file),
// see-through settings (page.gstates: name -> alpha) and pictures with a see-through mask (image.smask).
export function pdfFile(pages) {
  const enc = new TextEncoder(), parts = [], at = []; let len = 0, next = 5;
  const add = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (id, dict, stream) => { at[id] = len; add(`${id} 0 obj\n${dict}\n`); if (stream) { add('stream\n'); add(stream); add('\nendstream\n'); } add('endobj\n'); };
  const fonts = new Map();
  for (const p of pages) for (const f of p.fonts.values()) if (!fonts.has(f.name)) fonts.set(f.name, { f, id: next, desc: f.ttf ? next + 1 : 0, file: f.ttf ? next + 2 : 0 }), next += f.ttf ? 3 : 1;
  const ids = pages.map(p => ({ page: next++, content: next++, images: p.images.map(im => ({ id: next++, mask: im.smask ? next++ : 0 })) }));
  add('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${ids.map(i => i.page + ' 0 R').join(' ')}] >>`);
  obj(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  for (const { f, id, desc, file } of fonts.values()) {
    if (!f.ttf) { obj(id, `<< /Type /Font /Subtype /Type1 /BaseFont /${f.name} /Encoding /WinAnsiEncoding >>`); continue; }
    const bytes = Uint8Array.from(atob(f.ttf), c => c.charCodeAt(0));
    obj(id, `<< /Type /Font /Subtype /TrueType /BaseFont /${f.name} /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 255 /Widths [${f.w.join(' ')}] /FontDescriptor ${desc} 0 R >>`);
    obj(desc, `<< /Type /FontDescriptor /FontName /${f.name} /Flags 32 /FontBBox [${f.bbox.join(' ')}] /ItalicAngle 0 /Ascent ${f.asc} /Descent ${f.desc} /CapHeight ${f.cap} /StemV 80 /FontFile2 ${file} 0 R >>`);
    obj(file, `<< /Length ${bytes.length} /Length1 ${bytes.length} >>`, bytes);
  }
  const picture = (id, im, space, extra) => obj(id, `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /${space} /BitsPerComponent 8 /Filter /${im.filter || 'DCTDecode'} ${extra}/Length ${im.data.length} >>`, im.data);
  pages.forEach((p, i) => {
    const q = ids[i], body = enc.encode(p.ops.join('\n'));
    const x = p.images.map((im, j) => `/${im.name} ${q.images[j].id} 0 R`).join(' ');
    const own = [...p.fonts].map(([name, f]) => ` /${name} ${fonts.get(f.name).id} 0 R`).join('');
    const gs = p.gstates.size ? ` /ExtGState << ${[...p.gstates].map(([name, a]) => `/${name} << /ca ${a} /CA ${a} >>`).join(' ')} >>` : '';
    obj(q.page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.w.toFixed(2)} ${p.h.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R${own} >> /XObject << ${x} >>${gs} >> /Contents ${q.content} 0 R >>`);
    obj(q.content, `<< /Length ${body.length} >>`, body);
    p.images.forEach((im, j) => { const n = q.images[j]; picture(n.id, im, 'DeviceRGB', n.mask ? `/SMask ${n.mask} 0 R ` : ''); if (n.mask) picture(n.mask, im.smask, 'DeviceGray', ''); });
  });
  const count = next, xref = len;
  add(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let i = 1; i < count; i++) add(String(at[i]).padStart(10, '0') + ' 00000 n \n');
  add(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const all = new Uint8Array(len); let o = 0; for (const b of parts) { all.set(b, o); o += b.length; }
  return all;
}
