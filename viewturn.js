// Turning the drawing board: the plot can be rotated under your hand until a wall lies square to the screen, then locked.
// Rooms drawn or added while it is turned come out square to the screen.
import { make, icon } from './ui.js';

const round = v => Math.round((((v % 360) + 540) % 360 - 180) * 10) / 10;

// host: the drawing area. api: S(), set(patch), target() → { ang, name } the angle that squares the board to the picked room or the road
export function viewTurn(host, column, api) {
  const button = make('<button class="round" type="button" data-turnview aria-label="Turn or lock the board" aria-expanded="false" style="font-size:10px">TURN</button>');
  if (column) column.appendChild(button); else { button.classList.add('turnbtn'); host.appendChild(button); }
  const strip = make('<div class="turnstrip" hidden></div>'); host.appendChild(strip);
  let open = false, drawn = '';
  function paint() {
    const s = api.S(), a = s.viewAng ?? api.rest(), locked = s.viewLock;
    button.classList.toggle('on', locked); button.innerHTML = locked ? 'LOCK' : 'TURN'; button.setAttribute('aria-expanded', open);
    strip.hidden = !open; if (!open) return;
    const t = api.target();
    const html = `<div class="line"><b>${locked ? 'Board locked' : `Board turned ${+a.toFixed(1)}°`}</b><button type="button" data-v="close" aria-label="Close">${icon('close', 16)}</button></div>
      <div class="btns">${locked ? '' : `<button type="button" data-v="-15">⟲ 15°</button><button type="button" data-v="-1">⟲ 1°</button><button type="button" data-v="1">⟳ 1°</button><button type="button" data-v="15">⟳ 15°</button><button type="button" data-v="square">Square to ${t.name}</button><button type="button" data-v="reset">Reset</button>`}<button type="button" data-v="lock" class="main">${locked ? 'Unlock' : 'Lock here'}</button></div>
      <p>${locked ? 'One finger moves rooms only. Two fingers slide and zoom.' : 'Twist with two fingers to turn freely.'}</p>`;
    if (html !== drawn) { drawn = html; strip.innerHTML = html; }
  }
  button.addEventListener('click', e => { e.stopPropagation(); open = !open; paint(); });
  strip.addEventListener('click', e => {
    const v = e.target.closest('[data-v]')?.dataset.v; if (!v) return; const s = api.S(), a = s.viewAng ?? api.rest();
    if (v === 'close') { open = false; return paint(); }
    if (v === 'lock') api.set({ viewLock: !s.viewLock, viewAng: round(a) });
    else if (v === 'reset') api.set({ viewAng: null });
    else if (v === 'square') api.set({ viewAng: round(api.target().ang) });
    else api.set({ viewAng: round(a + +v) });
    paint();
  });
  paint();
  return { paint, destroy() { button.remove(); strip.remove(); } };
}
