// BIM export: writes the building model as an IFC4 file (ISO 16739) that BIM programs can open.
// Model space is x across, y up, z toward the front. IFC space is X across, Y to the back, Z up from ground.
import * as C from './core.js';
import { parseSec } from './steel.js';

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
// the same element keeps the same identifier from one export to the next
function guid(key) {
  let n = 0n;
  for (let k = 0; k < 4; k++) { let h = 2166136261 ^ (k * 16777619); for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619); n = (n << 32n) | BigInt(h >>> 0); }
  let out = ''; for (let i = 0; i < 22; i++) { out = B64[Number(n & 63n)] + out; n >>= 6n; } return out;
}
// STEP strings are plain ASCII; anything else is written as \X2\....\X0\
const str = t => `'${String(t ?? '').replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7e]+/g, m => '\\X2\\' + [...m].flatMap(c => c.length > 1 ? [c.charCodeAt(0), c.charCodeAt(1)] : [c.charCodeAt(0)]).map(c => c.toString(16).toUpperCase().padStart(4, '0')).join('') + '\\X0\\')}'`;
const num = v => { const r = Math.round(v * 1e5) / 1e5; return Number.isInteger(r) ? r + '.' : String(r); };
const list = a => `(${a.join(',')})`;

export function toIFC(s, M, g) {
  const lines = []; let id = 0;
  const add = (type, ...args) => { lines.push(`#${++id}=${type}(${args.join(',')});`); return '#' + id; };
  const up = y => y + s.plinth, P = (x, y, z) => [x, -z, up(y)];
  const pts = new Map(), dirs = new Map();
  const pt = p => { const k = p.map(num).join(','); let r = pts.get(k); if (!r) pts.set(k, r = add('IFCCARTESIANPOINT', `(${k})`)); return r; };
  const dir = d => { const k = d.map(num).join(','); let r = dirs.get(k); if (!r) dirs.set(k, r = add('IFCDIRECTION', `(${k})`)); return r; };
  const axis = (o, z, x) => add('IFCAXIS2PLACEMENT3D', pt(o), z ? dir(z) : '$', x ? dir(x) : '$');

  const origin = axis([0, 0, 0]);
  const ctx = add('IFCGEOMETRICREPRESENTATIONCONTEXT', '$', str('Model'), 3, '1.E-05', origin, dir([Math.sin(-(s.north || 0) * Math.PI / 180), Math.cos((s.north || 0) * Math.PI / 180)]));
  const units = add('IFCUNITASSIGNMENT', list([add('IFCSIUNIT', '*', '.LENGTHUNIT.', '$', '.METRE.'), add('IFCSIUNIT', '*', '.AREAUNIT.', '$', '.SQUARE_METRE.'), add('IFCSIUNIT', '*', '.VOLUMEUNIT.', '$', '.CUBIC_METRE.'), add('IFCSIUNIT', '*', '.PLANEANGLEUNIT.', '$', '.RADIAN.')]));
  const project = add('IFCPROJECT', str(guid('project' + s.project)), '$', str(s.project || 'Project'), '$', '$', '$', '$', list([ctx]), units);
  const place = (rel, o = [0, 0, 0], z, x) => add('IFCLOCALPLACEMENT', rel || '$', axis(o, z, x));
  const sitePl = place(null), site = add('IFCSITE', str(guid('site')), '$', str(s.place || 'Site'), '$', '$', sitePl, '$', '$', '.ELEMENT.', '$', '$', '$', '$', '$');
  const bPl = place(sitePl), building = add('IFCBUILDING', str(guid('building')), '$', str(s.project || 'Building'), '$', '$', bPl, '$', '$', '.ELEMENT.', '$', '$', '$');
  add('IFCRELAGGREGATES', str(guid('a-site')), '$', '$', '$', project, list([site]));
  add('IFCRELAGGREGATES', str(guid('a-building')), '$', '$', '$', site, list([building]));
  const storeys = M.levels.map(l => { const pl = place(bPl, [0, 0, up(l.y)]); return { l, pl, ref: add('IFCBUILDINGSTOREY', str(guid('storey' + l.i)), '$', str(l.name), '$', '$', pl, '$', '$', '.ELEMENT.', num(up(l.y))), items: [], spaces: [] }; });
  add('IFCRELAGGREGATES', str(guid('a-storeys')), '$', '$', '$', building, list(storeys.map(q => q.ref)));
  const storey = i => storeys[Math.max(0, Math.min(storeys.length - 1, i || 0))];

  // ---------- geometry ----------
  const poly2 = p => add('IFCPOLYLINE', list([...p, p[0]].map(q => pt(q))));
  const profile = (outer, holes = []) => holes.length ? add('IFCARBITRARYPROFILEDEFWITHVOIDS', '.AREA.', '$', poly2(outer), list(holes.map(poly2))) : add('IFCARBITRARYCLOSEDPROFILEDEF', '.AREA.', '$', poly2(outer));
  const rect = (w, d) => add('IFCRECTANGLEPROFILEDEF', '.AREA.', '$', add('IFCAXIS2PLACEMENT2D', pt([0, 0]), '$'), num(Math.max(.005, w)), num(Math.max(.005, d)));
  const sweep = (prof, depth, o = [0, 0, 0], z, x) => add('IFCEXTRUDEDAREASOLID', prof, axis(o, z, x), dir([0, 0, 1]), num(Math.max(.002, depth)));
  const shape = (items, type = 'SweptSolid') => add('IFCPRODUCTDEFINITIONSHAPE', '$', '$', list([add('IFCSHAPEREPRESENTATION', ctx, str('Body'), str(type), list(items))]));
  // a thin solid from a flat polygon given in model space: roof sheets and the like
  function sheet(poly, t) {
    const top = poly.map(([x, y, z]) => pt(P(x, y, z))), bot = poly.map(([x, y, z]) => pt(P(x, y - t, z))), n = poly.length;
    const face = loop => add('IFCFACE', list([add('IFCFACEOUTERBOUND', add('IFCPOLYLOOP', list(loop)), '.T.')]));
    const faces = [face(top), face([...bot].reverse()), ...top.map((p, i) => face([p, bot[i], bot[(i + 1) % n], top[(i + 1) % n]]))];
    return shape([add('IFCFACETEDBREP', add('IFCCLOSEDSHELL', list(faces)))], 'Brep');
  }

  // ---------- elements, materials and properties ----------
  const mats = new Map(), props = [];
  const material = (name, el) => { if (!mats.has(name)) mats.set(name, []); mats.get(name).push(el); };
  const element = (type, key, name, level, body, extra = [], p) => {
    // world coordinates are used for the shapes, so the placement undoes the storey height
    const q = storey(level), el = add(type, str(guid(key)), '$', str(name), '$', '$', place(q.pl, [0, 0, -up(q.l.y)]), body, '$', ...extra);
    q.items.push(el); if (p) props.push([key, el, p]); return el;
  };
  const value = v => typeof v === 'number' ? `IFCREAL(${num(v)})` : typeof v === 'boolean' ? `IFCBOOLEAN(.${v ? 'T' : 'F'}.)` : `IFCLABEL(${str(v)})`;

  // walls, with their doors and windows
  const WNAME = w => C.WALLMATS?.[w.mat] || C.WALLS?.[w.mat] || w.mat;
  M.walls.forEach((w, wi) => {
    const L = w.len, ix = w.inward?.[0] ?? -w.uz, iz = w.inward?.[1] ?? w.ux, off = w.off || 0, t = Math.max(.02, w.t || .1);
    const X = [w.ux, -w.uz, 0], Z = [-w.uz, -w.ux, 0];          // Z × X points up
    const at = (u, y) => { const x = w.a[0] + w.ux * u + ix * off, z = w.a[1] + w.uz * u + iz * off, p = P(x, w.y + y, z); return [p[0] - Z[0] * t / 2, p[1] - Z[1] * t / 2, p[2]]; };
    const outline = [[0, 0], [L, 0], ...[...w.top].reverse()].filter((p, i, a) => !i || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > .001);
    const key = `wall|${w.level}|${w.host}|${w.edge}|${wi}`;
    const wall = element('IFCWALL', key, `${w.side ? w.side[0].toUpperCase() + w.side.slice(1) + ' wall' : 'Wall'} ${wi + 1}`, w.level, shape([sweep(profile(outline), t, at(0, 0), Z, X)]), ['$'],
      { Construction: WNAME(w), Thickness: t, Length: L, IsExternal: !!w.ext });
    material(WNAME(w), wall);
    for (const [k, o] of (w.openings || []).entries()) {
      const wd = o.u1 - o.u0, ht = o.y1 - o.y0; if (wd < .02 || ht < .02) continue;
      const box = (depth, shift) => { const p = at(o.u0, o.y0); return shape([sweep(profile([[0, 0], [wd, 0], [wd, ht], [0, ht]]), depth, [p[0] + Z[0] * shift, p[1] + Z[1] * shift, p[2]], Z, X)]); };
      const q = storey(w.level);
      const hole = add('IFCOPENINGELEMENT', str(guid(key + '|o' + k)), '$', str('Opening'), '$', '$', place(q.pl, [0, 0, -up(q.l.y)]), box(t + .02, -.01), '$', '.OPENING.');
      add('IFCRELVOIDSELEMENT', str(guid(key + '|v' + k)), '$', '$', '$', wall, hole);
      if (o.type === 'opening' || o.type === 'arch') continue;
      const name = C.OPENINGS?.[o.type]?.[0] || o.type;
      const fill = o.door
        ? element('IFCDOOR', key + '|d' + k, name, w.level, box(Math.min(.05, t), t / 2 - Math.min(.05, t) / 2), [num(ht), num(wd), '.DOOR.', '.NOTDEFINED.', '$'], { Width: wd, Height: ht })
        : element('IFCWINDOW', key + '|w' + k, name, w.level, box(Math.min(.05, t), t / 2 - Math.min(.05, t) / 2), [num(ht), num(wd), '.WINDOW.', '.NOTDEFINED.', '$'], { Width: wd, Height: ht, SillHeight: o.y0 });
      add('IFCRELFILLSELEMENT', str(guid(key + '|f' + k)), '$', '$', '$', hole, fill);
    }
  });

  M.slabs.forEach((q, i) => {
    const flat = p => [p[0], -p[1]], t = Math.max(.03, q.t || .15);
    const el = element('IFCSLAB', `slab|${q.level}|${q.block || 'main'}|${i}`, q.ground ? 'Ground floor slab' : 'Floor slab', q.level, shape([sweep(profile(q.pts.map(flat), (q.holes || []).map(h => h.map(flat))), t, [0, 0, up(q.y) - t])]), [q.ground ? '.BASESLAB.' : '.FLOOR.'], { Thickness: t, Finish: C.FLOORS?.[q.mat] || q.mat || '' });
    material('Floor: ' + (C.FLOORS?.[q.mat] || q.mat || 'concrete'), el);
  });

  // columns, beams and roof steel, sized from their section names
  const steelSize = code => { const D = parseSec(code); return D ? [D.b / 1000, D.d / 1000, D.kgm] : [.1, .1, 0]; };
  M.columns.forEach((c, i) => {
    const [b, d, kgm] = steelSize(c.sec), h = c.y1 - c.y0; if (h < .05) return;
    const el = element('IFCCOLUMN', `column|${c.key || c.id || i}`, c.sec ? `Column ${c.sec}` : 'Column', c.level || 0, shape([sweep(rect(c.sec ? d : c.w, c.sec ? b : c.d), h, P(c.x, c.y0, c.z), [0, 0, 1], [1, 0, 0])]), ['.COLUMN.'], { Section: c.sec || 'as drawn', MassPerMetre: kgm, Length: h });
    if (c.sec) material('Structural steel', el);
  });
  const levelAt = y => M.levels.reduce((a, l, i) => y >= l.y - .05 ? i : a, 0);
  const bar = (type, key, q, name, extra) => {
    const A = P(...q.a), Bp = P(...q.b), v = Bp.map((x, i) => x - A[i]), len = Math.hypot(...v); if (len < .05) return;
    const z = v.map(x => x / len), side = Math.abs(z[2]) > .99 ? [1, 0, 0] : [-z[1], z[0], 0].map(x => x / Math.hypot(z[0], z[1]));
    const [b, d, kgm] = steelSize(q.sec);
    // the depth of the section faces up: local y = z × x
    material('Structural steel', element(type, key, name, levelAt(Math.min(q.a[1], q.b[1])), shape([sweep(rect(b, d), len, A, z, side)]), extra, { Section: q.sec || '', MassPerMetre: kgm, Length: len, Role: q.kind || '' }));
  };
  [...M.members, ...(M.rframe?.members || [])].forEach((q, i) => bar('IFCMEMBER', `member|${q.kind}|${i}`, q, `${C.ROLES?.[q.role] || q.kind || 'Member'} ${q.sec || ''}`.trim(), ['.NOTDEFINED.']));
  [...M.beams, ...(M.rframe?.beams || [])].forEach((q, i) => bar('IFCBEAM', `beam|${q.key || i}`, q, `Beam ${q.sec || ''}`.trim(), ['.BEAM.']));

  // roof sheets
  const roofName = C.ROOFS?.[s.roofMat] || s.roofMat || 'Roof sheeting', top = M.levels.length - 1;
  const roof = (poly, key, level) => { if (poly.length >= 3) material(roofName, element('IFCSLAB', key, 'Roof panel', level, sheet(poly, .04), ['.ROOF.'], { Covering: roofName })); };
  if (M.main && !s.roofOff) (g.faces || []).forEach((f, i) => roof(f, 'roof|main|' + i, Math.max(0, M.nMain - 1)));
  (M.roofs || []).forEach((r, i) => roof(r.pts.map(([x, z]) => [x, r.Hm(x, z), z]), 'roof|block|' + i, top));

  // stairs: one step block for each riser
  M.stairs.forEach((q, i) => {
    const n = C.stairSteps(q.kind || 'dog', q.rise, q.w, q.d); if (!n) return;
    const a = (q.rot || 0) * Math.PI / 180, ax = [Math.cos(a), -Math.sin(a)], ay = [-Math.sin(a), -Math.cos(a)]; // across, and going up
    const dog = !q.kind || q.kind === 'dog', per = dog ? n.n / 2 : n.n, w = dog ? q.w / 2 - .05 : q.w, solids = [];
    for (let k = 0; k < n.n; k++) {
      const second = dog && k >= per, j = second ? k - per : k, run = per * n.tread;
      const along = second ? -q.d / 2 + run - (j + .5) * n.tread : -q.d / 2 + (j + .5) * n.tread, across = dog ? (second ? 1 : -1) * q.w / 4 : 0;
      const p = P(q.x + ax[0] * across + ay[0] * along, q.y + k * n.riser, q.z + ax[1] * across + ay[1] * along);
      solids.push(sweep(rect(w, n.tread), n.riser, p, [0, 0, 1], [ax[0], -ax[1], 0]));
    }
    element('IFCSTAIR', `stair|${q.id || i}|${q.level}`, 'Staircase', q.level, shape(solids), [dog ? '.HALF_TURN_STAIR.' : q.kind === 'spiral' ? '.SPIRAL_STAIR.' : '.STRAIGHT_RUN_STAIR.'], { Risers: n.n, RiserHeight: n.riser, TreadDepth: n.tread });
  });

  M.furniture.forEach((f, i) => {
    const a = (f.rot || 0) * Math.PI / 180, info = C.FURN?.[f.type];
    element('IFCFURNISHINGELEMENT', `item|${f.id || i}`, info?.[0] || f.type, f.level, shape([sweep(rect(f.w, f.d), f.h || .5, P(f.x, f.y, f.z), [0, 0, 1], [Math.cos(a), Math.sin(a), 0])]), [], { Category: info?.[4] || '' });
  });

  M.rooms.forEach((r, i) => {
    const q = storey(r.level), h = q.l.h || 3;
    const sp = add('IFCSPACE', str(guid('space|' + r.id + i)), '$', str(r.name), '$', '$', place(q.pl, [0, 0, -up(q.l.y)]), shape([sweep(profile(r.pts.map(p => [p[0], -p[1]])), h, [0, 0, up(r.y || 0)])]), str(r.name), '.ELEMENT.', '.INTERNAL.', '$');
    q.spaces.push(sp); props.push(['space' + i, sp, { NetFloorArea: r.area || 0, Use: r.kind || '' }]);
  });

  for (const q of storeys) {
    if (q.items.length) add('IFCRELCONTAINEDINSPATIALSTRUCTURE', str(guid('in' + q.l.i)), '$', '$', '$', list(q.items), q.ref);
    if (q.spaces.length) add('IFCRELAGGREGATES', str(guid('sp' + q.l.i)), '$', '$', '$', q.ref, list(q.spaces));
  }
  for (const [name, els] of mats) add('IFCRELASSOCIATESMATERIAL', str(guid('mat' + name)), '$', '$', '$', list(els), add('IFCMATERIAL', str(name), '$', '$'));
  for (const [key, el, p] of props) {
    const set = add('IFCPROPERTYSET', str(guid('ps' + key)), '$', str('Royo_Common'), '$', list(Object.entries(p).map(([k, v]) => add('IFCPROPERTYSINGLEVALUE', str(k), '$', value(v), '$'))));
    add('IFCRELDEFINESBYPROPERTIES', str(guid('rp' + key)), '$', '$', '$', list([el]), set);
  }

  const now = new Date().toISOString().slice(0, 19);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');\nFILE_NAME(${str((s.project || 'project') + '.ifc')},'${now}',(''),('Royo'),'Royo Studio','Royo Studio','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
