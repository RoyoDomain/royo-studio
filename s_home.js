// The project library.
import * as C from './core.js';
import { $, esc, icon, sheet, ask, toast, field, readField, chips, put, readFile, shrinkImage, safeName } from './ui.js';
import { saveFile, native, hosted } from './platform.js';
import { office } from './samples.js';

const when = t => { const d = (Date.now() - t) / 60000; if (d < 2) return 'just now'; if (d < 60) return `${Math.round(d)} min ago`; if (d < 24 * 60) return `${Math.round(d / 60)} h ago`; return new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); };

export function settingsSheet(app) {
  const st = () => app.store.settings;
  const sh = sheet({ title: 'Settings', onClose: () => app.refresh() });
  const draw = () => {
    sh.body.innerHTML = `
    <div><div class="label">Screen while you work</div>${chips('theme', [['dark', 'Dark'], ['light', 'Light'], ['system', 'Follow device']], st().theme)}<p class="note" style="margin-top:6px">Drawings, boards, PDFs and the client view are always light.</p></div>
    ${native ? `<div><div class="label">Screen direction</div>${chips('orient', [['auto', 'Auto-rotate'], ['portrait', 'Portrait'], ['landscape', 'Landscape']], st().orient)}</div>` : ''}
    <div><div class="label">Lengths in</div>${chips('unit', [['ft', 'Feet and inches'], ['m', 'Metres']], st().unit)}</div>
    <div class="grid2">${field(['brand', 'Studio name'], st().brand)}${field(['contact', 'Address, phone, email', 'area', 3], st().contact)}</div>
    <div class="row">${st().logo ? `<img src="${st().logo}" alt="Logo" style="height:44px;max-width:140px;object-fit:contain;background:#fff;border-radius:10px;padding:4px">` : ''}<label class="file sm">${st().logo ? 'Change logo' : 'Add logo'}<input type="file" id="logo" accept="image/*"></label>${st().logo ? '<button class="pill sm" data-a="nologo">Remove</button>' : ''}</div>
    <div><div class="label">Keep your work safe</div><div class="row" style="margin-top:6px"><button class="pill sm" data-a="backup">${icon('down', 18)}Back up all projects</button><label class="file sm">Restore a backup<input type="file" id="restore" accept=".json,application/json"></label></div>
    <p class="note" style="margin-top:6px">${app.store.mode === 'memory' ? 'This view cannot keep your work. Back up before closing.' : native ? 'Projects are kept inside the app. Uninstalling the app or clearing its data removes them, so back up now and then.' : hosted ? 'Projects are kept in your account and on this device.' : 'Projects are kept in this browser. Clearing browser data removes them.'}</p></div>
    <p class="note">Concept planning tool. Structural sizes, quantities and costs must be checked by qualified people before building. Fonts: Doto, Space Grotesk and Space Mono (SIL Open Font Licence).</p>`;
  };
  sh.body.addEventListener('click', async e => {
    const c = e.target.closest('[data-chips] [data-v]'); if (c) { app.setting({ [c.parentElement.dataset.chips]: c.dataset.v }); draw(); return; }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'nologo') { app.setting({ logo: '' }); draw(); }
    if (a === 'backup') { const r = await saveFile(`royo_studio_backup_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(app.store.backup())); toast(r.msg); }
  });
  sh.body.addEventListener('change', async e => {
    if (e.target.id === 'logo') { const f = e.target.files[0]; if (!f) return; try { let url = await shrinkImage(await readFile(f), 420); if (url.length > 190000) url = await shrinkImage(url, 260); app.setting({ logo: url }); draw(); } catch { toast('That picture could not be read. Try a PNG or JPG.'); } return; }
    if (e.target.id === 'restore') { const f = e.target.files[0]; if (!f) return; try { const n = app.store.restore(JSON.parse(await f.text())); app.setting({}); draw(); toast(`${n} project${n === 1 ? '' : 's'} restored.`); } catch { toast('That file is not a studio backup.'); } return; }
    const k = e.target.dataset.k; if (k) app.setting({ [k]: e.target.value });
  });
  draw();
}

export function homeScreen(app, root) {
  root.innerHTML = '<div class="page dotbg"><div class="in" id="home"></div></div>';
  const box = $('#home', root);
  let query = '';
  const floors = s => s.mainOn === false ? `${s.blocks.length} blocks` : C.floorsText(s);
  const built = s => (s.mainOn === false ? 0 : s.W * s.L * (s.storeys || 1)) + s.blocks.filter(b => !b.level || s.mainOn === false).reduce((a, b) => a + (s.mainOn === false ? C.blockInfo(b).area : 0), 0);
  function cards() {
    const list = app.store.list(), shown = list.filter(p => !query || `${p.s.project} ${p.s.client} ${p.s.place}`.toLowerCase().includes(query.toLowerCase()));
    if (!list.length) return `<div class="empty-box"><div class="dm" style="font-size:28px">No projects yet</div><p class="note">Start with the plot length and breadth, or write what your client wants and get three concepts.</p><div class="row" style="justify-content:center"><button class="pill" data-a="sample">Open a sample G+2 office</button></div></div>`;
    return shown.length ? `<div class="projects">${shown.map(p => `<article class="proj"><button class="open" data-open="${p.id}"><div class="pic ${p.thumb ? '' : 'empty'}" ${p.thumb ? `style="background-image:url(${p.thumb})"` : ''}></div></button><div class="meta"><button class="open grow" data-open="${p.id}"><h3>${esc(p.s.project)}</h3><div class="label" style="text-transform:none;letter-spacing:0">${esc([p.s.client, floors(p.s), when(p.updatedAt)].filter(Boolean).join(' · '))}</div></button><button class="round" data-more="${p.id}" aria-label="Project options">${icon('more')}</button></div></article>`).join('')}</div>` : '<p class="note">No project matches that search.</p>';
  }
  function update() {
    const list = app.store.list(), total = list.reduce((a, p) => a + built(p.s), 0), now = new Date();
    if (!box.firstChild) {
      box.innerHTML = `<div class="hero"><div class="tile big"><div><div class="label" id="h_brand"></div><div class="dm">ROYO<br>STUDIO<span class="redtxt">.</span></div></div><div class="row"><button class="pill red" data-a="new">${icon('plus', 18)}New project</button><button class="pill" data-a="brief">${icon('spark', 18)}Design from a request</button></div></div><div class="stat" id="h_count"></div><div class="stat inv" id="h_area"></div></div>
      <div class="row spread"><div class="label">Project portfolio</div><input id="h_search" type="search" placeholder="Search projects" aria-label="Search projects" style="max-width:240px" hidden></div><div id="h_list"></div>`;
      $('#h_search', box).addEventListener('input', e => { query = e.target.value; put($('#h_list', box), cards()); });
    }
    $('#h_brand', box).textContent = app.store.settings.brand;
    $('#h_count', box).innerHTML = `<div class="label">${now.toLocaleDateString('en-IN', { weekday: 'long' })}</div><b>${now.getDate()} ${now.toLocaleDateString('en-IN', { month: 'short' })}</b><div class="label">${list.length} project${list.length === 1 ? '' : 's'}</div>`;
    $('#h_area', box).innerHTML = `<div class="label">Designed so far</div><b>${Math.round(total / app.fac() ** 2).toLocaleString('en-IN')}</b><div class="label">sq ${app.unit()} built-up</div>`;
    $('#h_search', box).hidden = list.length < 5;
    put($('#h_list', box), cards());
    app.fillThumbnails();
  }
  box.addEventListener('click', e => {
    const open = e.target.closest('[data-open]')?.dataset.open, more = e.target.closest('[data-more]')?.dataset.more, a = e.target.closest('[data-a]')?.dataset.a;
    if (open) return app.open(open);
    if (a === 'brief') return app.brief(); if (a === 'new') return app.newProject(); if (a === 'sample') { const s = office(); s.project = 'Sample office (G+2)'; return app.create(s); }
    if (more) {
      const p = app.store.get(more); if (!p) return;
      const sh = sheet({ title: p.s.project.slice(0, 28), body: `<button class="pill block solid" data-m="open">Open</button><button class="pill block" data-m="dup">${icon('copy', 18)}Make a copy</button><button class="pill block" data-m="export">${icon('down', 18)}Save as a file</button><button class="pill block" data-m="del" style="color:var(--red)">${icon('trash', 18)}Delete</button>` });
      sh.body.addEventListener('click', async ev => {
        const m = ev.target.closest('[data-m]')?.dataset.m; if (!m) return; sh.close();
        if (m === 'open') app.open(p.id);
        if (m === 'dup') { const c = app.store.create({ ...p.s, project: `${p.s.project} copy` }, p.saved); c.thumb = p.thumb; app.store.put(c); update(); }
        if (m === 'export') { const r = await saveFile(`${safeName(p.s.project)}.json`, JSON.stringify({ app: 'Royo Steel Studio', version: 4, projects: [p] })); toast(r.msg); }
        if (m === 'del' && await ask('Delete project', `Delete "${p.s.project}" and its design?`, 'Delete', true)) { const old = app.store.remove(p.id); update(); toast('Project deleted.', [{ label: 'Undo', run: () => { app.store.revive(old); update(); } }]); }
      });
    }
  });
  return {
    update,
    header: () => ({ title: 'Home', label: app.store.settings.brand, actions: `<button class="round" data-go="theme" aria-label="Light or dark">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button><button class="round" data-go="settings" aria-label="Settings">${icon('gear')}</button>` }),
    action(a) { if (a === 'theme') app.setting({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' }); if (a === 'settings') settingsSheet(app); },
  };
}
