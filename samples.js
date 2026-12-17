import * as C from './core.js';
export function office() {
  let s = C.sanitize({ ...C.defaults('office'), project: 'Test Office', storeys: 3, W: 16, L: 24, plotW: 30, plotD: 40, stilt: false, boundary: 'wall', gate: true, trees: 8, cars: 4 });
  const fr = C.frameFor(s, C.fitSite(s)), P = (x, z) => fr.plot(x, z);
  const blk = (kind, x, z, w, d, level, extra = {}) => C.newBlock(kind, P(x, z).x, P(x, z).y, { w, d, level, rot: fr.ang * 180 / Math.PI, ...extra });
  return C.sanitize({ ...s, items: [
    { type: 'stair', level: 0, ...P(-6, -9.5), rot: 0 }, { type: 'lift', level: 0, ...P(-3, -10) }, { type: 'void', level: 1, ...P(3, 0), w: 4, d: 4 }, { type: 'void', level: 2, ...P(3, 0), w: 4, d: 4 }],
    blocks: [blk('office', -5, 6, 6, 8, 1), blk('toilet', 5.5, -9.5, 5, 5, 1), blk('hall', -4, 6, 8, 12, 2), blk('kitchen', 5.5, -9.5, 5, 5, 2), blk('guard', 12, 16, 2.5, 2.5, 0)] });
}
