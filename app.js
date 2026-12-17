// Royo Steel Studio: the frame of the app, the open project and moving between screens.
import * as C from './core.js';
import { openStore } from './store.js';
import { cloudSync, native, hosted } from './platform.js';
import { webSync } from './sync.js';
import { $, $$, esc, icon, toast, closeTop, closeAll, make, busy } from './ui.js';
import { makeViewer } from './view3d.js';
import { makePack } from './pack.js';
import { homeScreen } from './s_home.js';
import { briefScreen } from './s_brief.js';
import { newScreen } from './s_new.js';
import { planScreen } from './s_plan.js';
import { modelScreen } from './s_model.js';
import { siteScreen } from './s_site.js';
import { designScreen } from './s_design.js';
import { deliverScreen } from './s_deliver.js';
import { clientScreen } from './s_client.js';
import { installConfirm } from './confirm.js';

const TABS = [['site', 'Plot', 'site'], ['plan', 'Plan', 'plan'], ['model', '3D', 'cube'], ['steel', 'Steel', 'steel'], ['design', 'Design', 'design'], ['deliver', 'Deliver', 'box']];
const SCREENS = { plan: planScreen, model: modelScreen, steel: (app, root) => modelScreen(app, root, 'steel'), site: siteScreen, design: designScreen, deliver: deliverScreen };

async function start() {
  let cloud = null, syncState = 'local';
  const store = await openStore(() => cloud?.changed());
  let project = null, current = null, version = 0, history = [], future = [], viewer = null, holder = null, builtAt = -1, cache = {}, edited = false;
  const route = { view: 'home', tab: 'site', sub: { design: 'building', site: 'plot', deliver: 'files' } };
  const media = window.matchMedia?.('(prefers-color-scheme: light)');

  const app = {
    store, route, C,
    get project() { return project; },
    get S() { return project.s; },
    get version() { return version; },
    get syncState() { return syncState; },
    // each project can be read in feet or in metres; a new one follows the studio setting
    unit: () => project?.s.unit || store.settings.unit,
    fac: () => app.unit() === 'ft' ? C.FT : 1,
    len: v => +(v / app.fac()).toFixed(2),
    area: a => `${Math.round(a / app.fac() ** 2).toLocaleString('en-IN')} sq ${app.unit()}`,
    fmtLen: v => { if (app.unit() === 'm') return `${v.toFixed(2)} m`; let i = Math.round(v / .0254); const f = Math.floor(i / 12); i -= f * 12; return `${f}'-${i}"`; },
    rates: () => store.rates(),
    estimate() { return cache.e ||= C.estimate(project.s, store.rates()); },
    // every change to the open design goes through here
    set(patch, opts = {}) { app.replace({ ...project.s, ...patch }, opts); },
    replace(next, { undo = true, quiet = false } = {}) {
      const s = C.sanitize(next);
      if (undo) { history.push(JSON.stringify(project.s)); if (history.length > 60) history.shift(); future = []; }
      project.s = s; changed(quiet);
    },
    canUndo: () => history.length > 0, canRedo: () => future.length > 0,
    undo() { if (!history.length) return; future.push(JSON.stringify(project.s)); project.s = C.sanitize(JSON.parse(history.pop())); changed(); },
    redo() { if (!future.length) return; history.push(JSON.stringify(project.s)); project.s = C.sanitize(JSON.parse(future.pop())); changed(); },
    // settings that are shared by all projects
    setting(patch) { store.saveSettings(patch); version++; cache = {}; applyTheme(); paintTop(); current?.update?.(); },
    saveOptions(list) { project.saved = list; store.put(project); current?.update?.(); },

    viewer() {
      if (!viewer) {
        holder = make('<div class="stagehost"></div>'); $('#park').appendChild(holder);
        try { viewer = makeViewer(holder); } catch (e) { holder.remove(); holder = null; console.warn(e); throw new Error('3D could not start on this device.'); }
      }
      return viewer;
    },
    get stage() { app.viewer(); return holder; },
    sync3d() { const v = app.viewer(); if (builtAt !== version) { v.build(project.s); builtAt = version; } return v; },
    rebuild3d() { builtAt = -1; return app.sync3d(); },
    park() { if (holder) $('#park').appendChild(holder); },
    pack() {
      if (cache.pack) return cache.pack;
      const st = store.settings;
      let v = null; try { v = app.viewer(); } catch (e) { console.warn(e); }
      return cache.pack = makePack({ s: JSON.parse(JSON.stringify(project.s)), e: app.estimate(), viewer: v, rates: store.rates(), brand: st.brand, contact: st.contact, logo: st.logo, unit: app.unit() });
    },
    // after making pictures, the live 3D view must be built again
    after3d() { builtAt = -1; },

    open(id, tab = 'site') {
      const p = store.get(id); if (!p) return home();
      leave(); project = p; history = []; future = []; version++; cache = {}; edited = false;
      if (viewer) { Object.assign(viewer.opt, { structure: false, roofOff: false, night: false, photo: false, furniture: true, landscape: true, services: false, names: false, sun: false, style: 'real', floor: null, solo: false, explode: 0, eye: null }); holder.style.backgroundImage = ''; app.fresh3d = true; }
      app.fresh3d = true; route.view = 'project'; route.tab = tab; route.sub.site = 'plot'; mount();
    },
    create(s, saved, tab) { const p = store.create(C.sanitize(s), saved); app.open(p.id, tab); return p; },
    newProject() { route.view = 'new'; route.wizard = null; mount(); },
    go(tab, sub) { if (sub) route.sub[tab] = sub; route.tab = tab; route.view = 'project'; mount(); },
    brief(base) { route.view = 'brief'; route.base = base || null; mount(); },
    home() { home(); },
    fillThumbnails: () => fillThumbnails(),
    client() { if (!project) return; closeAll(); clientScreen(app); },
    refresh() { current?.update?.(); paintTop(); },
    remount() { mount(); },
    toast,
  };

  function changed(quiet) {
    version++; cache = {}; edited = true; store.put(project);
    paintTop(); if (!quiet) current?.update?.();
  }
  // a small picture of the design for the home screen
  async function thumbnail(p, touch = true) {
    try {
      const v = app.viewer(); v.build(p.s); const url = v.snapshot('corner', 480, 300); builtAt = -1;
      if (url.length < 59000 && store.get(p.id) === p) { p.thumb = url; store.put(p, touch); if (route.view === 'home') current?.update?.(); }
    } catch (e) { console.warn(e); }
  }
  // projects that arrive without a picture get one while the home screen is open, one at a time
  const tried = new Set(); let drawing = false;
  async function fillThumbnails() {
    if (drawing) return; drawing = true;
    while (route.view === 'home' && !busy.on) {
      const p = store.list().find(q => !q.thumb && !tried.has(q.id)); if (!p) break;
      await new Promise(r => setTimeout(r, 350)); if (route.view !== 'home' || busy.on) break;
      tried.add(p.id); await thumbnail(p, false);
    }
    drawing = false;
  }
  function leave() { if (project && edited) { const p = project; edited = false; setTimeout(() => thumbnail(p), 120); } }
  function home() { leave(); project = null; route.view = 'home'; mount(); }

  function mount() {
    closeAll(); current?.destroy?.(); current = null; app.park();
    const main = $('#main'); main.innerHTML = '';
    const make$ = route.view === 'home' ? homeScreen : route.view === 'brief' ? briefScreen : route.view === 'new' ? newScreen : SCREENS[route.tab];
    current = make$(app, main);
    paintNav(); paintTop(); current.update?.();
  }
  function paintNav() {
    const nav = $('#nav');
    nav.innerHTML = route.view === 'project' ? `<div class="bar" role="tablist">${TABS.map(([k, l, i]) => `<button role="tab" data-tab="${k}" aria-selected="${route.tab === k}">${icon(i)}<span>${l}</span></button>`).join('')}</div>` : '';
  }
  function paintTop() {
    const top = $('#top'), h = current?.header?.() || {};
    let title = h.title, label = h.label, left = '', right = h.actions || '';
    if (route.view === 'project') {
      const s = project.s;
      title = s.project; label = `${s.mainOn === false ? 'Separate blocks' : C.floorsText(s)} · ${app.area(app.estimate().floor)}`;
      left = `<button class="round" data-go="home" aria-label="All projects">${icon('back')}</button>`;
      const u = app.unit();
      right += `<button class="round unit" data-go="unit" aria-label="Lengths are in ${u === 'ft' ? 'feet' : 'metres'}. Switch"><b>${u}</b><small>${u === 'ft' ? 'm' : 'ft'}</small></button><button class="round" data-go="undo" aria-label="Undo" ${history.length ? '' : 'disabled'}>${icon('undo')}</button><button class="round" data-go="redo" aria-label="Redo" ${future.length ? '' : 'disabled'}>${icon('redo')}</button><button class="round red" data-go="client" aria-label="Client view">${icon('eye')}</button>`;
    } else if (route.view !== 'home') left = `<button class="round" data-go="home" aria-label="Back">${icon('back')}</button>`;
    top.hidden = !title;
    const warn = store.mode === 'memory' ? '<span class="redtxt">Not being saved</span>' : syncState === 'cloud' ? 'Saved to account' : syncState === 'saving' ? 'Saving…' : 'Saved';
    top.innerHTML = title ? `<div class="line">${left}<div class="title"><div class="dm">${esc(title)}</div><div class="label"><i class="rdot"></i><span>${esc(label || '')}</span>${route.view === 'project' ? `<span>· ${warn}</span>` : ''}</div></div>${right}</div>${h.subnav ? `<div class="subnav" role="tablist">${h.subnav.map(([k, l]) => `<button class="chip" role="tab" data-sub="${k}" aria-pressed="${route.sub[route.tab] === k}">${l}</button>`).join('')}</div>` : ''}` : '';
    $('.subnav [aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  $('#top').addEventListener('click', e => {
    const go = e.target.closest('[data-go]')?.dataset.go, sub = e.target.closest('[data-sub]')?.dataset.sub;
    if (sub) { route.sub[route.tab] = sub; return mount(); }
    if (go === 'home') return home(); if (go === 'undo') return app.undo(); if (go === 'redo') return app.redo(); if (go === 'client') return app.client();
    if (go === 'unit') { const unit = app.unit() === 'ft' ? 'm' : 'ft'; app.replace({ ...project.s, unit }, { undo: false, quiet: true }); mount(); return toast(unit === 'ft' ? 'Lengths now in feet and inches.' : 'Lengths now in metres.'); }
    if (go) current?.action?.(go);
  });
  $('#nav').addEventListener('click', e => { const t = e.target.closest('[data-tab]')?.dataset.tab; if (t) { route.tab = t; mount(); } });

  function applyTheme() {
    const t = store.settings.theme, v = t === 'system' ? (media?.matches ? 'light' : 'dark') : t;
    document.documentElement.dataset.theme = v;
    document.querySelector('meta[name=theme-color]').content = v === 'dark' ? '#000000' : '#ebebe8';
    native?.setBars?.(v === 'dark');
    native?.setOrientation?.(store.settings.orient);
  }
  app.applyTheme = applyTheme;
  media?.addEventListener?.('change', applyTheme);

  // the Android back button
  window.royoBack = () => {
    if (busy.on) return true;
    if (closeTop()) return true;
    if (typed.pending()) { typed.drop(); return true; }
    const c = $('.client'); if (c) { c.querySelector('[data-exit]').click(); return true; }
    if (current?.back?.()) return true;
    if (route.view === 'project' && route.tab !== 'site') { app.go('site'); return true; }
    if (route.view !== 'home') { home(); return true; }
    store.flush(); return false;
  };
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { window.royoBack(); return; }
    if (busy.on || $('.client')) return;
    if (route.view !== 'project' || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? app.redo() : app.undo(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); app.redo(); }
    else current?.key?.(e);
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.flush(); });

  document.body.appendChild(make('<div id="park" style="position:fixed;left:-3000px;top:0;width:800px;height:500px;overflow:hidden" aria-hidden="true"></div>'));
  const typed = installConfirm();
  applyTheme(); mount();
  const applyRemote = (incoming, force) => {
    const touched = store.merge(incoming, force); if (!touched.length) return;
    applyTheme();
    if (project && touched.includes(project.id)) { const p = store.get(project.id); if (!p) return home(); project = p; history = []; future = []; version++; cache = {}; }
    cache = {}; current?.update?.(); paintTop();
  };
  const status = v => { if (v !== syncState) { syncState = v; if (route.view === 'home') current?.update?.(); else paintTop(); } };
  // on your own web address the studio installs like an app and syncs with its server
  if (!hosted && !native && /^https?:$/.test(location.protocol) && document.querySelector('link[rel=manifest]')) {
    const web = webSync({ store, apply: d => applyRemote(d, true), status });
    cloud = web; web.sync();
    window.addEventListener('online', web.sync);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') web.sync(); else store.flush().then(web.sync); });
    navigator.serviceWorker?.register('/sw.js').catch(() => {});
    navigator.storage?.persist?.();
  } else cloud = cloudSync({ list: () => store.documents(), apply: d => applyRemote(d), status });
  window.__royo = app; // used when testing
}
start().catch(e => { console.error(e); document.body.innerHTML = `<p style="padding:30px;font-family:system-ui">The studio could not start: ${String(e.message || e)}</p>`; });
