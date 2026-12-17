import { USES } from './catalog.js';
export function parseList(text) { return String(text || '').split('\n').map(l => l.split(',').map(x => x.trim())).filter(p => p[0]); }
export function zoneRects(s) {
  let z = parseList(s.zones).map(p => ({ name: p.slice(0, -1).join(', ') || p[0], pct: Math.max(0, parseFloat(p[p.length - 1]) || 0) })).filter(z => z.pct > 0);
  if (!z.length) z = [{ name: 'Open floor', pct: 100 }];
  const sum = z.reduce((a, b) => a + b.pct, 0);
  // front-to-back bands; two small neighbours, or a very shallow room, share a band
  const bands = [];
  for (const q of z) { const item = { ...q, p: q.pct / sum }, last = bands[bands.length - 1];
    if (last && ((item.p < 0.12 && last.every(a => a.p < 0.12)) || item.p * s.L < 1.8)) last.push(item); else bands.push([item]); }
  const out = []; let d = 0;
  for (const b of bands) { const bp = b.reduce((a, q) => a + q.p, 0), depth = bp * s.L; let x = 0;
    for (const q of b) { const w = q.p / bp * s.W; out.push({ name: q.name, x, d, w, depth, area: w * depth }); x += w; }
    d += depth; }
  return out; // x from left edge, d from front
}
export function capacity(s) {
  const p = USES[s.use].person; if (!p) return null;
  const re = { dining: /dining|seating/i, hall: /seating|hall/i, meditation: /meditation|hall|floor/i, showroom: /display/i, office: /office|work/i }[p[0]];
  const a = zoneRects(s).filter(z => re.test(z.name)).reduce((x, z) => x + z.area, 0);
  return a ? { people: Math.floor(a / p[1]), area: a, per: p[1] } : null;
}
