// Landscape and outdoor assets in 3D.
import * as THREE from 'three';
import { AREAS, pointIn, bbox } from './core.js';
import { groundTex, canvasTex, rnd } from './textures.js';

export function outdoor(k, s, site, night) {
  const { mat, mesh, box, beam } = k;
  const cyl = (r1, r2, h, m, x, y, z, seg = 10) => { const o = mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m); o.position.set(x, y, z); return o; };
  const ball = (r, m, x, y, z, sy = 1) => { const o = mesh(new THREE.IcosahedronGeometry(r, 1), m); o.position.set(x, y, z); o.scale.y = sy; return o; };
  const flat = (pts, m, y) => { const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))); const o = mesh(new THREE.ShapeGeometry(sh), m, false); o.rotation.x = -Math.PI / 2; o.position.y = y; return o; };
  const hAt = site.height, hilly = !!site.terrain;
  // ground surface: split into small triangles when there are levels to follow
  const sheet = (pts, m, lift) => {
    if (!hilly) return flat(pts, m, lift);
    const V = pts.map(([x, z]) => new THREE.Vector2(x, z)), tris = THREE.ShapeUtils.triangulateShape(V, []), q = bbox(pts.map(([x, y]) => ({ x, y }))), max = Math.max(1.5, Math.max(q.x1 - q.x0, q.y1 - q.y0) / 60);
    const pos = [], uv = []; let budget = 40000;
    const cut = (a, b, c) => { const e = [[a, b, c], [b, c, a], [c, a, b]].map(t => [t[0].distanceTo(t[1]), t]).sort((p, r) => r[0] - p[0])[0];
      if (e[0] > max && budget-- > 0) { const [u, v, w] = e[1], mid = u.clone().add(v).multiplyScalar(.5); cut(u, mid, w); cut(mid, v, w); return; }
      let order = [a, b, c]; if ((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0) order = [a, c, b];
      for (const p of order) { pos.push(p.x, hAt(p.x, p.y) + lift, p.y); uv.push(p.x, -p.y); } };
    for (const t of tris) cut(V[t[0]], V[t[1]], V[t[2]]);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.computeVertexNormals();
    return mesh(geo, m, false);
  };
  sheet(site.poly, mat(0xffffff, { map: groundTex(s.ground), roughness: 1 }), 0);
  const glow = mat(0xfff1c4, { emissive: 0xffc862, emissiveIntensity: night ? 2.2 : .15 });
  const wood = mat(0x7a5230), steel = mat(0x30383d), leaf = [mat(0x3f7d3a), mat(0x5a9447), mat(0x2f6a35)], trunk = mat(0x6b4d33), pave = mat(0xffffff, { map: groundTex(s.ground === 'paver' ? 'brick' : 'paver') });
  const { gate, poly } = site;
  // anything added by fn is raised to the ground level at (x, z)
  const lifted = (x, z, fn) => { const n = k.count(); fn(); if (hilly) k.raise(n, hAt(x, z)); };
  if (site.path) { const [[ax, az], [bx, bz]] = site.path, len = Math.hypot(bx - ax, bz - az); if (len > .3) { const n = hilly ? Math.ceil(len / 1.5) : 1; for (let i = 0; i < n; i++) { const x = ax + (bx - ax) * (i + .5) / n, z = az + (bz - az) * (i + .5) / n; const o = box(site.pathW, .05, len / n + .02, pave, x, .03 + hAt(x, z), z, false); o.rotation.y = Math.atan2(bx - ax, bz - az); } } }
  // boundary with an opening for the gate
  if (s.boundary !== 'none') {
    const edge = (a, b) => {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < .1) return; const at = d => [a[0] + (b[0] - a[0]) * d / len, a[1] + (b[1] - a[1]) * d / len];
      if (s.boundary === 'wall') { const h = 1.5; beam([a[0], h / 2, a[1]], [b[0], h / 2, b[1]], .22, h, mat(0xe9e2d2)); beam([a[0], h + .04, a[1]], [b[0], h + .04, b[1]], .3, .08, mat(0xa85a3e)); }
      else if (s.boundary === 'hedge') for (let d = .35; d < len; d += .65) { const [x, z] = at(d); ball(.45, leaf[0], x, .38, z, .95); }
      else { for (let d = 0; d <= len; d += .35) { const [x, z] = at(d); box(.04, 1.4, .04, steel, x, .7, z); } for (const h of [.35, 1.25]) beam([a[0], h, a[1]], [b[0], h, b[1]], .05, .05, steel); }
    };
    const run = (a, b) => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = hilly ? Math.max(1, Math.ceil(len / 3)) : 1;
      for (let i = 0; i < n; i++) { const p = [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n], q = [a[0] + (b[0] - a[0]) * (i + 1) / n, a[1] + (b[1] - a[1]) * (i + 1) / n]; lifted((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, () => edge0(p, q)); } };
    const edge0 = edge;
    poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length];
      if (i === 0 && s.gate) { run(p, [gate.x - gate.dx * gate.w / 2, gate.z - gate.dz * gate.w / 2]); run([gate.x + gate.dx * gate.w / 2, gate.z + gate.dz * gate.w / 2], q); } else run(p, q); });
  }
  if (s.gate) lifted(gate.x, gate.z, () => { for (const side of [-1, 1]) {
    const x = gate.x + side * gate.dx * gate.w / 2, z = gate.z + side * gate.dz * gate.w / 2; box(.45, 2.1, .45, mat(0xd9cfbc), x, 1.05, z); ball(.17, glow, x, 2.25, z);
    // leaves swung open
    const n = Math.max(3, Math.round(gate.w / 2 / .25));
    for (let i = 1; i <= n; i++) { const d = i * gate.w / 2 / n, px = x + gate.dz * d * (gate.dx >= 0 ? 1 : -1), pz = z - Math.abs(gate.dx) * d; box(.05, 1.5, .05, steel, px, .8, pz); }
    beam([x, 1.5, z], [x + gate.dz * gate.w / 2 * (gate.dx >= 0 ? 1 : -1), 1.5, z - Math.abs(gate.dx) * gate.w / 2], .06, .08, steel);
  } });
  const tree = (x, z) => {
    const v = .85 + rnd() * .3;
    if (s.treeType === 'palm') { const h = 4.2 * v; cyl(.09, .15, h, trunk, x, h / 2, z);
      for (let i = 0; i < 7; i++) { const a = i * Math.PI * 2 / 7 + rnd(), o = mesh(new THREE.ConeGeometry(.24, 1.9, 4), leaf[i % 3]); o.scale.z = .18; o.position.set(x + Math.cos(a) * .75, h - .1, z + Math.sin(a) * .75); o.rotation.set(0, -a, -Math.PI / 2 - .28, 'YZX'); } }
    else if (s.treeType === 'conifer') { cyl(.08, .12, 1, trunk, x, .5, z); const o = mesh(new THREE.ConeGeometry(.65 * v, 3.6 * v, 9), leaf[2]); o.position.set(x, .8 + 1.8 * v, z); }
    else { const h = 1.9 * v; cyl(.1, .16, h, trunk, x, h / 2, z); const f = s.treeType === 'flower';
      for (const [dx, dy, dz, r] of [[0, .6, 0, 1.15], [.6, .25, .2, .75], [-.55, .35, -.25, .8]]) ball(r * v * .9, f ? mat(rnd() > .4 ? 0xe0657f : 0xf2a23a) : leaf[Math.floor(rnd() * 3)], x + dx * v, h + dy * v, z + dz * v, .85); }
  };
  const vehicle = (x, z, spin, t) => {
    const g = []; const col = t === 'truck' ? 0x1f6f9f : [0xf4f4f4, 0x9e1f2b, 0x2d3740, 0x1b8fb3][Math.floor(rnd() * 4)];
    const body = mat(col, { roughness: .35, metalness: .4 }), glass = mat(0x24333d, { roughness: .15, metalness: .5 }), tyre = mat(0x16181a);
    const put = (w, h, d, m, ox, oy, oz) => g.push(box(w, h, d, m, spin ? x + oz : x + ox, oy, spin ? z + ox : z + oz));
    if (t === 'truck') { put(2.2, 1.9, 4.8, mat(0xe9ecee), 0, 1.9, .9); put(2.2, 1.7, 1.7, body, 0, 1.6, -2.6); put(2.24, .7, .9, glass, 0, 2, -3); put(2.1, .3, 7.2, tyre, 0, .85, -.1); }
    else if (t === 'bike') { put(.22, .35, 1.2, body, 0, .65, 0); put(.55, .06, .08, tyre, 0, 1.0, -.55); put(.3, .12, .55, tyre, 0, .88, .25); }
    else { put(1.75, .55, 4.1, body, 0, .62, 0); put(1.6, .55, 2.1, glass, 0, 1.15, .25); put(1.62, .08, 1.8, body, 0, 1.46, .3); }
    const wz = t === 'truck' ? [-2.5, .4, 2.5] : t === 'bike' ? [-.65, .65] : [-1.35, 1.35], wx = t === 'bike' ? [0] : t === 'truck' ? [-1.05, 1.05] : [-.82, .82], r = t === 'truck' ? .52 : .33;
    for (const a of wx) for (const b of wz) { const o = cyl(r, r, t === 'bike' ? .1 : .24, tyre, spin ? x + b : x + a, r, spin ? z + a : z + b, 14); o.rotation[spin ? 'x' : 'z'] = Math.PI / 2; }
  };
  // landscape areas
  let orchard = 0, parked = 0;
  site.areas.forEach((a, index) => {
    const kind = a.a.kind, P = a.pts.map(([x, y]) => ({ x, y })), q = bbox(P), lift = .02 + index * .002;
    if (kind === 'raised') { // a platform of filled ground, held by a wall or left as an earth edge
      const h = a.a.h || .6, sh = new THREE.Shape(a.pts.map(([x, z]) => new THREE.Vector2(x, -z))), base = hilly ? Math.min(...a.pts.map(p => hAt(...p))) : 0;
      const top = mat(0xffffff, { map: groundTex('gravel'), roughness: 1 }), side = mat(a.a.retain === false ? 0x9a7b58 : 0x9a938a, { roughness: 1 });
      const o = mesh(new THREE.ExtrudeGeometry(sh, { depth: h - .012, bevelEnabled: false }), [top, side]); o.rotation.x = -Math.PI / 2; o.position.y = base + index * .001; return;
    }
    const ground = { lawn: 'lawn', paving: 'paver', gravel: 'gravel', road: 'asphalt', parking: 'asphalt', orchard: 'lawn', garden: 'lawn' }[kind];
    const m = ground ? mat(0xffffff, { map: groundTex(ground), roughness: 1 }) : kind === 'water' ? mat(0x2e9fbf, { roughness: .12, metalness: .35 }) : kind === 'court' ? mat(0xc9713f) : kind === 'solar' ? mat(0xb8b3a6) : mat(0xcfc4ee, { transparent: true, opacity: .5 });
    sheet(a.pts, m, lift);
    if (kind === 'water' || kind === 'court') a.pts.forEach((p, i) => { const r = a.pts[(i + 1) % a.pts.length]; beam([p[0], hAt(...p) + .1, p[1]], [r[0], hAt(...r) + .1, r[1]], .25, .16, mat(kind === 'water' ? 0x9a9286 : 0xffffff)); });
    const grid = (dx, dz, inset, fn) => { for (let x = q.x0 + dx / 2; x < q.x1; x += dx) for (let z = q.y0 + dz / 2; z < q.y1; z += dz) if (pointIn(P, x, z) && pointIn(P, x - inset, z) && pointIn(P, x + inset, z) && pointIn(P, x, z - inset) && pointIn(P, x, z + inset)) fn(x, z); };
    if (kind === 'orchard') { const step = Math.max(4.5, Math.sqrt((q.x1 - q.x0) * (q.y1 - q.y0) / 220)); grid(step, step, 1, (x, z) => { if (orchard++ < 320) lifted(x, z, () => tree(x, z)); }); }
    if (kind === 'garden') grid(1.3, 1.3, .4, (x, z) => { if (orchard++ < 600) ball(.34, rnd() > .75 ? mat(0xe0657f) : leaf[Math.floor(rnd() * 3)], x, .28 + hAt(x, z), z, .8); });
    if (kind === 'parking') grid(2.7, 6.4, 1.2, (x, z) => { if (parked++ > 160) return; lifted(x, z, () => { for (const side of [-1.3, 1.3]) box(.08, .02, 4.8, mat(0xffffff), x + side, lift + .03, z); }); });
    if (kind === 'solar') grid(2.4, 3.2, .9, (x, z) => { if (parked++ > 500) return; lifted(x, z, () => { const o = box(2.2, .06, 1.7, mat(0x12306b, { metalness: .55, roughness: .25 }), x, 1, z); o.rotation.x = .3; box(.08, .9, .08, steel, x, .45, z); }); });
    if (kind === 'court') { const cx = (q.x0 + q.x1) / 2, cz = (q.y0 + q.y1) / 2; lifted(cx, cz, () => box(q.x1 - q.x0 > q.y1 - q.y0 ? .06 : (q.x1 - q.x0) * .8, .02, q.x1 - q.x0 > q.y1 - q.y0 ? (q.y1 - q.y0) * .8 : .06, mat(0xffffff), cx, lift + .03, cz)); }
  });
  let lamps = 0;
  for (const it of site.items) {
    const { t, x, z, spin } = it, before = k.count();
    const turn = (w, h, d, m, ox, oy, oz) => box(spin ? d : w, h, spin ? w : d, m, x + (spin ? oz : ox), oy, z + (spin ? ox : oz));
    if (t === 'tree') tree(x, z);
    else if (t === 'shrub') { box(.5, .22, .5, mat(0xb9663f), x, .11, z); ball(.34, leaf[Math.floor(rnd() * 3)], x, .45, z, .85); }
    else if (t === 'car' || t === 'truck' || t === 'bike') { if (t !== 'bike') for (const side of [-1, 1]) turn(.07, .02, t === 'car' ? 5 : 8, mat(0xffffff), side * (t === 'car' ? 1.25 : 1.5), .045, 0); vehicle(x, z, spin, t); }
    else if (t === 'olight') { cyl(.05, .07, 3, steel, x, 1.5, z); ball(.19, glow, x, 3.1, z, .7); if (night && lamps++ < 6) { const p = new THREE.PointLight(0xffc477, 14, 0, 2); p.position.set(x, 3, z); k.add(p); } }
    else if (t === 'bench') { turn(1.6, .08, .5, wood, 0, .45, 0); turn(1.6, .45, .07, wood, 0, .75, -.24); for (const a of [-.65, .65]) turn(.08, .45, .45, steel, a, .22, 0); }
    else if (t === 'tableset') { cyl(.5, .5, .05, wood, x, .75, z, 16); cyl(.04, .04, 2.2, steel, x, 1.1, z); const u = mesh(new THREE.ConeGeometry(1.15, .45, 8), mat(0x00bcd4)); u.position.set(x, 2.35, z); for (const [a, b] of [[.8, 0], [-.8, 0], [0, .8], [0, -.8]]) box(.4, .45, .4, mat(0xf2f2f2), x + a, .23, z + b); }
    else if (t === 'fountain') { cyl(1.45, 1.5, .45, mat(0xd8d2c4), x, .23, z, 24); cyl(1.28, 1.28, .06, mat(0x38bfe0, { roughness: .15, metalness: .3 }), x, .47, z, 24); cyl(.16, .22, 1.1, mat(0xd8d2c4), x, .9, z); cyl(.55, .3, .18, mat(0xd8d2c4), x, 1.5, z, 18); const j = mesh(new THREE.ConeGeometry(.12, .7, 8), mat(0xbfefff, { transparent: true, opacity: .7 })); j.position.set(x, 1.95, z); }
    else if (t === 'pond') { turn(3.4, .18, 2.4, mat(0x8d857a), 0, .09, 0); turn(3, .05, 2, mat(0x2e9fbf, { roughness: .12, metalness: .35 }), 0, .2, 0); for (let i = 0; i < 6; i++) cyl(.16, .16, .03, leaf[1], x + (rnd() - .5) * (spin ? 1.5 : 2.4), .24, z + (rnd() - .5) * (spin ? 2.4 : 1.5)); }
    else if (t === 'pergola') { for (const a of [-1.6, 1.6]) for (const b of [-1.3, 1.3]) turn(.14, 2.6, .14, wood, a, 1.3, b); for (let i = -4; i <= 4; i++) turn(.1, .12, 3.1, wood, i * .42, 2.66, 0); for (const b of [-1.3, 1.3]) turn(3.5, .16, .12, wood, 0, 2.55, b); turn(1.6, .45, .5, wood, 0, .23, -.8); }
    else if (t === 'cabin') { box(1.9, 2.3, 1.9, mat(0xf1f5f6), x, 1.15, z); box(2.2, .14, 2.2, mat(0x0097b2), x, 2.37, z); box(1.2, .8, .06, mat(0x23404c), x, 1.45, z + .96); }
    else if (t === 'flag') { cyl(.04, .06, 6, mat(0xcfd4d8, { metalness: .6 }), x, 3, z); box(1.1, .7, .03, mat(0x00bcd4), x + .58, 5.6, z); }
    else if (t === 'pylon') { const tx = canvasTex('pylon' + s.sign + s.project, 1, 1, (g, n) => { g.fillStyle = '#0d2a35'; g.fillRect(0, 0, n, n); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; const words = (s.sign || s.project).split(/\s+/).slice(0, 4); words.forEach((w, i) => { let p = 46; do { g.font = `700 ${p}px system-ui`; p -= 2; } while (g.measureText(w).width > n - 20 && p > 12); g.fillText(w, n / 2, n / 2 + (i - (words.length - 1) / 2) * 50); }); });
      box(1.5, 2.2, .28, mat(0xffffff, { map: tx }), x, 1.5, z); box(1.8, .4, .45, mat(0x8b847a), x, .2, z); }
    else if (t === 'tank') { for (const a of [-.8, .8]) for (const b of [-.8, .8]) box(.1, 3.2, .1, steel, x + a, 1.6, z + b); box(2, .1, 2, steel, x, 3.22, z); cyl(.85, .85, 1.5, mat(0x1d262c), x, 4.03, z, 18); cyl(.3, .3, .14, mat(0x1d262c), x, 4.85, z); }
    else if (t === 'dg') { turn(2.2, 1.3, 1.1, mat(0x2e7d4f), 0, .75, 0); turn(2.35, .1, 1.25, mat(0x8b847a), 0, .05, 0); turn(.12, .7, .12, steel, .8, 1.7, 0); }
    else if (t === 'sump' || t === 'septic') { turn(t === 'sump' ? 1.6 : 2.2, .1, t === 'sump' ? 1.6 : 1.4, mat(0x9a948a), 0, .07, 0); turn(.6, .05, .6, steel, 0, .15, 0); }
    else if (t === 'rwh') { cyl(.45, .45, .09, mat(0x9a948a), x, .06, z, 16); cyl(.28, .28, .04, mat(0x1693c4), x, .12, z, 16); }
    if (hilly) k.raise(before, hAt(x, z));
    const up = Math.max(0, ...site.areas.filter(a => a.a.kind === 'raised' && pointIn(a.pts.map(([x, y]) => ({ x, y })), x, z)).map(a => a.a.h || .6));
    if (up) k.raise(before, up);
  }
}
