// "Design from a request": the client's words become three concepts.
import * as C from './core.js';
import { generate } from './design.js';
import { $, esc, icon, toast, later } from './ui.js';

const EXAMPLES = [
  'Retail mall at Iyer Bungalow Street, Madurai. Plot 60 x 90 ft, road on the east. Stilt parking + 3 floors, shops on ground and first, food court on top, lift and two staircases, toilets on every floor, glass front.',
  'G+1 farm house, 40 x 50 ft, 3 bedrooms, living and dining, kitchen, pooja room, wide verandah, sloped tile roof, car parking and garden.',
  'Cloud kitchen with takeaway counter, 30 x 60 ft, self-service dining for 40, live dum cooking, cold storage, wash area and staff toilet. Industrial style.',
  'PEB warehouse 80 x 150 ft, 8 m eave height, loading bay for 2 trucks, small office on a mezzanine, security cabin.',
  'Wedding hall for 400 guests with stage, dining hall on the first floor, green rooms, toilets and parking for 30 cars. Traditional style.',
];

export function briefScreen(app, root) {
  root.innerHTML = `<div class="page dotbg"><div class="in"><div class="tile stack"><div class="grid2"><label><span>Plot length, front to back (ft)</span><input id="b_len" type="number" step="any" min="0" inputmode="decimal"></label><label><span>Plot breadth, along the road (ft)</span><input id="b_wid" type="number" step="any" min="0" inputmode="decimal"></label></div><div class="label">What does the client want?</div><textarea id="req" rows="7" placeholder="Write it the way the client said it: plot size, floors, rooms, style, parking, roof…"></textarea>
    <div class="chips scroll" id="examples">${['Retail mall', 'Farm house', 'Cloud kitchen', 'Warehouse', 'Wedding hall'].map((n, i) => `<button class="chip" data-ex="${i}">${n}</button>`).join('')}</div>
    <div class="grid2"><label><span>Client name</span><input id="b_client"></label><label><span>Project name (optional)</span><input id="b_project"></label></div>
    <button class="pill red block" id="go">${icon('spark', 18)}Create three concepts</button>
    <p class="note">Works offline by reading building words and sizes from the text. It does not understand every sentence, so check what it picked up, then adjust the plan.</p></div>
    <div id="result" class="stack"></div></div></div>`;
  const req = $('#req', root), result = $('#result', root);
  if (app.route.base) req.value = app.route.base.request || '';
  req.value ||= app.route.draft || '';
  if (app.route.plotDims) [$('#b_len', root).value, $('#b_wid', root).value] = app.route.plotDims;
  let options = [], run = 0;

  async function create() {
    let text = req.value.trim(); if (text.length < 8) return toast('Write a line or two about what is wanted.');
    const long = parseFloat($('#b_len', root).value), wide = parseFloat($('#b_wid', root).value);
    if (long > 0 && wide > 0) { app.route.plotDims = [long, wide]; text = `Plot ${wide} x ${long} ft. ${text}`; } else if (long > 0 || wide > 0) return toast('Enter both the plot length and breadth, or leave both empty.');
    const mine = ++run; app.route.draft = req.value;
    result.innerHTML = '<div class="spin" role="status" aria-label="Working"><i></i><i></i><i></i></div>';
    await later(60);
    let g;
    try { g = generate(text, { client: $('#b_client', root).value.trim(), project: $('#b_project', root).value.trim() || 'New project', place: '' }); }
    catch (e) { console.error(e); result.innerHTML = '<p class="warn">This request could not be turned into a design. Add the building type, size and number of floors.</p>'; return; }
    if (mine !== run) return;
    options = g.options.map(o => ({ ...o, s: C.sanitize({ ...o.s, request: text }) }));
    const notes = [...new Set(options[0].assumed)];
    result.innerHTML = `<div class="tile"><h3><i class="rdot"></i>Read from the request</h3><div class="tw"><table>${g.understood.map(([a, b]) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`).join('')}</table></div>${notes.length ? `<p class="note" style="margin-top:10px">Assumed: ${notes.map(esc).join(' ')}</p>` : ''}</div>
      <div class="cards">${options.map((o, i) => { const e = C.estimate(o.s, app.rates()); return `<article class="tile opt"><div class="pic" id="pic${i}"></div><div class="row spread nowrap"><div class="dm" style="font-size:26px">${o.letter}</div><div class="grow"><b>${esc(o.title)}</b><div class="label">${esc(o.style)}</div></div></div><p class="note">${esc(o.about)}</p>
      <div class="stats" style="grid-template-columns:repeat(2,1fr)"><div class="stat"><div class="label">Built-up</div><b style="font-size:19px">${esc(app.area(e.floor))}</b></div><div class="stat"><div class="label">Rough cost</div><b style="font-size:19px">${C.lakh(e.total)}</b></div></div>
      <p class="small">${o.rooms} rooms placed · ${C.floorsText(o.s)}</p>${o.missed.length ? `<p class="small redtxt">Did not fit: ${o.missed.map(esc).join(', ')}</p>` : ''}${o.left.length ? `<p class="small mut">Outside, needs checking: ${o.left.map(esc).join(', ')}</p>` : ''}
      <button class="pill solid block" data-use="${i}">Use concept ${o.letter}</button></article>`; }).join('')}</div>`;
    result.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // pictures come after the cards, one at a time
    for (let i = 0; i < options.length; i++) {
      await later(40); if (mine !== run || !result.isConnected) return;
      try { const v = app.viewer(); v.build(options[i].s); const url = v.snapshot('corner', 640, 400); app.after3d(); const el = $('#pic' + i, result); if (el) el.style.backgroundImage = `url(${url})`; } catch (e) { console.warn(e); return; }
    }
  }
  $('#go', root).onclick = create;
  $('#examples', root).onclick = e => { const i = e.target.dataset.ex; if (i !== undefined) { req.value = EXAMPLES[+i]; app.route.draft = req.value; } };
  result.addEventListener('click', e => { const i = e.target.closest('[data-use]')?.dataset.use; if (i !== undefined) { run++; app.route.draft = ''; app.route.plotDims = null; app.create(options[+i].s); } });
  return { destroy() { run++; }, header: () => ({ title: 'New design', label: 'From a client request' }) };
}
