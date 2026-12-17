// Architectural styles: what each one normally uses, how closely a design follows it, and a one-tap way to apply it.
import { ROOF_SHAPES, ROOFS, WALLS, FLOORS, WINDOWS, OPTS } from './catalog.js';
export const STYLES = {
  industrial: { label: 'Industrial', about: 'Exposed steel, daylight from the roof, hard-wearing surfaces.', roofs: ['monitor', 'sawtooth', 'gable', 'mono', 'curved', 'multi'], slope: [5, 20], roofMats: ['sheet', 'puf', 'standing'], walls: ['sheet', 'half', 'brick', 'glass', 'louvre'], floors: ['concrete', 'epoxy'], windows: ['ribbon', 'sliding'], verandah: 0, grounds: ['asphalt', 'gravel', 'paver'], trees: ['conifer', 'shade'], boundary: 'fence', colors: ['#3a3f44', '#4a5258', '#c3c7c9'], front: 'glass', side: 'sheet' },
  farmhouse: { label: 'Farm house', about: 'Pitched roof, deep verandah, brick and timber, plenty of garden.', roofs: ['gable', 'hip', 'gambrel', 'saltbox'], slope: [22, 40], roofMats: ['tile', 'shingle', 'sheet'], walls: ['brick', 'timber', 'stone', 'jaali', 'half', 'glass'], floors: ['terracotta', 'athangudi', 'wood', 'stone'], windows: ['wood', 'tall', 'arched'], verandah: 2.4, grounds: ['lawn', 'gravel', 'brick'], trees: ['palm', 'shade', 'flower'], boundary: 'fence', colors: ['#f2efe6', '#a4492f', '#e8dcc4'], front: 'brick', side: 'brick' },
  contemporary: { label: 'Contemporary', about: 'Clean angles, large glazing, mixed modern claddings.', roofs: ['mono', 'butterfly', 'flat', 'gable'], slope: [3, 18], roofMats: ['puf', 'standing', 'deck', 'sheet'], walls: ['glass', 'acp', 'stone', 'board', 'timber', 'half'], floors: ['tile', 'stone', 'wood', 'epoxy', 'concrete'], windows: ['ribbon', 'tall', 'sliding'], verandah: 0, grounds: ['paver', 'lawn'], trees: ['palm', 'conifer', 'shade'], boundary: 'wall', colors: ['#2f353a', '#3d444a', '#e7e4dd'], front: 'glass', side: 'acp' },
  minimalist: { label: 'Minimalist', about: 'Few materials, white surfaces, quiet lines.', roofs: ['flat', 'mono', 'gable'], slope: [1, 20], roofMats: ['puf', 'standing', 'deck'], walls: ['board', 'glass', 'brick'], floors: ['tile', 'wood', 'epoxy', 'concrete'], windows: ['tall', 'ribbon'], verandah: 0, grounds: ['gravel', 'lawn', 'paver'], trees: ['flower', 'conifer'], boundary: 'hedge', colors: ['#f4f4f2', '#c9ced1', '#f3f1ea'], front: 'glass', side: 'board' },
  traditional: { label: 'Traditional South Indian', about: 'Sloping tiled roof, thinnai-style verandah, brick jaali, stone and Athangudi.', roofs: ['hip', 'gable', 'pyramid', 'multi'], slope: [24, 38], roofMats: ['tile'], walls: ['jaali', 'brick', 'stone', 'timber', 'half'], floors: ['athangudi', 'terracotta', 'stone'], windows: ['wood', 'arched'], verandah: 2.1, grounds: ['brick', 'lawn', 'paver'], trees: ['palm', 'flower'], boundary: 'wall', colors: ['#5a3a26', '#a4492f', '#efe2c8'], front: 'jaali', side: 'brick' },
  colonial: { label: 'Colonial', about: 'Symmetry, hipped or mansard roof, tall openings, columned front.', roofs: ['hip', 'mansard', 'gable'], slope: [22, 40], roofMats: ['tile', 'shingle'], walls: ['brick', 'stone', 'timber'], floors: ['terracotta', 'wood', 'tile', 'stone'], windows: ['tall', 'arched', 'wood'], verandah: 2.1, grounds: ['lawn', 'brick', 'gravel'], trees: ['shade', 'palm'], boundary: 'wall', colors: ['#f6f3ea', '#7d3b2c', '#efe3c3'], front: 'brick', side: 'brick' },
  mediterranean: { label: 'Mediterranean', about: 'Warm walls, terracotta roof, arches and courtyards.', roofs: ['hip', 'flat', 'gable'], slope: [15, 30], roofMats: ['tile', 'deck'], walls: ['brick', 'stone'], floors: ['terracotta', 'stone'], windows: ['arched', 'wood'], verandah: 1.5, grounds: ['brick', 'gravel', 'paver'], trees: ['palm', 'conifer', 'flower'], boundary: 'wall', colors: ['#7a4a2e', '#b65a34', '#f0ddb8'], front: 'brick', side: 'brick' },
  tropical: { label: 'Tropical', about: 'Big overhangs and breathing walls for heat and rain.', roofs: ['butterfly', 'hip', 'gable', 'mono'], slope: [10, 35], roofMats: ['tile', 'standing', 'sheet', 'puf', 'shingle'], walls: ['jaali', 'louvre', 'open', 'timber', 'half', 'glass'], floors: ['stone', 'terracotta', 'wood', 'tile'], windows: ['tall', 'wood', 'sliding'], verandah: 2.1, grounds: ['lawn', 'gravel'], trees: ['palm', 'flower', 'shade'], boundary: 'hedge', colors: ['#4a3424', '#556b4f', '#e5d7ba'], front: 'louvre', side: 'jaali' },
  rustic: { label: 'Rustic', about: 'Steep roof, timber and stone, natural finishes.', roofs: ['gable', 'gambrel', 'saltbox'], slope: [28, 45], roofMats: ['shingle', 'tile', 'sheet'], walls: ['timber', 'stone', 'brick'], floors: ['wood', 'stone', 'terracotta'], windows: ['wood', 'tall'], verandah: 1.8, grounds: ['gravel', 'lawn', 'natural'], trees: ['conifer', 'shade'], boundary: 'fence', colors: ['#3b2a1d', '#574235', '#a97c50'], front: 'timber', side: 'stone' },
  corporate: { label: 'Corporate glass', about: 'Glass front, panel cladding and a crisp low roof.', roofs: ['flat', 'mono', 'curved'], slope: [1, 15], roofMats: ['puf', 'deck', 'standing'], walls: ['glass', 'acp', 'stone', 'brick'], floors: ['tile', 'stone', 'epoxy'], windows: ['ribbon', 'tall', 'sliding'], verandah: 0, grounds: ['paver', 'lawn', 'asphalt'], trees: ['palm', 'conifer'], boundary: 'wall', colors: ['#d7dde1', '#51616c', '#c9d2d8'], front: 'glass', side: 'acp' },
};
const names = (list, set) => list.map(k => set[k].toLowerCase()).join(', ');

export function styleMatch(s, key = s.style) {
  const y = STYLES[key], items = [];
  const add = (label, weight, score, now, want) => items.push({ label, weight, score, ok: score > .999, now, want });
  add('Roof shape', 3, +y.roofs.includes(s.roof), ROOF_SHAPES[s.roof], names(y.roofs, ROOF_SHAPES));
  if (s.roof !== 'flat') add('Roof slope', 1, +(s.slope >= y.slope[0] && s.slope <= y.slope[1]), `${s.slope}°`, `${y.slope[0]}° to ${y.slope[1]}°`);
  add('Roof material', 2, +y.roofMats.includes(s.roofMat), ROOFS[s.roofMat], names(y.roofMats, ROOFS));
  const sides = ['front', 'back', 'left', 'right'].filter(k => s[k] !== 'open' || y.walls.includes('open'));
  const good = sides.filter(k => y.walls.includes(s[k])).length;
  add('Walls', 3, sides.length ? good / sides.length : 1, `${good} of ${sides.length} walls suit it`, names(y.walls, WALLS));
  add('Floor', 1, +y.floors.includes(s.floor), FLOORS[s.floor], names(y.floors, FLOORS));
  if (y.verandah) add('Verandah or front canopy', 2, +(s.canopy >= y.verandah), s.canopy ? `${s.canopy.toFixed(1)} m` : 'none', `at least ${y.verandah} m`);
  if (s.windows) add('Windows', 1, +y.windows.includes(s.winType), WINDOWS[s.winType], names(y.windows, WINDOWS));
  add('Ground surface', 1, +y.grounds.includes(s.ground), OPTS.ground[s.ground], names(y.grounds, OPTS.ground));
  if (s.trees) add('Trees', 1, +y.trees.includes(s.treeType), OPTS.treeType[s.treeType], names(y.trees, OPTS.treeType));
  const total = items.reduce((a, i) => a + i.weight, 0);
  return { key, score: Math.round(items.reduce((a, i) => a + i.weight * i.score, 0) / total * 100), items };
}
export const rankStyles = s => Object.keys(STYLES).map(k => styleMatch(s, k)).sort((a, b) => b.score - a.score);

export function applyStyle(s, key) {
  const y = STYLES[key], roof = y.roofs[0], pick = (v, list) => list.includes(v) ? v : list[0];
  const o = { ...s, style: key, roof, slope: Math.min(y.slope[1], Math.max(y.slope[0], Math.round((y.slope[0] + y.slope[1]) / 2))), roofMat: y.roofMats[0], floor: y.floors[0], winType: y.windows[0], ground: y.grounds[0], treeType: y.trees[0], boundary: y.boundary, steelColor: y.colors[0], roofColor: y.colors[1], sheetColor: y.colors[2] };
  if (s.front !== 'open') o.front = y.front;
  for (const k of ['back', 'left', 'right']) if (s[k] !== 'open') o[k] = s[k] === 'half' && y.walls.includes('half') ? 'half' : y.side;
  if (y.verandah) o.canopy = Math.max(s.canopy, y.verandah);
  if (!o.windows && ['brick', 'stone', 'timber', 'board', 'acp', 'sheet'].includes(y.side) && s.use !== 'warehouse') o.windows = 6;
  if (!o.trees) o.trees = 6;
  if (['butterfly', 'multi', 'sawtooth'].includes(roof)) o.spans = Math.max(2, o.spans);
  if (o.roof === 'monitor') o.ridge = false;
  o.floor = pick(o.floor, y.floors);
  return o;
}
