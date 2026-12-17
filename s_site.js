// The site: plot outline, what stands on it, directions, sun and Vastu.
import { initSiteUI } from './plotui.js';
import { $, $$, esc, icon, toast, ask } from './ui.js';
import { mirrorLayout } from './arrange.js';
import { hosted } from './platform.js';
import { movePad } from './pad.js';
import { viewTurn } from './viewturn.js';
import { aroundPane } from './s_around.js';

const MODES = [['move', 'Move'], ['plot', 'Draw plot'], ['corners', 'Move corners'], ['area', 'Add area'], ['level', 'Level point'], ['scale', 'Picture scale']];
const fold = (id, title, body, open = '') => `<details class="fold" id="${id}" ${open}><summary>${title}</summary><div class="in">${body}</div></details>`;

export function siteScreen(app, root) {
  const sub = app.route.sub.site || 'plot';
  const hide = k => k === sub ? '' : 'hidden';
  root.innerHTML = `
  <div class="work" ${hide('plot')}>
    <div class="view plotview"><div id="planner" class="plannerhost"></div>
      <div class="over tl" style="right:76px"><div class="chips scroll" id="planmodes">${MODES.map(([k, l]) => `<button class="chip" data-mode="${k}" aria-pressed="false">${l}</button>`).join('')}</div></div>
      <div class="over br" id="planzoom"><button class="round" id="planundo" aria-label="Undo on the site" disabled>${icon('undo')}</button><button class="round" data-zoom="1.35" aria-label="Zoom in" style="font-size:22px">+</button><button class="round" data-zoom="0.74" aria-label="Zoom out" style="font-size:22px">−</button><button class="round" data-zoom="fit" aria-label="Fit" style="font-size:11px">FIT</button></div>
    </div>
    <div class="panel plotpanel" id="sitepanel">
      <p class="note" id="planhint"></p><div class="bar" id="drawbar"></div><p class="note msg" id="planmsg" role="status"></p><ul class="checks" id="plotchecks"></ul><div class="card" id="sel"></div>
      ${fold('sizebox', '1 · Plot length and breadth', '<p class="note msg" id="sizemsg" role="status"></p><div id="sizebody" class="stack"></div>', 'open')}
      ${fold('plotbox', '2 · Plot shape and measurements', '<p class="note msg" id="plotmsg" role="status"></p><div id="plotbody" class="stack"></div>')}
      ${fold('buildbox', '3 · Building on the plot', '<div id="buildbody" class="stack"></div>', 'open')}
      ${fold('addbox', 'Blocks on the site', '<div id="addbar" class="stack"></div>')}
      ${fold('mirrorbox', 'Mirror the whole layout', '<p class="note">Turns every room, wall, door and asset, and the main building, into its mirror image about the middle of the layout. The plot stays as surveyed.</p><div class="bar"><button data-mirror="lr">Left ↔ right</button><button data-mirror="fb">Front ↔ back</button></div>')}
      ${fold('levelbox', 'Ground levels', '<p class="note msg" id="levelmsg" role="status"></p><div id="levelbody" class="stack"></div>')}
      ${fold('pictbox', 'Map picture to trace', '<p class="note msg" id="pictmsg" role="status"></p><div id="pictbody" class="stack"></div>')}
    </div>
  </div>
  <div class="page" ${hide('around')}><div class="in" id="aroundbox"></div></div>
  <div class="page" ${hide('directions')}><div class="in">
    <div class="cols"><div class="tile"><div id="dircompass"></div></div><div class="stack"><div class="tile stack" id="dircontrols"></div>
      <div class="tile stack"><h3><i class="rdot"></i>Sun and shadows</h3><div class="grid"><label><span>Month</span><select id="sunmonth"></select></label><label><span>Time <b id="sunhour_t"></b></span><input id="sunhour" type="range" min="6" max="18" step="0.5" value="15"></label></div><p id="sunout"></p><button class="pill solid" id="sunsee">See the shadows in 3D</button><p class="note" id="sunnote"></p></div></div></div>
    <div class="label">Walls of the main building</div><div class="tw"><table id="dirwalls"></table></div>
    <div class="label">Rooms and blocks</div><div class="tw"><table id="dirrooms"></table></div>
  </div></div>
  <div class="page" ${hide('vastu')}><div class="in">
    <div class="stylehead" id="vhead"></div>
    <label class="tick"><input type="checkbox" id="vauto"> Place the water tank, sump, septic tank, water feature and generator by Vastu</label>
    <div class="mandala" id="vgrid"></div><p class="note">North is at the top. Rooms are judged by the part of the building or plot they sit in.</p>
    <div class="tw"><table id="vtable"></table></div>
    <p class="warn">Vastu Shastra is traditional guidance, not engineering or law. Advice differs between consultants, so confirm important points with the one your client trusts.</p>
    ${fold('vsrcbox', 'Sources for these rules', '<ul id="vsources"></ul>')}
  </div></div>`;
  let bg = app.store.bg(app.project.id) || null, ready = false, ui = null;
  const pad = sub === 'plot' ? movePad($('.view', root), { unit: app.unit, move: (ax, ay, metres, first) => ui.nudge(ax, ay, metres, first) }) : null;
  const first = app.route.plotSel || null; app.route.plotSel = null;
  const say = (q, t) => { const el = $(q, root); if (!el) return; el.textContent = t; clearTimeout(el._t); el._t = setTimeout(() => el.textContent = '', 9000); if (sub !== 'plot') toast(t); else el.scrollIntoView({ block: 'nearest' }); };
  ui = initSiteUI({
    S: () => app.S, set: (patch, opts) => app.set(patch, opts), unit: app.unit, model: () => app.estimate().M, say, hosted, rates: app.rates, first, toast: t => toast(t), inset: () => pad?.inset() || 0,
    pad: name => { if (!pad) return; const was = pad.inset(); name ? pad.show(name) : pad.hide(); if (!!was !== !!pad.inset()) requestAnimationFrame(() => ui.planner.refit()); },
    bg: () => bg, setBg: v => { bg = v; return app.store.setBg(app.project.id, v); },
    setSun(o) { try { Object.assign(app.viewer().opt, o); app.after3d(); } catch {} },
    see3d() { try { app.viewer().opt.night = false; } catch {} app.go('model'); },
  });
  $('#mirrorbox', root)?.addEventListener('click', async e => {
    const axis = e.target.closest('[data-mirror]')?.dataset.mirror; if (!axis) return;
    if (!(await ask('Mirror the layout', 'Everything on the plot is mirrored. Steel columns you moved or added by hand on the main building go back to automatic. Undo brings the old layout back.', 'Mirror'))) return;
    try { const r = mirrorLayout(app.S, app.estimate().M, axis); if (!r) return toast('There is nothing to mirror yet.'); app.set(r.patch); toast(r.reset ? 'Mirrored. Check the main building columns.' : 'Layout mirrored. Check it against the setback lines.'); } catch (err) { toast(err.message || 'That could not be done.'); }
  });
  let turned = app.S.viewAng;
  const turner = sub === 'plot' ? viewTurn($('.view', root), $('#planzoom', root), { S: () => app.S, rest: () => 0, set: patch => app.set(patch, { undo: false }),
    target: () => { const id = ui.selected()?.startsWith('block:') ? ui.selected().slice(6) : null, b = app.S.blocks.find(q => q.id === id); return b ? { name: 'room', ang: b.rot } : { name: 'road side', ang: app.estimate().M.frame.ang / app.C.D2R }; } }) : null;
  const around = sub === 'around' ? aroundPane(app, $('#aroundbox', root)) : null;
  const paint = () => { if (sub === 'plot') ui.render(); else if (sub === 'around') around.paint(); else if (sub === 'directions') ui.directionsPane(); else ui.vastuPane(); };
  return {
    update() { paint(); turner?.paint(); if (turned !== app.S.viewAng) { turned = app.S.viewAng; requestAnimationFrame(() => ui.planner.refit()); } if (!ready) { ready = true; requestAnimationFrame(() => ui.planner.draw()); } },
    destroy() { pad?.destroy(); turner?.destroy(); around?.destroy(); },
    back() { return sub === 'plot' && ui.deselect(); },
    key(e) { const d = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]; if (sub !== 'plot' || !d) return; e.preventDefault(); ui.nudge(...d, e.shiftKey ? 1 : app.unit() === 'ft' ? .1524 : .1); },
    header: () => ({ subnav: [['plot', 'Plot'], ['around', 'Surroundings'], ['directions', 'Directions'], ['vastu', 'Vastu']] }),
  };
}
