// A drawing surface that answers the same calls as a 2D canvas but writes a vector PDF page,
// so presentation boards stay sharp at any zoom. Photographs and 3D views go in as pictures.
// Only the calls the boards use are provided: anything new there must be added here too.
import { PdfPage, winBytes } from './cad.js';
import { FONTS } from './pdffonts.js';

const f2 = v => (Math.abs(v) < 5e-4 ? 0 : +v.toFixed(3));
export function parseColor(c) {
  if (typeof c !== 'string') return [0, 0, 0, 1];
  let m = c.trim().match(/^#([0-9a-f]{3,8})$/i);
  if (m) { let h = m[1]; if (h.length < 5) h = [...h].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).concat(h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1); }
  m = c.match(/rgba?\(([^)]+)\)/i);
  if (m) { const v = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [v[0] / 255, v[1] / 255, v[2] / 255, v.length > 3 ? v[3] : 1]; }
  return c === 'white' ? [1, 1, 1, 1] : [0, 0, 0, 1];
}
// canvas font text, e.g. "italic 700 24px Georgia, serif", to one of the PDF fonts
export function pickFont(css) {
  const size = parseFloat((css.match(/([\d.]+)px/) || [0, 10])[1]), head = css.slice(0, css.indexOf('px') + 2), family = css.slice(css.indexOf('px') + 2);
  const bold = /\b(bold|[6-9]00)\b/.test(head), italic = /italic/.test(head), first = family.split(',')[0];
  const key = /mono|courier/i.test(first) ? (bold ? 'SMB' : 'SM') : /grotesk|helvetica|arial|sans-serif/i.test(first) ? (bold ? 'SGB' : 'SG') : bold ? (italic ? 'TBI' : 'TB') : italic ? 'TI' : 'TR';
  return { key, size, font: FONTS[key] };
}
const widthOf = (t, f, size, spacing) => { const b = winBytes(t); return b.reduce((a, c) => a + (f.w[c - 32] || 500), 0) / 1000 * size + spacing * b.length; };
const hex = bytes => bytes.map(c => c.toString(16).padStart(2, '0')).join('');
async function deflate(bytes) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer()); }
function jpeg(canvas, q = .93) { const bin = atob(canvas.toDataURL('image/jpeg', q).split(',')[1]), data = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i); return { data, w: canvas.width, h: canvas.height }; }

export class PdfCanvas {
  // w, h in board units; the longer side of the page is `long` points (1684 pt = A2)
  constructor(w, h, bg, long = 1684) {
    const k = long / Math.max(w, h);
    this.isPdf = true; this.width = w; this.height = h; this.page = new PdfPage(w * k, h * k); this.jobs = []; this.stack = []; this.path = []; this.at = null;
    this.s = { fillStyle: '#000000', strokeStyle: '#000000', lineWidth: 1, globalAlpha: 1, font: '10px sans-serif', textAlign: 'start', letterSpacing: '0px', lineCap: 'butt', lineJoin: 'miter', dash: [] };
    this.op(`q ${k.toFixed(6)} 0 0 ${(-k).toFixed(6)} 0 ${(h * k).toFixed(3)} cm`);
    if (bg) { this.fillStyle = bg; this.fillRect(0, 0, w, h); }
  }
  op(s) { this.page.ops.push(s); }
  save() { this.stack.push({ ...this.s, dash: [...this.s.dash] }); this.op('q'); }
  restore() { if (!this.stack.length) return; this.s = this.stack.pop(); this.op('Q'); }
  cm(a, b, c, d, e, f) { this.op(`${[a, b, c, d].map(v => v.toFixed(6)).join(' ')} ${f2(e)} ${f2(f)} cm`); }
  translate(x, y) { this.cm(1, 0, 0, 1, x, y); }
  scale(x, y) { this.cm(x, 0, 0, y, 0, 0); }
  rotate(a) { this.cm(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0); }
  setLineDash(d) { this.s.dash = [...d]; }
  // paths
  beginPath() { this.path = []; this.at = null; }
  moveTo(x, y) { this.path.push(`${f2(x)} ${f2(y)} m`); this.at = this.start = [x, y]; }
  lineTo(x, y) { if (!this.at) return this.moveTo(x, y); this.path.push(`${f2(x)} ${f2(y)} l`); this.at = [x, y]; }
  bezierCurveTo(a, b, c, d, x, y) { if (!this.at) this.moveTo(a, b); this.path.push(`${[a, b, c, d, x, y].map(f2).join(' ')} c`); this.at = [x, y]; }
  quadraticCurveTo(a, b, x, y) { if (!this.at) this.moveTo(a, b); const [px, py] = this.at; this.bezierCurveTo(px + (a - px) * 2 / 3, py + (b - py) * 2 / 3, x + (a - x) * 2 / 3, y + (b - y) * 2 / 3, x, y); }
  closePath() { if (this.at) { this.path.push('h'); this.at = this.start; } }
  rect(x, y, w, h) { this.path.push(`${f2(x)} ${f2(y)} ${f2(w)} ${f2(h)} re`); this.at = this.start = [x, y]; }
  arc(x, y, r, a0, a1, ccw = false) {
    let d = a1 - a0; const full = Math.PI * 2;
    if (!ccw) d = d >= full ? full : ((d % full) + full) % full; else d = -d >= full ? -full : -(((-d % full) + full) % full);
    const n = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 2))), step = d / n, t = 4 / 3 * Math.tan(step / 4);
    let a = a0; const p = q => [x + r * Math.cos(q), y + r * Math.sin(q)], first = p(a);
    this.at ? this.lineTo(...first) : this.moveTo(...first);
    for (let i = 0; i < n; i++, a += step) { const [px, py] = p(a), [qx, qy] = p(a + step); this.bezierCurveTo(px - t * r * Math.sin(a), py + t * r * Math.cos(a), qx + t * r * Math.sin(a + step), qy - t * r * Math.cos(a + step), qx, qy); }
  }
  // colour and see-through for one operation
  ink(style, stroke) {
    const [r, g, b, a] = parseColor(style), alpha = +(a * this.s.globalAlpha).toFixed(3); let out = '';
    if (alpha < 1) { const name = 'G' + Math.round(alpha * 1000); this.page.gstates.set(name, alpha); out += `/${name} gs `; }
    return out + `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} ${stroke ? 'RG' : 'rg'}`;
  }
  pen() { const s = this.s; return `${f2(s.lineWidth)} w ${{ butt: 0, round: 1, square: 2 }[s.lineCap] || 0} J ${{ miter: 0, round: 1, bevel: 2 }[s.lineJoin] || 0} j [${s.dash.map(f2).join(' ')}] 0 d`; }
  fill() { if (this.path.length) this.op(`q ${this.ink(this.s.fillStyle)} ${this.path.join(' ')} f Q`); }
  stroke() { if (this.path.length) this.op(`q ${this.ink(this.s.strokeStyle, true)} ${this.pen()} ${this.path.join(' ')} S Q`); }
  clip() { if (this.path.length) this.op(`${this.path.join(' ')} W n`); }
  fillRect(x, y, w, h) { this.op(`q ${this.ink(this.s.fillStyle)} ${f2(x)} ${f2(y)} ${f2(w)} ${f2(h)} re f Q`); }
  strokeRect(x, y, w, h) { this.op(`q ${this.ink(this.s.strokeStyle, true)} ${this.pen()} ${f2(x)} ${f2(y)} ${f2(w)} ${f2(h)} re S Q`); }
  // text
  measureText(t) { const f = pickFont(this.s.font); return { width: widthOf(t, f.font, f.size, parseFloat(this.s.letterSpacing) || 0) }; }
  glyphs(t, x, y, style, stroke) {
    const f = pickFont(this.s.font), sp = parseFloat(this.s.letterSpacing) || 0, w = widthOf(t, f.font, f.size, sp), al = this.s.textAlign;
    const left = al === 'center' ? x - w / 2 : al === 'right' || al === 'end' ? x - w : x;
    this.page.fonts.set(f.key, f.font);
    this.op(`q ${this.ink(style, stroke)}${stroke ? ` ${f2(this.s.lineWidth)} w 1 j` : ''} BT /${f.key} ${f2(f.size)} Tf ${f2(sp)} Tc ${stroke ? 1 : 0} Tr 1 0 0 -1 ${f2(left)} ${f2(y)} Tm <${hex(winBytes(t))}> Tj ET Q`);
  }
  fillText(t, x, y) { this.glyphs(t, x, y, this.s.fillStyle, false); }
  strokeText(t, x, y) { this.glyphs(t, x, y, this.s.strokeStyle, true); }
  // pictures
  drawImage(img, ...a) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    const [sx, sy, sw, sh, dx, dy, dw, dh] = a.length === 8 ? a : [0, 0, iw, ih, a[0], a[1], a[2] ?? iw, a[3] ?? ih];
    if (!(sw > 0 && sh > 0 && dw > 0 && dh > 0)) return;
    const k = Math.min(1, dw * 1.5 / sw, dh * 1.5 / sh), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(sw * k)); c.height = Math.max(1, Math.round(sh * k));
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
    const px = g.getImageData(0, 0, c.width, c.height).data; let clear = false; for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { clear = true; break; }
    const name = 'I' + this.page.images.length, im = { name }; this.page.images.push(im);
    const white = () => { const q = document.createElement('canvas'); q.width = c.width; q.height = c.height; const h = q.getContext('2d'); h.fillStyle = '#fff'; h.fillRect(0, 0, q.width, q.height); h.drawImage(c, 0, 0); return jpeg(q); };
    if (!clear) Object.assign(im, jpeg(c));
    else if (typeof CompressionStream === 'undefined') Object.assign(im, white());
    else { const n = c.width * c.height, rgb = new Uint8Array(n * 3), al = new Uint8Array(n); for (let i = 0; i < n; i++) { rgb[i * 3] = px[i * 4]; rgb[i * 3 + 1] = px[i * 4 + 1]; rgb[i * 3 + 2] = px[i * 4 + 2]; al[i] = px[i * 4 + 3]; }
      this.jobs.push(Promise.all([deflate(rgb), deflate(al)]).then(([d, m]) => Object.assign(im, { data: d, w: c.width, h: c.height, filter: 'FlateDecode', smask: { data: m, w: c.width, h: c.height, filter: 'FlateDecode' } }))); }
    const alpha = this.s.globalAlpha < 1 ? this.ink('#000000').split(' gs ')[0] + ' gs ' : '';
    this.op(`q ${alpha}${f2(dw)} 0 0 ${f2(-dh)} ${f2(dx)} ${f2(dy + dh)} cm /${name} Do Q`);
  }
  async finish() { await Promise.all(this.jobs); while (this.stack.length) this.restore(); this.op('Q'); return this.page; }
}
for (const key of ['fillStyle', 'strokeStyle', 'lineWidth', 'globalAlpha', 'font', 'textAlign', 'letterSpacing', 'lineCap', 'lineJoin'])
  Object.defineProperty(PdfCanvas.prototype, key, { get() { return this.s[key]; }, set(v) { this.s[key] = v; } });
