// The surroundings in 3D: the ground outside (opened for a low plot and for water), and each feature.
// Model coordinates: x and z in metres, y up, 0 at your plot ground.
import * as THREE from 'three';
import { axes, shape, between, isRoad } from './surround.js';

// move each edge of a polygon outward by its own distance
function offset(P, dist) {
  const n = P.length, sign = Math.sign(P.reduce((a, p, i) => { const q = P[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) || 1;
  const lines = P.map((p, i) => { const q = P[(i + 1) % n], d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, dx = (q[0] - p[0]) / d, dy = (q[1] - p[1]) / d; return { x: p[0] + dy * sign * dist[i], y: p[1] - dx * sign * dist[i], dx, dy }; });
  return P.map((p, i) => {
    const a = lines[(i + n - 1) % n], b = lines[i], c = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(c) < .05) return [b.x, b.y];
    const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / c; return [a.x + a.dx * t, a.y + a.dy * t];
  });
}
const sideOf = (A, a, b, mid) => { const p = A.to(a), q = A.to(b), m = A.to(mid); let n = [q[1] - p[1], p[0] - q[0]]; if (n[0] * ((p[0] + q[0]) / 2 - m[0]) + n[1] * ((p[1] + q[1]) / 2 - m[1]) < 0) n = [-n[0], -n[1]]; return Math.abs(n[1]) >= Math.abs(n[0]) ? (n[1] < 0 ? 'front' : 'back') : (n[0] < 0 ? 'left' : 'right'); };

// what has to be known before the ground is drawn; null when there is nothing to add
export function aroundScene(s, site, raise = 0) {
  const S = s.surround; if (!site.real || !(S.list.length || S.drop > 0)) return null;
  const P = site.poly.map(([x, z]) => { const p = site.frame.plot(x, z); return [p.x, p.y]; }), A = axes(P), toModel = p => site.frame.model(p[0], p[1]);
  const flat = !site.terrain, drop = flat ? S.drop : 0, outer = drop > 0 ? drop : flat ? -raise : 0;
  const mid = P.reduce((q, p) => [q[0] + p[0] / P.length, q[1] + p[1] / P.length], [0, 0]);
  const sides = P.map((p, i) => sideOf(A, p, P[(i + 1) % P.length], mid));
  const holes = [], cut = [];
  let rim = null, slopeFront = 0;
  if (drop > 0) {
    const dist = sides.map(k => S.edges[k] === 'slope' ? drop * 1.5 : 0), O = offset(P, dist);
    slopeFront = S.edges.front === 'slope' ? drop * 1.5 : 0;
    rim = site.poly.map((p, i) => ({ a: p, b: site.poly[(i + 1) % P.length], c: toModel(O[(i + 1) % P.length]), d: toModel(O[i]), kind: S.edges[sides[i]] }));
    cut.push(O); holes.push(O.map(toModel));
  }
  const items = S.list.map(f => {
    const q = shape(A, f), item = { f, pts: q.pts.map(toModel), a: toModel(q.a), b: toModel(q.b), hole: false };
    // anything lower than the ground outside is cut into it, unless it would run into another cut
    if (flat && f.kind !== 'ramp' && f.level < -.05 && [P, ...cut].every(o => between(q.pts, o) > .05)) { cut.push(q.pts); holes.push(item.pts); item.hole = true; }
    return item;
  });
  const reach = Math.max(...items.flatMap(k => k.pts.map(([x, z]) => Math.hypot(x, z))), 0);
  return { drop, outer, holes: flat ? holes : [], rim, items, slopeFront, reach, frontRoad: S.list.some(f => f.side === 'front' && isRoad(f.kind)), site };
}

export function drawAround(k, a, { night = false, features = true } = {}) {
  const { mat, mesh, box, beam, slab, poly } = k, { drop, outer, site } = a;
  const earth = mat(0x9a7b58, { roughness: 1 }), grass = mat(0x7f9457, { roughness: 1 }), concrete = mat(0x9a948b, { roughness: .95 }), asphalt = mat(night ? 0x1c1d20 : 0x55575a, { roughness: 1 }), white = mat(0xe8e6df, { roughness: 1 }), steel = mat(0x4a4f54, { metalness: .7, roughness: .4 });
  if (a.rim) for (const e of a.rim) {
    const m = e.kind === 'wall' ? concrete : e.kind === 'slope' ? grass : earth;
    poly([[e.a[0], -.07, e.a[1]], [e.b[0], -.07, e.b[1]], [e.c[0], drop - .05, e.c[1]], [e.d[0], drop - .05, e.d[1]]], m, false);
    if (e.kind === 'wall') beam([e.d[0], drop + .05, e.d[1]], [e.c[0], drop + .05, e.c[1]], .45, .3, mat(0x84807a, { roughness: .9 }));
  }
  if (!features) return;
  for (const it of a.items) {
    const f = it.f, [ax, az] = it.a, [bx, bz] = it.b, len = Math.hypot(bx - ax, bz - az) || 1, tx = (bx - ax) / len, tz = (bz - az) / len, nx = -tz, nz = tx, turn = -Math.atan2(tz, tx), W = f.width;
    const at = (along, off) => [ax + tx * along + nx * off, az + tz * along + nz * off];
    // a box laid along the feature: l long, h high from y, w wide
    const lay = (along, off, y, l, h, w, m, cast) => { const [x, z] = at(along, off), o = box(l, h, w, m, x, y + h / 2, z, cast); o.rotation.y = turn; return o; };
    const rail = (off, y, w, h, m) => { const p = at(0, off), q = at(len, off); beam([p[0], y, p[1]], [q[0], y, q[1]], w, h, m); };
    const ground = site.terrain ? site.height((ax + bx) / 2, (az + bz) / 2) : outer;
    if (f.kind === 'ramp') {
      if (!(drop > 0)) { slab(it.pts, [], .06, .05, concrete); continue; }
      const [p0, p1, p2, p3] = it.pts, v = (p, y) => [p[0], y, p[1]];
      poly([v(p0, drop), v(p1, .06), v(p2, .06), v(p3, drop)], concrete);
      poly([v(p0, 0), v(p1, 0), v(p1, .06), v(p0, drop)], earth); poly([v(p3, 0), v(p2, 0), v(p2, .06), v(p3, drop)], earth); poly([v(p0, 0), v(p3, 0), v(p3, drop), v(p0, drop)], earth);
      continue;
    }
    const y = ground + f.level;
    // earth under anything that stands above the ground outside
    const bank = m => { if (f.level > .15) slab(it.pts, [], y, f.level + .05, m); };
    // sides of a cut
    if (it.hole) { it.pts.forEach((p, i) => { const q = it.pts[(i + 1) % it.pts.length]; poly([[p[0], y - .7, p[1]], [q[0], y - .7, q[1]], [q[0], ground - .05, q[1]], [p[0], ground - .05, p[1]]], earth, false); }); slab(it.pts, [], y - .65, .05, earth); }
    // a low thing that could not be cut in is laid on the surface, so that it can still be seen
    const top = f.level < 0 && !it.hole ? ground : y;
    if (f.kind === 'road' || f.kind === 'highroad') {
      bank(earth); slab(it.pts, [], top + .03, .06, asphalt);
      for (let s = 1; s < len - 2 && s < 1600; s += 4) lay(s + 1, 0, top + .03, 2, .012, .15, white, false);
      for (const e of [-1, 1]) rail(e * (W / 2 - .15), top + .08, .25, .12, mat(0xaaa69c));
    } else if (f.kind === 'bridge') {
      const deck = Math.max(y, ground + .8); slab(it.pts, [], deck - .03, .7, concrete); slab(it.pts, [], deck, .03, asphalt);
      for (let s = 1; s < len - 2 && s < 1600; s += 4) lay(s + 1, 0, deck, 2, .012, .15, white, false);
      for (const e of [-1, 1]) rail(e * (W / 2 - .15), deck + .55, .25, 1.1, concrete);
      const high = deck - .7 - ground; if (high > .2) for (let s = Math.min(6, len / 2); s < len; s += 14) lay(s, 0, ground, 1.1, high, W * .6, concrete);
    } else if (f.kind === 'rail') {
      const bed = Math.max(top, ground + .02); bank(mat(0x75685a, { roughness: 1 })); slab(it.pts, [], bed + .03, .06, mat(0x6b6058, { roughness: 1 }));
      const sleeper = mat(0x8d8a82, { roughness: .9 });
      for (let s = .4; s < len && s < 330; s += .65) lay(s, 0, bed + .03, .26, .12, 2.75, sleeper, false);
      for (const e of [-.84, .84]) rail(e, bed + .23, .07, .16, steel);
    } else if (f.kind === 'water' || f.kind === 'canal') {
      const water = mat(night ? 0x14324a : 0x3d83ad, { roughness: .15, metalness: .25, transparent: true, opacity: .88 });
      if (it.hole) slab(it.pts, [], y - .1, .05, water);
      else { bank(earth); slab(it.pts, [], top + .05, .06, water); it.pts.forEach((p, i) => { const q = it.pts[(i + 1) % it.pts.length]; beam([p[0], top + .12, p[1]], [q[0], top + .12, q[1]], .4, .22, earth); }); }
    } else if (f.kind === 'industry' || f.kind === 'building') {
      bank(earth); slab(it.pts, [], top + .02, .05, mat(0x8e8a83, { roughness: 1 }));
      const h = Math.max(1, f.tall), works = f.kind === 'industry', units = works ? Math.max(1, Math.min(6, Math.round(len / 22))) : 1, unit = len / units, l = Math.max(1, unit - 1.5), w = Math.max(1, W - 2);
      const skin = mat(works ? 0xa9745c : 0xd9d2c4, { roughness: .85 }), roof = mat(works ? 0x6f7c86 : 0x8b5a45, { roughness: .7, metalness: works ? .4 : 0 }), dark = mat(0x39444d, { roughness: .4, metalness: .3 });
      for (let i = 0; i < units; i++) {
        const c = unit * (i + .5), eave = works ? h * .75 : h;
        lay(c, 0, top, l, eave, w, skin);
        if (works) {
          const v = (s, o, yy) => { const p = at(s, o); return [p[0], yy, p[1]]; }, s0 = c - l / 2, s1 = c + l / 2, ridge = top + h;
          for (const e of [-1, 1]) poly([v(s0, e * w / 2, top + eave), v(s1, e * w / 2, top + eave), v(s1, 0, ridge), v(s0, 0, ridge)], roof);
          for (const s of [s0, s1]) poly([v(s, -w / 2, top + eave), v(s, w / 2, top + eave), v(s, 0, ridge)], skin);
        } else {
          lay(c, 0, top + eave, l + .3, .18, w + .3, roof);
          for (let yy = 1.1; yy < eave - 1; yy += 3) lay(c, 0, top + yy, l * .92, 1.1, w + .04, dark, false);
        }
      }
      if (works) { const [x, z] = at(len - 1.5, W / 2 - 1.5), o = mesh(new THREE.CylinderGeometry(.55, .8, h * 1.8, 16), mat(0xb7b0a6)); o.position.set(x, top + h * .9, z); const band = mesh(new THREE.CylinderGeometry(.62, .65, .8, 16), mat(0xd71921)); band.position.set(x, top + h * 1.65, z); }
    } else if (f.kind === 'trees') {
      bank(earth); slab(it.pts, [], top + .02, .05, grass);
      const leaf = [mat(0x3f7d3a), mat(0x5a9447), mat(0x2f6a35)], trunk = mat(0x6b4d33), h = Math.max(1.5, f.tall), step = Math.max(2.5, Math.sqrt(len * W / 150));
      const across = Math.max(1, Math.floor(W / step));
      for (let i = 0, n = 0; i < Math.floor(len / step); i++) for (let j = 0; j < across; j++, n++) {
        const jit = ((n * 37) % 11 - 5) / 20, [x, z] = at(step * (i + .5) + jit, -W / 2 + W * (j + .5) / across - jit), tall = h * (.8 + (n * 13 % 7) / 20);
        const t = mesh(new THREE.CylinderGeometry(.1, .16, tall * .35, 7), trunk); t.position.set(x, top + tall * .175, z);
        const c = mesh(new THREE.IcosahedronGeometry(Math.min(step * .45, tall * .35), 1), leaf[n % 3]); c.position.set(x, top + tall * .65, z); c.scale.y = 1.25;
      }
    } else { bank(earth); slab(it.pts, [], top + .03, .06, mat(0xb5ad9c, { roughness: 1 })); }
  }
}
