// Everything the client and the site team receive: the pack, drawings, boards, costs and options.
import { toIFC } from './ifc.js';
import { toSchedules } from './schedules.js';
import * as C from './core.js';
import { toSVG } from './cad.js';
import { $, $$, esc, icon, toast, sheet, ask, put, later, paperView, working, safeName } from './ui.js';
import { saveFile, hosted, canSend, sendToDataCentre } from './platform.js';
import { zipFiles } from './xlsx.js';

const size = n => n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
const dataURL = (bytes, type) => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(new Blob([bytes], { type })); });

export function deliverScreen(app, root) {
  const sub = app.route.sub.deliver || 'files';
  root.innerHTML = '<div class="page"><div class="in" id="deliver"></div></div>';
  const box = $('#deliver', root);
  let dead = false;
  const name = () => safeName(app.S.project);
  const pk = () => app.pack();

  // run one long job with the cover up; saves what it returns
  async function job(title, make) {
    const w = working(title);
    try {
      await later(60);
      const out = await make(w);
      if (out) { w.step('Saving…', .98); await later(30); const r = await saveFile(out.name, out.data, f => w.step('Saving…', f)); w.done(); toast(r.msg); return r; }
    } catch (e) { console.error(e); toast(e?.message && e.message.length < 140 ? e.message : 'That file could not be made. Try again.'); }
    finally { app.after3d(); }
    w.done();
  }

  // makes the files, then lends them to Data Centre with this client and place
  async function send(title, folder, note, make) {
    const w = working(title);
    try {
      await later(60);
      const files = await make(w);
      w.step('Sending…', .98); await later(30);
      const r = await sendToDataCentre(files, { client: app.S.client, location: app.S.place, folder, note }, f => w.step('Sending…', f)); toast(r.msg);
    } catch (e) { console.error(e); toast('That could not be sent. Try again.'); }
    finally { app.after3d(); w.done(); }
  }
  const folderFor = k => k === 'dxf' || k === 'ifc' || k === 'sched' ? 'cad' : /^(boq|bom|sched)/.test(k) ? 'estimates' : ['portfolio', 'drawings', 'boards', 'obj'].includes(k) ? 'design' : 'documents';

  // ---------- files ----------
  const FILES = () => {
    const n = name(), P = () => pk();
    return [
      ['portfolio', 'Project portfolio', 'Everything in one PDF: executive summary, boards, 3D views, drawings, BOQ, BOM and reports', `${n}_Portfolio.pdf`, w => P().portfolio(t => w.step(t))],
      ['boards', 'Presentation boards', 'Three sharp PDF pages that stay clear when zoomed', `${n}_Boards.pdf`, w => P().boardsPdf(null, t => w.step(t))],
      ['drawings', 'All drawings', 'Title-blocked sheets in one PDF', `${n}_Drawings.pdf`, () => P().drawingsPdf()],
      ['dxf', 'CAD drawings', 'DXF with layers, for AutoCAD and similar', `${n}_CAD.dxf`, () => P().dxfAll()],
      ['sched', 'Schedules', 'Doors, windows, rooms and steel pieces, counted', `${n}_schedules.csv`, () => toSchedules(app.S, app.estimate().M, app.unit())],
      ['ifc', 'BIM model (IFC)', 'Walls, floors, steel, roof, doors, windows, stairs and rooms, for Revit and other BIM tools', `${n}.ifc`, () => { const e = app.estimate(); return toIFC(app.S, e.M, e.g); }],
      ...[['boq', 'Bill of quantities', 'with live formulas', 'BOQ', '03_BOQ', () => P().boqXlsx()], ['bom', 'Bill of materials', 'materials with wastage, and the steel list', 'BOM', '04_BOM', () => P().bomXlsx()], ['sched', 'Schedules', 'doors and windows, rooms, areas, programme', 'Schedules', '05_Schedules', () => P().schedulesXlsx()]].flatMap(([k, title, about, file, report, excel]) => [
        [k, `${title} · Excel`, `Excel, ${about}`, `${n}_${file}.xlsx`, excel],
        [k + 'pdf', `${title} · PDF`, 'Laid out for printing and sending', `${n}_${file}.pdf`, () => P().reports.find(r => r.file === report).pdf()]]),
      ...P().reports.map((r, i) => /^0[345]_/.test(r.file) ? null : ['r' + i, r.title, 'PDF report', `${n}_${r.file.slice(3)}.pdf`, () => P().reports[i].pdf()]).filter(Boolean),
      ['obj', '3D model', 'OBJ, for SketchUp, Blender and similar', `${n}_model.obj`, () => { const v = app.sync3d(); return v.obj(); }],
    // the browser link cannot hand over a 3D model on its own; it travels inside the pack
    ].filter(f => !hosted || !/\.obj$/.test(f[3]));
  };
  function filesPane() {
    const last = app.lastPack?.id === app.project.id && app.lastPack.version === app.version ? app.lastPack : null;
    let canFilm = false; try { canFilm = app.viewer().canRecord(); } catch {}
    return `<div class="tile stack"><div class="label"><i class="rdot"></i> Complete project pack</div><div class="dm" style="font-size:30px">One ZIP. Every document.</div>
      <p class="note">Portfolio PDF, three presentation boards, each drawing as its own PDF and DXF, Excel BOQ, BOM and schedules, reports, 3D pictures and the 3D model, sorted into folders.</p>
      <label class="switch"><span>Include the building video${canFilm ? '' : ' (not possible on this device)'}</span><input type="checkbox" id="withvideo" ${canFilm && app.withVideo ? 'checked' : ''} ${canFilm ? '' : 'disabled'}><i></i></label>
      <div class="row"><button class="pill red" data-a="pack">${icon('box', 18)}Make the project pack</button>${last ? `<button class="pill" data-a="again">${icon('down', 18)}Save again · ${size(last.zip.byteLength || last.zip.size || last.zip.length)}</button>` : ''}</div>
      <p class="note">Takes about half a minute to a few minutes, depending on the device and the size of the building. Keep the app open.</p>
      ${last ? `<details class="fold" data-fold="inside"><summary>${last.files.length} files inside</summary><div class="in"><p class="mono small" style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(last.files.join('\n'))}</p></div></details>` : ''}</div>
      ${hosted ? '<p class="note">From this web link, CAD files are saved inside a ZIP, and the 3D model is in the project pack. The Android app saves them directly.</p>' : ''}
      <div class="label">One document at a time</div>${canSend ? '<p class="note">The arrow-out button sends that document to Royo Data Centre, where you approve it.</p>' : ''}<div class="filelist">${FILES().map(([k, title, about]) => `<div class="filerow"><div class="grow"><b>${esc(title)}</b><small>${esc(about)}</small></div>${canSend ? `<button class="round" data-send="${k}" aria-label="Send ${esc(title)} to Data Centre">${icon('send')}</button>` : ''}<button class="round" data-file="${k}" aria-label="Save ${esc(title)}">${icon('down')}</button></div>`).join('')}</div>
      ${app.store.settings.logo ? '' : '<p class="note">Add your studio name, address and logo under Settings on the home screen; they appear on every sheet.</p>'}`;
  }
  async function makePackNow() {
    const video = $('#withvideo', box)?.checked, p = app.project, ver = app.version;
    await job('Project pack', async w => {
      const P = pk(); let film = null;
      if (video) { const v = app.sync3d(); w.step('Recording the building video…', 0); film = await v.film({ seconds: 18, record: true, title: p.s.project, brand: app.store.settings.brand, onFrame: f => w.step(`Recording the building video… ${Math.min(100, Math.round(f * 100))}%`, f * .2) }).catch(e => { console.warn(e); return null; }); if (film && film.size < 1000) film = null; app.after3d(); }
      const out = await P.everything((t, f) => w.step(t, video ? .2 + f * .8 : f), { video: film });
      app.lastPack = { id: p.id, version: ver, name: out.name, zip: out.zip, files: out.files };
      if (video && !film) toast('The video could not be recorded on this device; the rest of the pack is complete.');
      return { name: out.name, data: out.zip };
    });
    if (!dead) paint();
  }

  // ---------- drawings ----------
  let picking = false; const picked = new Set();
  const fileOf = q => `${q.code}_${safeName(q.name)}`;
  // the web link only accepts a CAD file inside a ZIP
  async function cadFile(name, data) { return hosted ? { name: name.replace(/\.dxf$/, '_CAD.zip'), data: await zipFiles([{ path: name, data }]) } : { name, data }; }
  function drawingsPane() {
    const list = pk().sheets(), groups = [...new Set(list.map(q => q.group))];
    for (const i of picked) if (!list[i]) picked.delete(i);
    return `<div class="row"><button class="pill sm ${picking ? 'solid' : ''}" data-a="pick" aria-pressed="${picking}">${icon('check', 18)}${picking ? 'Done' : 'Select'}</button><button class="pill sm" data-a="drawpdf">${icon('down', 18)}All PDF</button><button class="pill sm" data-a="drawdxf">${icon('down', 18)}All CAD</button>${picking ? `<button class="pill sm" data-a="pickall">${picked.size === list.length ? 'Clear' : 'Tick all'}</button>` : ''}</div>` +
      groups.map(g => `<div class="label">${esc(g)}</div><div class="thumbs">${list.map((q, i) => q.group !== g ? '' : `<div class="thumb sheetcard ${picked.has(i) ? 'on' : ''}"><button class="open" data-sheet="${i}" aria-label="${picking ? 'Tick' : 'Open'} ${esc(q.name)}"><div class="paper">${toSVG(q.D)}</div><div class="t"><span class="label">${q.code}</span><br>${esc(q.name)}</div></button><div class="acts"><button data-pdf="${i}" aria-label="Save ${q.code} as PDF">PDF</button><button data-cad="${i}" aria-label="Save ${q.code} as CAD">CAD</button></div>${picking ? `<i class="tick" aria-hidden="true">${picked.has(i) ? icon('check', 18) : ''}</i>` : ''}</div>`).join('')}</div>`).join('') +
      '<p class="note">Concept drawings. Verify every dimension on site. With several ticked: PDF saves them as one file, CAD saves one file for each sheet.</p>' +
      (picking && picked.size ? `<div class="pickbar"><b>${picked.size} selected</b><button data-a="selpdf">Save PDF</button><button data-a="selcad">Save CAD</button>${canSend ? '<button data-a="selsend">Send</button>' : ''}</div>` : '');
  }
  const savePdf = i => { const q = pk().sheets()[i]; job(q.code, async () => ({ name: fileOf(q) + '.pdf', data: await pk().sheetPdf(i) })); };
  const saveCad = i => { const q = pk().sheets()[i]; job(q.code, () => cadFile(fileOf(q) + '.dxf', pk().sheetDxf(i))); };
  const chosen = () => [...picked].sort((a, b) => a - b);
  const chosenCad = () => chosen().map(i => ({ name: fileOf(pk().sheets()[i]) + '.dxf', data: pk().sheetDxf(i) }));
  function saveChosenPdf() { const list = chosen(); if (list.length === 1) return savePdf(list[0]); job(`${list.length} drawings`, async () => ({ name: `${name()}_Selected_drawings.pdf`, data: await pk().sheetsPdf(list) })); }
  async function saveChosenCad() {
    const files = chosenCad(); if (files.length === 1) return saveCad(chosen()[0]);
    if (hosted) return job('CAD files', async () => ({ name: `${name()}_CAD.zip`, data: await zipFiles(files.map(f => ({ path: f.name, data: f.data }))) }));
    const w = working('CAD files'); let done = 0, last = '';
    try { await later(60); for (const f of files) { w.step(`Saving ${f.name}`, done / files.length); const r = await saveFile(f.name, f.data); if (!r.ok) { last = r.msg; break; } done++; await later(40); } }
    finally { w.done(); }
    toast(done === files.length ? `Saved ${done} CAD files to your Downloads.` : `Saved ${done} of ${files.length}. ${last}`);
  }
  function sendChosen() {
    sheet({ title: 'Send to Data Centre', body: `<p>${picked.size} drawing${picked.size === 1 ? '' : 's'} ticked. Send them as separate CAD files (DXF), or together as one PDF?</p>`, actions: [
      { label: 'One PDF', run: () => { const list = chosen(); send('Drawings', 'design', 'Drawings (PDF)', async () => [{ name: `${name()}_Selected_drawings.pdf`, data: await pk().sheetsPdf(list) }]); } },
      { label: 'CAD files', kind: 'solid', run: () => { const files = chosenCad(); send('CAD files', 'cad', 'Drawings (DXF)', async () => files); } }] });
  }
  function openSheet(i) {
    const q = pk().sheets()[i]; if (!q) return;
    const sh = sheet({ title: q.code, wide: true, body: `<p class="note">${esc(q.name)} · drag to move, pinch to zoom, double tap to fit</p><div class="paperview"></div>`, actions: [
      { label: 'Save CAD', run: () => { saveCad(i); return true; } },
      { label: 'Save PDF', kind: 'solid', run: () => { savePdf(i); return true; } }] });
    paperView($('.paperview', sh.el), toSVG(q.D));
  }

  // ---------- boards ----------
  function boardsPane() {
    const B = app.boardCache?.id === app.project.id && app.boardCache.version === app.version ? app.boardCache.list : null;
    return B ? `<div class="row"><button class="pill sm solid" data-a="boardsall">${icon('down', 18)}All as PDF</button>${canSend ? `<button class="pill sm" data-a="boardsend">${icon('send', 18)}Send to Data Centre</button>` : ''}</div>` + B.map((b, i) => `<div class="stack"><div class="row spread"><div class="label">${esc(b.name)}</div><div class="row"><button class="pill sm solid" data-boardpdf="${i}">${icon('down', 18)}PDF</button><button class="pill sm" data-board="${i}">JPG</button></div></div><img class="board" src="${b.url}" alt="${esc(b.name)}" data-open="${i}"></div>`).join('') + '<p class="note">Use the PDF for sending and printing: words and drawings stay sharp when zoomed. 3D views are pictures.</p><div class="row"><button class="pill sm" data-a="boards">Make them again</button></div>'
      : `<div class="empty-box"><div class="dm" style="font-size:26px">Presentation boards</div><p class="note">Three one-page documents in the style of your references: a concept board, a presentation sheet and a design analysis, filled from this design.</p><button class="pill red" data-a="boards">${icon('spark', 18)}Make the boards</button></div>`;
  }
  async function makeBoards() {
    const id = app.project.id, ver = app.version;
    await job('Presentation boards', async w => { const P = pk(); const list = await P.boards(t => w.step(t)); const out = []; for (const b of list) out.push({ ...b, url: await dataURL(b.jpeg.data, 'image/jpeg') }); app.boardCache = { id, version: ver, list: out }; });
    if (!dead) paint();
  }

  // ---------- costs ----------
  function costsPane() {
    const e = app.estimate(), s = app.S, R = app.rates(), n = v => v.toLocaleString('en-IN', { maximumFractionDigits: 1 });
    const over = s.budget ? e.total - s.budget : 0;
    return `<div class="stats"><div class="stat red"><div class="label">Total estimate</div><b>${C.lakh(e.total)}</b></div><div class="stat"><div class="label">Per sq ft</div><b>${C.inr(e.perSqft)}</b></div><div class="stat"><div class="label">Steel</div><b>${(e.steelKg / 1000).toFixed(1)} t</b></div><div class="stat inv"><div class="label">Built-up</div><b>${Math.round(e.floor * C.SQFT).toLocaleString('en-IN')}</b><div class="label">sq ft</div></div></div>
      ${s.budget ? `<p class="warn">${over > 0 ? `Above the client budget of ${C.lakh(s.budget)} by ${C.lakh(over)}.` : `Within the client budget of ${C.lakh(s.budget)}, with ${C.lakh(-over)} to spare.`}</p>` : ''}
      <p class="warn">The starting rates are placeholders, not quotations. Enter your own rates; they are kept for every project.</p>
      <div class="row"><button class="pill sm solid" data-file="boq">${icon('down', 18)}BOQ Excel</button><button class="pill sm" data-file="bom">${icon('down', 18)}BOM Excel</button><button class="pill sm" data-file="boqpdf">${icon('down', 18)}BOQ PDF</button><button class="pill sm" data-file="bompdf">${icon('down', 18)}BOM PDF</button><button class="pill sm" data-a="resetrates">Reset rates</button></div>
      <div class="tw"><table><tr><th>Item</th><th class="r">Qty</th><th>Rate ₹</th><th class="r">Amount ₹</th></tr>${e.groups.map((g, gi) => `<tr class="h"><td colspan="3">${esc(g.name)}</td><td class="r">${C.inr(g.amt)}</td></tr>` + g.items.map((i, ii) => `<tr><td style="min-width:150px">${esc(i.name)}</td><td class="r">${n(i.qty)} ${i.unit}</td><td>${i.key ? `<input type="number" min="0" step="any" inputmode="decimal" data-r="${i.key}" id="rate_${gi}_${ii}" value="${i.rate}" aria-label="Rate for ${esc(i.name)}">` : n(i.rate)}</td><td class="r">${C.inr(i.amt)}</td></tr>`).join('')).join('')}
      <tr><td colspan="3">Subtotal</td><td class="r">${C.inr(e.sub)}</td></tr>${[['contingency', 'Contingency', e.cont], ['margin', 'Margin', e.margin], ['gst', 'GST (confirm the rate)', e.gst]].map(([k, l, v]) => `<tr><td colspan="2">${l} %</td><td><input type="number" min="0" step="any" inputmode="decimal" data-r="${k}" id="rate_${k}" value="${R[k]}" aria-label="${l} percent"></td><td class="r">${C.inr(v)}</td></tr>`).join('')}
      <tr class="g"><td colspan="3">Total</td><td class="r">${C.inr(e.total)}</td></tr></table></div>
      ${e.tk.rows.length && s.mainOn !== false ? `<div class="label">Steel take-off, main building</div><div class="tw"><table><tr><th>Member</th><th>Section</th><th class="r">Nos</th><th class="r">Length m</th><th class="r">kg/m</th><th class="r">kg</th></tr>${e.tk.rows.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.sec)}</td><td class="r">${r.nos}</td><td class="r">${n(r.total)}</td><td class="r">${r.kgm.toFixed(1)}</td><td class="r">${n(r.kg)}</td></tr>`).join('')}<tr class="h"><td colspan="5">Total steel with plates, bolts and allowances</td><td class="r">${n(e.steelKg)}</td></tr></table></div>` : ''}
      <p class="note">Section sizes are your selections or preliminary sizes chosen from span and height. They are not a structural design; a structural engineer must confirm them before fabrication.</p>`;
  }

  // ---------- options ----------
  function optionsPane() {
    const saved = app.project.saved || [], list = [{ name: 'Current', s: app.S }, ...saved], est = list.map(o => C.estimate(o.s, app.rates()));
    const rows = [['Floors', o => o.s.mainOn === false ? 'Blocks' : C.floorsText(o.s)], ['Size', o => `${app.fmtLen(o.s.W)} × ${app.fmtLen(o.s.L)}`], ['Built-up', (o, e) => app.area(e.floor)], ['Rooms', o => o.s.blocks.length], ['Style', o => `${C.STYLES[o.s.style].label} (${C.styleMatch(o.s).score}%)`], ['Roof', o => C.ROOF_SHAPES[o.s.roof]], ['Front wall', o => C.WALLS[o.s.front]], ['Cooling', o => C.OPTS.cooling[o.s.cooling]], ['Vastu', (o, e) => C.vastu(o.s, e.site, C.plotPoly(o.s)).score + '%'], ['Steel', (o, e) => `${(e.steelKg / 1000).toFixed(1)} t`], ['Cost', (o, e) => C.lakh(e.total)], ['Per sq ft', (o, e) => C.inr(e.perSqft)]];
    return `<div class="tile stack"><div class="label">Keep this design as an option, then try changes</div><div class="row nowrap"><input id="optname" maxlength="60" placeholder="Option name" aria-label="Option name"><button class="pill solid" data-a="saveopt" ${saved.length >= 12 ? 'disabled' : ''}>Save option</button></div></div>
      <div class="tw"><table><tr><th></th>${list.map((o, i) => `<th style="min-width:130px">${esc(o.name)}${i ? `<div class="row nowrap" style="margin-top:6px"><button class="pill sm" data-load="${i - 1}">Open</button><button class="round" data-del="${i - 1}" aria-label="Delete option">${icon('trash', 16)}</button></div>` : ''}</th>`).join('')}</tr>${rows.map(([l, f]) => `<tr><td>${l}</td>${list.map((o, i) => `<td>${esc(f(o, est[i]))}</td>`).join('')}</tr>`).join('')}</table></div>
      ${saved.length ? '' : '<p class="note">Saved options appear side by side here, so a client can compare cost, steel and style.</p>'}`;
  }

  function paint() {
    let html;
    try { html = sub === 'files' ? filesPane() : sub === 'drawings' ? drawingsPane() : sub === 'boards' ? boardsPane() : sub === 'costs' ? costsPane() : optionsPane(); }
    catch (e) { console.error(e); html = `<p class="warn">${esc(e.message || 'This page could not be made.')}</p>`; }
    put(box, html);
  }
  const saveKey = k => { const f = FILES().find(q => q[0] === k); if (f) job(f[1], async w => ({ name: f[3], data: await f[4](w) })); };
  box.addEventListener('click', e => {
    const t = q => e.target.closest(`[data-${q}]`)?.dataset[q];
    const a = t('a'), file = t('file'), sh = t('sheet'), b = t('board'), o = t('open'), load = t('load'), del = t('del');
    if (file) return saveKey(file);
    const sk = t('send'), pdf = t('pdf'), cad = t('cad'), bp = t('boardpdf');
    if (sk) { const f = FILES().find(q => q[0] === sk); if (f) return send(f[1], folderFor(sk), f[1], async w => [{ name: f[3], data: await f[4](w) }]); }
    if (pdf !== undefined) return savePdf(+pdf);
    if (cad !== undefined) return saveCad(+cad);
    if (bp !== undefined) { const q = app.boardCache.list[+bp]; return job(q.name, async w => ({ name: `${name()}_${safeName(q.name)}.pdf`, data: await pk().boardsPdf(q.kind, t => w.step(t)) })); }
    if (sh !== undefined) { if (!picking) return openSheet(+sh); const i = +sh; picked.has(i) ? picked.delete(i) : picked.add(i); return paint(); }
    if (b !== undefined) { const q = app.boardCache.list[+b]; return job(q.name, () => ({ name: `${name()}_${safeName(q.name)}.jpg`, data: q.jpeg.data })); }
    if (o !== undefined) { const q = app.boardCache.list[+o]; const v = sheet({ title: q.name, wide: true, body: '<div class="paperview"></div>' }); paperView($('.paperview', v.el), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${q.jpeg.w} ${q.jpeg.h}"><image href="${q.url}" width="${q.jpeg.w}" height="${q.jpeg.h}"/></svg>`); return; }
    if (load !== undefined) { app.replace(JSON.parse(JSON.stringify(app.project.saved[+load].s))); return toast('Option opened. Undo brings the previous design back.', [{ label: 'Undo', run: () => app.undo() }]); }
    if (del !== undefined) { const list = app.project.saved; return ask('Delete option', `Delete “${list[+del].name}”?`, 'Delete', true).then(y => y && app.saveOptions(list.filter((_, i) => i !== +del))); }
    if (a === 'pack') return makePackNow();
    if (a === 'again') return job('Project pack', () => ({ name: app.lastPack.name, data: app.lastPack.zip }));
    if (a === 'drawpdf') return saveKey('drawings'); if (a === 'drawdxf') return job('CAD drawings', () => cadFile(`${name()}_CAD.dxf`, pk().dxfAll()));
    if (a === 'pick') { picking = !picking; if (!picking) picked.clear(); return paint(); }
    if (a === 'pickall') { const n = pk().sheets().length; if (picked.size === n) picked.clear(); else for (let i = 0; i < n; i++) picked.add(i); return paint(); }
    if (a === 'selpdf') return saveChosenPdf(); if (a === 'selcad') return saveChosenCad(); if (a === 'selsend') return sendChosen();
    if (a === 'boardsall') return saveKey('boards'); if (a === 'boardsend') return send('Presentation boards', 'design', 'Presentation boards', async w => [{ name: `${name()}_Boards.pdf`, data: await pk().boardsPdf(null, t => w.step(t)) }]);
    if (a === 'boards') return makeBoards();
    if (a === 'resetrates') return ask('Reset rates', 'Put every rate back to the starting placeholders?', 'Reset').then(y => y && app.setting({ R: {} }));
    if (a === 'saveopt') { const list = app.project.saved || [], n = $('#optname', box).value.trim() || `Option ${list.length + 1}`; app.saveOptions([...list, { name: n, s: JSON.parse(JSON.stringify(app.S)) }]); box._h = null; paint(); toast('Option saved.'); }
  });
  box.addEventListener('change', e => {
    if (e.target.id === 'withvideo') { app.withVideo = e.target.checked; return; }
    const k = e.target.dataset.r; if (!k) return; const v = parseFloat(e.target.value), R = { ...app.store.settings.R };
    if (Number.isFinite(v) && v >= 0) R[k] = v; else delete R[k];
    setTimeout(() => app.setting({ R }), 0);
  });
  return {
    update() { paint(); }, destroy() { dead = true; },
    header: () => ({ subnav: [['files', 'Files'], ['drawings', 'Drawings'], ['boards', 'Boards'], ['costs', 'Costs'], ['options', 'Options']] }),
  };
}
