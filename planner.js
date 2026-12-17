// Touch planner: the plot seen from above, with rooms, areas, levels and the main building.
import * as C from './core.js';
import { cornerTo } from './roomui.js';

const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const path = P => 'M' + P.map(p => `${p.x.toFixed(3)} ${(-p.y).toFixed(3)}`).join('L') + 'Z';

export function makePlanner(host, api) {
  // api: S(), bg(), commit(patch), select(sel), selected(), mode(), draft, tap(point), fac()
  host.innerHTML = '<svg class="plan" xmlns="http://www.w3.org/2000/svg" role="application" aria-label="Site planner"></svg><div class="compass" aria-hidden="true"><i></i><b>N</b></div>';
  const svg = host.firstChild, compass = host.lastChild;
  let view = null, temp = null, frameReq = 0;
  const size = () => ({ w: host.clientWidth || 360, h: host.clientHeight || 360 });
  // the board may be turned: angle in degrees, clockwise on the screen
  let live = null; // while two fingers are twisting
  const angle = () => live ?? api.S().viewAng ?? 0;
  const turn = (x, y, a) => { const c = Math.cos(a * C.D2R), n = Math.sin(a * C.D2R); return [x * c - y * n, x * n + y * c]; };
  // a step on the screen, as a step on the plot
  const step2 = (dx, dy) => { const [x, y] = turn(dx / view.k, dy / view.k, -angle()); return { x, y: -y }; };
  const state = () => temp ? { ...api.S(), ...temp } : api.S();
  // the corners of everything to be shown, as they lie on the turned screen (y up)
  function extent(s, a) {
    const f = C.fitSite(s), F = C.frameFor(s, f), pl = C.placements(s, f, F);
    pl.blocks = pl.blocks.filter(k => !(k.b.level > 0));
    const pts = [...(f ? f.P.map(([x, y]) => ({ x, y })) : []), ...(pl.mainPts || []), ...pl.blocks.flatMap(k => k.plot), ...pl.areas.flatMap(a => a.plot), ...api.draft()].map(p => { const [x, y] = turn(p.x, -p.y, a); return { x, y: -y }; });
    return pts.length ? C.bbox(pts) : { x0: -20, x1: 20, y0: -20, y1: 20 };
  }
  let own = false; // set once the user moves or zooms the view; until then it follows the size of the screen
  function fit() { own = false; const a = angle(), q = extent(api.S(), a), { w, h } = size(); const side = api.inset?.() || 0, k = Math.max(.2, Math.min((w - 84 - Math.abs(side)) / (q.x1 - q.x0 + 1), (h - 84) / (q.y1 - q.y0 + 1)));
    const sx = (q.x0 + q.x1) / 2 + (24 - side / 2) / k, sy = (q.y0 + q.y1) / 2 + 24 / k, [x, y] = turn(sx, -sy, -a); view = { cx: x, cy: -y, k }; draw(); } // room is left for the buttons along the top and the right
  function zoom(f) { if (!view) return; own = true; view.k = Math.min(400, Math.max(.2, view.k * f)); draw(); }
  const toPlot = (cx, cy) => { const r = svg.getBoundingClientRect(), d = step2(cx - r.left - r.width / 2, cy - r.top - r.height / 2); return { x: view.cx + d.x, y: view.cy + d.y }; };

  function draw() {
    if (!host.clientWidth) return;
    if (!view) { fit(); return; }
    const s = state(), { w, h } = size(), u = 1 / view.k, sel = api.selected(), mode = api.mode();
    svg.setAttribute('viewBox', `${view.cx - w * u / 2} ${-view.cy - h * u / 2} ${w * u} ${h * u}`);
    const f = C.fitSite(s), F = C.frameFor(s, f), all = C.placements(s, f, F), pl = { ...all, blocks: all.blocks.filter(k => !(k.b.level > 0)) };
    const site = temp ? null : C.siteLayout(s, null);
    const A = angle(), reach = Math.hypot(w, h) * u / 2;
    // words stay upright however the board is turned
    const T = (x, y, t, px = 12, extra = '') => `<text x="${x}" y="${-y}" font-size="${px * u}" text-anchor="middle" dominant-baseline="middle" ${A && !extra.includes('transform') ? `transform="rotate(${-A} ${x} ${-y})"` : ''} ${extra}>${esc(t)}</text>`;
    const P = (d, cls, extra = '') => `<path d="${d}" class="${cls}" vector-effect="non-scaling-stroke" ${extra}/>`;
    let out = '';
    const bg = api.bg();
    if (bg) out += `<image href="${bg.url}" x="${bg.x}" y="${-(bg.y + bg.h * bg.mpp)}" width="${bg.w * bg.mpp}" height="${bg.h * bg.mpp}" opacity="${bg.alpha ?? .7}" preserveAspectRatio="none"/>`;
    // grid
    const step = [1, 2, 5, 10, 20, 50, 100, 200].find(v => v * view.k > 36) || 500, x0 = Math.floor((view.cx - reach) / step) * step, y0 = Math.floor((view.cy - reach) / step) * step;
    let g = ''; for (let x = x0; x < view.cx + reach; x += step) g += `M${x} ${-view.cy - reach}v${reach * 2}`; for (let y = y0; y < view.cy + reach; y += step) g += `M${view.cx - reach} ${-y}h${reach * 2}`;
    out += P(g, 'gl');
    const ring = f ? f.P.map(([x, y]) => ({ x, y })) : null;
    if (ring) out += P(path(ring), bg ? 'plot see' : 'plot');
    for (const a of pl.areas) { const c = C.labelPoint(a.plot); out += P(path(a.plot), 'area' + (sel === 'area:' + a.a.id ? ' sel' : ''), `style="fill:${C.AREAS[a.a.kind][2]}" data-hit="area:${a.a.id}"`) + T(c.x, c.y, C.AREAS[a.a.kind][0], 11, 'class="lab"'); }
    if (site?.terrain) for (const l of C.contours(site.terrain.surf, site.poly.map(([x, z]) => site.frame.plot(x, z))).lines) out += P(l.segs.map(([a, b]) => `M${a.x} ${-a.y}L${b.x} ${-b.y}`).join(''), 'contour');
    if (site) { const dot = { tree: ['#4f8a3f', 1], shrub: ['#79ad55', .4], car: ['#5d7480', 1.4], truck: ['#4a6573', 2], bike: ['#5d7480', .5], tank: ['#1d262c', 1], sump: ['#1693c4', .8], septic: ['#8b6f47', .9], dg: ['#2e7d4f', .9], fountain: ['#38bfe0', 1.5], pond: ['#2e9fbf', 1.6], cabin: ['#0097b2', 1.1], pergola: ['#a4744a', 1.6] };
      for (const it of site.items) { const d = dot[it.t]; if (!d) continue; const p = F.plot(it.x, it.z); out += `<circle cx="${p.x}" cy="${-p.y}" r="${d[1]}" fill="${d[0]}" opacity=".55" pointer-events="none"/>`; if (['tank', 'sump', 'septic', 'dg'].includes(it.t)) out += T(p.x, p.y - d[1] - 7 * u, { tank: 'Tank', sump: 'Sump', septic: 'Septic', dg: 'DG' }[it.t], 10, 'class="lab"'); } }
    if (pl.mainPts) { const c = F.plot(0, 0), M = pl.mainPts, front = [F.plot(-s.W / 2, s.L / 2), F.plot(s.W / 2, s.L / 2)];
      out += P(path(M), 'main' + (sel === 'main' ? ' sel' : ''), 'data-hit="main"') + P(`M${front[0].x} ${-front[0].y}L${front[1].x} ${-front[1].y}`, 'frontline') + T(c.x, c.y + 8 * u, 'Main building', 13, 'class="lab strong"') + T(c.x, c.y - 9 * u, `${(s.W / api.fac()).toFixed(1)} × ${(s.L / api.fac()).toFixed(1)}`, 11, 'class="lab"'); }
    for (const k of [...pl.blocks].sort((a, b) => b.info.area - a.info.area)) {
      const c = C.labelPoint(k.plot), id = 'block:' + k.b.id, warn = k.clash.length || k.outside || k.setback;
      out += P(path(k.plot), `block${k.inside ? ' in' : ''}${warn ? ' bad' : ''}${sel === id ? ' sel' : ''}`, `data-hit="${id}"`);
      // front edge of the block
      const loc = k.info.local; let best = 0, score = -1e9; loc.forEach((p, i) => { const q = loc[(i + 1) % loc.length], len = Math.hypot(q.x - p.x, q.y - p.y), sc = (q.x - p.x) / len * 100 + len - (p.y + q.y) / 2; if (sc > score) { score = sc; best = i; } });
      const a = k.plot[best], b = k.plot[(best + 1) % k.plot.length]; out += P(`M${a.x} ${-a.y}L${b.x} ${-b.y}`, 'frontline');
      if (Math.sqrt(k.info.area) * view.k > 34) out += T(c.x, c.y + 6 * u, k.b.name, 12, 'class="lab strong"') + T(c.x, c.y - 9 * u, `${(k.info.area / api.fac() ** 2).toFixed(0)} sq ${api.fac() === 1 ? 'm' : 'ft'}`, 10, 'class="lab"');
      if (sel === id) k.plot.forEach((p, i) => { const q = k.plot[(i + 1) % k.plot.length], len = Math.hypot(q.x - p.x, q.y - p.y); if (len * view.k > 44) out += T((p.x + q.x) / 2, (p.y + q.y) / 2, (len / api.fac()).toFixed(1), 11, 'class="dimt"'); });
    }
    // the corners of the picked room can be dragged, once it is large enough on screen to tell them apart
    if (mode === 'move' && sel?.startsWith('block:')) { const k = pl.blocks.find(q => 'block:' + q.b.id === sel); if (k && Math.sqrt(k.info.area) * view.k > 60) k.plot.forEach((p, i) => { out += `<g data-hit="rc:${k.b.id}:${i}"><circle cx="${p.x}" cy="${-p.y}" r="${18 * u}" fill="transparent"/><circle cx="${p.x}" cy="${-p.y}" r="${8 * u}" class="handle"/></g>` + T(p.x, p.y, i + 1, 9, 'class="hnum" pointer-events="none"'); }); }
    if (ring) { const turn = Math.sign(C.signedArea(ring)) || 1; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length], dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy); if (len * view.k <= 40) return;
      // written just outside its side, running along it
      const x = (p.x + q.x) / 2 + dy / len * turn * 10 * u, y = (p.y + q.y) / 2 - dx / len * turn * 10 * u; let a = -Math.atan2(dy, dx) / C.D2R + A; a = ((a % 360) + 540) % 360 - 180; if (a > 90.01) a -= 180; if (a < -90.01) a += 180; a -= A;
      out += T(x, y, (len / api.fac()).toFixed(len / api.fac() > 100 ? 0 : 1) + (i === 0 ? ' front' : ''), 11, `class="dimt" transform="rotate(${a} ${x} ${-y})"`); }); }
    (s.levels || []).forEach((p, i) => { const id = 'level:' + i; out += `<g data-hit="${id}"><circle cx="${p.x}" cy="${-p.y}" r="${18 * u}" fill="transparent"/><circle cx="${p.x}" cy="${-p.y}" r="${(sel === id ? 7 : 4.5) * u}" class="lvl"/></g>` + T(p.x, p.y + 13 * u, (p.z / api.fac()).toFixed(2), 11, 'class="lvlt"'); });
    if (mode === 'corners' && s.plotShape === 'poly') s.plotPts.forEach((p, i) => { const q = s.plotPts[(i + 1) % s.plotPts.length], mx = (p.x + q.x) / 2, my = (p.y + q.y) / 2;
      out += `<g data-hit="mid:${i}"><circle cx="${mx}" cy="${-my}" r="${20 * u}" fill="transparent"/><circle cx="${mx}" cy="${-my}" r="${6 * u}" class="mid"/></g><g data-hit="corner:${i}"><circle cx="${p.x}" cy="${-p.y}" r="${22 * u}" fill="transparent"/><circle cx="${p.x}" cy="${-p.y}" r="${9 * u}" class="handle${sel === 'corner:' + i ? ' sel' : ''}"/></g>` + T(p.x, p.y, i + 1, 10, 'class="hnum"'); });
    const d = api.draft();
    if (d.length) out += P('M' + d.map(p => `${p.x} ${-p.y}`).join('L') + (d.length > 2 ? 'Z' : ''), 'draft') + d.map((p, i) => `<circle cx="${p.x}" cy="${-p.y}" r="${6 * u}" class="handle"/>` + T(p.x, p.y, i + 1, 9, 'class="hnum"')).join('') + d.slice(1).map((p, i) => T((p.x + d[i].x) / 2, (p.y + d[i].y) / 2, (Math.hypot(p.x - d[i].x, p.y - d[i].y) / api.fac()).toFixed(1), 11, 'class="dimt"')).join('');
    svg.innerHTML = A ? `<g transform="rotate(${A} ${view.cx} ${-view.cy})">${out}</g>` : out;
    const a = A - s.north; compass.firstChild.style.transform = `rotate(${a}deg)`; compass.lastChild.style.transform = `translate(${Math.sin(a * C.D2R) * 22}px, ${-Math.cos(a * C.D2R) * 22}px)`;
  }
  const schedule = () => { if (!frameReq) frameReq = requestAnimationFrame(() => { frameReq = 0; draw(); }); };

  // ---------- touch and mouse ----------
  const pointers = new Map(); let act = null;
  // pull a dragged shape onto nearby corners and walls
  function snap(pts, others, tol) {
    let first = null, total = { x: 0, y: 0 };
    for (let pass = 0; pass < 2; pass++) {
      let best = null;
      const test = (dx, dy, d) => { if (d > tol || d < 1e-9) return; if (first) { const along = Math.abs(dx * first.x + dy * first.y); if (along > .25) return; } if (!best || d < best.d) best = { dx, dy, d }; };
      const moved = pts.map(p => ({ x: p.x + total.x, y: p.y + total.y }));
      for (const O of others) {
        for (const p of moved) O.forEach((a, i) => { const b = O[(i + 1) % O.length], vx = b.x - a.x, vy = b.y - a.y, l = vx * vx + vy * vy; if (!l) return; const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / l)), dx = a.x + vx * t - p.x, dy = a.y + vy * t - p.y; test(dx, dy, Math.hypot(dx, dy)); });
        for (const a of O) moved.forEach((p, i) => { const q = moved[(i + 1) % moved.length], vx = q.x - p.x, vy = q.y - p.y, l = vx * vx + vy * vy; if (!l) return; const t = Math.max(0, Math.min(1, ((a.x - p.x) * vx + (a.y - p.y) * vy) / l)), dx = a.x - (p.x + vx * t), dy = a.y - (p.y + vy * t); test(dx, dy, Math.hypot(dx, dy)); });
      }
      if (!best) break;
      total.x += best.dx; total.y += best.dy; first = { x: best.dx / best.d, y: best.dy / best.d };
    }
    return total;
  }
  const round = v => Math.round(v * 20) / 20;
  function dragTo(p) {
    const s = api.S(), dx = p.x - act.start.x, dy = p.y - act.start.y, tol = 12 / view.k, [type, id] = act.hit.split(':');
    const f = C.fitSite(s), F = C.frameFor(s, f), pl = C.placements(s, f, F), plot = f ? [f.P.map(([x, y]) => ({ x, y }))] : [];
    if (type === 'rc') {
      const b = s.blocks.find(q => q.id === id), i = +act.hit.split(':')[2], k = pl.blocks.find(q => q.b.id === id); if (!b || !k) return;
      let at = { x: round(k.plot[i].x + dx), y: round(k.plot[i].y + dy) }, near = null;
      for (const o of [...pl.blocks.filter(q => q.b.id !== id && (q.b.level || 0) === (b.level || 0)).map(q => q.plot), ...(pl.mainPts ? [pl.mainPts] : []), ...plot]) for (const c of o) { const d = Math.hypot(c.x - at.x, c.y - at.y); if (d < tol && (!near || d < near.d)) near = { d, c }; }
      if (near) at = near.c;
      const nb = cornerTo(b, i, at); if (nb) temp = { blocks: s.blocks.map(q => q.id === id ? nb : q) };
    } else if (type === 'block') {
      const b = s.blocks.find(q => q.id === id); if (!b) return;
      const moved = { ...b, x: b.x + dx, y: b.y + dy }, others = [...plot, ...(pl.mainPts ? [pl.mainPts] : []), ...pl.blocks.filter(k => k.b.id !== id && !(k.b.level > 0)).map(k => k.plot)];
      const fix = snap(C.toPlotPts(moved), others, tol);
      const x = fix.x || fix.y ? moved.x + fix.x : round(moved.x), y = fix.x || fix.y ? moved.y + fix.y : round(moved.y);
      temp = { blocks: s.blocks.map(q => q.id === id ? { ...b, x, y } : q) };
    } else if (type === 'main') {
      const at = f?.fit || f?.shown, base = s.mainPos || { x: at ? at.cx : F.cx, y: at ? at.cy : F.cy, rot: (at ? at.ang : F.ang) / C.D2R };
      const to = C.keepIn(s, base, { x: round(base.x + dx), y: round(base.y + dy), rot: base.rot }), next = { x: to.x, y: to.y, rot: base.rot };
      temp = { mainPos: next, blocks: s.blocks.map(q => pl.blocks.find(k => k.b.id === q.id)?.inside ? { ...q, x: q.x + next.x - base.x, y: q.y + next.y - base.y } : q) };
    } else if (type === 'level') temp = { levels: s.levels.map((q, i) => i === +id ? { ...q, x: round(q.x + dx), y: round(q.y + dy) } : q) };
    else if (type === 'corner' || type === 'mid') {
      let pts = s.plotPts, i = +id;
      if (type === 'mid') { const a = pts[i], b = pts[(i + 1) % pts.length]; pts = [...pts.slice(0, i + 1), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, ...pts.slice(i + 1)]; i++; }
      const next = pts.map((q, j) => j === i ? { x: round(q.x + dx), y: round(q.y + dy) } : q);
      temp = { plotPts: next, frontEdge: type === 'mid' && +id < s.frontEdge ? s.frontEdge + 1 : s.frontEdge };
      if (!C.isSimple(next)) temp = act.last || null; else act.last = temp;
    }
    schedule();
  }
  svg.addEventListener('pointerdown', e => {
    e.preventDefault(); try { svg.setPointerCapture(e.pointerId); } catch {}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      const hit = e.target.closest('[data-hit]')?.getAttribute('data-hit') || null, mode = api.mode();
      const draggable = hit && (mode === 'move' ? /^(block|main|level|rc:)/.test(hit) : mode === 'corners' ? /^(corner|mid|level)/.test(hit) : false);
      act = { x: e.clientX, y: e.clientY, hit, drag: draggable, moved: false, start: toPlot(e.clientX, e.clientY), view: { ...view } };
    } else if (pointers.size === 2) { own = true; const [a, b] = [...pointers.values()]; temp = null; act = { pinch: true, d: Math.hypot(a.x - b.x, a.y - b.y), at: toPlot((a.x + b.x) / 2, (a.y + b.y) / 2), k: view.k, twist: Math.atan2(b.y - a.y, b.x - a.x) / C.D2R, from: angle(), turning: false }; schedule(); }
  });
  svg.addEventListener('pointermove', e => {
    if (!pointers.has(e.pointerId) || !act) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (act.pinch) { if (pointers.size < 2) return; const [a, b] = [...pointers.values()], r = svg.getBoundingClientRect(); view.k = Math.min(400, Math.max(.2, act.k * Math.hypot(a.x - b.x, a.y - b.y) / (act.d || 1)));
      // locked: two fingers still slide and zoom, only the angle holds
      const t = ((Math.atan2(b.y - a.y, b.x - a.x) / C.D2R - act.twist) % 360 + 540) % 360 - 180; if (!api.S().viewLock && Math.abs(t) > 7) act.turning = true; if (act.turning) live = Math.round(act.from + t);
      const d = step2((a.x + b.x) / 2 - r.left - r.width / 2, (a.y + b.y) / 2 - r.top - r.height / 2); view.cx = act.at.x - d.x; view.cy = act.at.y - d.y; schedule(); return; }
    if (!act.moved && Math.hypot(e.clientX - act.x, e.clientY - act.y) < 8) return;
    act.moved = true;
    if (act.drag) dragTo(toPlot(e.clientX, e.clientY));
    else if (!api.S().viewLock) { own = true; const d = step2(e.clientX - act.x, e.clientY - act.y); view.cx = act.view.cx - d.x; view.cy = act.view.cy - d.y; schedule(); }
  });
  const end = e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!act) return;
    if (act.pinch) { if (live !== null) { const viewAng = live; api.turned(viewAng); live = null; } if (!pointers.size) act = null; return; }
    const a = act; act = null;
    if (e.type === 'pointercancel') { temp = null; schedule(); return; }
    if (a.moved) { if (temp) { const patch = temp; temp = null; api.commit(patch); if (a.hit) { const [type, id] = a.hit.split(':'); api.select(type === 'mid' ? 'corner:' + (+id + 1) : type === 'rc' ? 'block:' + id : a.hit); } } }
    else api.tap(toPlot(a.x, a.y), a.hit);
  };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  svg.addEventListener('wheel', e => { e.preventDefault(); own = true; const p = toPlot(e.clientX, e.clientY), f = Math.exp(-e.deltaY * .0015), k = Math.min(400, Math.max(.2, view.k * f)); view.cx = p.x - (p.x - view.cx) * view.k / k; view.cy = p.y - (p.y - view.cy) * view.k / k; view.k = k; schedule(); }, { passive: false });
  new ResizeObserver(() => { if (view && !own && host.clientWidth) fit(); else schedule(); }).observe(host);
  return { draw, fit, zoom, refit: () => { if (view && !own) fit(); }, centre: () => view ? { x: view.cx, y: view.cy } : { x: 0, y: 0 }, toScreen: p => { const r = svg.getBoundingClientRect(), [x, y] = turn((p.x - view.cx) * view.k, -(p.y - view.cy) * view.k, angle()); return { x: r.left + r.width / 2 + x, y: r.top + r.height / 2 + y }; }, reset: () => { view = null; } };
}
