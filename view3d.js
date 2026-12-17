import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { geom, services, areas, siteLayout, grid, sunAt, D2R, buildModel, topAt, frameBox, parseSec, PIPES } from './core.js';
import * as T from './textures.js';
import { mainGutters, along } from './drain.js';
import { outdoor } from './outdoor.js';
import { aroundScene, drawAround } from './surround3d.js';
import { facadeParts, sideFrame, stairSteps } from './arch.js';
import { pointsFor } from './mep.js';

const SOLIDGLASS = ['door', 'double', 'main'];
// order in which the parts go up on site, for the build film
const ORDER = [['ground', 'Site cleared and set out'], ['found', 'Foundations and plinth'], ['column', 'Steel columns'], ['beam', 'Floor beams'], ['slab', 'Floor slab'], ['stair', 'Stairs and lift'], ['rframe', 'Roof frame'], ['roof', 'Roof sheeting'], ['wall', 'Walls'], ['open', 'Doors and windows'], ['fit', 'Fit-out and services'], ['out', 'Landscape and finishing'], ['label', '']];

export function makeViewer(host, hooks = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.04;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene(), persp = new THREE.PerspectiveCamera(36, 1.4, .2, 4000), ortho = new THREE.OrthographicCamera(-10, 10, 10, -10, -2000, 4000);
  let camera = persp;
  const controls = new OrbitControls(persp, renderer.domElement);
  controls.enableDamping = false; controls.maxPolarAngle = Math.PI * .495; controls.screenSpacePanning = true;
  const orthoControls = new OrbitControls(ortho, renderer.domElement); orthoControls.enabled = false;
  // mouse on a computer: left turns, middle or right slides, wheel zooms to the pointer
  // SketchUp habits: middle drag orbits, Shift slides, wheel zooms to the pointer
  for (const c of [controls, orthoControls]) { c.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN }; c.zoomToCursor = true; }
  const leftDrag = k => { for (const c of [controls, orthoControls]) c.mouseButtons.LEFT = { pan: THREE.MOUSE.PAN, zoom: THREE.MOUSE.DOLLY }[k] ?? THREE.MOUSE.ROTATE; };
  const hemi = new THREE.HemisphereLight(0xe6f0fb, 0x9a8a76, 1.5), sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0003; sun.shadow.normalBias = .035; sun.shadow.radius = 3;
  scene.add(hemi, sun, sun.target);
  let root = new THREE.Group(); scene.add(root);
  let S = null, G = null, M = null, SITE = null, NEAR = null, P = 0;
  const opt = { structure: false, roofOff: false, night: false, photo: false, furniture: true, landscape: true, services: false, names: false, sun: false, month: 4, hour: 15, style: 'real', floor: null, solo: false, explode: 0, eye: null, xray: false };
  let tag = null; // what a tap on the next meshes means
  const tagged = (t, fn) => { const was = tag; tag = t; fn(); tag = was; };
  const draw = () => renderer.render(scene, camera);
  controls.addEventListener('change', draw); orthoControls.addEventListener('change', draw);
  let busy = false;
  const resize = () => { if (busy) return; const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); aspect(w / h); draw(); };
  const aspect = a => { persp.aspect = a; persp.updateProjectionMatrix(); const half = (ortho.top - ortho.bottom) / 2; ortho.left = -half * a; ortho.right = half * a; ortho.updateProjectionMatrix(); };
  new ResizeObserver(resize).observe(host);

  // ---------- building blocks ----------
  let mats = new Map(), layers = new Map(), parent = root, textures = [];
  const mat = (color, extra = {}) => { const key = color + JSON.stringify(Object.entries(extra).map(([k, v]) => [k, v?.isTexture ? v.uuid : v])); let m = mats.get(key); if (!m) mats.set(key, m = new THREE.MeshStandardMaterial({ color, roughness: .78, side: THREE.DoubleSide, ...extra })); return m; };
  const layer = (stage, level = 0) => { const k = stage + ':' + level; let g = layers.get(k); if (!g) { g = new THREE.Group(); g.userData = { stage, level }; root.add(g); layers.set(k, g); } return g; };
  const on = (stage, level, fn) => { const was = parent; parent = layer(stage, level); fn(); parent = was; };
  const inside = (group, fn) => { const was = parent; parent.add(group); parent = group; fn(); parent = was; };
  const mesh = (geo, m, cast = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = true; o.userData.pick = tag; parent.add(o); return o; };
  const box = (w, h, d, m, x, y, z, cast) => { const o = mesh(new THREE.BoxGeometry(w, h, d), m, cast); o.position.set(x, y, z); return o; };
  const on0 = (w, h, d, m, x, y, z) => box(w, h, d, m, x, y + h / 2, z);
  const beam = (a, b, w, h, m) => { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B); if (len < .01) return; const o = mesh(new THREE.BoxGeometry(w, h, len), m); o.position.copy(A).add(B).multiplyScalar(.5); parent.updateWorldMatrix(true, false); o.lookAt(parent.localToWorld(B.clone())); return o; };
  const cyl = (r1, r2, h, m, x, y, z, seg = 14) => { const o = mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m); o.position.set(x, y, z); return o; };
  function poly(pts, m, cast = true) {
    const V = pts.map(p => new THREE.Vector3(...p)), n = new THREE.Vector3();
    for (let i = 1; i < V.length - 1 && n.lengthSq() < 1e-8; i++) n.crossVectors(V[i].clone().sub(V[0]), V[i + 1].clone().sub(V[0]));
    if (n.lengthSq() < 1e-8) return; n.normalize(); if (n.y < 0) n.negate();
    let u = new THREE.Vector3(0, 1, 0).cross(n); if (u.lengthSq() < 1e-6) u.set(1, 0, 0); u.normalize(); const v = new THREE.Vector3().crossVectors(n, u);
    const geo = new THREE.BufferGeometry(), idx = [];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(V.flatMap(p => p.toArray()), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(V.flatMap(p => [p.dot(u), p.dot(v)]), 2));
    for (let i = 1; i < V.length - 1; i++) idx.push(0, i, i + 1);
    geo.setIndex(idx); geo.computeVertexNormals(); return mesh(geo, m, cast);
  }
  // horizontal slab from a plan outline [x, z], with holes
  function slab(pts, holes, top, t, m) {
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    for (const h of holes || []) shape.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
    const o = mesh(new THREE.ExtrudeGeometry(shape, { depth: Math.max(.01, t), bevelEnabled: false }), m); o.rotation.x = -Math.PI / 2; o.position.y = top - t; return o;
  }

  let sections = new Map();
  function sectionGeometry(code, t0 = 0, t1 = 1) {
    const key = `${code}|${t0.toFixed(3)}|${t1.toFixed(3)}`; let geo = sections.get(key); if (geo) return geo;
    const D = parseSec(code) || parseSec('SHS 100x100x4'), d = D.d / 1000, b = D.b / 1000, th = v => Math.max(.004, v / 1000);
    const poly2 = pts => new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), rect = (x0, y0, x1, y1) => poly2([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
    let shape;
    if (D.shape === 'I') { const tw = th(D.tw) / 2, tf = th(D.tf); shape = poly2([[-b / 2, -d / 2], [b / 2, -d / 2], [b / 2, -d / 2 + tf], [tw, -d / 2 + tf], [tw, d / 2 - tf], [b / 2, d / 2 - tf], [b / 2, d / 2], [-b / 2, d / 2], [-b / 2, d / 2 - tf], [-tw, d / 2 - tf], [-tw, -d / 2 + tf], [-b / 2, -d / 2 + tf]]); }
    else if (D.shape === 'C') { const tw = th(D.tw), tf = th(D.tf); shape = poly2([[-b / 2, -d / 2], [b / 2, -d / 2], [b / 2, -d / 2 + tf], [-b / 2 + tw, -d / 2 + tf], [-b / 2 + tw, d / 2 - tf], [b / 2, d / 2 - tf], [b / 2, d / 2], [-b / 2, d / 2]]); }
    else if (D.shape === 'BOX') { const t = th(D.t); shape = rect(-b / 2, -d / 2, b / 2, d / 2); shape.holes.push(rect(-b / 2 + t, -d / 2 + t, b / 2 - t, d / 2 - t)); }
    else if (D.shape === 'PIPE') { shape = new THREE.Shape(); shape.absarc(0, 0, d / 2, 0, Math.PI * 2, false); const h = new THREE.Path(); h.absarc(0, 0, d / 2 - th(D.t), 0, Math.PI * 2, true); shape.holes.push(h); }
    else if (D.shape === 'Z') { const t = th(D.t), l = D.lip / 1000; shape = [rect(-t / 2, -d / 2, t / 2, d / 2), rect(t / 2, d / 2 - t, b, d / 2), rect(b - t, d / 2 - l, b, d / 2 - t), rect(-b, -d / 2, -t / 2, -d / 2 + t), rect(-b, -d / 2 + t, -b + t, -d / 2 + l)]; }
    else if (D.shape === 'L') { const t = th(D.t); shape = poly2([[-b / 2, -d / 2], [b / 2, -d / 2], [b / 2, -d / 2 + t], [-b / 2 + t, -d / 2 + t], [-b / 2 + t, d / 2], [-b / 2, d / 2]]); }
    else { shape = new THREE.Shape(); shape.absarc(0, 0, Math.max(.018, d / 2), 0, Math.PI * 2, false); }
    geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: D.shape === 'ROD' ? 3 : 8 }); geo.translate(0, 0, -.5);
    if (D.d0) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const k = t0 + (p.getZ(i) + .5) * (t1 - t0); p.setY(i, p.getY(i) * (D.d0 + (D.d1 - D.d0) * k) / D.d); } geo.computeVertexNormals(); }
    sections.set(key, geo); return geo;
  }
  // a member of a given section from a to b, with the depth of the section facing up
  function member(a, b, code, up, m, t0, t1) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B); if (len < .02) return;
    const z = B.clone().sub(A).normalize(), u = new THREE.Vector3(...up).addScaledVector(z, -new THREE.Vector3(...up).dot(z));
    if (u.lengthSq() < 1e-5) u.set(1, 0, 0).addScaledVector(z, -z.x);
    u.normalize(); const x = new THREE.Vector3().crossVectors(u, z);
    const o = mesh(sectionGeometry(code, t0, t1), m); o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, u, z)); o.position.copy(A).add(B).multiplyScalar(.5); o.scale.z = len; return o;
  }

  const glassMat = () => mat(0xa9d3e4, { transparent: true, opacity: .34, roughness: .06, metalness: .45, depthWrite: false });
  function wallMat(type, s, interior, colour) {
    if (type === 'glass') return glassMat();
    if (type === 'puf' || type === 'pufglass' || type === 'aacpuf') return mat(0xffffff, { map: T.panelTex(colour || '#e8ecee'), roughness: .45, metalness: .15 });
    if (type === 'mesh') return mat(0xffffff, { map: T.meshTex(), alphaTest: .35, side: THREE.DoubleSide });
    if (colour) { if (type === 'sheet') return mat(0xffffff, { map: T.ribTex(colour), roughness: .5, metalness: .25 }); if (type === 'acp') return mat(0xffffff, { map: T.panelTex(colour), roughness: .32, metalness: .35 }); if (type === 'board' || type === 'brick' || type === 'half') return mat(colour); }
    if (type === 'jaali') return mat(0xffffff, { map: T.jaaliTex(), alphaTest: .5 });
    if (type === 'stone') return mat(0xffffff, { map: T.stoneTex() });
    if (type === 'sheet') return mat(0xffffff, { map: T.ribTex(s.sheetColor), roughness: .5, metalness: .25 });
    if (type === 'half') return mat(0xffffff, { map: T.brickTex() });
    if (type === 'timber') return mat(0xffffff, { map: T.timberTex() });
    if (type === 'acp') return mat(0xffffff, { map: T.panelTex(s.sheetColor), roughness: .32, metalness: .35 });
    if (interior) return mat(0xf1eee7);
    if (type === 'board') return mat(s.sheetColor);
    return mat(new THREE.Color(s.sheetColor).lerp(new THREE.Color(0xffffff), .15).getHex());
  }
  function roofMaterial(s) {
    const c = s.roofColor;
    if (s.roofMat === 'tile' || s.roofMat === 'shingle') return mat(0xffffff, { map: T.tileTex(c, s.roofMat === 'shingle'), roughness: .85 });
    if (s.roofMat === 'deck') return mat(c, { roughness: .95 });
    if (s.roofMat === 'poly') return mat(0xbfe9f5, { map: T.ribTex('#d8f3fa'), transparent: true, opacity: .55, roughness: .2, depthWrite: false });
    return mat(0xffffff, { map: T.ribTex(c, s.roofMat === 'standing' ? 3 : 5), roughness: .42, metalness: .35 });
  }

  // ---------- walls with real openings ----------
  function wall(s, w, cutH) {
    const lv = M.levels[w.level], y0 = w.y + P, interior = !w.ext;
    const wallTag = { t: 'wall', id: w.id, level: w.level, host: w.host, edge: w.edge, item: w.item, block: w.block };
    const cut = cutH != null, top = cut ? [[0, Math.min(cutH, Math.min(...w.top.map(p => p[1])))], [w.len, Math.min(cutH, Math.min(...w.top.map(p => p[1])))]] : w.top;
    const nx = w.inward ? w.inward[0] : -w.uz, nz = w.inward ? w.inward[1] : w.ux;
    const frame = new THREE.Group(); frame.position.set(w.a[0] + nx * w.off, y0, w.a[1] + nz * w.off); frame.rotation.y = Math.atan2(-w.uz, w.ux);
    const inward = (-w.uz * nx + w.ux * nz) >= 0 ? 1 : -1; let m = wallMat(w.mat, s, interior, w.colour);
    if (opt.xray && w.ext && w.mat !== 'glass') m = mat(0x9fb4c0, { transparent: true, opacity: .16, depthWrite: false });
    const holes = w.openings.map(o => ({ ...o, y1: Math.min(o.y1, Math.min(topAt(top, o.u0), topAt(top, o.u1)) - .005), full: o.y1 >= Math.min(topAt(top, o.u0), topAt(top, o.u1)) - .05 })).filter(o => o.y1 > o.y0 + .05);
    const place = (stage, fn) => on(stage, w.level, () => { const g = new THREE.Group(); g.position.copy(frame.position); g.rotation.copy(frame.rotation); inside(g, () => tagged(wallTag, fn)); });
    place('wall', () => {
      if (w.mat === 'louvre') {
        for (let y = .15; y < Math.max(...top.map(p => p[1])); y += .26) { let at = 0; for (const o of [...holes.filter(o => y > o.y0 && y < o.y1), { u0: w.len, u1: w.len }]) { if (o.u0 - at > .08) box(o.u0 - at, .06, w.t, mat(s.sheetColor, { metalness: .2 }), (at + o.u0) / 2, Math.min(y, topAt(top, (at + o.u0) / 2) - .04), 0); at = Math.max(at, o.u1); } }
        for (let u = 0; u <= w.len + .01; u += w.len / Math.max(1, Math.round(w.len / 1.5))) { const h = topAt(top, Math.min(w.len, u)); on0(.07, h, w.t * 1.2, mat(0x30363b), u, 0, 0); }
        return;
      }
      // solid parts: split where an opening takes the full height, otherwise one piece with notches and holes
      const splits = holes.filter(o => o.full && o.y0 < .02); let from = 0;
      for (const sp of [...splits, { u0: w.len, u1: w.len }]) {
        const a = from, b = sp.u0; from = sp.u1; if (b - a < .02) continue;
        const sh = new THREE.Shape(); sh.moveTo(a, 0);
        const mine = holes.filter(o => !splits.includes(o) && o.u0 >= a - .001 && o.u1 <= b + .001).sort((p, q) => p.u0 - q.u0);
        const curve = (path, o) => { const r = (o.u1 - o.u0) / 2, spring = Math.max(o.y0, o.y1 - r); path.lineTo(o.u0, spring); for (let i = 1; i <= 12; i++) { const t = Math.PI - Math.PI * i / 12; path.lineTo(o.u0 + r + r * Math.cos(t), spring + Math.sin(t) * (o.y1 - spring)); } };
        const arched = o => o.type === 'arch' || o.type === 'win_arched';
        for (const o of mine.filter(o => o.y0 < .02)) { sh.lineTo(o.u0, 0); if (arched(o)) curve(sh, o); else { sh.lineTo(o.u0, o.y1); sh.lineTo(o.u1, o.y1); } sh.lineTo(o.u1, 0); }
        sh.lineTo(b, 0); sh.lineTo(b, topAt(top, b)); for (const [u, h] of [...top].reverse()) if (u > a + 1e-4 && u < b - 1e-4) sh.lineTo(u, h); sh.lineTo(a, topAt(top, a)); sh.closePath();
        for (const o of mine.filter(o => o.y0 >= .02)) { const h = new THREE.Path(); h.moveTo(o.u0, o.y0); if (arched(o)) curve(h, o); else { h.lineTo(o.u0, o.y1); h.lineTo(o.u1, o.y1); } h.lineTo(o.u1, o.y0); h.closePath(); sh.holes.push(h); }
        const geo = new THREE.ExtrudeGeometry(sh, { depth: w.t, bevelEnabled: false }); geo.translate(0, 0, -w.t / 2);
        mesh(geo, m, w.mat !== 'glass');
        if (cut) { let at = a; for (const o of [...mine.filter(o => o.y1 >= top[0][1] - .02), { u0: b, u1: b }]) { if (o.u0 - at > .02) box(o.u0 - at, .04, w.t + .02, mat(0x26292c), (at + o.u0) / 2, top[0][1] + .01, 0); at = Math.max(at, o.u1); } }
      }
      if (w.mat === 'aacpuf') {
        // solid AAC below, the thin panel above, and a seat ledge built into the wall
        const up = Math.min(s.dado, cut ? cutH : s.dado), aac = mat(0xa7a49d, { roughness: .95 }), seat = mat(0x8f8a80, { roughness: .8 });
        const run = (limit, fn) => { let at = 0; for (const o of [...holes.filter(o => o.y0 < limit).sort((p, q) => p.u0 - q.u0), { u0: w.len, u1: w.len }]) { if (o.u0 - at > .05) fn(at, o.u0); at = Math.max(at, o.u1); } };
        run(up, (a, b) => box(b - a, up, .2, aac, (a + b) / 2, up / 2, 0));
        for (const o of holes.filter(o => o.y0 > .02 && o.y0 < up)) box(o.u1 - o.u0, o.y0, .2, aac, (o.u0 + o.u1) / 2, o.y0 / 2, 0);
        if (s.seatH > 0 && w.ext) run(s.seatH, (a, b) => box(b - a, .1, .45, seat, (a + b) / 2, s.seatH - .05, inward * .32));
      }
      if (w.mat === 'glass') { const fm = mat(0x252b30, { metalness: .5, roughness: .4 }), n = Math.max(1, Math.round(w.len / 1.2));
        for (let i = 0; i <= n; i++) { const u = i * w.len / n; if (holes.some(o => u > o.u0 + .05 && u < o.u1 - .05)) continue; const h = topAt(top, u); on0(.05, h, w.t + .05, fm, u, 0, 0); }
        for (const [u0, h0, u1, h1] of top.slice(1).map((p, i) => [top[i][0], top[i][1], p[0], p[1]])) beam([u0, h0, 0], [u1, h1, 0], .08, .07, fm); }
      if (w.ext && !cut && w.mat !== 'glass' && lv && !lv.top && w.host === 'main') box(w.len, .12, w.t + .06, mat(0x3a4147), w.len / 2, lv.h - .06, 0);
    });
    if (!holes.length) return;
    place('open', () => {
      const dark = mat(['timber', 'brick', 'stone', 'jaali'].includes(w.mat) && !interior ? 0x4b2f1f : 0x20262b, { roughness: .45, metalness: .35 }), wood = mat(0x8c5a34, { roughness: .6 }), glass = glassMat(), trim = mat(0xd9d4c8);
      for (const o of holes) {
        const width = o.u1 - o.u0, h = o.y1 - o.y0, cx = (o.u0 + o.u1) / 2, t = w.t + .045, kind = o.type;
        tag = { t: 'opening', id: o.id, level: w.level, host: o.host };
        const target = box(width, h, w.t + .08, mat(0xff0000, { visible: false }), cx, o.y0 + h / 2, 0, false); target.userData.pickOnly = true;
        if (kind === 'opening') continue;
        if (kind === 'arch' || kind === 'win_arched') { const r = width / 2, spring = Math.max(o.y0, o.y1 - r), arc = mesh(new THREE.TorusGeometry(r, .045, 6, 24, Math.PI), kind === 'arch' ? trim : dark); arc.position.set(cx, spring, 0); arc.scale.y = Math.max(.1, (o.y1 - spring) / r);
          for (const u of [o.u0, o.u1]) on0(.08, spring - o.y0, t, kind === 'arch' ? trim : dark, u, o.y0, 0); if (kind === 'win_arched') { box(width, spring - o.y0, .02, glass, cx, (o.y0 + spring) / 2, 0); on0(.05, spring - o.y0, .06, dark, cx, o.y0, 0); box(width, .06, t, dark, cx, o.y0, 0); } continue; }
        for (const u of [o.u0 + .035, o.u1 - .035]) on0(.07, h, t, dark, u, o.y0, 0);
        box(width, .08, t, dark, cx, o.y1 - .04, 0);
        if (kind === 'viewpanel') { const alu = mat(0xb9c1c6, { metalness: .75, roughness: .3 }); box(width, .05, t, alu, cx, o.y0 + .025, 0); box(width, .05, t, alu, cx, o.y1 - .025, 0); for (const u of [o.u0 + .025, o.u1 - .025]) on0(.05, h, t + .004, alu, u, o.y0, 0); box(width - .08, h - .08, .02, glass, cx, o.y0 + h / 2, 0); continue; }
        if (!o.door) {
          box(width, .06, t, dark, cx, o.y0 + .03, 0); box(width + .24, .07, w.t + .22, trim, cx, o.y0 - .035, -inward * .05);
          box(width - .08, h - .08, .02, kind === 'vent' ? mat(0x59666d) : glass, cx, o.y0 + h / 2, 0);
          const n = kind === 'vent' ? 0 : Math.max(2, Math.round(width / .75)); for (let i = 1; i < n; i++) on0(.045, h - .08, .06, dark, o.u0 + width * i / n, o.y0 + .04, 0);
          if (kind === 'vent') for (let i = 1; i < 4; i++) box(width, .035, .08, dark, cx, o.y0 + h * i / 4, 0);
          if (kind === 'win_wood') for (const k of [-1, 1]) { const piv = new THREE.Group(); piv.position.set(k < 0 ? o.u0 : o.u1, o.y0, -inward * (w.t / 2 + .02)); piv.rotation.y = -k * inward * 2.1; inside(piv, () => on0(width / 2, h, .035, wood, -k * width / 4, 0, 0)); }
          continue;
        }
        if (kind === 'shutter') { const open = h * .62; for (let y = o.y0 + open; y < o.y1 - .06; y += .11) box(width - .1, .1, .04, mat(0x9aa3a9, { metalness: .6, roughness: .45 }), cx, y, 0); box(width + .1, .28, w.t + .16, mat(0x596268), cx, o.y1 + .08, 0); continue; }
        if (kind === 'sliding') { for (const [x, z] of [[o.u0 + width * .27, -.03], [o.u0 + width * .52, .04]]) { box(width * .48, h - .1, .02, glass, x, o.y0 + h / 2, z); for (const k of [-1, 1]) on0(.05, h - .1, .04, dark, x + k * width * .24, o.y0 + .02, z); } continue; }
        const leaves = SOLIDGLASS.includes(kind) && kind !== 'door' ? 2 : 1, lw = (width - .1) / leaves, glazed = kind === 'main' || (kind === 'double' && !interior);
        for (let i = 0; i < leaves; i++) {
          const k = i ? -1 : 1, piv = new THREE.Group(); piv.position.set(i ? o.u1 - .05 : o.u0 + .05, o.y0, 0); piv.rotation.y = -k * inward * (kind === 'main' ? 1.15 : .9);
          inside(piv, () => { if (glazed) { box(lw, h - .12, .025, glass, k * lw / 2, (h - .1) / 2, 0); for (const x of [.02, lw - .02]) on0(.05, h - .12, .05, dark, k * x, 0, 0); for (const y of [.05, h - .14]) box(lw, .08, .05, dark, k * lw / 2, y, 0); box(.03, .35, .09, mat(0xc9ced2, { metalness: .8, roughness: .25 }), k * (lw - .14), 1.05, 0); }
            else { on0(lw, h - .1, .045, wood, k * lw / 2, 0, 0); box(.14, .04, .1, mat(0xc9ced2, { metalness: .8, roughness: .25 }), k * (lw - .14), 1.0, 0); } });
        }
      }
    });
  }

  // ---------- furniture ----------
  function furnishing(f, index) {
    const g = new THREE.Group(); g.position.set(f.x, f.y + P + .012, f.z); g.rotation.y = f.rot * D2R;
    const { w, d } = f, h = f.h;
    const wood = mat(0x9a6a41, { roughness: .6 }), pale = mat(0xd8cdb8), metal = mat(0xb8bec3, { metalness: .65, roughness: .35 }), dark = mat(0x3d454c), white = mat(0xf5f6f7, { roughness: .35 }), cloth = mat(0x6f7f8c), soft = mat(0xe8e4da), red = mat(0xa8433a), green = mat(0x4d8a45), blue = mat(0x2f6d86, { roughness: .4, metalness: .35 });
    const b = (bw, bh, bd, m, x, y, z) => on0(bw, bh, bd, m, x, y, z);
    const legs = (lw, ld, top, m = dark) => { for (const i of [-1, 1]) for (const j of [-1, 1]) b(.05, top, .05, m, i * (lw / 2 - .06), 0, j * (ld / 2 - .06)); };
    const chair = (x, z, face, m = cloth) => { b(.44, .06, .44, m, x, .42, z); b(.04, .42, .04, dark, x, 0, z); b(.44, .42, .05, m, x + Math.sin(face) * -.2, .46, z + Math.cos(face) * -.2).rotation.y = face; };
    inside(g, () => tagged(f.auto ? { t: 'auto', i: index, level: f.level } : { t: 'item', id: f.id }, () => {
      switch (f.type) {
        case 'table2': b(w * .5, .05, d, wood, 0, .72, 0); legs(w * .5, d, .72); chair(-w * .38, 0, Math.PI / 2); chair(w * .38, 0, -Math.PI / 2); break;
        case 'table4': case 'table6': { const n = f.type === 'table6' ? 3 : 2; b(w * .66, .05, d * .52, wood, 0, .72, 0); legs(w * .66, d * .52, .72); for (let i = 0; i < n; i++) { const x = -w * .33 + w * .66 * (i + .5) / n; chair(x, d * .38, Math.PI); chair(x, -d * .38, 0); } break; }
        case 'round': cyl(w * .32, w * .32, .05, soft, 0, .74, 0, 24); cyl(.06, .2, .72, dark, 0, .36, 0); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; chair(Math.sin(a) * w * .41, Math.cos(a) * w * .41, a + Math.PI); } break;
        case 'chairs': { const n = Math.max(2, Math.round(w / .6)); for (let i = 0; i < n; i++) chair(-w / 2 + w * (i + .5) / n, 0, Math.PI, red); break; }
        case 'stool': for (let i = 0; i < 4; i++) { const x = -w / 2 + w * (i + .5) / 4; cyl(.17, .17, .06, wood, x, h, 0); cyl(.03, .03, h, metal, x, h / 2, 0, 8); } break;
        case 'counter': case 'reception': b(w, h - .06, d * .8, f.type === 'reception' ? wood : pale, 0, 0, 0); b(w + .08, .06, d, dark, 0, h - .06, 0); if (f.type === 'reception') { b(.5, .32, .04, dark, 0, h + .02, -.1); chair(0, -d * .8, 0); } break;
        case 'sofa': case 'armchair': b(w, .38, d, cloth, 0, .05, 0); b(w, .45, d * .26, cloth, 0, .4, -d * .37); for (const k of [-1, 1]) b(.16, .22, d, cloth, k * (w / 2 - .08), .4, 0); break;
        case 'coffee': case 'dresser': b(w, .05, d, wood, 0, h - .05, 0); legs(w, d, h - .05); break;
        case 'tv': b(w, .45, d, wood, 0, 0, 0); b(w * .7, .62, .05, dark, 0, .6, -d * .2); break;
        case 'bench': b(w, .07, d, wood, 0, .42, 0); legs(w, d, .42); break;
        case 'ttable': b(w, .03, d, mat(0x1f4e8c, { roughness: .9 }), 0, h - .03, 0); b(.02, .004, d, white, 0, h, 0); for (const k of [-1, 1]) { b(.02, .004, d, white, k * (w / 2 - .01), h, 0); b(w, .004, .02, white, 0, h, k * (d / 2 - .01)); } b(w + .3, .15, .012, dark, 0, h, 0); legs(w - .2, d - .6, h - .03); break;
        case 'bed': case 'bed1': b(w, .3, d, wood, 0, .08, 0); b(w - .08, .18, d - .12, white, 0, .36, 0); b(w - .06, .06, d * .55, cloth, 0, .53, d * .2); b(w, .95, .08, wood, 0, .08, -d / 2 + .04); for (const k of f.type === 'bed' ? [-1, 1] : [0]) b(.55, .1, .34, white, k * w * .24, .54, -d * .34); break;
        case 'wardrobe': b(w, h, d, wood, 0, 0, 0); b(.02, h - .2, .02, dark, 0, .1, d / 2 + .01); break;
        case 'desk': b(w, .05, d * .55, pale, 0, .72, -d * .2); legs(w, d * .55, .72); b(.55, .34, .03, dark, 0, .86, -d * .35); b(.12, .12, .08, dark, 0, .75, -d * .35); chair(0, d * .22, Math.PI, cloth); break;
        case 'conference': b(w * .72, .06, d * .55, wood, 0, .72, 0); legs(w * .6, d * .4, .72); for (let i = 0; i < 4; i++) { const x = -w * .27 + i * w * .18; chair(x, d * .4, Math.PI, cloth); chair(x, -d * .4, 0, cloth); } break;
        case 'shelf': case 'rack': { const post = f.type === 'rack' ? blue : wood; for (const i of [-1, 1]) for (const j of [-1, 1]) b(.07, h, .07, post, i * (w / 2 - .04), 0, j * (d / 2 - .04)); for (let y = .15; y < h; y += f.type === 'rack' ? .9 : .5) { b(w, .05, d, f.type === 'rack' ? red : wood, 0, y, 0); for (let i = 0; i < 3; i++) if ((i + Math.round(y * 3)) % 3) b(w * .24, .34, d * .7, i % 2 ? mat(0xc29a63) : soft, -w * .3 + i * w * .3, y + .05, 0); } break; }
        case 'stove': case 'dum': b(w, h - .15, d, metal, 0, 0, 0); for (const x of f.type === 'dum' ? [0] : [-w * .28, 0, w * .28]) { cyl(f.type === 'dum' ? .42 : .17, f.type === 'dum' ? .34 : .15, f.type === 'dum' ? .5 : .2, metal, x, h + (f.type === 'dum' ? .1 : -.05), 0, 18); } break;
        case 'sink': b(w, h - .05, d, metal, 0, 0, 0); b(w * .7, .06, d * .65, dark, 0, h - .08, 0); cyl(.02, .02, .3, metal, 0, h + .1, -d * .35, 8); break;
        case 'prep': case 'workbench': b(w, .06, d, f.type === 'prep' ? metal : wood, 0, h - .06, 0); legs(w, d, h - .06, metal); b(w * .9, .04, d * .8, metal, 0, .25, 0); break;
        case 'fridge': b(w, h, d, white, 0, 0, 0); b(.03, h * .5, .05, dark, .1, h * .35, d / 2 + .02); break;
        case 'hood': b(w, .3, d, metal, 0, 2.0, 0); b(.35, 1, .35, metal, 0, 2.3, 0); break;
        case 'wc': b(w * .8, .38, d * .55, white, 0, 0, d * .1); cyl(w * .42, w * .3, .06, white, 0, .41, d * .12, 16); b(w, .5, d * .25, white, 0, .35, -d * .36); break;
        case 'basin': b(.1, h - .1, .1, white, 0, 0, -d * .2); b(w, .12, d, white, 0, h - .12, 0); b(w * .8, .5, .02, mat(0xbcd7e2, { metalness: .8, roughness: .1 }), 0, 1.15, -d / 2); break;
        case 'urinal': b(w, .55, d, white, 0, .55, 0); break;
        case 'shower': b(w, .04, d, metal, 0, 0, 0); b(.03, 2, d, glassMat(), w / 2, 0, 0); cyl(.1, .1, .03, metal, -w * .3, 2, -d * .3); break;
        case 'pallet': b(w, .14, d, wood, 0, 0, 0); b(w * .9, h * .8, d * .9, mat(0xc29a63), 0, .14, 0); break;
        case 'machine': b(w, h * .55, d, mat(0x2f7d86, { metalness: .4, roughness: .4 }), 0, 0, 0); b(w * .45, h * .45, d * .7, metal, -w * .2, h * .55, 0); b(.3, .4, .06, dark, w * .35, h * .65, d * .35); break;
        case 'gondola': b(w, .1, d, dark, 0, 0, 0); b(w, h, .05, soft, 0, 0, 0); for (let y = .35; y < h; y += .38) { b(w, .03, d, metal, 0, y, 0); for (let i = 0; i < 5; i++) b(w * .12, .2, d * .3, i % 3 ? cloth : red, -w * .38 + i * w * .19, y + .03, (i % 2 ? .25 : -.25) * d); } break;
        case 'mannequin': cyl(w * .4, w * .4, .5, soft, 0, .25, 0, 20); cyl(.1, .18, .8, cloth, 0, .95, 0); break;
        case 'stage': b(w, h, d, wood, 0, 0, 0); b(w * .96, .03, .08, red, 0, h, d / 2 - .06); break;
        case 'altar': b(w, h * .7, d, wood, 0, 0, 0); b(w * .5, h * .3, d * .5, mat(0xd8a93a, { metalness: .7, roughness: .3 }), 0, h * .7, -d * .15); break;
        case 'mat': for (let i = 0; i < 4; i++) b(w * .18, .03, d, mat(i % 2 ? 0xb9794a : 0x4a8a7a), -w * .38 + i * w * .25, 0, 0); break;
        case 'car': { const body = mat([0xf2f2f2, 0x9e1f2b, 0x2d3740, 0x1f6f9f][Math.abs(Math.round(f.x + f.z)) % 4], { roughness: .3, metalness: .45 }); b(w * .9, .55, d * .94, body, 0, .32, 0); b(w * .82, .5, d * .48, mat(0x24333d, { roughness: .15, metalness: .5 }), 0, .87, -d * .04); b(w * .84, .07, d * .4, body, 0, 1.37, -d * .05); for (const i of [-1, 1]) for (const j of [-1, 1]) { const o = cyl(.32, .32, .22, dark, i * w * .43, .32, j * d * .31); o.rotation.z = Math.PI / 2; } break; }
        case 'bike': b(.24, .35, d * .65, red, 0, .45, 0); b(.6, .05, .05, dark, 0, 1, -d * .3); b(.3, .1, .5, dark, 0, .8, d * .1); for (const j of [-1, 1]) { const o = cyl(.3, .3, .1, dark, 0, .3, j * d * .34); o.rotation.z = Math.PI / 2; } break;
        case 'plant': cyl(w * .35, w * .25, .45, mat(0xb9663f), 0, .22, 0); { const o = mesh(new THREE.IcosahedronGeometry(w * .45, 1), green); o.position.y = .78; o.scale.y = 1.2; } break;
        case 'tree': cyl(.08, .12, 1.4, wood, 0, .7, 0); { const o = mesh(new THREE.IcosahedronGeometry(w * .5, 1), green); o.position.y = 1.9; } break;
        case 'rug': b(w, .015, d, red, 0, 0, 0); break;
        case 'person': person3(0, 0, 0x33586b); break;
        case 'wc_in': { b(w, h * .7, d, white, 0, 0, 0); b(w * .34, .02, d * .66, dark, 0, h * .7, -d * .04); for (const k of [-1, 1]) b(w * .24, .03, d * .38, soft, k * w * .33, h * .7, 0); cyl(w * .17, w * .17, .03, dark, 0, h * .7, d * .28, 16); b(.12, .55, .08, white, 0, 0, -d / 2 - .02); break; }
        case 'cubicle': { const p = mat(0x9fb4bd, { roughness: .5 }); for (const k of [-1, 1]) b(.04, h - .15, d, p, k * (w / 2 - .02), .15, 0); b(w * .3, h - .15, .04, p, -w * .34, .15, d / 2); { const piv = b(w * .64, h - .15, .035, mat(0x6d8793), w * .18, .15, d / 2 + .1); piv.rotation.y = .3; } b(w * .38, .38, d * .32, white, 0, 0, -d * .22); cyl(w * .2, w * .15, .05, white, 0, .41, -d * .18, 16); b(w * .42, .35, .16, white, 0, .45, -d / 2 + .1); break; }
        case 'basin_ct': case 'trough': { const k = Math.max(2, Math.round(w / .75)), slabT = f.type === 'trough' ? .2 : .06; b(w, slabT, d, f.type === 'trough' ? metal : dark, 0, h - slabT, 0); if (f.type === 'basin_ct') { b(w - .1, h - .45, .04, wood, 0, .38, d / 2 - .1); b(w, .8, .02, mat(0xbcd7e2, { metalness: .8, roughness: .1 }), 0, h + .25, -d / 2); } else legs(w, d, h - slabT, metal); for (let i = 0; i < k; i++) { const x = -w / 2 + w * (i + .5) / k; if (f.type === 'basin_ct') cyl(d * .3, d * .22, .09, white, x, h + .045, .02, 20); cyl(.016, .016, .24, metal, x, h + .12, -d * .36, 8); b(.03, .03, .14, metal, x, h + .22, -d * .3); } break; }
        case 'mirror': b(w, h, .03, dark, 0, 0, -.005); b(w - .06, h - .06, .02, mat(0xcfe6ee, { metalness: .9, roughness: .06 }), 0, .03, .02); break;
        case 'geyser': { cyl(w * .48, w * .48, h, white, 0, h / 2, 0, 20); cyl(.02, .02, .4, metal, -w * .2, -.2, 0, 8); cyl(.02, .02, .4, red, w * .2, -.2, 0, 8); break; }
        case 'grabbar': b(w, .045, .045, metal, 0, 0, d * .2); for (const k of [-1, 1]) b(.045, .045, d * .6, metal, k * (w / 2 - .03), 0, -d * .1); break;
        case 'trap': cyl(w / 2, w / 2, .012, metal, 0, .008, 0, 20); cyl(w * .3, w * .3, .006, dark, 0, .018, 0, 20); break;
        case 'oh_tank': case 'tank_stand': { const stand = f.type === 'tank_stand', th = stand ? Math.min(1.6, h * .45) : h, base = h - th; if (stand) { for (const i of [-1, 1]) for (const j of [-1, 1]) b(.08, base, .08, blue, i * w * .42, 0, j * d * .42); for (let y = base * .5; y <= base + .01; y += base * .5) { for (const j of [-1, 1]) { b(w * .86, .06, .06, blue, 0, y - .06, j * d * .42); b(.06, .06, d * .86, blue, j * w * .42, y - .06, 0); } } b(w, .06, d, metal, 0, base, 0); } const body = mat(0x23282c, { roughness: .55 }), r = Math.min(w, d) * .47; cyl(r, r, th * .88, body, 0, base + th * .44 + .06, 0, 24); cyl(r * .35, r, th * .12, body, 0, base + th * .94 + .06, 0, 24); for (const k of [.2, .45, .7]) cyl(r * 1.025, r * 1.025, .035, body, 0, base + th * k, 0, 24); break; }
        case 'sump': case 'septic': case 'grease': case 'chamber': case 'rainpit': { const lid = mat(f.type === 'rainpit' ? 0x7e8f86 : 0x9a9a94, { roughness: .9 }); b(w, h, d, lid, 0, 0, 0); const k = f.type === 'septic' ? 3 : 1; for (let i = 0; i < k; i++) { const x = -w / 2 + w * (i + .5) / k, r = Math.min(w / k, d) * .28; cyl(r, r, .03, dark, x, h + .01, 0, 20); cyl(r * .75, r * .75, .035, mat(0x565d62), x, h + .015, 0, 20); } break; }
        case 'soakpit': cyl(w / 2, w / 2, h, mat(0x9a9a94, { roughness: .9 }), 0, h / 2, 0, 24); cyl(w * .36, w * .36, .02, mat(0x6d6254), 0, h + .01, 0, 24); break;
        case 'draingrate': b(w, h * .5, d, dark, 0, 0, 0); for (let x = -w / 2 + .05; x < w / 2; x += .09) b(.025, h * .5, d * .9, metal, x, h * .5, 0); break;
        case 'pump': b(w, .06, d, dark, 0, 0, 0); { const o = cyl(d * .38, d * .38, w * .55, blue, -w * .12, .06 + d * .4, 0, 18); o.rotation.z = Math.PI / 2; } b(w * .28, h * .75, d * .7, metal, w * .3, .06, 0); cyl(.04, .04, h * .5, metal, w * .3, h, 0, 8); break;
        case 'ro': b(w, .08, d, dark, 0, 0, 0); for (let i = 0; i < 3; i++) cyl(.13, .13, h * .85, i === 1 ? blue : metal, -w * .32 + i * w * .26, .08 + h * .425, -d * .1, 16); b(w * .18, h * .45, d * .6, white, w * .38, .4, 0); break;
        case 'tap': cyl(.04, .05, h, metal, 0, h / 2, 0, 10); b(.04, .04, .16, metal, 0, h - .06, .08); b(w * 2, .05, d * 2, mat(0x9a9a94), 0, 0, .1); break;
        case 'downpipe': case 'hopper': { const pm = mat(0x8b9399, { metalness: .4, roughness: .45 }); cyl(w * .32, w * .32, h, pm, 0, h / 2, 0, 12); for (let y = .6; y < h; y += 1.2) b(w, .04, d * .8, dark, 0, y, -d * .1); if (f.type === 'hopper') { const o = cyl(w * .6, w * .3, .35, pm, 0, h - .1, 0, 4); o.rotation.y = Math.PI / 4; } else { const o = cyl(w * .32, w * .32, .3, pm, 0, .1, .1, 12); o.rotation.x = Math.PI / 2.6; } break; }
        case 'turbo': { cyl(w * .3, w * .34, h * .3, metal, 0, h * .15, 0, 16); const o = mesh(new THREE.SphereGeometry(w * .48, 18, 12, 0, Math.PI * 2, 0, Math.PI * .72), metal); o.position.y = h * .58; o.scale.y = h * .75 / w; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6, fin = b(.025, h * .42, .12, dark, Math.sin(a) * w * .46, h * .38, Math.cos(a) * w * .46); fin.rotation.y = a + .5; } break; }
        case 'chimney': cyl(w * .28, w * .28, h * .84, metal, 0, h * .42, 0, 16); cyl(w * .5, w * .32, h * .08, dark, 0, h * .96, 0, 16); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; b(.02, h * .12, .02, dark, Math.sin(a) * w * .26, h * .82, Math.cos(a) * w * .26); } break;
        case 'ridgevent': b(w, h * .55, d * .6, metal, 0, 0, 0); b(w + .1, .05, d, dark, 0, h * .8, 0); for (let x = -w / 2 + .1; x < w / 2; x += .2) b(.04, h * .55, d * .62, dark, x, 0, 0); break;
        case 'sink3': b(w, h - .05, d, metal, 0, 0, 0); for (let i = 0; i < 3; i++) { const x = -w / 3 + i * w / 3; b(w * .26, .06, d * .62, dark, x, h - .08, .03); cyl(.018, .018, .3, metal, x, h + .1, -d * .36, 8); } b(w, .3, .03, metal, 0, h - .05, -d / 2); break;
        case 'tandoor': cyl(w * .42, w * .5, h, mat(0xa4603c, { roughness: .85 }), 0, h / 2, 0, 20); cyl(w * .22, w * .22, .03, dark, 0, h + .01, 0, 20); break;
        case 'freezer': b(w, h - .08, d, white, 0, 0, 0); for (const k of [-1, 1]) { b(w * .47, .08, d, metal, k * w * .25, h - .08, 0); b(w * .2, .03, .04, dark, k * w * .25, h - .12, d / 2 + .02); } break;
        case 'coldroom': { const panel = mat(0xe9eef0, { roughness: .5 }); b(w, h, d, panel, 0, 0, 0); b(w * .4, h * .82, .05, metal, -w * .15, 0, d / 2 + .02); b(.05, .35, .06, dark, -w * .02, h * .4, d / 2 + .06); b(w * .35, h * .16, .25, dark, w * .25, h, 0); for (let x = -w / 2 + .6; x < w / 2; x += .6) b(.015, h, .01, metal, x, 0, -d / 2 - .006); break; }
        case 'grinder': b(w, h * .4, d, metal, 0, 0, 0); cyl(w * .36, w * .3, h * .5, metal, 0, h * .68, 0, 20); cyl(w * .28, w * .28, .02, dark, 0, h * .93, 0, 20); break;
        case 'lpg': for (let i = 0; i < 4; i++) { const x = -w * .375 + i * w * .25, r = Math.min(d * .46, w * .11); cyl(r, r, h * .78, red, x, h * .39, 0, 18); cyl(r * .45, r, h * .1, red, x, h * .83, 0, 18); cyl(r * .5, r * .5, h * .08, dark, x, h * .92, 0, 12); } b(w, .03, .03, metal, 0, h, -d * .3); break;
        case 'tube': b(w, h * .6, d, white, 0, h * .4, 0); b(w * .94, h * .5, d * .5, mat(0xfdfbe8, { emissive: 0xfff4c4, emissiveIntensity: .7 }), 0, 0, 0); break;
        case 'cfan': cyl(.02, .02, h * .7, metal, 0, h * .65, 0, 8); cyl(.13, .13, h * .3, white, 0, h * .18, 0, 16); for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3, blade = b(w * .42, .015, .13, white, Math.cos(a) * w * .28, h * .14, -Math.sin(a) * w * .28); blade.rotation.y = a; } break;
        case 'exfan': { b(w, h, d * .6, white, 0, 0, 0); const o = cyl(w * .4, w * .4, d * .7, dark, 0, h / 2, .01, 20); o.rotation.x = Math.PI / 2; const hub = cyl(w * .1, w * .1, d * .8, metal, 0, h / 2, .02, 10); hub.rotation.x = Math.PI / 2; break; }
        case 'dboard': b(w, h, d, mat(0xaeb6ac, { roughness: .6 }), 0, 0, 0); b(.015, h - .1, .015, dark, 0, .05, d / 2); b(.12, .12, .02, mat(0xe0b520), w * .25, h * .72, d / 2 + .01); break;
        case 'dg': b(w, .15, d, dark, 0, 0, 0); b(w * .96, h - .25, d * .96, mat(0x4f6b57, { metalness: .3, roughness: .5 }), 0, .15, 0); for (let i = 0; i < 7; i++) b(.05, h * .45, .02, dark, -w * .38 + i * .09, h * .3, d / 2); cyl(.07, .07, .5, dark, w * .35, h + .12, 0, 10); break;
        case 'pole': cyl(.05, .08, h, metal, 0, h / 2, 0, 10); b(.5, .06, .16, dark, .22, h - .06, 0); b(.34, .03, .12, mat(0xfdfbe8, { emissive: 0xfff4c4, emissiveIntensity: .8 }), .26, h - .09, 0); break;
        case 'sign': for (const k of [-1, 1]) b(.12, h * .6, .12, metal, k * w * .3, 0, 0); b(w, h * .4, d * .6, mat(0xd71921), 0, h * .6, 0); b(w * .86, h * .16, d * .62, white, 0, h * .72, 0); break;
        case 'bollard': cyl(w * .4, w * .45, h, mat(0x343a3f), 0, h / 2, 0, 14); cyl(w * .43, w * .43, .08, mat(0xe0b520), 0, h * .82, 0, 14); break;
        case 'bins': for (let i = 0; i < 2; i++) { const x = -w * .25 + i * w * .5; b(w * .42, h - .08, d, i ? blue : green, x, 0, 0); b(w * .46, .08, d + .05, dark, x, h - .08, 0); } break;
        default: b(w, h, d, soft, 0, 0, 0);
      }
    }));
  }
  function person3(x, z, col, y = 0) { const m = mat(col, { roughness: .7 }); cyl(.14, .1, .75, mat(0x2a2f36), x, y + .38, z, 8); cyl(.2, .15, .65, m, x, y + 1.08, z, 10); const h = mesh(new THREE.SphereGeometry(.13, 12, 10), mat(0xc99a78)); h.position.set(x, y + 1.56, z); }

  // ---------- stairs and lifts ----------
  function stair(q) {
    const grp = new THREE.Group(); grp.position.set(q.x, q.y + P, q.z); grp.rotation.y = q.kind === 'spiral' ? 0 : q.rot * D2R;
    if (q.kind && q.kind !== 'dog') { const tread = mat(0x8f969c, { roughness: .55, metalness: .3 }), steel = mat(0x2a3035, { metalness: .5, roughness: .45 }); inside(grp, () => ({ straight, spiral, escalator })[q.kind](q, tread, steel)); return; }
    const { w, d, rise } = q, fw = w / 2 - .08, land = Math.min(1.2, d * .3), run = d - land, n = Math.max(4, Math.ceil(rise / 2 / .175)), tread = mat(0x8f969c, { roughness: .55, metalness: .3 }), steel = mat(0x2a3035, { metalness: .5, roughness: .45 });
    inside(grp, () => {
      for (let i = 0; i < n; i++) { const k = (i + 1) / n; box(fw, .06, run / n + .03, tread, -w / 4, rise / 2 * k - .03, d / 2 - run * (i + .5) / n); box(fw, .06, run / n + .03, tread, w / 4, rise / 2 + rise / 2 * k - .03, -d / 2 + land + run * (i + .5) / n); }
      box(w, .12, land, tread, 0, rise / 2 - .06, -d / 2 + land / 2);
      for (const x of [-w / 2 + .04, -.06]) beam([x, 0, d / 2], [x, rise / 2 - .12, -d / 2 + land], .06, .22, steel);
      for (const x of [.06, w / 2 - .04]) beam([x, rise / 2 - .12, -d / 2 + land], [x, rise - .12, d / 2], .06, .22, steel);
      for (const [x, a, b] of [[-.07, [0, d / 2], [rise / 2, -d / 2 + land]], [.07, [rise / 2, -d / 2 + land], [rise, d / 2]]]) { beam([x, a[0] + .95, a[1]], [x, b[0] + .95, b[1]], .05, .05, steel); for (let i = 0; i <= 4; i++) { const k = i / 4, y = a[0] + (b[0] - a[0]) * k; on0(.03, .95, .03, steel, x, y, a[1] + (b[1] - a[1]) * k); } }
    });
  }
  function straight({ w, d, rise }, tread, steel) {
    const n = stairSteps('straight', rise, w, d).n;
    for (let i = 0; i < n; i++) box(w - .1, .06, d / n + .03, tread, 0, rise * (i + 1) / n - .03, d / 2 - d * (i + .5) / n);
    for (const x of [-w / 2 + .04, w / 2 - .04]) { beam([x, 0, d / 2], [x, rise - .12, -d / 2], .06, .22, steel); beam([x, .95, d / 2], [x, rise + .95, -d / 2], .05, .05, steel); for (let i = 0; i <= 6; i++) on0(.03, .95, .03, steel, x, rise * i / 6, d / 2 - d * i / 6); }
  }
  function spiral({ w, d, rise }, tread, steel) {
    const n = stairSteps('spiral', rise, w, d).n, r = Math.min(w, d) / 2, at = (a, k, y) => [Math.cos(a) * r * k, y, Math.sin(a) * r * k];
    cyl(.09, .09, rise + 1, steel, 0, (rise + 1) / 2, 0);
    for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, b = (i + 1.08) / n * Math.PI * 2, y = rise * (i + 1) / n;
      poly([at(a, .1, y), at(a, 1, y), at(b, 1, y), at(b, .1, y)], tread); on0(.03, .95, .03, steel, ...at((a + b) / 2, .97, y));
      beam(at((a + b) / 2, .97, y + .95), at((a + b) / 2 + Math.PI * 2 / n, .97, y + .95 + rise / n), .05, .05, steel); }
  }
  function escalator({ w, d, rise }, tread, steel) {
    const flat = Math.min(1, d * .12), a = [0, 0, d / 2], b = [0, 0, d / 2 - flat], c = [0, rise, -d / 2 + flat], e = [0, rise, -d / 2], n = Math.max(6, Math.round(rise / .2));
    box(w - .3, .08, flat, tread, 0, .02, d / 2 - flat / 2); box(w - .3, .08, flat, tread, 0, rise - .04, -d / 2 + flat / 2);
    for (let i = 0; i < n; i++) box(w - .3, .09, (d - 2 * flat) / n + .04, tread, 0, rise * (i + 1) / n - .05, b[2] - (d - 2 * flat) * (i + .5) / n);
    for (const x of [-w / 2 + .08, w / 2 - .08]) for (const [p, q] of [[a, b], [b, c], [c, e]]) {
      beam([x, p[1] - .22, p[2]], [x, q[1] - .22, q[2]], .14, .5, steel); beam([x, p[1] + 1, p[2]], [x, q[1] + 1, q[2]], .09, .07, steel);
      poly([[x, p[1] + .05, p[2]], [x, q[1] + .05, q[2]], [x, q[1] + .96, q[2]], [x, p[1] + .96, p[2]]], glassMat(), false); }
  }
  // fins, ledges, curtain wall, bands or slats on the faces of the main building
  function facade(s, g) {
    const colour = mat(parseInt(s.facade.colour.slice(1), 16), { roughness: .5, metalness: .25 }), glass = glassMat();
    for (const p of facadeParts(s, M.levels.slice(0, M.nMain).map(l => l.y), g.eave).parts) {
      const f = sideFrame(s, p.side), u = (p.u0 + p.u1) / 2, out = .13 + p.out + p.deep / 2;
      const o = box(p.u1 - p.u0, p.y1 - p.y0, p.deep, p.fill === 'glass' ? glass : colour, f.o[0] + f.t[0] * u + f.n[0] * out, P + (p.y0 + p.y1) / 2, f.o[1] + f.t[1] * u + f.n[1] * out, p.fill !== 'glass'); o.rotation.y = Math.atan2(-f.t[1], f.t[0]);
    }
  }
  function lift(l) {
    const grp = new THREE.Group(); grp.position.set(l.x, l.y0 + P, l.z); grp.rotation.y = l.rot * D2R;
    const H = l.y1 - l.y0, steel = mat(0x2a3035, { metalness: .5 });
    inside(grp, () => { for (const i of [-1, 1]) for (const j of [-1, 1]) on0(.1, H, .1, steel, i * l.w / 2, 0, j * l.d / 2);
      for (const [x, z, a, b] of [[0, -l.d / 2, l.w, .03], [-l.w / 2, 0, .03, l.d], [l.w / 2, 0, .03, l.d]]) on0(a, H, b, glassMat(), x, 0, z);
      on0(l.w - .3, 2.25, l.d - .3, mat(0xc9ced2, { metalness: .7, roughness: .3 }), 0, .02, -.03);
      for (let i = l.from; i <= l.to; i++) { const y = M.levels[i].y - l.y0; box(l.w, .12, .12, steel, 0, y + 2.4, l.d / 2); for (const k of [-1, 1]) on0(l.w * .3, 2.2, .05, mat(0x9aa1a7, { metalness: .7, roughness: .35 }), k * l.w * .17, y, l.d / 2 - .02); } });
  }

  // ---------- labels and north ----------
  function label(text, x, y, z, size) {
    const c = document.createElement('canvas'), q = c.getContext('2d'); c.width = 512; c.height = 96;
    q.fillStyle = 'rgba(10,10,10,.88)'; q.beginPath(); q.roundRect(4, 4, 504, 88, 44); q.fill(); q.fillStyle = '#d71921'; q.beginPath(); q.arc(52, 48, 11, 0, 7); q.fill();
    q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle'; let px = 46; do { q.font = `500 ${px}px 'Space Grotesk',system-ui,sans-serif`; px -= 3; } while (q.measureText(text).width > 390 && px > 18); q.fillText(text, 272, 50);
    const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; textures.push(tx);
    const m = new THREE.SpriteMaterial({ map: tx, depthTest: false, transparent: true }); mats.set('label' + mats.size, m); const o = new THREE.Sprite(m);
    o.scale.set(size, size * 96 / 512, 1); o.position.set(x, y, z); o.renderOrder = 10; parent.add(o);
  }
  // the road along the front of the plot
  function road(clear = 0) {
    const P0 = SITE.poly, a = P0[0], b = P0[1], len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 2) return;
    const tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len, cx = P0.reduce((q, p) => q + p[0], 0) / P0.length, cz = P0.reduce((q, p) => q + p[1], 0) / P0.length;
    let nx = -tz, nz = tx; if (nx * ((a[0] + b[0]) / 2 - cx) + nz * ((a[1] + b[1]) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
    const w = 7, ext = opt.island ? 2 : Math.max(60, len * 2), mx = (a[0] + b[0]) / 2 + nx * (w / 2 + 1 + clear), mz = (a[1] + b[1]) / 2 + nz * (w / 2 + 1 + clear), ang = -Math.atan2(tz, tx);
    const strip = (along, off, l, wide, y, m) => { const o = mesh(new THREE.BoxGeometry(l, .04, wide), m, false); o.position.set(mx + tx * along + nx * off, y, mz + tz * along + nz * off); o.rotation.y = ang; };
    strip(0, 0, len + ext * 2, w, -.05, mat(opt.night ? 0x1c1d20 : 0x55575a, { roughness: 1 }));
    const white = mat(0xe8e6df, { roughness: 1 }), n = Math.floor((len + ext * 2) / 4);
    for (let i = 0; i < n; i++) strip(-len / 2 - ext + 2 + i * 4, 0, 2, .14, -.02, white);
    for (const k of [-1, 1]) strip(0, k * (w / 2 + .12), len + ext * 2, .22, 0, mat(0xaaa69c));
  }
  function northMark(lift = 0) {
    const [x, z] = SITE.frame.toward(0), xs = SITE.poly.map(p => p[0]), zs = SITE.poly.map(p => p[1]), span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)), size = Math.max(1.6, span * .06);
    const cx = Math.max(...xs) + size * 1.3, cz = (Math.min(...zs) + Math.max(...zs)) / 2, y = SITE.height(cx, cz) + .15 + lift;
    const tip = [cx + x * size, y, cz + z * size], tail = [cx - x * size, y, cz - z * size], red = mat(0xd71921);
    beam(tail, tip, size * .1, .1, mat(0x222222)); const head = mesh(new THREE.ConeGeometry(size * .3, size * .6, 12), red); head.position.set(...tip); head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, 0, z).normalize());
  }

  // ---------- the model ----------
  function clear() {
    root.traverse(o => { o.geometry?.dispose(); }); for (const m of mats.values()) m.dispose(); for (const t of textures) t.dispose(); textures = []; mats = new Map(); sections = new Map(); layers = new Map(); tag = null; scene.remove(root); root = new THREE.Group(); scene.add(root); parent = root;
  }
  function build(s) {
    S = s; T.reseed(7); clear(); P = s.plinth;
    G = geom(s); const g = G, W = s.W, L = s.L, Y = y => y + P, zf = L / 2, zb = -L / 2, main = s.mainOn !== false;
    const sv = services(s, g, areas(s, g).roof); SITE = siteLayout(s, main ? sv : null); M = buildModel(s, g, SITE);
    const floor = opt.floor == null ? null : Math.min(opt.floor, M.levels.length - 1), cutting = floor != null;
    const solo = cutting && !!opt.solo; // solo: the chosen floor alone, set down on the ground
    // a cut view shows the chosen floor open from above, with everything over it removed
    const steel = mat(s.steelColor, { roughness: .45, metalness: .3 }), concrete = mat(0xa39c91, { roughness: .95 });
    const white = opt.style !== 'real';
    // a raised plot stands above the road; "below" opens the ground to show what is under it
    const raise = M.found.natural < M.found.ground ? M.found.ground - M.found.natural : 0, below = !!opt.below && !solo;
    // roads, water and neighbours, and a plot that sits below the ground outside
    const near = !opt.photo && !solo && !below && !opt.island ? aroundScene(s, SITE, raise) : null, pit = near?.drop || 0; NEAR = near;
    if (!opt.photo && !solo && below) on('ground', 0, () => { const edge = mat(0x8a6a48), line = (y, m, t) => SITE.poly.forEach((p, i) => { const q = SITE.poly[(i + 1) % SITE.poly.length]; beam([p[0], y, p[1]], [q[0], y, q[1]], t, t, m); }); line(0, edge, .09); if (raise) line(-raise, mat(0x6d7378), .06); });
    if (!opt.photo && !solo && !below) on('ground', 0, () => {
      const R = Math.max(Math.max(W, L, ...SITE.poly.map(([x, z]) => Math.hypot(x, z))) * 6, (near?.reach || 0) * 1.6);
      const low = SITE.terrain ? Math.min(0, ...SITE.poly.map(([x, z]) => SITE.height(x, z)), SITE.terrain.surf.min - SITE.terrain.datum) : 0;
      const ground = mat(opt.night ? 0x22261f : 0xc4c3b2, { roughness: 1 });
      if (raise && !SITE.terrain && !pit) { const shape = new THREE.Shape(SITE.poly.map(([x, z]) => new THREE.Vector2(x, -z))), side = mat(M.found.raised.find(g => g.name === 'Whole plot')?.retain ? 0x9a938a : 0x9a7b58, { roughness: 1 }), block = mesh(new THREE.ExtrudeGeometry(shape, { depth: raise, bevelEnabled: false }), [ground, side], false); block.rotation.x = -Math.PI / 2; block.position.y = low - raise - .06; block.receiveShadow = true; }
      if (opt.island) { // only the plot, as a slab, so that the picture can sit on a drawn sky
        const shape = new THREE.Shape(SITE.poly.map(([x, z]) => new THREE.Vector2(x, -z))), slab = mesh(new THREE.ExtrudeGeometry(shape, { depth: .5, bevelEnabled: false }), ground, false); slab.rotation.x = -Math.PI / 2; slab.position.y = low - (SITE.terrain ? .9 : .56); slab.receiveShadow = true; return; }
      let round = null;
      if (near?.holes.length) { const shape = new THREE.Shape(); shape.absarc(0, 0, R, 0, Math.PI * 2, false); for (const h of near.holes) shape.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z)))); round = new THREE.ShapeGeometry(shape, 72); }
      if (pit) slab(SITE.poly, [], -.06, .05, ground);
      const gr = mesh(round || new THREE.CircleGeometry(R, 72), ground, false); gr.rotation.x = -Math.PI / 2; gr.position.y = low - (SITE.terrain ? .4 : .06 + raise) + (pit ? pit + raise : 0); gr.receiveShadow = !SITE.terrain; gr.userData.far = true;
      if (SITE.terrain && opt.landscape) { const soil = mat(0x9a7b58, { roughness: 1 }), foot = gr.position.y;
        SITE.poly.forEach((p, i) => { const q = SITE.poly[(i + 1) % SITE.poly.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 1.5)); for (let j = 0; j < n; j++) { const a = [p[0] + (q[0] - p[0]) * j / n, p[1] + (q[1] - p[1]) * j / n], b = [p[0] + (q[0] - p[0]) * (j + 1) / n, p[1] + (q[1] - p[1]) * (j + 1) / n]; poly([[a[0], foot, a[1]], [b[0], foot, b[1]], [b[0], SITE.height(...b), b[1]], [a[0], SITE.height(...a), a[1]]], soil, false); } }); }
    });
    if (opt.landscape && !opt.photo && !solo && !below) on('out', 0, () => { const at = parent; outdoor({ mat, mesh, box, beam, add: o => at.add(o), count: () => at.children.length, raise: (n, y) => { for (let i = n; i < at.children.length; i++) at.children[i].position.y += y; } }, s, SITE, opt.night); });
    if (near) on('ground', 0, () => drawAround({ mat, mesh, box, beam, slab, poly }, near, { night: opt.night, features: opt.landscape }));
    if ((opt.landscape || !white) && !opt.noNorth && !solo) on('out', 0, () => northMark(pit));
    if (!white && !opt.photo && !SITE.terrain && SITE.real && opt.landscape && floor == null && !below) on('ground', 0, () => { if (near?.frontRoad) return; const n = parent.children.length; road(near?.slopeFront || 0); const lift = pit || -raise; if (lift) for (const o of parent.children.slice(n)) o.position.y += lift; });
    const shown = l => floor == null || (solo ? l === floor : l <= floor);

    // floors of the building and of separate blocks
    for (const q of M.slabs) {
      if (!shown(q.level) || below && q.ground) continue;
      const m = mat(0xffffff, { map: T.floorTex(q.mat), roughness: q.mat === 'epoxy' ? .3 : .75 });
      on('slab', q.level, () => { if (q.ground) slab(q.pts, [], q.y + P + .006, .02, m); else { slab(q.pts, q.holes, q.y + P, .13, mat(0xb4ada2)); slab(q.pts, q.holes, q.y + P + .008, .006, m); } });
      if (q.ground) on('found', 0, () => { if (q.main) { if (P > .02) slab(q.pts, [], P - .012, P - .012, concrete); } else { const top = q.y + P - .012, base = (q.base ?? 0) + P - .6; slab(q.pts, [], top, Math.max(.05, top - base), concrete); } });
    }
    if (main && P > .05 && !below) on('found', 0, () => { const w = Math.min(W * .5, 5); for (let i = 0, n = Math.ceil(P / .17); i < n; i++) on0(w, P * (n - i) / (n + 1), .3, mat(0xb2aa9d), 0, 0, zf + (s.canopy > 0 ? s.canopy : 0) + .15 + i * .3); });
    for (const q of M.rooms) if (!q.zone && q.inside && shown(q.level) && !(below && !q.level)) on('slab', q.level, () => slab(q.pts, M.slabs.find(a => a.main && a.level === q.level)?.holes.filter(h => h.some(([x, z]) => inRing(q.pts, x, z))) || [], q.y + P + .016, .006, mat(0xffffff, { map: T.floorTex(q.floor) })));

    // structural frame, drawn member by member in its real section
    if (main) {
      const rod = mat(0x39434a, { metalness: .4 }), light = mat(0xaeb7bd, { roughness: .45, metalness: .45 });
      for (const c of M.columns) {
        if (c.kind === 'room') continue;
        const levels = M.levels.slice(0, c.kind === 'placed' ? M.levels.length : M.nMain), tall = c.y1 - c.y0 || 1;
        const up = c.kind === 'post' ? [0, 0, 1] : c.kind === 'placed' ? [Math.cos((c.rot || 0) * D2R), 0, -Math.sin((c.rot || 0) * D2R)] : [1, 0, 0];
        const pickAs = c.kind === 'placed' ? { t: 'item', id: c.id } : { t: 'column', key: c.key };
        for (const lv of levels) { const a = Math.max(c.y0, lv.y), b = Math.min(c.y1, lv.top ? Infinity : lv.y + lv.h); if (b - a > .08 && shown(lv.i)) on('column', lv.i, () => tagged(pickAs, () => { const top = cutting && lv.i === floor ? Math.min(b, a + 1.35) : b; member([c.x, Y(a), c.z], [c.x, Y(top), c.z], c.sec, up, steel, (a - c.y0) / tall, (top - c.y0) / tall); })); }
        if (c.kind !== 'placed' && !solo) on('found', 0, () => tagged(pickAs, () => { box(c.w + .2, .05, c.d + .24, mat(0x55524d), c.x, Y(c.y0 + .025), c.z); if (!M.found.on) on0(.9, .22, .9, concrete, c.x, 0, c.z); }));
      }
      for (const b of M.beams) if (!solo && (floor == null || b.level <= floor)) on('beam', b.level, () => tagged({ t: 'steel', role: b.role }, () => member([b.a[0], Y(b.a[1]), b.a[2]], [b.b[0], Y(b.b[1]), b.b[2]], b.sec, [0, 1, 0], steel)));
      if (!cutting) on('rframe', 0, () => {
        for (const q of M.members) {
          if (q.kind === 'girt' && !opt.structure && !opt.xray) continue;
          const up = q.kind === 'purlin' && q.roll !== undefined ? [-Math.sin(q.roll), Math.cos(q.roll), 0] : q.kind === 'girt' ? (q.side === 'left' ? [-1, 0, 0] : q.side === 'right' ? [1, 0, 0] : [0, 0, q.side === 'front' ? 1 : -1]) : [0, 1, 0];
          const m = q.kind === 'brace' || q.kind === 'rbrace' ? rod : q.kind === 'purlin' || q.kind === 'girt' ? light : steel;
          const pickAs = q.kind === 'brace' ? { t: 'bay', side: q.side, bay: q.bay } : q.kind === 'custom' ? { t: 'member', id: q.id } : { t: 'steel', role: q.role };
          tagged(pickAs, () => member([q.a[0], Y(q.a[1]), q.a[2]], [q.b[0], Y(q.b[1]), q.b[2]], q.sec, up, m));
        }
        if (s.canopy > 0) for (const c of M.columns) if (c.kind === 'canopy') box(.01, .01, .01, steel, c.x, Y(c.y1), c.z);
      });
    }
    // the frame shared by the separate rooms: one column per joint
    if (!solo) {
      const light = mat(0xaeb7bd, { roughness: .45, metalness: .45 });
      for (const c of M.rframe.columns) {
        if (!shown(c.level)) continue;
        const pickAs = { t: 'column', key: c.key }, top = cutting && c.level === floor ? Math.min(c.y1, c.y0 + 1.35) : c.y1;
        on('column', c.level, () => tagged(pickAs, () => member([c.x, Y(c.y0), c.z], [c.x, Y(top), c.z], c.sec, [Math.cos(c.rot * D2R), 0, -Math.sin(c.rot * D2R)], steel)));
        if (!c.level) on('found', 0, () => tagged(pickAs, () => { box(c.w + .14, .03, c.d + .14, mat(0x55524d), c.x, Y(c.y0 + .018), c.z); const foot = -P - .02; if (!M.found.on) on0(.34, Math.max(.05, c.y0 - foot), .34, concrete, c.x, Y(foot), c.z); }));
      }
      if (!cutting) {
        for (const b of M.rframe.beams) if (shown(b.level)) on('beam', b.level, () => tagged({ t: 'rbeam', key: b.key }, () => member([b.a[0], Y(b.a[1]), b.a[2]], [b.b[0], Y(b.b[1]), b.b[2]], b.sec, [0, 1, 0], steel)));
        for (const q of M.rframe.members) if (shown(q.level)) on(q.kind === 'link' ? 'beam' : 'rframe', q.level, () => tagged(q.kind === 'link' ? { t: 'rlink', id: q.id } : { t: 'rframe', kind: q.kind }, () => member([q.a[0], Y(q.a[1]), q.a[2]], [q.b[0], Y(q.b[1]), q.b[2]], q.sec, [0, 1, 0], q.kind === 'pur' ? light : steel)));
      }
    }

    // footings, pedestals and tie beams, in the sizes entered
    if (!solo) on('found', 0, () => {
      const N = M.found, pad = mat(0xb0a89c, { roughness: .95 }), bed = mat(0x77716a, { roughness: 1 }), tie = mat(0x9d968b, { roughness: .95 });
      const block = (w, h, d, m, f, y) => { if (h > .004) { const o = box(w, h, d, m, f.x, Y(y) + h / 2, f.z); o.rotation.y = (f.rot || 0) * D2R; } };
      for (const f of N.footings) tagged({ t: 'footing', key: f.key }, () => { block(f.len + .2, N.pcc, f.wid + .2, bed, f, f.bottom - N.pcc); block(f.len, f.thk, f.wid, pad, f, f.bottom); block(f.ped, f.pedH, f.ped, concrete, f, f.bottom + f.thk); });
      for (const t of N.ties) tagged({ t: 'tie', key: t.key }, () => beam([t.a.x, Y(N.top - N.tieD / 2), t.a.z], [t.b.x, Y(N.top - N.tieD / 2), t.b.z], N.tieW, N.tieD, tie));
    });

    if (main && !opt.structure && !solo && !cutting && !opt.xray) on('open', 0, () => facade(s, g));
    // walls, doors and windows
    if (!opt.structure) for (const w of M.walls) { if (!shown(w.level)) continue; wall(s, w, cutting && w.level === floor ? 1.5 : null); }
    for (const q of M.stairs) if (shown(q.level) && !(cutting && q.level === floor && q.level === M.levels.length - 1)) on('stair', q.level, () => tagged(q.auto ? null : { t: 'item', id: q.id }, () => stair(q)));
    for (const l of M.lifts) if (solo ? l.from <= floor && l.to >= floor : shown(l.from)) on('stair', solo ? floor : l.from, () => tagged({ t: 'item', id: l.id }, () => lift(cutting ? { ...l, from: solo ? floor : l.from, y0: solo ? M.levels[floor].y : l.y0, to: Math.min(l.to, floor), y1: Math.min(l.y1, M.levels[floor].y + 1.5) } : l)));
    for (const r of M.ramps) if (shown(r.level)) on('stair', r.level, () => { const c = r.corners; tag = { t: 'item', id: r.id }; poly([[c[0][0], Y(r.y0) + .03, c[0][1]], [c[1][0], Y(r.y0) + .03, c[1][1]], [c[2][0], Y(r.y1), c[2][1]], [c[3][0], Y(r.y1), c[3][1]]], mat(0x9b9890)); tag = null; });
    for (const r of M.rails) if (shown(r.level) && !opt.structure) on('fit', r.level, () => { const m = mat(0x2a3035, { metalness: .5 }); for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], b = r.pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / 1.2)); beam([a[0], Y(r.y) + 1.05, a[1]], [b[0], Y(r.y) + 1.05, b[1]], .07, .06, m); for (let j = 0; j <= n; j++) on0(.04, 1.05, .04, m, a[0] + (b[0] - a[0]) * j / n, Y(r.y), a[1] + (b[1] - a[1]) * j / n); if (r.auto) poly([[a[0], Y(r.y) + .12, a[1]], [b[0], Y(r.y) + .12, b[1]], [b[0], Y(r.y) + .95, b[1]], [a[0], Y(r.y) + .95, a[1]]], glassMat(), false); } });
    for (const r of M.runs) if (shown(r.level) && !opt.structure) on('fit', r.level, () => tagged({ t: 'item', id: r.id }, () => {
      const [, colour] = PIPES[r.use], under = r.h < 0, m = mat(parseInt(colour.slice(1), 16), { roughness: .45, metalness: .2 }), y = r.y + P + (under ? .025 : r.h), t = Math.max(.035, r.dia / 1000);
      for (let i = 0; i + 1 < r.pts.length; i++) {
        const a = r.pts[i], z = r.pts[i + 1], A = [a[0], y, a[1]], Z = [z[0], y, z[1]];
        if (r.use === 'gutter') { beam([a[0], y - t * .3, a[1]], [z[0], y - t * .3, z[1]], t, t * .2, m); const len = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1, nx = -(z[1] - a[1]) / len * t / 2, nz = (z[0] - a[0]) / len * t / 2; for (const k of [-1, 1]) beam([a[0] + nx * k, y, a[1] + nz * k], [z[0] + nx * k, y, z[1] + nz * k], .02, t * .65, m); }
        else beam(A, Z, t, under ? .03 : t, m);
      }
      if (r.use !== 'gutter') for (const p of r.pts) box(t * 1.5, under ? .04 : t * 1.5, t * 1.5, m, p[0], y, p[1]);
    }));
    for (const p of M.paths) if (shown(p.level)) on(p.level ? 'fit' : 'out', p.level, () => { const outsideMain = !main || p.y < -.001, y = outsideMain ? p.y + P + .05 : p.y + P + .02; for (let i = 0; i < p.pts.length - 1; i++) { const a = p.pts[i], b = p.pts[i + 1], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / d * p.w / 2, (b[0] - a[0]) / d * p.w / 2]; poly([[a[0] + n[0], y + i * .0005, a[1] + n[1]], [b[0] + n[0], y, b[1] + n[1]], [b[0] - n[0], y, b[1] - n[1]], [a[0] - n[0], y, a[1] - n[1]]], mat(outsideMain ? 0xd6cbb8 : 0xc9b79a, { roughness: .9 }), false); if (i) { const o = cyl(p.w / 2, p.w / 2, .006, mat(outsideMain ? 0xd6cbb8 : 0xc9b79a), a[0], y - .002, a[1], 20); o.castShadow = false; } } });
    if (opt.furniture && !opt.structure) M.furniture.forEach((f, i) => { if (shown(f.level)) on('fit', f.level, () => furnishing(f, i)); });
    if (!opt.structure && !solo) on('fit', 0, () => { const z = (main ? zf + s.canopy : 5) + .9; person3(-W * .24, z, 0x33586b); person3(-W * .24 + .7, z + .35, 0x8a3a4d); person3(W * .28, z + 1.6, 0x5a6b33); });

    // roofs
    if (!cutting && !opt.roofOff && !opt.structure && !opt.xray) { if (main) on('roof', 0, () => mainRoof(s, g)); for (const r of M.roofs) on('roof', r.level, () => blockRoof(s, r)); const gm = mat(0x2b3136);
      for (const q of M.gutters.runs) on('roof', q.level, () => beam([q.a[0], Y(q.a[1]), q.a[2]], [q.b[0], Y(q.b[1]), q.b[2]], .15, .1, gm));
      for (const q of M.gutters.pipes) if (q.y1 > q.y0) on('roof', q.level, () => on0(s.drain.dia ? s.drain.dia / 1000 : .085, q.y1 - q.y0, s.drain.dia ? s.drain.dia / 1000 : .085, gm, q.x, Y(q.y0), q.z)); }
    if (!cutting && main && s.canopy > 0 && !opt.structure && !opt.xray) on('roof', 0, () => { const c = box(W + .3, .09, s.canopy + .2, ['tile', 'shingle'].includes(s.roofMat) ? roofMaterial(s) : mat(s.roofColor, { metalness: .3, roughness: .5 }), 0, Y(g.canopyY + .15), zf + s.canopy / 2 + .1); c.rotation.x = .07; });
    if (opt.services && !opt.structure && main) fittings(s, g, sv, floor);

    // sign
    if (main && s.sign.trim() && !opt.structure && !solo && shown(0)) on('open', 0, () => {
      const sw = Math.min(W * .75, 9), sh = sw / 6, tx = T.canvasTex('sign' + s.sign + sw, 1, 1, q => { q.canvas.width = 1200; q.canvas.height = 200; q.fillStyle = '#101214'; q.fillRect(0, 0, 1200, 200); q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle'; let px = 110; do { q.font = `700 ${px}px system-ui,sans-serif`; px -= 4; } while (q.measureText(s.sign).width > 1120 && px > 20); q.fillText(s.sign, 600, 106); });
      const o = mesh(new THREE.PlaneGeometry(sw, sh), mat(0xffffff, { map: tx, emissive: 0xffffff, emissiveMap: tx, emissiveIntensity: .45 })); o.position.set(0, Y(Math.min(g.canopyY + .45 + sh / 2, g.eave)), zf + .2);
    });
    // names
    if (opt.names && !opt.structure) on('label', 0, () => {
      const list = M.rooms.filter(r => floor != null ? r.level === floor : !r.zone && r.outside);
      for (const r of list) label(r.name, r.c[0], r.y + P + (floor != null ? 2 : (r.area ? 4.2 : 3)), r.c[1], Math.max(2, Math.min(6, Math.sqrt(r.area) * .75)));
    });
    if (white) restyle(opt.style);
    spread(opt.explode);
    if (solo) for (const q of layers.values()) if (!['ground', 'found', 'out'].includes(q.userData.stage)) q.position.y = -M.levels[floor].y;
    if (solo && floor > 0) for (const q of layers.values()) if (q.userData.stage === 'found') q.visible = false;
    finish(s, g);
  }
  const inRing = (P, x, z) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const a = P[i], b = P[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };

  function mainRoof(s, g) {
    const W = s.W, L = s.L, Y = y => y + P, zf = L / 2, zb = -L / 2;
    for (const f of g.glaze) { poly(f.map(([x, y, z]) => [x, Y(y), z]), glassMat(), false); const x = f[0][0], a = f[0][1], b = f[1][1]; for (let z = -L / 2; z <= L / 2 + .01; z += L / Math.round(L / 1.5)) box(.06, Math.abs(b - a), .06, mat(0x2e3439), x, Y((a + b) / 2), z); }
    const rm = roofMaterial(s), flat = s.roof === 'flat';
    for (const f of g.faces) { const [a, b] = [f[0], f[1]], d = f[f.length - 1], u = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), v = new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2]), ny = Math.abs(u.cross(v).normalize().y); const lift = flat ? .14 : Math.min(.32, .09 / Math.max(.2, ny)); poly(f.map(([x, y, z]) => [x, Y(y) + lift, z]), rm, s.roofMat !== 'poly'); }
    if (flat) { const m = wallMat(['open', 'half', 'glass', 'jaali', 'louvre'].includes(s.left) ? 'board' : s.left, s), y = Y(g.eave + .45); box(W + .34, .8, .16, m, 0, y, zf + .02); box(W + .34, .8, .16, m, 0, y, zb - .02); box(.16, .8, L + .1, m, -W / 2 - .02, y, 0); box(.16, .8, L + .1, m, W / 2 + .02, y, 0); }
    else {
      const cap = mat(s.roofMat === 'tile' ? 0x8a3a25 : s.roofColor);
      for (const [p, q] of [...g.hips, ...(g.hipped ? g.ridges : [])]) beam([p[0], Y(p[1]) + .14, p[2]], [q[0], Y(q[1]) + .14, q[2]], .22, .1, cap);
      if (s.ridge) for (const [p, q] of g.ridges) { const dx = q[0] - p[0], dz = q[2] - p[2], len = Math.hypot(dx, dz); if (len < 1) continue; const o = box(.65, .1, len * .8, mat(s.roofColor), (p[0] + q[0]) / 2, Y(p[1]) + .42, (p[2] + q[2]) / 2); o.rotation.y = Math.atan2(dx, dz); for (let k = .12; k <= .88; k += 1.5 / len) box(.12, .28, .08, mat(s.steelColor), p[0] + dx * k, Y(p[1]) + .25, p[2] + dz * k); }
    }
    const gm = mat(0x2b3136), pd = s.drain.dia ? s.drain.dia / 1000 : .09;
    for (const q of mainGutters(s, g)) {
      beam([q.a[0], Y(q.a[1]), q.a[2]], [q.b[0], Y(q.b[1]), q.b[2]], .16, .12, gm);
      const end = Math.min(.1 / (q.len || 1), .4);
      for (const k of q.ts) { const at = along(q, Math.min(1 - end, Math.max(end, k))), y = Y(at[1]); box(pd, y, pd, gm, at[0], y / 2, at[2]); }
    }
    if (s.solarKW) solar(g, Math.min(240, Math.ceil(s.solarKW / .55)));
    const sv = services(s, g, areas(s, g).roof);
    if (sv.turbos) { const n = Math.min(40, sv.turbos), m = mat(0xc9d0d4, { metalness: .65, roughness: .35 });
      for (let i = 0; i < n; i++) { let x, z; const r = g.ridges[i % Math.max(1, g.ridges.length)], per = Math.ceil(n / Math.max(1, g.ridges.length)), k = (Math.floor(i / Math.max(1, g.ridges.length)) + .5) / per; if (r) { x = r[0][0] + (r[1][0] - r[0][0]) * k + (s.ridge ? .75 : 0); z = r[0][2] + (r[1][2] - r[0][2]) * k; } else { x = (i % 2 ? .15 : -.15) * W; z = -L / 2 + (i + .5) * L / n; }
        const y = Y(g.H(Math.max(-W / 2, Math.min(W / 2, x)), z)) + .12; cyl(.2, .24, .28, m, x, y + .14, z); const d = mesh(new THREE.SphereGeometry(.34, 12, 8, 0, Math.PI * 2, 0, Math.PI * .65), m); d.position.set(x, y + .45, z); } }
  }
  function solar(g, count) {
    const m = mat(0x12306b, { metalness: .55, roughness: .25 }), frame = mat(0xc9d0d4);
    const faces = g.faces.map(f => { const [a, b, c, d] = f.map(p => new THREE.Vector3(p[0], p[1] + P, p[2])); return g.hipped ? { a, b, c, d, area: a.distanceTo(b) * a.distanceTo(d) } : { a, b: d, c, d: b, area: a.distanceTo(b) * a.distanceTo(d) }; }).sort((p, q) => q.area - p.area || q.a.x - p.a.x);
    for (const f of faces) {
      if (count <= 0) break;
      const len = f.a.distanceTo(f.b), rise = f.a.distanceTo(f.d), strip = S.roof === 'curved', nu = Math.floor((len - .6) / 1.2);
      if (strip && Math.abs(f.d.y - f.a.y) / rise > .35) continue;
      const nv = strip ? 1 : Math.floor((rise - .5) / 2.3), ph = strip ? rise * .9 : 2.2;
      for (let j = 0; j < nv && count > 0; j++) for (let i = 0; i < nu && count > 0; i++) {
        const v0 = strip ? .05 : (.3 + j * 2.3) / rise, v1 = v0 + ph / rise, at = (u, v) => f.a.clone().lerp(f.b, u).lerp(f.d.clone().lerp(f.c, u), v), shrink = v => 1 - v * (1 - f.d.distanceTo(f.c) / len), u0 = (.3 + i * 1.2) / len, u1 = u0 + 1.1 / len;
        if (g.hipped) { const edge = (1 - shrink(v1)) / 2; if (u0 < edge || u1 > 1 - edge) continue; }
        const uu = (u, v) => g.hipped ? (u - (1 - shrink(v)) / 2) / shrink(v) : u, q = [at(uu(u0, v0), v0), at(uu(u1, v0), v0), at(uu(u1, v1), v1), at(uu(u0, v1), v1)].map(p => [p.x, p.y + .22, p.z]);
        poly(q, m); for (let k = 0; k < 4; k++) beam(q[k], q[(k + 1) % 4], .03, .03, frame); count--;
      }
    }
  }
  function blockRoof(s, r) {
    const rm = r.kind === 'flat' ? mat(0xb9b4aa, { roughness: .95 }) : roofMaterial({ ...s, roofColor: r.colour, roofMat: s.roofMat === 'deck' ? 'sheet' : s.roofMat });
    const c = r.pts.reduce((a, p) => [a[0] + p[0] / r.pts.length, a[1] + p[1] / r.pts.length], [0, 0]);
    // rooms under the same sheet get no overhang into each other
    const others = M.roofs.filter(o => o !== r && o.group && o.group === r.group);
    for (const face of r.faces) {
      const flat = face.map(p => [p[0], p[2]]);
      const out = flat.map(p => {
        const dx = p[0] - c[0], dz = p[1] - c[1], l = Math.hypot(dx, dz) || 1; let o = [p[0] + dx / l * .3, p[1] + dz / l * .3];
        if (r.kind === 'gable' && Math.abs(r.plane.P(p) - r.plane.mid) < .02) { const k = (o[0] - p[0]) * r.dir[0] + (o[1] - p[1]) * r.dir[1]; o = [o[0] - r.dir[0] * k, o[1] - r.dir[1] * k]; }
        return others.some(q => inRing(q.pts, ...o)) ? p : o;
      });
      const tri = THREE.ShapeUtils.triangulateShape(flat.map(p => new THREE.Vector2(p[0], p[1])), []);
      for (const t of tri) poly(t.map(i => [out[i][0], r.Hm(...out[i]) + P + .08, out[i][1]]), rm);
    }
    if (r.kind === 'flat' && !others.length) r.pts.forEach((p, i) => { const q = r.pts[(i + 1) % r.pts.length]; beam([p[0], r.eave + P + .35, p[1]], [q[0], r.eave + P + .35, q[1]], .16, .5, mat(0xe7e2d6)); });
  }
  function fittings(s, g, sv, floor) {
    const W = s.W, L = s.L, dark = mat(0x333b40), white = mat(0xf4f6f7), lit = mat(0xfff6da, { emissive: 0xffdd8a, emissiveIntensity: opt.night ? 2.4 : .45 });
    const walled = M.levels.slice(0, M.nMain).filter(l => !l.stilt), per = v => Math.ceil(v / (walled.length || 1));
    for (const lv of walled) {
      if (floor != null && lv.i >= floor) continue;
      on('fit', lv.i, () => {
        const ceil = lv.y + Math.min(lv.h - .4, s.lightType === 'highbay' ? lv.h - .4 : 3.4) + P;
        // a floor whose layout you have edited shows your own positions
        const placed = (kind, t, auto) => s.mep.own[`${kind}:${lv.i}`] ? pointsFor(s, { M }, lv.i, kind).list.filter(p => p.t === t).map(p => [p.x, p.z]) : auto();
        for (const [x, z] of placed('elec', 'light', () => grid(Math.min(80, per(sv.lights)), W, L))) {
          if (s.lightType === 'highbay') { cyl(.08, .3, .2, dark, x, ceil, z); cyl(.26, .26, .03, lit, x, ceil - .12, z); }
          else if (s.lightType === 'panel') box(.6, .05, .6, lit, x, ceil, z); else if (s.lightType === 'batten') box(.08, .07, 1.2, lit, x, ceil, z); else if (s.lightType === 'downlight') cyl(.12, .12, .05, lit, x, ceil, z);
          else { const o = mesh(new THREE.SphereGeometry(.16, 12, 8), lit); o.position.set(x, ceil - .25, z); box(.015, .45, .015, dark, x, ceil, z); }
        }
        if (s.fanType === 'ceiling' || s.fanType === 'hvls') { const big = s.fanType === 'hvls', R = big ? Math.min(2.4, W / 5) : .65, y = lv.y + P + Math.min(lv.h - .3, big ? lv.h - .6 : 3.0); for (const [x, z] of placed('elec', 'fan', () => grid(Math.min(40, per(sv.fans)), W * .86, L * .86))) { cyl(.12, .12, .14, white, x, y, z); box(.03, .35, .03, dark, x, y + .22, z); for (let i = 0; i < (big ? 6 : 3); i++) { const a = i * Math.PI * 2 / (big ? 6 : 3), o = box(R, .02, .14, dark, x + Math.cos(a) * R / 2, y - .08, z + Math.sin(a) * R / 2); o.rotation.y = -a; } } }
        if (sv.acUnits && ['cassette', 'vrf'].includes(s.cooling)) for (const [x, z] of placed('hvac', 'idu', () => grid(Math.min(16, per(sv.acUnits * (s.cooling === 'vrf' ? 3 : 1))), W * .7, L * .8))) box(.85, .2, .85, white, x, lv.y + P + Math.min(lv.h - .25, 3.4), z);
        if (sv.acUnits && s.cooling === 'split') { const n = Math.min(16, per(sv.acUnits)); for (const [x, z] of placed('hvac', 'idu', () => Array.from({ length: n }, (_, i) => [(i % 2 ? 1 : -1) * (W / 2 - .38), -L / 2 + (Math.floor(i / 2) + .5) * L / Math.ceil(n / 2)]))) { const side = W / 2 - Math.abs(x) < L / 2 - Math.abs(z); box(side ? .24 : 1, .32, side ? 1 : .24, white, x, lv.y + P + Math.min(lv.h - .6, 2.6), z); } }
        if (sv.acUnits && s.cooling === 'ducted') { const y = lv.y + P + lv.h - .55; box(.55, .45, L * .85, mat(0xc2c9cd, { metalness: .5 }), 0, y, 0); for (let z = -L * .38; z <= L * .38; z += 2.5) box(.7, .06, .35, dark, 0, y - .26, z); }
      });
    }
    on('out', 0, () => { if (sv.acUnits) { const n = s.cooling === 'ducted' || s.cooling === 'vrf' ? sv.acUnits : Math.min(16, sv.acUnits), big = s.cooling === 'ducted' || s.cooling === 'vrf'; for (let i = 0; i < n; i++) { const w = big ? 1.5 : .9, h = big ? 1.4 : .62, x = -W / 2 + (i + .5) * W / n, z = -L / 2 - (big ? .85 : .45); box(Math.min(w, W / n * .85), h, big ? .8 : .32, white, x, h / 2 + .15, z); } }
      for (let i = 0; i < Math.min(10, sv.coolers); i++) { const z = -L / 2 + (i + .5) * L / Math.min(10, sv.coolers); box(1.1, 1.2, 1.1, mat(0x78bcd0), -W / 2 - .8, .72, z); } });
  }

  // white card and line drawing looks for presentation boards
  function restyle(style) {
    const lines = style === 'lines';
    const face = new (lines ? THREE.MeshBasicMaterial : THREE.MeshStandardMaterial)({ color: lines ? 0xfbfaf6 : 0xf1efea, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const glass = new THREE.MeshBasicMaterial({ color: lines ? 0xe3ecee : 0xbfd6de, transparent: true, opacity: .45, side: THREE.DoubleSide, depthWrite: false });
    const accent = new THREE.MeshStandardMaterial({ color: 0xd71921, side: THREE.DoubleSide });
    const ink = new THREE.LineBasicMaterial({ color: lines ? 0x1b1b1b : 0x6a6a68, transparent: true, opacity: lines ? .85 : .45 });
    mats.set('s1', face); mats.set('s2', glass); mats.set('s3', ink); mats.set('s4', accent);
    const list = []; root.traverse(o => { if (o.isMesh) list.push(o); });
    for (const o of list) {
      if (o.userData.far) { o.visible = false; continue; }
      if (o.userData.pickOnly) continue;
      const m = o.material, isGlass = m.transparent && m.opacity < .6;
      const stair = (() => { for (let p = o; p; p = p.parent) if (p.userData.stage === 'stair') return true; return false; })();
      o.material = isGlass ? glass : stair && !lines ? accent : face;
      if (!isGlass && o.geometry.attributes.position.count < 6000) o.add(new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 28), ink));
    }
  }
  // pull the floors apart
  function spread(k) {
    const n = M.levels.length, gap = Math.max(2.4, (M.levels[0]?.h || 3.3) * .95) * k;
    for (const g of layers.values()) { const { stage, level } = g.userData; g.position.y = ['ground', 'out', 'found'].includes(stage) ? 0 : stage === 'roof' ? (n + .35) * gap : stage === 'rframe' ? (n - .35) * gap : stage === 'label' ? 0 : (level + (stage === 'beam' ? -.18 : 0)) * gap; }
  }

  // ---------- sun, lamps and background ----------
  const skies = {};
  const sky = night => { if (!skies[night]) { const c = document.createElement('canvas'); c.width = 4; c.height = 256; const q = c.getContext('2d'), g = q.createLinearGradient(0, 0, 0, 256); for (const [at, col] of night ? [[0, '#05070d'], [.65, '#131d33'], [1, '#2b3350']] : [[0, '#8fb4d4'], [.55, '#c9dde9'], [1, '#eef0ea']]) g.addColorStop(at, col); q.fillStyle = g; q.fillRect(0, 0, 4, 256); skies[night] = new THREE.CanvasTexture(c); skies[night].colorSpace = THREE.SRGBColorSpace; } return skies[night]; };
  let reach = 30, haze = null, base = 1.35;
  function finish(s, g) {
    const W = s.W, L = s.L, main = s.mainOn !== false;
    reach = Math.max(W, L + s.canopy, g.top * 1.6, ...SITE.poly.map(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) * 1.25));
    const R = reach + g.top + (opt.explode ? M.levels.length * 4 : 0);
    let dir = new THREE.Vector3(.75, 1.15, 1.0), power = opt.night ? .4 : 2.35, ambient = opt.night ? .65 : 1.35;
    if (opt.sun && !opt.night) { const p = sunAt(s.lat || 13, opt.month, opt.hour), el = Math.max(.02, p.el * D2R), [x, z] = SITE.frame.toward(p.az); dir = new THREE.Vector3(x * Math.cos(el), Math.sin(el), z * Math.cos(el)).normalize().multiplyScalar(1.8); power = p.el > 0 ? 1.1 + 1.6 * Math.min(1, p.el / 35) : 0; ambient = p.el > 0 ? 1.1 : .5; }
    if (opt.style !== 'real') { power = 1.5; ambient = 2.1; }
    sun.position.copy(dir).multiplyScalar(R * 1.4); sun.target.position.set(0, 0, 0);
    Object.assign(sun.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: .5, far: R * 6 }); sun.shadow.camera.updateProjectionMatrix();
    sun.intensity = power; hemi.intensity = base = ambient; sun.castShadow = opt.style !== 'lines';
    renderer.toneMapping = opt.style === 'lines' ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    if (opt.night && main && opt.style === 'real') for (const lv of M.levels.slice(0, M.nMain).slice(0, 4)) { const p = new THREE.PointLight(0xffc477, W * L * .8, 0, 2); p.position.set(0, P + lv.y + lv.h * .7, 0); layer('fit', lv.i).add(p); }
    persp.far = Math.max(3000, reach * 14); persp.updateProjectionMatrix();
    scene.background = opt.photo || opt.clear ? null : opt.style !== 'real' ? new THREE.Color(opt.paper || 0xf6f3ec) : sky(!!opt.night);
    haze = opt.style === 'real' && !opt.photo ? new THREE.Fog(opt.night ? 0x2b3350 : 0xe9ede8, reach * 5, reach * 18) : null;
    scene.fog = camera === persp ? haze : null;
    draw();
  }

  // ---------- cameras ----------
  function bounds(kind) {
    const box3 = new THREE.Box3();
    if (kind === 'site' || kind === 'around') { for (const [x, z] of SITE.poly) box3.expandByPoint(new THREE.Vector3(x, 0, z));
      // the middle of each thing around the plot, so that all of it can be seen without shrinking the building to a dot
      if (kind === 'around') for (const f of NEAR?.items || []) { box3.expandByPoint(new THREE.Vector3(f.pts.reduce((a, p) => a + p[0], 0) / 4, 0, f.pts.reduce((a, p) => a + p[1], 0) / 4)); } box3.expandByPoint(new THREE.Vector3(0, G.top + P, 0)); return box3; }
    const main = S.mainOn !== false;
    if (main) { box3.expandByPoint(new THREE.Vector3(-S.W / 2 - .3, 0, -S.L / 2 - .3)); box3.expandByPoint(new THREE.Vector3(S.W / 2 + .3, (opt.floor != null ? (opt.solo ? 0 : M.levels[Math.min(opt.floor, M.levels.length - 1)].y) + 1.5 + P : G.top + P), S.L / 2 + S.canopy + .3)); }
    if (!opt.structure || !main) for (const r of M.rooms) if (r.outside && (!opt.solo || r.level === opt.floor) && (!main || Math.hypot(r.c[0], r.c[1]) < Math.max(S.W, S.L))) for (const [x, z] of r.pts) { box3.expandByPoint(new THREE.Vector3(x, 0, z)); box3.expandByPoint(new THREE.Vector3(x, (opt.solo && opt.floor != null ? 1.5 - 3.2 : r.y) + P + 3.2, z)); }
    if (box3.isEmpty()) { box3.expandByPoint(new THREE.Vector3(-8, 0, -8)); box3.expandByPoint(new THREE.Vector3(8, 4, 8)); }
    if (opt.explode) box3.max.y += (M.levels.length + .4) * Math.max(2.4, M.levels[0].h * .95) * opt.explode;
    return box3;
  }
  const DIR = { corner: [.8, .42, 1], hero: [.68, .17, 1], master: [0, 1, .0001], front: [0, .1, 1], side: [1, .12, .0001], back: [0, .1, -1], aerial: [.6, 1.05, .75], site: [.3, 1.1, .85], top: [0, 1, .0001], axo: [1, .82, 1], left: [-1, .5, .9], floor: [.3, 1.5, .62], around: [.55, .95, 1] };
  function setView(name = 'corner') {
    if (!S) return;
    const isAxo = name === 'axo' || name === 'top' || name === 'master';
    camera = isAxo ? ortho : persp; controls.enabled = !isAxo; orthoControls.enabled = isAxo; scene.fog = isAxo ? null : haze;
    const indoor = name === 'inside'; hemi.groundColor.set(indoor ? 0xe4ded2 : 0x9a8a76); hemi.intensity = indoor ? Math.max(base, opt.night ? 1.1 : 2.3) : base; renderer.toneMappingExposure = indoor && !opt.night ? 1.35 : 1.04;
    if (name === 'inside') {
      const li = opt.floor ?? opt.eye ?? Math.max(0, M.levels.findIndex(l => !l.stilt)), lv = M.levels[Math.min(li, M.levels.length - 1)];
      // stand at one end of the largest room on this floor and look along it
      const room = M.rooms.filter(r => r.level === lv.i && r.inside).sort((a, b) => b.area - a.area)[0];
      let from = [S.W * .18, S.L / 2 - .7], to = [-S.W * .05, S.L / 2 - .7 - Math.min(6, S.L * .45)];
      if (room) { const bb = frameBox(room.pts), c = Math.cos(bb.rot * D2R), n = Math.sin(bb.rot * D2R); let ax = [c, -n], ay = [-n, -c]; let long = bb.d, wide = bb.w;
        if (bb.w > bb.d * 1.25) { [ax, ay] = [ay, ax]; [long, wide] = [bb.w, bb.d]; }
        if (ay[1] > 0) ay = [-ay[0], -ay[1]];
        from = [bb.cx - ay[0] * (long / 2 - .6) + ax[0] * wide * .22, bb.cz - ay[1] * (long / 2 - .6) + ax[1] * wide * .22]; to = [bb.cx + ay[0] * long * .12 - ax[0] * wide * .06, bb.cz + ay[1] * long * .12 - ax[1] * wide * .06]; }
      persp.position.set(from[0], P + lv.y + 1.65, from[1]); controls.target.set(to[0], P + lv.y + 1.3, to[1]); persp.fov = 66; persp.updateProjectionMatrix(); controls.update(); draw(); return;
    }
    persp.fov = 36; persp.updateProjectionMatrix();
    const b = bounds(name === 'around' ? 'around' : name === 'site' || name === 'master' ? 'site' : 'building'), c = b.getCenter(new THREE.Vector3()), dir = new THREE.Vector3(...(DIR[name] || DIR.corner)).normalize();
    // fit the corners of the box into the view
    const forward = dir.clone().negate(), right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)); if (right.lengthSq() < 1e-6) right.set(1, 0, 0); right.normalize(); const up = new THREE.Vector3().crossVectors(right, forward).normalize();
    const corners = []; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) corners.push(new THREE.Vector3(x, y, z).sub(c));
    const asp = persp.aspect || 1.4, tanV = Math.tan(persp.fov * D2R / 2), tanH = tanV * asp;
    if (isAxo) { let h = 0; for (const p of corners) h = Math.max(h, Math.abs(p.dot(up)), Math.abs(p.dot(right)) / asp); h *= name === 'master' ? 1.3 : 1.08; ortho.top = h; ortho.bottom = -h; ortho.left = -h * asp; ortho.right = h * asp; ortho.zoom = 1; ortho.position.copy(c).addScaledVector(dir, 400); orthoControls.target.copy(c); ortho.lookAt(c); ortho.updateProjectionMatrix(); orthoControls.update(); draw(); return; }
    let dist = 0; for (const p of corners) dist = Math.max(dist, p.dot(dir) + Math.abs(p.dot(right)) / tanH, p.dot(dir) + Math.abs(p.dot(up)) / tanV);
    controls.target.copy(c); persp.position.copy(c).addScaledVector(dir, dist * (name === 'site' ? .98 : name === 'floor' ? 1.02 : S.mainOn === false ? 1.1 : asp < 1 && name !== 'hero' ? .98 : opt.structure ? .96 : 1.12)); controls.update(); draw();
  }

  // A still picture with its own options. The live view is restored afterwards.
  function snapshot(view, w = 1600, h = 1000, extra = {}) {
    const keep = { cam: camera, p: persp.position.clone(), t: controls.target.clone(), pr: renderer.getPixelRatio(), opt: { ...opt }, fov: persp.fov };
    busy = true; marks.visible = hints.visible = false;
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); aspect(w / h);
    Object.assign(opt, { photo: false, landscape: true, services: false, sun: false, xray: false, names: false, night: view === 'night', structure: view === 'structure', roofOff: view === 'cut', style: 'real', floor: null, solo: false, explode: 0, clear: false, paper: null, island: false, noNorth: true }, extra);
    build(S); setView({ night: 'corner', structure: 'corner', cut: 'aerial' }[view] || view);
    const url = renderer.domElement.toDataURL(extra.clear ? 'image/png' : 'image/jpeg', .91);
    Object.assign(opt, keep.opt); delete opt.clear; delete opt.paper; delete opt.island; delete opt.noNorth; renderer.setPixelRatio(keep.pr); busy = false;
    marks.visible = hints.visible = true; build(S); camera = keep.cam; controls.enabled = camera === persp; orthoControls.enabled = camera === ortho; persp.fov = keep.fov; persp.position.copy(keep.p); controls.target.copy(keep.t); controls.update(); resize();
    return url;
  }

  // ---------- building film ----------
  const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
  function timeline() {
    const list = [...layers.values()].filter(g => g.children.length), n = M.levels.length;
    const key = g => { const { stage, level } = g.userData, i = ORDER.findIndex(o => o[0] === stage);
      if (stage === 'ground') return 0; if (stage === 'found') return 1;
      if (['column', 'beam', 'slab', 'stair'].includes(stage)) { const k = stage === 'column' ? .1 : stage === 'beam' ? .0 : stage === 'slab' ? .05 : .15; return 2 + (stage === 'beam' || stage === 'slab' ? level - .5 : level) + k; }
      if (stage === 'rframe') return 2 + n; if (stage === 'roof') return 3 + n; if (stage === 'wall') return 4 + n + level * .5; if (stage === 'open') return 4.4 + n + n * .5 + level * .25; if (stage === 'fit') return 5 + n + n * .75 + level * .2; if (stage === 'out') return 6 + n + n; return 7 + n + n; };
    const keys = [...new Set(list.map(key))].sort((a, b) => a - b);
    return { list, keys, key };
  }
  function progress(p, tl) {
    const steps = tl.keys.length, at = p * steps; let current = '';
    for (const g of tl.list) {
      const i = tl.keys.indexOf(tl.key(g)), k = ease(at - i), { stage, level } = g.userData;
      if (stage === 'ground') { g.visible = true; continue; }
      g.visible = k > .001; g.scale.set(1, 1, 1); g.position.set(0, 0, 0);
      if (!g.visible) continue;
      if (['wall', 'column'].includes(stage)) { const base = stage === 'column' || stage === 'wall' ? P + (M.levels[level]?.y || 0) : 0; g.scale.y = Math.max(.001, k); g.position.y = base * (1 - g.scale.y); }
      else if (['beam', 'slab', 'rframe', 'roof', 'stair'].includes(stage)) g.position.y = (1 - k) * (stage === 'roof' ? 7 : 4.5);
      else if (['fit', 'open', 'out'].includes(stage)) { g.position.y = (1 - k) * .6; }
      if (k < 1) { const o = ORDER.find(o => o[0] === stage); current = o ? o[1] + (['column', 'beam', 'slab', 'wall'].includes(stage) && M.levels.length > 1 ? ` · ${M.levels[Math.min(level, M.levels.length - 1)].name}` : '') : ''; }
    }
    return current;
  }
  const videoType = () => typeof MediaRecorder === 'undefined' ? null : ['video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t));
  let filmStop = null;
  // Play the construction sequence. With record on, returns the video as a Blob.
  async function film({ seconds = 20, width = 1280, height = 720, record = false, title = '', brand = '', onFrame } = {}) {
    if (filmStop) filmStop();
    const type = record ? videoType() : null; if (record && (!type || !HTMLCanvasElement.prototype.captureStream)) throw new Error('This device cannot record video in the app.');
    const keep = { pr: renderer.getPixelRatio(), opt: { ...opt }, p: persp.position.clone(), t: controls.target.clone() };
    Object.assign(opt, { photo: false, landscape: true, names: false, structure: false, xray: false, roofOff: false, floor: null, solo: false, explode: 0, style: 'real', services: false }); marks.visible = hints.visible = false;
    let canvas = null, ctx = null, rec = null, chunks = [];
    if (record) { busy = true; renderer.setPixelRatio(1); renderer.setSize(width, height, false); aspect(width / height); canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; ctx = canvas.getContext('2d'); }
    build(S); setView('corner'); controls.enabled = false;
    const tl = timeline(), c = controls.target.clone(), off = persp.position.clone().sub(c), radius = Math.hypot(off.x, off.z), a0 = Math.atan2(off.x, off.z), y0 = off.y;
    const restore = () => { filmStop = null; marks.visible = hints.visible = true; for (const g of layers.values()) { g.visible = true; g.scale.set(1, 1, 1); g.position.set(0, 0, 0); } Object.assign(opt, keep.opt); renderer.setPixelRatio(keep.pr); busy = false; controls.enabled = true; build(S); persp.position.copy(keep.p); controls.target.copy(keep.t); controls.update(); resize(); };
    let last = ORDER[0][1];
    const frame = t => {
      const p = Math.min(1, t / (seconds * .78)), now = progress(p, tl), label = now || (p >= .999 ? 'Completed' : last); last = label;
      const turn = a0 - 1.9 + 1.9 * ease(p) + Math.max(0, t / seconds - .78) / .22 * .5, lift = y0 * (1.25 - .25 * ease(p)), r = radius * (1.14 - .12 * ease(p));
      persp.position.set(c.x + Math.sin(turn) * r, c.y + lift, c.z + Math.cos(turn) * r); persp.lookAt(c); draw();
      if (ctx) {
        ctx.drawImage(renderer.domElement, 0, 0, width, height);
        const u = height / 720; ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = 'rgba(0,0,0,.78)'; ctx.beginPath(); ctx.roundRect(28 * u, height - 112 * u, Math.min(width - 56 * u, 640 * u), 84 * u, 42 * u); ctx.fill();
        ctx.fillStyle = '#d71921'; ctx.beginPath(); ctx.arc(70 * u, height - 70 * u, 9 * u, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `500 ${24 * u}px 'Space Grotesk',sans-serif`; ctx.fillText(label, 96 * u, height - 74 * u); ctx.fillStyle = '#9a9a9a'; ctx.font = `400 ${15 * u}px 'Space Mono',monospace`; ctx.fillText([title, brand].filter(Boolean).join('  ·  '), 96 * u, height - 48 * u, Math.min(width - 56 * u, 640 * u) - 96 * u);
        for (let i = 0; i < 40; i++) { ctx.fillStyle = i / 40 < t / seconds ? '#d71921' : 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(28 * u + i * (width - 56 * u) / 39, height - 12 * u, 2.6 * u, 0, 7); ctx.fill(); }
      }
      onFrame?.(t / seconds, label);
    };
    return new Promise((ok, no) => {
      let raf = 0, start = null, done = false;
      const end = blob => { if (done) return; done = true; cancelAnimationFrame(raf); restore(); ok(blob); };
      filmStop = () => { if (rec && rec.state !== 'inactive') { rec.onstop = null; rec.stop(); } end(null); };
      try {
        frame(0);
        if (record) { const stream = canvas.captureStream(30); rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6000000 }); rec.ondataavailable = e => e.data.size && chunks.push(e.data); rec.onstop = () => end(new Blob(chunks, { type: type.split(';')[0] })); rec.onerror = e => { restore(); no(e.error || new Error('Recording failed')); }; rec.start(500); }
        const step = now => { start ??= now; const t = (now - start) / 1000; frame(Math.min(t, seconds)); if (t < seconds) raf = requestAnimationFrame(step); else if (rec) setTimeout(() => rec.stop(), 150); else setTimeout(() => end(null), 1200); };
        raf = requestAnimationFrame(step);
      } catch (e) { restore(); no(e); }
    });
  }

  // Every surface as a Wavefront OBJ file, for other 3D programs.
  function obj() {
    const keep = { ...opt }; Object.assign(opt, { floor: null, solo: false, explode: 0, style: 'real', names: false, landscape: false, roofOff: false, structure: false, xray: false }); build(S);
    root.updateMatrixWorld(true); const out = ['# Royo Steel Studio model, metres, Y up']; let base = 1; const v = new THREE.Vector3(), used = new Set();
    root.traverse(o => { if (!o.isMesh || o.userData.far || o.userData.pickOnly) return; let stage = 'model'; for (let p = o; p; p = p.parent) if (p.userData.stage) { stage = `${p.userData.stage}_${p.userData.level}`; break; } if (stage.startsWith('ground') || stage.startsWith('out')) return;
      const pos = o.geometry.attributes.position, idx = o.geometry.index; if (!used.has(stage)) used.add(stage); out.push('g ' + stage);
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); out.push(`v ${v.x.toFixed(3)} ${v.y.toFixed(3)} ${v.z.toFixed(3)}`); }
      const n = idx ? idx.count : pos.count; for (let i = 0; i < n; i += 3) out.push(`f ${base + (idx ? idx.getX(i) : i)} ${base + (idx ? idx.getX(i + 1) : i + 1)} ${base + (idx ? idx.getX(i + 2) : i + 2)}`); base += pos.count; });
    Object.assign(opt, keep); build(S); return out.join('\n') + '\n';
  }

  // ---------- editing: what is under the finger, and the marks drawn over the model ----------
  const marks = new THREE.Group(); marks.renderOrder = 999; scene.add(marks);
  const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
  function aim(cx, cy) { const r = renderer.domElement.getBoundingClientRect(); ptr.set((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1); scene.updateMatrixWorld(); ray.setFromCamera(ptr, camera); return ray; }
  function pick(cx, cy, want) {
    for (const h of aim(cx, cy).intersectObject(root, true)) {
      const o = h.object; if (!o.isMesh || o.userData.far) continue;
      let seen = true; for (let p = o; p; p = p.parent) if (!p.visible) seen = false; if (!seen) continue;
      const t = o.userData.pick;
      // trees, cars and other surroundings never stand in the way of a tap
      if (!t) { let stage = null; for (let p = o; p && !stage; p = p.parent) stage = p.userData.stage; if (stage === 'out') continue; }
      // what is buried cannot be touched unless the ground is opened up
      if (t && (t.t === 'footing' || t.t === 'tie') && !opt.below && h.point.y < .03) continue;
      if (want && (!t || !want(t))) continue;
      return { tag: t, point: [h.point.x, h.point.y - P, h.point.z] };
    }
    return null;
  }
  // where the finger meets a level plane (height above the main floor) or an upright plane through a wall
  function onLevel(cx, cy, y) { const out = new THREE.Vector3(); return aim(cx, cy).ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(y + P)), out) ? [out.x, out.z] : null; }
  function onUpright(cx, cy, at, along) { const n = new THREE.Vector3(-along[1], 0, along[0]).normalize(), out = new THREE.Vector3(); return aim(cx, cy).ray.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(at[0], 0, at[1])), out) ? [out.x, out.y - P, out.z] : null; }
  function project(x, y, z) { const r = renderer.domElement.getBoundingClientRect(), v = new THREE.Vector3(x, y + P, z).project(camera); return v.z > 1 ? null : [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }
  // the building direction that looks most like "away from me" on the screen
  function heading() { const f = new THREE.Vector3(); camera.getWorldDirection(f); if (Math.hypot(f.x, f.z) < .2) f.set(0, 1, 0).applyQuaternion(camera.quaternion); return Math.abs(f.x) > Math.abs(f.z) ? [Math.sign(f.x), 0] : [0, Math.sign(f.z) || -1]; }
  const hints = new THREE.Group(); hints.renderOrder = 1000; scene.add(hints); // what is under the mouse
  const mark = list => paintMarks(marks, list, 0xd71921);
  const hint = (list, colour = 0x2f86e0) => paintMarks(hints, list, colour);
  function paintMarks(marks, list, colour) {
    for (const o of [...marks.children]) { o.geometry.dispose(); marks.remove(o); }
    const red = new THREE.MeshBasicMaterial({ color: colour, depthTest: false, transparent: true }), soft = new THREE.MeshBasicMaterial({ color: colour, depthTest: false, transparent: true, opacity: .22, depthWrite: false });
    const put = (geo, m) => { const o = new THREE.Mesh(geo, m); o.renderOrder = 999; marks.add(o); return o; };
    const rodTo = (a, b, r) => { const A = new THREE.Vector3(a[0], a[1] + P, a[2]), B = new THREE.Vector3(b[0], b[1] + P, b[2]), len = A.distanceTo(B); if (len < .01) return; const o = put(new THREE.CylinderGeometry(r, r, len, 6), red); o.position.copy(A).add(B).multiplyScalar(.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); };
    for (const q of list || []) {
      const r = q.r || .035;
      if (q.line) for (let i = 1; i < q.line.length; i++) rodTo(q.line[i - 1], q.line[i], r);
      if (q.dot) { const o = put(new THREE.SphereGeometry(q.size || .12, 12, 8), red); o.position.set(q.dot[0], q.dot[1] + P, q.dot[2]); }
      if (q.box) { const [x, y, z] = q.box, [w, h, d] = q.size, turn = (q.rot || 0) * D2R, c = Math.cos(turn), n = Math.sin(turn);
        const at = (i, j, k) => [x + c * i * w / 2 + n * k * d / 2, y + j * h / 2, z - n * i * w / 2 + c * k * d / 2];
        const o = put(new THREE.BoxGeometry(w, h, d), soft); o.position.set(x, y + P, z); o.rotation.y = turn;
        for (const j of [-1, 1]) { rodTo(at(-1, j, -1), at(1, j, -1), r); rodTo(at(1, j, -1), at(1, j, 1), r); rodTo(at(1, j, 1), at(-1, j, 1), r); rodTo(at(-1, j, 1), at(-1, j, -1), r); }
        for (const i of [-1, 1]) for (const k of [-1, 1]) rodTo(at(i, -1, k), at(i, 1, k), r); }
    }
    draw();
  }
  const lock = on_ => { controls.enabled = !on_ && camera === persp; orthoControls.enabled = !on_ && camera === ortho; };

  // on-screen and keyboard view buttons
  function nav(k) {
    const flat = camera === ortho, ctl = flat ? orthoControls : controls, off = camera.position.clone().sub(ctl.target), sp = new THREE.Spherical().setFromVector3(off);
    if (k === 'in' || k === 'out') { const f = k === 'in' ? .85 : 1 / .85; if (flat) { ortho.zoom /= f; ortho.updateProjectionMatrix(); } else camera.position.copy(ctl.target).addScaledVector(off, f); }
    else if (k.startsWith('pan')) { const step = flat ? (ortho.top - ortho.bottom) / ortho.zoom * .08 : off.length() * .06, m = camera.matrix, x = new THREE.Vector3().setFromMatrixColumn(m, 0), y = new THREE.Vector3().setFromMatrixColumn(m, 1);
      const d = { panleft: x.multiplyScalar(-step), panright: x.multiplyScalar(step), panup: y.multiplyScalar(step), pandown: y.multiplyScalar(-step) }[k]; camera.position.add(d); ctl.target.add(d); }
    else if (!flat) { if (k === 'left') sp.theta -= Math.PI / 12; if (k === 'right') sp.theta += Math.PI / 12; if (k === 'up') sp.phi -= Math.PI / 18; if (k === 'down') sp.phi += Math.PI / 18;
      sp.phi = Math.min(controls.maxPolarAngle, Math.max(.02, sp.phi)); camera.position.copy(ctl.target).add(off.setFromSpherical(sp)); }
    camera.lookAt(ctl.target); ctl.update(); draw();
  }
  // after the building is turned or moved on its land, carry the camera the other way so the land stays still on screen
  function follow(turnDeg, dx, dz) {
    for (const [cam, ctl] of [[persp, controls], [ortho, orthoControls]]) {
      for (const p of [cam.position, ctl.target]) { p.x -= dx; p.z -= dz; p.applyAxisAngle(new THREE.Vector3(0, 1, 0), -turnDeg * D2R); }
      cam.lookAt(ctl.target); ctl.update();
    }
  }
  return { nav, follow, hint, leftDrag, pick, onLevel, onUpright, project, heading, mark, lock, get element() { return renderer.domElement; }, build, setView, snapshot, film, stopFilm: () => filmStop?.(), canRecord: () => !!videoType() && !!HTMLCanvasElement.prototype.captureStream, videoType, obj, opt, draw, get camera() { return camera; }, renderer, resize, setFov(v) { persp.fov = v; persp.updateProjectionMatrix(); draw(); }, get model() { return M; } };
}
