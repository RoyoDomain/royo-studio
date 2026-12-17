// Roof shapes. x runs across the width, y is height above the floor, z runs to the front.
const OVER = 0.45, END = 0.3;
const len3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export function polyArea3(p) {
  let x = 0, y = 0, z = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const u = p[i].map((v, k) => v - p[0][k]), v = p[i + 1].map((q, k) => q - p[0][k]);
    x += u[1] * v[2] - u[2] * v[1]; y += u[2] * v[0] - u[0] * v[2]; z += u[0] * v[1] - u[1] * v[0];
  }
  return Math.hypot(x, y, z) / 2;
}
export const isHipped = r => r === 'hip' || r === 'pyramid' || r === 'mansard';
export const needsValleyColumns = r => r === 'butterfly' || r === 'multi' || r === 'sawtooth';

function profileOf(s, t) {
  const W = s.W, w = W / 2, e = s.eave;
  if (s.roof === 'mono') return [[-w, e + W * t], [w, e]];
  if (s.roof === 'flat') return [[-w, e], [w, e]];
  if (s.roof === 'gambrel') { const b = W / 5, h1 = e + b * Math.tan(Math.min(65, s.slope + 35) * Math.PI / 180); return [[-w, e], [-w + b, h1], [0, h1 + (w - b) * t], [w - b, h1], [w, e]]; }
  if (s.roof === 'saltbox') { const r = -W / 6; return [[-w, e], [r, e + (w - r) * t], [w, e]]; }
  if (s.roof === 'butterfly') return [[-w, e + w * t], [0, e], [w, e + w * t]];
  if (s.roof === 'curved') return Array.from({ length: 17 }, (_, i) => { const x = -w + W * i / 16; return [x, e + w * t * (1 - (x / w) ** 2)]; });
  if (s.roof === 'multi' || s.roof === 'sawtooth') {
    const n = Math.max(2, s.spans), bw = W / n, p = [];
    for (let i = 0; i < n; i++) { const a = -w + i * bw; p.push([a, e]); s.roof === 'multi' ? p.push([a + bw / 2, e + bw / 2 * t]) : p.push([a + bw, e + bw * t]); }
    if (s.roof === 'multi') p.push([w, e]);
    return p;
  }
  if (s.roof === 'monitor') { const m = W / 6, y = e + (w - m) * t, r = Math.max(.7, Math.min(1.2, W * .07)); return [[-w, e], [-m, y], [-m, y + r], [0, y + r + m * t], [m, y + r], [m, y], [w, e]]; }
  return [[-w, e], [0, e + w * t], [w, e]];
}

export function roofGeom(s) {
  const W = s.W, L = s.L, w = W / 2, l = L / 2, e = s.eave;
  const t = Math.tan(s.slope * Math.PI / 180), c = Math.cos(s.slope * Math.PI / 180);
  const hipped = isHipped(s.roof), faces = [], glaze = [], ridges = [], eaves = [], hips = [], groups = [];
  if (!hipped) {
    const p = profileOf(s, t), segs = [];
    for (let i = 0; i < p.length - 1; i++) segs.push([p[i], p[i + 1], Math.abs(p[i + 1][0] - p[i][0]) < 1e-9]);
    const h = x => { let hit = null; for (const [a, b, v] of segs) { if (v) continue; if (x >= a[0] - 1e-9) hit = [a, b]; } const [a, b] = hit; const k = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0]))); return a[1] + (b[1] - a[1]) * k; };
    const o = s.roof === 'flat' ? 0 : OVER, ez = s.roof === 'flat' ? 0 : END;
    for (const [a0, b0, vertical] of segs) {
      if (vertical) { glaze.push([[a0[0], a0[1], -l], [b0[0], b0[1], -l], [b0[0], b0[1], l], [a0[0], a0[1], l]]); continue; }
      let a = a0, b = b0; const m = (b[1] - a[1]) / (b[0] - a[0]);
      if (Math.abs(a[0] + w) < 1e-9) a = [a[0] - o, a[1] - m * o];
      if (Math.abs(b0[0] - w) < 1e-9) b = [b[0] + o, b[1] + m * o];
      faces.push([[a[0], a[1], -l - ez], [b[0], b[1], -l - ez], [b[0], b[1], l + ez], [a[0], a[1], l + ez]]);
    }
    // slope runs for purlins: a run ends where the roof turns over or steps
    let run = 0, dir = null;
    for (const [a, b, vertical] of segs) {
      const d = vertical ? null : s.roof === 'curved' ? 1 : Math.sign(b[1] - a[1]);
      if (run && d !== dir) { groups.push(run); run = 0; }
      if (!vertical) { run += Math.hypot(b[0] - a[0], b[1] - a[1]); dir = d; }
    }
    if (run) groups.push(run);
    for (let i = 1; i < p.length - 1; i++) { const [x, y] = p[i]; if (y > p[i - 1][1] + 1e-6 && y > p[i + 1][1] + 1e-6) ridges.push([[x, y, -l], [x, y, l]]); }
    for (const [x, y] of p) if (y <= e + 1e-6 && !eaves.some(g => Math.abs(g[0][0] - x) < 1e-6)) eaves.push([[x, y, -l], [x, y, l]]);
    let end = 0, section = 0; for (const [a, b, v] of segs) { section += Math.hypot(b[0] - a[0], b[1] - a[1]); if (!v) end += (a[1] + b[1]) / 2 * (b[0] - a[0]); }
    return { hipped, t, c, profile: p, faces, glaze, ridges, eaves, hips, groups, h, H: x => h(x), section: () => p, sectionLength: () => section,
      endTop: p, endArea: end, sideH: { left: p[0][1], right: p[p.length - 1][1] }, top: Math.max(...p.map(q => q[1])), avgH: end / W };
  }
  const m = Math.min(w, l), br = Math.min(W, L) * .18, tl = Math.tan(Math.min(70, s.slope + 40) * Math.PI / 180);
  const rise = u => s.roof === 'mansard' ? Math.min(u * tl, br * tl + (u - br) * t) : u * t;
  const H = (x, z) => { const dx = w - Math.abs(x), dz = l - Math.abs(z); return e + (s.roof === 'pyramid' ? m * t * Math.max(0, Math.min(dx / w, dz / l)) : rise(Math.max(0, Math.min(dx, dz)))); };
  // rings from the eave up; each is [half width, half depth, height]
  const rings = s.roof === 'pyramid' ? [[w + OVER, l + OVER * l / w, e - OVER * m * t / w], [0, 0, e + m * t]]
    : [[w + OVER, l + OVER, e - OVER * (s.roof === 'mansard' ? .35 : t)], ...(s.roof === 'mansard' ? [[w - br, l - br, e + br * tl]] : []), [w - m, l - m, e + rise(m)]];
  for (let i = 0; i < rings.length - 1; i++) {
    const [a, b, y] = rings[i], [c2, d, z] = rings[i + 1];
    faces.push([[-a, y, b], [a, y, b], [c2, z, d], [-c2, z, d]], [[a, y, -b], [-a, y, -b], [-c2, z, -d], [c2, z, -d]], [[a, y, b], [a, y, -b], [c2, z, -d], [c2, z, d]], [[-a, y, -b], [-a, y, b], [-c2, z, d], [-c2, z, -d]]);
  }
  const inner = [[w, l, e], ...rings.slice(1)];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < inner.length - 1; i++) hips.push([[sx * inner[i][0], inner[i][2], sz * inner[i][1]], [sx * inner[i + 1][0], inner[i + 1][2], sz * inner[i + 1][1]]]);
  const [rw, rl, ry] = rings[rings.length - 1];
  if (rl > 1e-6) ridges.push([[0, ry, -rl], [0, ry, rl]]); else if (rw > 1e-6) ridges.push([[-rw, ry, 0], [rw, ry, 0]]);
  eaves.push([[-w, e, -l], [-w, e, l]], [[w, e, -l], [w, e, l]], [[-w, e, l], [w, e, l]], [[-w, e, -l], [w, e, -l]]);
  const section = z => { const d = l - Math.abs(z), xs = [-w, w, 0];
    if (s.roof === 'pyramid') xs.push(-w * Math.abs(z) / l, w * Math.abs(z) / l); else for (const u of [d, s.roof === 'mansard' ? br : d]) if (u < w) xs.push(-w + u, w - u);
    return [...new Set(xs.map(x => +x.toFixed(5)))].sort((a, b) => a - b).map(x => [x, H(x, z)]); };
  const sectionLength = z => section(z).reduce((a, q, i, p) => i ? a + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0, 0);
  let sum = 0; for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) sum += H(-w + (i + .5) * W / 24, -l + (j + .5) * L / 24);
  return { hipped, t, c, profile: section(0), faces, glaze, ridges, eaves, hips, groups, h: x => H(x, 0), H, section, sectionLength,
    endTop: [[-w, e], [w, e]], endArea: W * e, sideH: { left: e, right: e }, top: H(0, 0), avgH: sum / 576 };
}
export { len3 };
