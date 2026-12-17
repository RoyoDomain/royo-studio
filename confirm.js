// Typed values wait for the Confirm button. Several boxes can be filled first and applied together.
// A box marked data-free has its own button, and dialogs and the new-project steps have theirs.
import { make, toast } from './ui.js';

const FT = .3048;
const eligible = el => el && el.matches?.('input[type=number],input[type=text],textarea') && el.closest('#main') && !el.dataset.free && !el.readOnly
  && !el.closest('.wizard,.veil,.client,.confirmbar') && document.querySelector('#nav .bar');
const labelOf = el => (el.closest('label')?.querySelector('span')?.textContent || el.getAttribute('aria-label') || 'Value').trim();
// the unit a length box is written in, if it is one
const unitOf = el => /\((ft|m)\)/.exec(labelOf(el))?.[1] || null;
const keyOf = el => el.id ? `#${el.id}` : ['data-f', 'data-k', 'data-r', 'data-roof'].map(a => el.getAttribute(a) !== null ? `[${a}="${CSS.escape(el.getAttribute(a))}"]` : '').join('') || null;
// which thing the box belongs to, so that a value is never applied to something else after the panel changes
const contextOf = () => `${document.querySelector('#nav [aria-selected=true]')?.dataset.tab || ''}|${document.querySelector('#main .panel h2, #main .panel .dm')?.textContent || ''}`;
const ftin = metres => { let i = Math.round(metres / .0254); const f = Math.floor(i / 12); i -= f * 12; return `${f}'-${i}"`; };

export function installConfirm() {
  const pending = new Map(); // key → { value, was, context, unit, typed, label }
  let applying = false, last = null;
  const bar = make(`<div class="confirmbar" hidden role="region" aria-label="Confirm typed values"><div class="info" role="status"></div><div class="units" hidden><span>Typed in</span><button type="button" data-u="ft">ft</button><button type="button" data-u="m">m</button></div><div class="acts"><button type="button" data-c="no">Cancel</button><button type="button" data-c="yes">Confirm</button></div></div>`);
  document.body.appendChild(bar);
  const info = bar.querySelector('.info'), units = bar.querySelector('.units');
  const find = key => document.querySelector(`#main ${key}`);
  const metresOf = p => parseFloat(p.value) * (p.typed === 'ft' ? FT : 1);

  function paint() {
    // boxes that went away because another thing was picked are given up
    bar.hidden = !pending.size; if (!pending.size) { last = null; return; }
    const p = pending.get(last) || [...pending.values()].pop(), n = pending.size;
    units.hidden = !p.unit;
    for (const b of units.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.u === p.typed);
    const m = metresOf(p), read = p.unit && Number.isFinite(m) ? `${ftin(m)} = ${m.toFixed(2)} m` : p.value.split('\n')[0].slice(0, 30);
    info.textContent = `${p.label.replace(/\s*\((ft|m)\)/, '')}: ${read || '(empty)'}${n > 1 ? ` · ${n} values waiting` : ''}`;
    place();
  }
  // stays above the on-screen keyboard
  function place() { const v = window.visualViewport, hidden = v ? Math.max(0, innerHeight - v.height - v.offsetTop) : 0; bar.style.bottom = hidden > 60 ? `${hidden + 8}px` : ''; }
  window.visualViewport?.addEventListener('resize', place);

  function note(el) {
    const key = keyOf(el); if (!key) return;
    let p = pending.get(key);
    if (!p) { p = { was: el.defaultValue, context: contextOf(), unit: unitOf(el), label: labelOf(el) }; p.typed = p.unit; pending.set(key, p); }
    p.value = el.value; last = key; el.classList.add('waiting');
    if (p.value === p.was && p.typed === p.unit) { pending.delete(key); el.classList.remove('waiting'); }
    paint();
    if (!bar.hidden && el.getBoundingClientRect().bottom > bar.getBoundingClientRect().top - 6) el.scrollIntoView({ block: 'center' });
  }
  function drop() {
    for (const [key, p] of pending) { const el = find(key); if (el) { el.value = p.was; el.classList.remove('waiting'); } }
    pending.clear(); paint();
  }
  async function apply() {
    if (applying) return; applying = true; document.activeElement?.blur?.();
    try {
      while (pending.size) {
        const [key, p] = pending.entries().next().value; pending.delete(key);
        const el = find(key); if (!el || p.context !== contextOf()) { toast(`${p.label} was not applied because the panel changed. Please enter it again.`); continue; }
        let value = p.value;
        if (p.unit && p.typed !== p.unit && Number.isFinite(parseFloat(value))) value = String(+(metresOf(p) / (p.unit === 'ft' ? FT : 1)).toFixed(4));
        el.value = value; el.classList.remove('waiting');
        const ev = new Event('change', { bubbles: true }); ev.confirmed = true; el.dispatchEvent(ev);
        await new Promise(r => setTimeout(r, 90));
      }
    } finally { applying = false; paint(); }
  }

  // keys the browser's change events until they are confirmed
  document.addEventListener('input', e => { if (!applying && eligible(e.target)) note(e.target); }, true);
  document.addEventListener('change', e => { if (e.confirmed || !eligible(e.target) || !keyOf(e.target)) return; e.stopImmediatePropagation(); note(e.target); }, true);
  document.addEventListener('keydown', e => {
    if (!pending.size) return;
    if (e.key === 'Enter' && eligible(e.target) && e.target.tagName !== 'TEXTAREA') { e.preventDefault(); apply(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); drop(); }
  }, true);
  // until the waiting values are settled, other buttons wait too, so that nothing typed is lost
  document.addEventListener('click', e => {
    if (!pending.size || applying) return;
    if (e.target.closest('.confirmbar') || e.target.closest('summary,.toast') || eligible(e.target) || eligible(e.target.closest('label')?.querySelector('input,textarea'))) return;
    if (![...pending.keys()].some(find)) { pending.clear(); return paint(); }
    e.preventDefault(); e.stopImmediatePropagation(); bar.classList.remove('nudge'); void bar.offsetWidth; bar.classList.add('nudge');
  }, true);
  bar.addEventListener('pointerdown', e => e.preventDefault());
  bar.addEventListener('click', e => {
    const c = e.target.closest('[data-c]')?.dataset.c, u = e.target.closest('[data-u]')?.dataset.u;
    if (u) { const p = pending.get(last); if (p) { p.typed = u; paint(); } return; }
    if (c === 'yes') apply(); if (c === 'no') drop();
  });
  // a panel drawn again keeps what is still waiting
  new MutationObserver(() => {
    if (!pending.size || applying) return;
    const here = contextOf();
    for (const [key, p] of pending) { const el = find(key); if (el && p.context === here) { if (el.value !== p.value) el.value = p.value; el.classList.add('waiting'); } }
    if (!document.querySelector('#nav .bar')) { pending.clear(); paint(); }
  }).observe(document.getElementById('main'), { childList: true, subtree: true });
  return { pending: () => pending.size, apply, drop };
}
