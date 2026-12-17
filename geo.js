// Plan geometry. Points are {x, y} in metres. Plot coordinates: x to the right, y "up" (map style).
export const D2R = Math.PI / 180;
export const round2 = v => Math.round(v * 100) / 100;
export const signedArea = P => P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p.x * q.y - q.x * p.y; }, 0) / 2;
export const area = P => Math.abs(signedArea(P));
export const perimeter = P => P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + Math.hypot(q.x - p.x, q.y - p.y); }, 0);
export const bbox = P => { const xs = P.map(p => p.x), ys = P.map(p => p.y); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) }; };
export function centroid(P) {
  const a = signedArea(P);
  if (Math.abs(a) < 1e-9) return { x: P.reduce((s, p) => s + p.x, 0) / P.length, y: P.reduce((s, p) => s + p.y, 0) / P.length };
  let x = 0, y = 0;
  P.forEach((p, i) => { const q = P[(i + 1) % P.length], c = p.x * q.y - q.x * p.y; x += (p.x + q.x) * c; y += (p.y + q.y) * c; });
  return { x: x / (6 * a), y: y / (6 * a) };
}
export function pointIn(P, x, y) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
export function segDist(x, y, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l)) : 0;
  return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
}
export const edgeDist = (P, x, y) => Math.min(...P.map((p, i) => segDist(x, y, p, P[(i + 1) % P.length])));
const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
export const segCross = (a, b, c, d) => { const p = cross(c, d, a), q = cross(c, d, b), r = cross(a, b, c), s = cross(a, b, d); return ((p > 1e-9 && q < -1e-9) || (p < -1e-9 && q > 1e-9)) && ((r > 1e-9 && s < -1e-9) || (r < -1e-9 && s > 1e-9)); };
export function isSimple(P) {
  const n = P.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (segCross(P[i], P[(i + 1) % n], P[j], P[(j + 1) % n])) return false; }
  return true;
}
// Do two polygons share ground? Touching edges do not count.
export function overlap(A, B) {
  const a = bbox(A), b = bbox(B);
  if (a.x1 <= b.x0 + 1e-6 || b.x1 <= a.x0 + 1e-6 || a.y1 <= b.y0 + 1e-6 || b.y1 <= a.y0 + 1e-6) return false;
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) if (segCross(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length])) return true;
  const inside = (P, Q) => samples(P).some(p => pointIn(Q, p.x, p.y) && edgeDist(Q, p.x, p.y) > .02);
  return inside(A, B) || inside(B, A);
}
// corners, edge midpoints and a point inside
function samples(P) {
  const out = [...P]; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; out.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }); });
  const c = centroid(P); if (pointIn(P, c.x, c.y)) out.push(c);
  return out;
}
// every part of A lies inside B
export function contains(B, A, tol = .02) {
  for (let i = 0; i < A.length; i++) for (let j = 0; j < B.length; j++) if (segCross(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length])) {
    if (A.some(p => !pointIn(B, p.x, p.y) && edgeDist(B, p.x, p.y) > tol)) return false;
  }
  return samples(A).every(p => pointIn(B, p.x, p.y) || edgeDist(B, p.x, p.y) <= tol);
}
// clean a ring: drop repeats, make counter-clockwise
export function cleanRing(P, max = 60) {
  let out = [];
  for (const p of P || []) { const x = +p?.x, y = +p?.y; if (!Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 5000 || Math.abs(y) > 5000) continue; const q = out[out.length - 1]; if (q && Math.hypot(q.x - x, q.y - y) < .05) continue; out.push({ x: round2(x), y: round2(y) }); }
  if (out.length > 1 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < .05) out.pop();
  while (out.length > max) { // remove the corner that changes the area least
    let k = 0, best = Infinity; out.forEach((p, i) => { const a = out[(i + out.length - 1) % out.length], b = out[(i + 1) % out.length], c = Math.abs(cross(a, p, b)); if (c < best) { best = c; k = i; } }); out.splice(k, 1);
  }
  if (signedArea(out) < 0) out.reverse();
  return out;
}
// shift a ring so its lowest-left extent starts at the origin
export const toOrigin = P => { const b = bbox(P); return P.map(p => ({ x: round2(p.x - b.x0), y: round2(p.y - b.y0) })); };

// Four sides (front, right, back, left) and the diagonal from the front-left corner to the back-right corner.
export function fromQuad(front, right, back, left, diag) {
  const third = (base, r0, r1) => { const x = (r0 * r0 - r1 * r1 + base * base) / (2 * base), h2 = r0 * r0 - x * x; return h2 > 1e-6 ? { x, h: Math.sqrt(h2) } : null; };
  if (![front, right, back, left, diag].every(v => v > 0)) return null;
  const t1 = third(front, diag, right); if (!t1) return null;
  const A = { x: 0, y: 0 }, B = { x: front, y: 0 }, C = { x: t1.x, y: t1.h };
  // D lies on the left of the diagonal A→C
  const t2 = third(diag, left, back); if (!t2) return null;
  const ux = C.x / diag, uy = C.y / diag, D = { x: ux * t2.x - uy * t2.h, y: uy * t2.x + ux * t2.h };
  const P = [A, B, C, D];
  return isSimple(P) ? P.map(p => ({ x: round2(p.x), y: round2(p.y) })) : null;
}
// Walking round the plot: each row is a side length and the inside angle at the end of that side.
export function fromSides(rows) {
  const n = rows.length; if (n < 3) return null;
  let x = 0, y = 0, dir = 0; const P = [{ x: 0, y: 0 }];
  for (let i = 0; i < n; i++) {
    const { len, ang } = rows[i]; if (!(len > 0)) return null;
    x += len * Math.cos(dir); y += len * Math.sin(dir);
    if (i < n - 1) { P.push({ x, y }); if (!(ang > 0 && ang < 360)) return null; dir += (180 - ang) * D2R; }
  }
  const gap = Math.hypot(x, y), total = rows.reduce((a, r) => a + r.len, 0);
  // spread the measuring error along the walk so the last corner meets the first
  let run = 0; const fixed = P.map((p, i) => { if (i) run += rows[i - 1].len; return { x: round2(p.x - x * run / total), y: round2(p.y - y * run / total) }; });
  return { pts: fixed, gap };
}
// side lengths and inside angles of a counter-clockwise ring
export function sidesOf(P) {
  const n = P.length;
  return P.map((p, i) => { const q = P[(i + 1) % n], r = P[(i + 2) % n], len = Math.hypot(q.x - p.x, q.y - p.y);
    const a1 = Math.atan2(p.y - q.y, p.x - q.x), a2 = Math.atan2(r.y - q.y, r.x - q.x); let ang = (a1 - a2) / D2R; ang = ((ang % 360) + 360) % 360;
    return { len, ang }; });
}
