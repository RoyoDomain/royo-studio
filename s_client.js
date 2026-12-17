// The client presentation: always light, full screen, one idea per page.
import * as C from './core.js';
import { floorPlan, elevation } from './drawings.js';
import { areaStatement, features } from './boards.js';
import { toSVG } from './cad.js';
import { $, $$, esc, icon, toast, make, put, later, paperView, working, safeName } from './ui.js';
import { saveFile, native } from './platform.js';

export function clientScreen(app) {
  const s = app.S, e = app.estimate(), st = app.store.settings, M = e.M, A = areaStatement(s, e);
  let v = null, keep = null, hero = '', heroKey = '', at = 0, cost = app.clientCost || 'total', view = 'corner', floor = null, plan = 0, side = 'front';
  try { v = app.viewer(); keep = { ...v.opt }; } catch (err) { console.warn(err); }
  // the cover picture is taken in the shape of the space it fills, so nothing is cut off
  function cover() {
    const box = $('.fill', slide); if (!v || !box) return;
    const shape = Math.max(.55, Math.min(2.4, box.clientWidth / Math.max(1, box.clientHeight) || 1.6)), w = Math.round(shape >= 1 ? 1600 : 1400 * shape), h = Math.round(w / shape), key = `${w}x${h}`;
    try { if (heroKey !== key) { hero = v.snapshot('hero', w, h, {}); heroKey = key; app.after3d(); } box.innerHTML = `<img class="cover" src="${hero}" alt="View of the proposed building">`; } catch (err) { console.warn(err); }
  }
  const el = make(`<div class="client" data-theme="light"><header>${st.logo ? `<img src="${st.logo}" alt="">` : '<i class="rdot"></i>'}<div class="grow"><div class="dm" style="font-size:19px">${esc(s.project)}</div><div class="label">${esc(st.brand)}</div></div><button class="round" data-exit aria-label="Leave the client view">${icon('close')}</button></header><div class="slides"><div class="slide"></div></div><footer><button class="round" data-n="-1" aria-label="Previous">${icon('back')}</button><div class="dots"></div><button class="round solid" data-n="1" aria-label="Next">${icon('next')}</button></footer></div>`);
  document.body.appendChild(el);
  native?.setBars?.(false);
  const slide = $('.slide', el);
  const chipRow = (name, list, val) => `<div class="chips scroll" data-chips="${name}">${list.map(([k, l]) => `<button class="chip" data-v="${k}" aria-pressed="${String(k) === String(val)}">${esc(l)}</button>`).join('')}</div>`;
  const title = (label, text) => `<div><div class="label">${label}</div><div class="dm" style="font-size:clamp(24px,6vw,40px)">${text}</div></div>`;
  const row = (a, b) => `<tr><td>${esc(a)}</td><td class="r">${b}</td></tr>`;

  const PAGES = [
    ['cover', () => { slide.innerHTML = `<div class="fill"></div>${title(`${s.client ? 'Prepared for ' + esc(s.client) : 'Proposal'}${s.place ? ' · ' + esc(s.place) : ''}`, esc(s.project))}<p class="note">${s.mainOn === false ? 'Separate blocks' : C.floorsText(s)} · ${app.area(A.total)} · ${esc(C.STYLES[s.style].label)} style</p>`; cover(); }],
    ...(v ? [['walk', () => {
      slide.innerHTML = `${chipRow('view', floor != null && M.levels.length > 1 ? [['floor', 'This floor'], ['inside', 'Inside']] : [['corner', 'Corner'], ['front', 'Front'], ['side', 'Side'], ['back', 'Back'], ['aerial', 'Aerial'], ['inside', 'Inside'], ['night', 'Evening']], view)}<div class="fill" id="cstage"></div>${M.levels.length > 1 ? chipRow('floor', [['', 'Whole building'], ...M.levels.map((l, i) => [i, l.name])], floor ?? '') : chipRow('floor', [['', 'With roof'], [0, 'Roof off']], floor ?? '')}`;
      $('#cstage', slide).appendChild(app.stage); show3d();
    }]] : []),
    ['plans', () => { slide.innerHTML = `${title('Layout', 'Floor plans')}${M.levels.length > 1 ? chipRow('plan', M.levels.map((l, i) => [i, l.name]), plan) : ''}<div class="fill"><div class="paperview" style="position:absolute;inset:0;height:auto"></div></div>`; paperView($('.paperview', slide), toSVG(floorPlan(s, e, plan, { unit: app.unit() }))); }],
    ...(M.main ? [['elev', () => { slide.innerHTML = `${title('From outside', 'Elevations')}${chipRow('side', [['front', 'Front'], ['right', 'Right'], ['back', 'Back'], ['left', 'Left']], side)}<div class="fill"><div class="paperview" style="position:absolute;inset:0;height:auto"></div></div>`; paperView($('.paperview', slide), toSVG(elevation(s, e, side, { unit: app.unit() }))); }]] : []),
    ['get', () => { slide.innerHTML = `${title('Your building', 'What you get')}<div class="cols"><div class="tw"><table><tr><th>Level</th><th class="r">Area</th></tr>${A.rows.map(r => row(r.name, app.area(r.area))).join('')}<tr class="g"><td>Total built-up</td><td class="r">${app.area(A.total)}</td></tr></table></div><div class="tw"><table>${features(s, e).map(f => `<tr><th>${esc(f.title)}</th><td>${esc(f.text)}</td></tr>`).join('')}</table></div></div>`; }],
    ['cost', () => { const f = 1 + app.rates().margin / 100; slide.innerHTML = `${title('Budget', 'Estimate')}${chipRow('cost', [['total', 'Total only'], ['detail', 'By head'], ['none', 'Hide']], cost)}${cost === 'none' ? '<p class="note">The estimate will be shared separately.</p>' : `<div class="stats"><div class="stat red"><div class="label">Budgetary estimate</div><b>${C.lakh(e.total)}</b></div><div class="stat"><div class="label">Per sq ft</div><b>${C.inr(e.perSqft)}</b></div></div>${cost === 'detail' ? `<div class="tw"><table>${e.groups.map(g => row(g.name, C.inr(g.amt * f))).join('')}${row('Contingency', C.inr(e.cont * f))}${row('GST', C.inr(e.gst))}<tr class="g"><td>Total</td><td class="r">${C.inr(e.total)}</td></tr></table></div>` : ''}<p class="note">Includes GST at ${app.rates().gst}%. The estimate will change with final design, site conditions and market rates.</p>`}`; }],
    ['sign', () => { slide.innerHTML = `${title('Next step', 'Approval')}<ul class="checks"><li class="info">3D views are indicative. Colours, furniture and equipment are for illustration.</li><li class="info">Structure, foundations, services and statutory approvals follow after this concept is approved.</li><li class="info">Changes after approval may affect cost and time.</li></ul><div class="row"><button class="pill solid" data-book>${icon('down', 18)}Save the project portfolio</button></div><div class="sign"><div>Client signature and date</div><div>For ${esc(st.brand)}</div></div><p class="note">${esc(st.contact).replace(/\n/g, '<br>')}</p>`; }],
  ];
  function show3d() {
    Object.assign(v.opt, { structure: false, photo: false, furniture: true, landscape: !(floor != null && view !== 'inside' && M.levels.length > 1), services: false, names: false, sun: false, style: 'real', explode: 0, night: view === 'night', floor: floor != null && M.levels.length > 1 && view !== 'inside' ? floor : null, solo: floor != null && M.levels.length > 1 && view !== 'inside', eye: floor, roofOff: floor != null && M.levels.length === 1 && view !== 'inside' });
    v.resize(); v.build(app.S); v.setView(view === 'inside' ? 'inside' : floor != null ? (M.levels.length > 1 ? 'floor' : 'aerial') : view === 'night' ? 'corner' : view);
  }
  function paint() {
    app.park(); slide.innerHTML = ''; slide.scrollTop = 0; PAGES[at][1]();
    $('.dots', el).innerHTML = PAGES.map((_, i) => `<i class="${i === at ? 'hot' : ''}"></i>`).join('');
    $('[data-n="-1"]', el).disabled = at === 0; $('[data-n="1"]', el).disabled = at === PAGES.length - 1;
  }
  const go = n => { const next = Math.max(0, Math.min(PAGES.length - 1, at + n)); if (next !== at) { at = next; paint(); } };
  function exit() {
    document.removeEventListener('keydown', key); app.park(); if (v) { Object.assign(v.opt, keep); app.after3d(); app.fresh3d = true; }
    el.remove(); app.applyTheme(); app.remount();
  }
  const key = ev => { if (ev.key === 'ArrowRight') go(1); if (ev.key === 'ArrowLeft') go(-1); };
  document.addEventListener('keydown', key);
  el.addEventListener('click', async ev => {
    if (ev.target.closest('[data-exit]')) return exit();
    const n = ev.target.closest('[data-n]'); if (n) return go(+n.dataset.n);
    if (ev.target.closest('[data-book]')) {
      const w = working('Project portfolio');
      try { await later(60); const data = await app.pack().portfolio(t => w.step(t)); w.step('Saving…', .98); const r = await saveFile(`${safeName(s.project)}_Portfolio.pdf`, data); toast(r.msg); } catch (err) { console.error(err); toast('The portfolio could not be made.'); }
      app.after3d(); w.done(); return;
    }
    const c = ev.target.closest('[data-chips] [data-v]'); if (!c) return; const name = c.parentElement.dataset.chips, val = c.dataset.v;
    $$('.chip', c.parentElement).forEach(q => q.setAttribute('aria-pressed', q === c));
    if (name === 'view') { view = val; show3d(); } else if (name === 'floor') { floor = val === '' ? null : +val; if (view !== 'inside') view = floor != null && M.levels.length > 1 ? 'floor' : 'corner'; paint(); }
    else { if (name === 'plan') plan = +val; if (name === 'side') side = val; if (name === 'cost') app.clientCost = cost = val; paint(); }
  });
  let swipe = null;
  el.addEventListener('pointerdown', ev => { swipe = ev.target.closest('.paperview,.stagehost,.chips,.tw,button') ? null : [ev.clientX, ev.clientY]; });
  el.addEventListener('pointerup', ev => { if (!swipe) return; const dx = ev.clientX - swipe[0], dy = ev.clientY - swipe[1]; swipe = null; if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) go(dx < 0 ? 1 : -1); });
  paint();
}
