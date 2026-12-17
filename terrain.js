// Ground levels: surface through the entered points, slope, contours and earthwork.
import { bbox, pointIn } from './geo.js';

// Best flat plane through the points, plus a smooth correction that honours each point.
export function surface(levels) {
  const n = levels.length;
  if (!n) return null;
  const mx = levels.reduce((a, p) => a + p.x, 0) / n, my = levels.reduce((a, p) => a + p.y, 0) / n, mz = levels.reduce((a, p) => a + p.z, 0) / n;
  let xx = 0, yy = 0, xy = 0, xz = 0, yz = 0;
  for (const p of levels) { const x = p.x - mx, y = p.y - my, z = p.z - mz; xx += x * x; yy += y * y; xy += x * y; xz += x * z; yz += y * z; }
  const det = xx * yy - xy * xy;
  let gx = 0, gy = 0;
  if (n >= 3 && det > 1e-6 * Math.max(1, xx * yy)) { gx = (xz * yy - yz * xy) / det; gy = (yz * xx - xz * xy) / det; }
  else if (n >= 2 && xx + yy > 1e-6) { gx = xz / (xx + yy); gy = yz / (xx + yy); } // points in a line: slope along that line only
  const plane = (x, y) => mz + gx * (x - mx) + gy * (y - my);
  const res = levels.map(p => ({ x: p.x, y: p.y, r: p.z - plane(p.x, p.y) }));
  const at = (x, y) => {
    let w = 0, s = 0;
    for (const p of res) { const d = (p.x - x) ** 2 + (p.y - y) ** 2; if (d < 1e-6) return plane(x, y) + p.r; const k = 1 / (d * d); w += k; s += k * p.r; }
    return plane(x, y) + s / w;
  };
  const zs = levels.map(p => p.z);
  return { at, gx, gy, slope: Math.hypot(gx, gy) * 100, min: Math.min(...zs), max: Math.max(...zs), mean: mz, enough: n >= 3 };
}
// Contour segments inside the plot.
export function contours(S, P, interval) {
  const q = bbox(P), n = 56, sx = (q.x1 - q.x0) / n || 1, sy = (q.y1 - q.y0) / n || 1, v = [];
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j <= n; j++) { v.push([]); for (let i = 0; i <= n; i++) { const z = S.at(q.x0 + i * sx, q.y0 + j * sy); v[j].push(z); lo = Math.min(lo, z); hi = Math.max(hi, z); } }
  const range = hi - lo, step = interval || [.05, .1, .2, .25, .5, 1, 2, 5, 10, 20, 50].find(k => range / k <= 9) || 100, lines = [];
  if (range < 1e-3) return { step, lines };
  for (let level = Math.ceil(lo / step - 1e-9) * step; level <= hi + 1e-9; level += step) {
    const segs = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], hit = [];
      for (let k = 0; k < 4; k++) { const [ai, aj] = c[k], [bi, bj] = c[(k + 1) % 4], a = v[aj][ai] - level, b = v[bj][bi] - level; if ((a < 0) !== (b < 0)) { const t = a / (a - b); hit.push({ x: q.x0 + (ai + (bi - ai) * t) * sx, y: q.y0 + (aj + (bj - aj) * t) * sy }); } }
      for (let k = 0; k + 1 < hit.length; k += 2) if (pointIn(P, (hit[k].x + hit[k + 1].x) / 2, (hit[k].y + hit[k + 1].y) / 2)) segs.push([hit[k], hit[k + 1]]);
    }
    if (segs.length) lines.push({ z: +level.toFixed(2), segs });
  }
  return { step, lines };
}
// Level pad under a footprint: set at the average ground level, so cutting and filling roughly balance.
export function pad(S, poly) {
  const q = bbox(poly), n = 30, sx = (q.x1 - q.x0) / n, sy = (q.y1 - q.y0) / n, zs = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = q.x0 + (i + .5) * sx, y = q.y0 + (j + .5) * sy; if (pointIn(poly, x, y)) zs.push(S.at(x, y)); }
  if (!zs.length) return { level: 0, cut: 0, fill: 0 };
  const level = zs.reduce((a, z) => a + z, 0) / zs.length, cell = sx * sy;
  let cut = 0, fill = 0; for (const z of zs) z > level ? cut += (z - level) * cell : fill += (level - z) * cell;
  return { level, cut, fill };
}
