// Plot first: overall plot size, ready-made shapes, the largest building a plot can take,
// and holding the building inside the plot while it is moved.
import { D2R, bbox, pointIn, segDist } from './geo.js';
import { plotPoly, keepsSetbacks } from './site.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const frontAngle = P => Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]);
// plot corners seen with the front side running left to right
function squared(P) {
  const a = frontAngle(P), co = Math.cos(a), si = Math.sin(a), [ox, oy] = P[0];
  const to = ([x, y]) => ({ x: (x - ox) * co + (y - oy) * si, y: -(x - ox) * si + (y - oy) * co });
  const back = ({ x, y }) => ({ x: ox + x * co - y * si, y: oy + x * si + y * co });
  return { a, to, back, Q: P.map(to) };
}

// Breadth (along the front) and length (front to back) that enclose the plot.
export function plotSize(s) {
  const P = plotPoly(s); if (!P) return null;
  const q = bbox(squared(P).Q); return { B: q.x1 - q.x0, L: q.y1 - q.y0 };
}
// The same shape stretched to a new overall breadth and length.
export function resizePlot(s, B, L) {
  if (s.plotShape === 'rect' || s.plotShape === 'none') return { plotShape: 'rect', plotW: B, plotD: L };
  const P = plotPoly(s); if (!P) return null;
  const f = squared(P), q = bbox(f.Q), kx = B / (q.x1 - q.x0), ky = L / (q.y1 - q.y0);
  const pts = f.Q.map(p => f.back({ x: q.x0 + (p.x - q.x0) * kx, y: q.y0 + (p.y - q.y0) * ky })).map(p => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }));
  return { plotShape: 'poly', plotPts: pts, frontEdge: 0 };
}
// A rectangle of B × L with one corner cut away. corner: fl, fr, br, bl (front or back, left or right).
export function lShape(B, L, corner, cb, cl) {
  const b = clamp(cb, .5, B - 1), l = clamp(cl, .5, L - 1);
  const ring = corner === 'br' ? [[0, 0], [B, 0], [B, L - l], [B - b, L - l], [B - b, L], [0, L]]
    : corner === 'bl' ? [[0, 0], [B, 0], [B, L], [b, L], [b, L - l], [0, L - l]]
      : corner === 'fl' ? [[b, 0], [B, 0], [B, L], [0, L], [0, l], [b, l]]
        : [[0, 0], [B - b, 0], [B - b, l], [B, l], [B, L], [0, L]];
  return ring.map(([x, y]) => ({ x, y }));
}

// The largest building (square to the front side) that fits inside the setback lines.
// step: sizes are rounded down to a whole number of these. Returns null when nothing usable fits.
export function buildable(s, step = .1) {
  const P = plotPoly(s); if (!P) return null;
  const f = squared(P), R = f.Q, q = bbox(R), minW = 3.6, minD = 4.5 + s.canopy;
  const gap = i => i === 0 ? s.setFront : s.setOther;
  const allowed = (x, y) => (pointIn(R, x, y) || (gap(0) <= 0 && gap(1) <= 0)) && R.every((a, i) => segDist(x, y, a, R[(i + 1) % R.length]) >= gap(i) - 1e-3);
  const fits = (x0, y0, x1, y1) => { const r = keepsSetbacks(f.Q.map(p => [p.x, p.y]), [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], s.setFront, s.setOther); return r.inside && r.clear; };
  let box = null;
  if (s.plotShape === 'rect') box = [s.setOther, s.setFront, s.plotW - s.setOther, s.plotD - s.setOther];
  else {
    // mark the grid cells that are free, then take the largest block of free cells
    const cell = Math.max(.08, Math.max(q.x1 - q.x0, q.y1 - q.y0) / 150), nx = Math.ceil((q.x1 - q.x0) / cell), ny = Math.ceil((q.y1 - q.y0) / cell);
    const node = []; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) node.push(allowed(q.x0 + i * cell, q.y0 + j * cell));
    const at = (i, j) => node[j * (nx + 1) + i], high = new Array(nx).fill(0); let best = 0;
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) high[i] = at(i, j) && at(i + 1, j) && at(i, j + 1) && at(i + 1, j + 1) ? high[i] + 1 : 0;
      const stack = [];
      for (let i = 0; i <= nx; i++) {
        const h = i < nx ? high[i] : 0; let from = i;
        while (stack.length && stack[stack.length - 1][1] >= h) {
          const [start, tall] = stack.pop(); from = start;
          const w = Math.min((i - start) * cell, 90), d = Math.min(tall * cell, 200 + s.canopy);
          if (w >= minW && d >= minD && w * d > best) { best = w * d; box = [q.x0 + start * cell, q.y0 + (j + 1 - tall) * cell, q.x0 + i * cell, q.y0 + (j + 1) * cell]; }
        }
        stack.push([from, h]);
      }
    }
    if (!box) return null;
    // the grid is a little coarse: push each side out while it still fits
    for (let pass = 0; pass < 2; pass++) for (const [k, d] of [[0, -1], [1, -1], [2, 1], [3, 1]]) for (let move = cell; move > .02; move /= 2) { const t = [...box]; t[k] += d * move; if (fits(...t)) box = t; }
  }
  let [x0, y0, x1, y1] = box;
  const down = v => Math.floor(v / step + 1e-6) * step;
  let W = Math.min(90, down(x1 - x0)), D = down(y1 - y0 - s.canopy);
  D = Math.min(200, D);
  for (let i = 0; i < 40; i++) {
    if (W < minW - 1e-6 || D < 4.5 - 1e-6) return null;
    const d = D + s.canopy, cx = (x0 + x1) / 2, cy = y0 + d / 2; // against the front setback, centred across
    if (fits(cx - W / 2, y0, cx + W / 2, y0 + d)) {
      const c = f.back({ x: cx, y: cy }), r = v => Math.round(v * 10000) / 10000;
      return { W: r(W), L: r(D), mainPos: { x: r(c.x), y: r(c.y), rot: r(((f.a / D2R) % 360 + 360) % 360) } };
    }
    W -= step; D -= step;
  }
  return null;
}

const corners = (s, m) => { const w = s.W / 2, d = (s.L + s.canopy) / 2, a = m.rot * D2R, co = Math.cos(a), si = Math.sin(a); return [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => ({ x: m.x + x * co - y * si, y: m.y + x * si + y * co })); };
// 2 = inside the setback lines, 1 = inside the plot only, 0 = over the boundary
export function standing(s, m, P = plotPoly(s)) {
  if (!P) return 2; const r = keepsSetbacks(P, corners(s, m), s.setFront, s.setOther); return r.inside ? r.clear ? 2 : 1 : 0;
}
// Where the main building may go when asked to move from one place to another. A held building never
// ends up worse off than where it started; it slides along the line that stops it.
export function keepIn(s, from, to) {
  const P = plotPoly(s); if (!s.keepInside || !P) return to;
  const need = standing(s, from, P), ok = m => standing(s, m, P) >= need;
  if (ok(to)) return to;
  if (Math.abs(to.rot - from.rot) > 1e-6) { // turning: the nearest spot with room for the new angle
    for (let r = .25; r <= 40; r += .25) for (let k = 0; k < 24; k++) { const a = k * Math.PI / 12, m = { x: to.x + r * Math.cos(a), y: to.y + r * Math.sin(a), rot: to.rot }; if (ok(m)) return { ...m, held: true }; }
    return { ...from, held: true };
  }
  const reach = (a0, goal) => { const at = k => ({ x: a0.x + (goal.x - a0.x) * k, y: a0.y + (goal.y - a0.y) * k, rot: from.rot }); if (ok(at(1))) return at(1); let lo = 0, hi = 1; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (ok(at(m))) lo = m; else hi = m; } return at(lo); };
  const far = m => Math.hypot(m.x - to.x, m.y - to.y), first = reach(from, to), a = from.rot * D2R, ux = Math.cos(a), uy = Math.sin(a), dx = to.x - first.x, dy = to.y - first.y, u = dx * ux + dy * uy, v = -dx * uy + dy * ux;
  let best = first;
  // then slide the rest of the way along either axis of the plan or of the building
  for (const [sx, sy] of [[dx, 0], [0, dy], [ux * u, uy * u], [-uy * v, ux * v]]) { const m = reach(first, { x: first.x + sx, y: first.y + sy }); if (far(m) < far(best) - 1e-6) best = m; }
  return { ...best, held: true };
}
