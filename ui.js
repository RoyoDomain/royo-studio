// Small interface helpers: markup, icons, sheets, messages and form fields.
export const $ = (q, el = document) => el.querySelector(q);
export const $$ = (q, el = document) => [...el.querySelectorAll(q)];
export const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const make = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
export const later = ms => new Promise(r => setTimeout(r, ms));
export const safeName = t => String(t || 'project').replace(/[^\p{L}\p{N}\-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60) || 'project';

const P = {
  back: 'M15 5l-7 7 7 7', send: 'M4 12l16-8-6 16-3-6zM11 14l4-5', next: 'M9 5l7 7-7 7', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', close: 'M6 6l12 12M18 6L6 18', check: 'M5 13l4 4L19 7',
  undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 016 6', redo: 'M15 7l5 5-5 5M20 12H10a6 6 0 00-6 6', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1', rotate: 'M20 12a8 8 0 11-3-6.2M20 4v5h-5', fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  home: 'M4 11l8-7 8 7M6 10v10h12V10', plan: 'M4 4h16v16H4zM4 12h7v8M11 4v4M15 12h5', cube: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9',
  site: 'M12 21s7-6.2 7-11.5A7 7 0 005 9.500C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 100-5 2.500 2.500 0 000 5z', design: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 4v6M10 14v6',
  box: 'M4 8l8-4 8 4v9l-8 4-8-4zM8 6l8 4M12 12v9', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
  sun: 'M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19', moon: 'M20 14.500A8 8 0 019.500 4 8 8 0 1020 14.500z',
  gear: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4',
  cursor: 'M6 3l12 9-6 1-3 6z', room: 'M4 5h16v14H4zM4 11h6', door: 'M6 21V4h10v17M4 21h16M13 12h.01', window: 'M4 5h16v14H4zM12 5v14M4 12h16',
  wall: 'M3 6h18v4H3zM3 14h18v4H3zM9 6v4M15 14v4', steel: 'M5 4h14M5 20h14M12 4v16', path: 'M5 20c0-8 14-8 14-16M9 20c0-5 14-7 14-14', rail: 'M3 8h18M6 8v12M12 8v12M18 8v12',
  stair: 'M3 20h5v-4h5v-4h5V8h3', chair: 'M7 4v9h10V4M5 13h14v3H5zM7 16v4M17 16v4', more: 'M5 12h.01M12 12h.01M19 12h.01', layers: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5',
  play: 'M8 5l11 7-11 7z', stop: 'M7 7h10v10H7z', record: 'M12 19a7 7 0 100-14 7 7 0 000 14z', down: 'M12 4v11M7 11l5 5 5-5M5 20h14', share: 'M12 15V4M8 8l4-4 4 4M5 13v7h14v-7',
  camera: 'M4 8h4l2-3h4l2 3h4v11H4zM12 17a3.500 3.500 0 100-7 3.500 3.500 0 000 7z', doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6', file: 'M7 3h7l5 5v13H7zM14 3v5h5',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM16 16l4 4', spark: 'M12 3l2 7 7 2-7 2-2 7-2-7-7-2 7-2z', open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', full: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  compass: 'M12 21a9 9 0 100-18 9 9 0 000 18zM15.500 8.500l-2 5-5 2 2-5z', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
};
export const icon = (n, size = 22) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${P[n] || P.more}"/></svg>`;

let toastTimer = 0;
export function toast(text, actions = []) {
  const el = $('#toast'); clearTimeout(toastTimer);
  el.innerHTML = `<span>${esc(text)}</span>${actions.map((a, i) => `<button data-i="${i}">${esc(a.label)}</button>`).join('')}`;
  el.hidden = false;
  el.onclick = e => { const b = e.target.closest('button'); if (b) { el.hidden = true; actions[+b.dataset.i].run(); } };
  toastTimer = setTimeout(() => el.hidden = true, actions.length ? 9000 : 3600);
}

// A sheet that slides over the page. Returns { el, body, close }.
const stack = [];
export function sheet({ title, body = '', actions = [], wide = false, onClose } = {}) {
  const el = make(`<div class="veil"><div class="sheet ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2><button class="round" data-x aria-label="Close">${icon('close')}</button></header><div class="sheet-body">${body}</div>${actions.length ? `<footer>${actions.map((a, i) => `<button class="pill ${a.kind || ''}" data-a="${i}">${esc(a.label)}</button>`).join('')}</footer>` : ''}</div></div>`);
  let open = true;
  const close = () => { if (!open) return; open = false; el.remove(); stack.splice(stack.indexOf(api), 1); onClose?.(); };
  const api = { el, body: el.querySelector('.sheet-body'), close };
  el.addEventListener('click', e => {
    if (e.target === el || e.target.closest('[data-x]')) return close();
    const b = e.target.closest('footer [data-a]'); if (b) { const keep = actions[+b.dataset.a].run?.(api); if (keep !== true) close(); }
  });
  document.body.appendChild(el); stack.push(api);
  return api;
}
export const closeTop = () => { const s = stack[stack.length - 1]; if (!s) return false; s.close(); return true; };
export const closeAll = () => { while (closeTop()); };
export const ask = (title, text, yes = 'Yes', danger = false) => new Promise(ok => { let done = false; sheet({ title, body: `<p>${esc(text)}</p>`, actions: [{ label: 'Cancel' }, { label: yes, kind: danger ? 'red' : 'solid', run: () => { done = true; ok(true); } }], onClose: () => { if (!done) ok(false); } }); });

// ---------- form fields ----------
// def: [key, label, type, extra]. type: text | number | len | select | check | area | color
export function field([k, label, type = 'text', extra], v, unit, fac) {
  const id = 'f_' + k;
  if (type === 'check') return `<label class="switch"><span>${label}</span><input id="${id}" data-k="${k}" data-t="check" type="checkbox" ${v ? 'checked' : ''}><i></i></label>`;
  let ctl;
  if (type === 'select') ctl = `<select id="${id}" data-k="${k}">${options(extra, v)}</select>`;
  else if (type === 'area') ctl = `<textarea id="${id}" data-k="${k}" rows="${extra || 5}">${esc(v)}</textarea>`;
  else if (type === 'len') ctl = `<input id="${id}" data-k="${k}" data-t="len" type="number" step="any" inputmode="decimal" value="${+(v / fac).toFixed(2)}">`;
  else if (type === 'number') ctl = `<input id="${id}" data-k="${k}" data-t="number" type="number" step="any" inputmode="decimal" value="${v}">`;
  else if (type === 'color') ctl = `<input id="${id}" data-k="${k}" type="color" value="${esc(v)}">`;
  else ctl = `<input id="${id}" data-k="${k}" type="text" value="${esc(v)}" ${extra ? `placeholder="${esc(extra)}"` : ''}>`;
  return `<label class="${type === 'area' ? 'wide' : ''}"><span>${label}${type === 'len' ? ` (${unit})` : ''}</span>${ctl}</label>`;
}
export const options = (o, v) => (Array.isArray(o) ? o : Object.entries(o).map(([k, l]) => [k, typeof l === 'string' ? l : Array.isArray(l) ? l[0] : l.label])).map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('');
export const readField = (el, fac) => el.type === 'checkbox' ? el.checked : el.dataset.t === 'len' ? parseFloat(el.value) * fac : el.dataset.t === 'number' ? parseFloat(el.value) : el.value;
export const chips = (name, list, v, cls = '') => `<div class="chips ${cls}" data-chips="${name}">${list.map(([k, l]) => `<button type="button" class="chip" data-v="${esc(k)}" aria-pressed="${String(k) === String(v)}">${l}</button>`).join('')}</div>`;

// Replace the markup of a box only when it changes, keeping the focused field and scroll place.
export function put(el, html) {
  if (!el || el._h === html) return false; el._h = html;
  const a = document.activeElement, id = a && el.contains(a) ? a.id : null, top = el.scrollTop;
  el.innerHTML = html; el.scrollTop = top;
  if (id) document.getElementById(id)?.focus({ preventScroll: true });
  return true;
}
export const readFile = (file, how = 'dataURL') => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; how === 'dataURL' ? r.readAsDataURL(file) : r.readAsText(file); });
export const loadImage = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That picture could not be read.')); i.src = src; });
export async function shrinkImage(src, max, type = 'image/png', quality = .8) {
  const img = await loadImage(src), k = Math.min(1, max / img.width, max / img.height), c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k)); const g = c.getContext('2d');
  if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
  g.drawImage(img, 0, 0, c.width, c.height); return c.toDataURL(type, quality);
}

// A drawing on white paper that can be dragged and pinched.
export function paperView(host, svg) {
  host.innerHTML = `<div class="move">${svg}</div>`;
  const move = host.firstChild, el = move.firstElementChild; if (!el) return;
  const vb = (el.getAttribute('viewBox') || '0 0 800 600').split(/\s+/).map(Number), ratio = vb[3] / vb[2];
  let k = 1, x = 0, y = 0, base = 800, last = null;
  const apply = () => { move.style.transform = `translate(${x}px,${y}px) scale(${k})`; };
  const fit = () => { const w = host.clientWidth, h = host.clientHeight; if (!w || !h) return; base = Math.min(w, h / ratio); el.setAttribute('width', base); el.setAttribute('height', base * ratio); k = 1; x = (w - base) / 2; y = (h - base * ratio) / 2; apply(); };
  const zoom = (f, cx, cy) => { const n = Math.min(12, Math.max(.6, k * f)); x = cx - (cx - x) * n / k; y = cy - (cy - y) * n / k; k = n; apply(); };
  const points = new Map();
  host.onpointerdown = e => { try { host.setPointerCapture(e.pointerId); } catch {} points.set(e.pointerId, [e.clientX, e.clientY]); last = null; };
  host.onpointermove = e => {
    if (!points.has(e.pointerId)) return; const was = points.get(e.pointerId); points.set(e.pointerId, [e.clientX, e.clientY]);
    if (points.size === 1) { x += e.clientX - was[0]; y += e.clientY - was[1]; return apply(); }
    const [a, b] = [...points.values()], r = host.getBoundingClientRect(), d = Math.hypot(a[0] - b[0], a[1] - b[1]), mx = (a[0] + b[0]) / 2 - r.left, my = (a[1] + b[1]) / 2 - r.top;
    if (last) { x += mx - last.mx; y += my - last.my; zoom(d / last.d, mx, my); } last = { d, mx, my };
  };
  host.onpointerup = host.onpointercancel = e => { points.delete(e.pointerId); last = null; };
  host.onwheel = e => { e.preventDefault(); const r = host.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * .0016), e.clientX - r.left, e.clientY - r.top); };
  host.ondblclick = fit;
  fit(); requestAnimationFrame(fit);
}

// A cover shown while documents are being made, so that nothing else is touched meanwhile.
export const busy = { on: false };
export function working(title) {
  busy.on = true;
  globalThis.RoyoNative?.keepAwake?.(true);
  const el = make(`<div class="veil" style="z-index:35;align-items:center"><div class="sheet" role="alertdialog" aria-label="${esc(title)}"><header><h2>${esc(title)}</h2></header><div class="sheet-body progress"><div class="track">${'<i></i>'.repeat(30)}</div><p class="note" role="status">Starting…</p></div></div></div>`);
  document.body.appendChild(el);
  const dots = $$('.track i', el), text = $('p', el); let wake = null;
  navigator.wakeLock?.request('screen').then(w => { busy.on ? wake = w : w.release(); }).catch(() => {});
  return {
    step(t, f) { text.textContent = t; if (f != null) dots.forEach((d, i) => d.classList.toggle('on', i < Math.round(f * dots.length))); else dots.forEach((d, i) => d.classList.toggle('on', i === (this.n = ((this.n || 0) + 1)) % dots.length)); },
    done() { busy.on = false; globalThis.RoyoNative?.keepAwake?.(false); wake?.release?.().catch(() => {}); el.remove(); },
  };
}
