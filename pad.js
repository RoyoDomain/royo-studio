// The eight-direction move pad: exact moves where a finger is too coarse. Hold a button to keep moving.
import { make, icon } from './ui.js';

const STEPS = { ft: [[1 / 12, '1 in'], [.5, '6 in'], [1, '1 ft'], [5, '5 ft']], m: [[.025, '25 mm'], [.1, '100 mm'], [.5, '0.5 m'], [1, '1 m']] };
// arrow angle for each cell of the 3 × 3 block, clockwise from straight up
const DIRS = [[-1, 1, -45], [0, 1, 0], [1, 1, 45], [-1, 0, -90], null, [1, 0, 90], [-1, -1, -135], [0, -1, 180], [1, -1, 135]];
const arrow = a => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="transform:rotate(${a}deg)"><path d="M12 19V5M6 11l6-6 6 6"/></svg>`;
const NAMES = { '0,1': 'up', '0,-1': 'down', '-1,0': 'left', '1,0': 'right', '-1,1': 'up left', '1,1': 'up right', '-1,-1': 'down left', '1,-1': 'down right' };
let chosen = 1; // the step is remembered while the app is open

// host: where the pad floats. move(ax, ay, metres, first): ax is right (+1) or left, ay is up (+1) or down.
export function movePad(host, { unit, move }) {
  const el = make('<div class="pad" hidden role="group" aria-label="Move the selection"></div>');
  host.appendChild(el);
  let wait = 0, beat = 0, corner = 0, label = '';
  const steps = () => STEPS[unit()] || STEPS.m;
  const metres = () => steps()[chosen][0] * (unit() === 'ft' ? .3048 : 1);
  function paint() {
    el.innerHTML = `<div class="padhead"><span>${label}</span><button data-corner aria-label="Move the pad to the other side">${icon('rotate', 14)}</button></div><div class="padgrid">${DIRS.map(d => d ? `<button data-x="${d[0]}" data-y="${d[1]}" aria-label="Move ${NAMES[d[0] + ',' + d[1]]}">${arrow(d[2])}</button>` : `<button class="step" data-step aria-label="Step ${steps()[chosen][1]}. Tap to change">${steps()[chosen][1]}</button>`).join('')}</div>`;
    el.classList.toggle('far', !!corner);
  }
  const stop = () => { clearTimeout(wait); clearInterval(beat); wait = beat = 0; };
  el.addEventListener('pointerdown', e => {
    e.stopPropagation();
    const b = e.target.closest('[data-x]'); if (!b) return;
    e.preventDefault(); stop();
    const ax = +b.dataset.x, ay = +b.dataset.y;
    try { b.setPointerCapture(e.pointerId); } catch {}
    if (move(ax, ay, metres(), true) === false) return;
    wait = setTimeout(() => { beat = setInterval(() => { if (!el.isConnected || el.hidden || move(ax, ay, metres(), false) === false) stop(); }, 170); }, 420);
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, stop);
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('click', e => {
    if (e.target.closest('[data-step]')) { chosen = (chosen + 1) % steps().length; paint(); }
    else if (e.target.closest('[data-corner]')) { corner = 1 - corner; paint(); }
    else { const b = e.target.closest('[data-x]'); if (b && e.detail === 0) move(+b.dataset.x, +b.dataset.y, metres(), true); } // keyboard
  });
  return {
    show(name) { const was = el.hidden; if (was || name !== label) { label = name; paint(); } el.hidden = false; },
    hide() { stop(); el.hidden = true; },
    // the width it takes on the left (positive) or right (negative) of its view
    inset: () => el.hidden ? 0 : (corner ? -1 : 1) * el.offsetWidth,
    destroy() { stop(); el.remove(); },
  };
}
