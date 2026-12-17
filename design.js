// A client's request in plain words, turned into a floor-by-floor design. Rule based, works offline.
import { defaults, sanitize, USES, ROOF_SHAPES, FT, CENT, newBlock, newItem, newOpening, applyStyle, STYLES, fitSite, frameFor, siteLayout, levelsOf, windowType, OPENINGS } from './core.js';

const WORDS = { a: 1, an: 1, one: 1, single: 1, two: 2, double: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const NUM = '(\\d+(?:\\.\\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|twelve|an?|single)';
const toNum = v => WORDS[v] ?? parseFloat(v);
const cap = t => t[0].toUpperCase() + t.slice(1);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const USE_WORDS = [
  ['restaurant', /restaurant|take ?away|cafe|café|hotel dining|mess\b|canteen|biry?i?yani|food outlet|eatery|cloud kitchen|bakery|tea shop/],
  ['hall', /wedding|marriage|mandapa|mandabam|function hall|event hall|banquet|auditorium|community hall|church/],
  ['meditation', /meditation|yoga|prayer hall|dhyana/],
  ['warehouse', /warehouse|godown|storage building|cold storage|logistics/],
  ['workshop', /workshop|factory|fabrication|manufactur|industrial unit|production unit|industry\b/],
  ['showroom', /retail|mall|shopping|commercial complex|showroom|shops?\b|supermarket|store front/],
  ['office', /office|co-?working|clinic|hospital|school|college|institute|classroom|hostel|bank\b|admin/],
  ['farmhouse', /farm ?house|villa|house|home|residence|residential|bungalow|bhk|duplex|apartment|cottage/],
  ['shed', /\bshed\b|car shed|parking shed|cattle|poultry|canopy/],
];

// room words: [pattern, kind, name, floor area in m², 'big' for a main open space]
const ROOM_WORDS = [
  ['master bed ?rooms?', 'bedroom', 'Master bedroom', 18], ['bed ?rooms?', 'bedroom', 'Bedroom', 13], ['guest rooms?|lodge rooms?', 'bedroom', 'Guest room', 14], ['dormitor(?:y|ies)|dorms?', 'bedroom', 'Dormitory', 40, 1],
  ['living(?: room| hall)?s?|lounges?|waiting (?:area|hall|room)s?', 'living', 'Living', 22], ['pooja(?: room)?s?|puja(?: room)?s?|prayer rooms?', 'pooja', 'Pooja', 5],
  ['kitchens?', 'kitchen', 'Kitchen', 18], ['food ?courts?', 'dining', 'Food court', 90, 1], ['dining(?: hall| room| area)?s?', 'dining', 'Dining', 40, 1], ['function hall|marriage hall|wedding hall|banquet(?: hall)?|auditorium|seminar hall|main hall', 'hall', 'Hall', 120, 1],
  ['shops?|retail units?|stalls?', 'showroom', 'Shop', 17], ['showrooms?|display(?: area| floor)?|supermarket|anchor store', 'showroom', 'Showroom', 80, 1],
  ['meeting rooms?|conference(?: room| hall)?s?|board ?rooms?', 'office', 'Meeting room', 18], ['manager(?:\'s)? (?:cabin|room)s?|md cabins?|director cabins?', 'office', 'Manager cabin', 11], ['cabins?', 'office', 'Cabin', 9],
  ['work ?space|work ?area|open office|workstation area', 'office', 'Workspace', 60, 1], ['office(?: room)?s?', 'office', 'Office', 12], ['class ?rooms?', 'office', 'Classroom', 36], ['consult(?:ation|ing) rooms?|doctor(?:\'s)? rooms?', 'office', 'Consultation', 12], ['labs?|laborator(?:y|ies)', 'office', 'Lab', 24],
  ['pharmacy', 'showroom', 'Pharmacy', 16], ['wards?', 'bedroom', 'Ward', 30, 1], ['gym(?:nasium)?', 'other', 'Gym', 60, 1], ['salon', 'showroom', 'Salon', 20],
  ['reception(?: area)?|lobb(?:y|ies)|foyer', 'entrance', 'Reception', 14], ['cash counter|billing(?: counter)?', 'cash', 'Billing', 6],
  ['cold room|store ?rooms?|stores?\\b(?! front)|storage rooms?|pantry', 'store', 'Store', 10], ['production(?: floor| area| hall)?|machine (?:area|floor|bay)|fabrication (?:area|bay)', 'machine', 'Production floor', 100, 1], ['storage (?:area|bay|floor)|rack(?:ing)? area', 'store', 'Storage bay', 100, 1],
  ['green rooms?|changing rooms?|bride rooms?', 'bedroom', 'Green room', 12], ['generator room|electrical room|panel room', 'electrical', 'Electrical room', 8], ['security(?: cabin| room)?|guard(?: room| cabin)', 'guard', 'Security cabin', 6], ['wash area|hand ?wash|utility', 'wash', 'Wash area', 5],
];
const FLOOR_WORDS = [[/ground ?floor|\bgf\b|g floor/, 0], [/first floor|1st floor|\bff\b|floor 1\b/, 1], [/second floor|2nd floor|floor 2\b/, 2], [/third floor|3rd floor|floor 3\b/, 3], [/fourth floor|4th floor|floor 4\b/, 4], [/fifth floor|5th floor/, 5], [/top floor|upper ?most floor/, 'top'], [/upper floors?|other floors?|remaining floors?|every floor|each floor|all floors|typical floor/, 'upper']];

export function parseRequest(text) {
  const raw = String(text || ''), t = ' ' + raw.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/(\d),(?=\d{2,3}\b)/g, '$1') + ' ';
  const q = { text: raw, understood: [], assumed: [], rooms: [], features: {} };
  const said = (a, b) => q.understood.push([a, b]);
  q.use = USE_WORDS.find(([, re]) => re.test(t))?.[0];
  // the earliest strong use word wins over a later room word, e.g. "office with 2 shops"
  const hits = USE_WORDS.map(([k, re]) => [k, t.search(re)]).filter(h => h[1] >= 0).sort((a, b) => a[1] - b[1]);
  if (hits.length) q.use = (hits.find(h => ['restaurant', 'hall', 'meditation', 'warehouse', 'workshop'].includes(h[0])) || hits[0])[0];
  if (q.use) said('Building type', USES[q.use].label); else { q.use = 'office'; q.assumed.push('Building type not recognised, so an office is assumed.'); }

  // floors
  let m;
  if ((m = t.match(/stilt\s*(?:\+|and|plus|with)\s*(?:g\s*\+\s*)?(\d)/))) { q.stilt = true; q.storeys = +m[1]; }
  else if ((m = t.match(/\bg\s*\+\s*(\d)/) || t.match(/ground\s*(?:\+|plus|and)\s*(\d|one|two|three|four|five)\s*(?:upper )?(?:floors?|storeys?)/))) q.storeys = toNum(m[1]) + (/\bstilt\b/.test(t) ? 0 : 1);
  else if ((m = t.match(new RegExp(NUM + '[\\s-]*(?:floors?|storeys?|stor(?:y|ies)|levels?)(?!\\s*:)')))) q.storeys = toNum(m[1]);
  else if (/duplex|mezzanine/.test(t)) q.storeys = 2; else if (/ground floor only|single (?:floor|storey)/.test(t)) q.storeys = 1;
  if (/\bstilt\b/.test(t)) { q.stilt = true; q.storeys ||= 1; }
  const named = FLOOR_WORDS.filter(([re, k]) => typeof k === 'number' && re.test(t)).map(f => f[1]);
  if (named.length && Math.max(...named) + (q.stilt ? 0 : 1) > (q.storeys || 1)) q.storeys = Math.max(...named) + (q.stilt ? 0 : 1);
  if (q.storeys) { q.storeys = clamp(Math.round(q.storeys), 1, 8); said('Floors', q.stilt ? `Stilt + ${q.storeys}` : q.storeys > 1 ? `G+${q.storeys - 1}` : 'Single storey'); }

  // sizes
  const dim = /(\d+(?:\.\d+)?)\s*(ft|feet|foot|'|meters?|metres?|mtr|m\b)?\s*(?:x|×|\*|by)\s*(\d+(?:\.\d+)?)\s*(ft|feet|foot|'|meters?|metres?|mtr|m\b)?/g;
  for (const d of t.matchAll(dim)) {
    const unit = d[4] || d[2] || '', metric = /^m/.test(unit) || (!unit && +d[1] < 12 && +d[3] < 12 && /met(?:er|re)/.test(t)), k = metric ? 1 : FT;
    let a = +d[1] * k, b = +d[3] * k; if (a < 2 || b < 2 || a > 400 || b > 400) continue;
    const before = t.slice(Math.max(0, d.index - 34), d.index), after = t.slice(d.index + d[0].length, d.index + d[0].length + 16);
    const building = /(building|shed|structure|hall|house|construction|built)[^.,;]{0,18}$/.test(before) && !/(plot|site|land)[^.,;]{0,20}$/.test(before) || /^\s*(building|shed|structure|hall)/.test(after);
    const room = /(?:(?:rooms?|cabins?|kitchens?|toilets?)\s*(?:of|size|sized|:)?|shops\s*(?:of|each|size|sized))\s*$/.test(before) && !/^\s*(?:plot|site|land)/.test(after);
    if (room) continue;
    if (building && !q.size) { q.size = [a, b]; said('Building size', `${d[1]} × ${d[3]} ${metric ? 'm' : 'ft'}`); }
    else if (!q.size && a * b < 55 && !/plot|site|land/.test(before + after)) { q.size = [a, b]; said('Building size', `${d[1]} × ${d[3]} ${metric ? 'm' : 'ft'}`); }
    else if (!q.plot) { q.plot = [a, b]; said('Plot size', `${d[1]} × ${d[3]} ${metric ? 'm' : 'ft'}`); }
  }
  if ((m = t.match(/(\d+(?:\.\d+)?)\s*(cents?|grounds?|acres?)\b/))) { q.plotArea = +m[1] * (m[2][0] === 'c' ? CENT : m[2][0] === 'g' ? 222.97 : 4046.86); said('Land area', `${m[1]} ${m[2]}`); }
  for (const a of t.matchAll(/(\d+(?:\.\d+)?)\s*(sq\.? ?f(?:ee)?t|sft|sqft|square feet|sq\.? ?m(?:eters?|etres?|trs?)?|sqm|square met(?:er|re)s?)/g)) {
    const v = +a[1] * (/m(et|tr|\b|$)|sqm/.test(a[2]) && !/f/.test(a[2]) ? 1 : FT * FT), before = t.slice(Math.max(0, a.index - 30), a.index), after = t.slice(a.index + a[0].length, a.index + a[0].length + 14);
    if (/(plot|site|land)/.test(before) || /^\s*(plot|site|land)/.test(after)) { q.plotArea ||= v; said('Land area', a[0]); } else if (/(each|per) floor|floor (?:area|plate)/.test(before + after)) { q.floorArea = v; said('Area per floor', a[0]); } else { q.builtArea = v; said('Built-up area', a[0]); }
  }
  if ((m = t.match(/(north|south)[\s-]?(east|west)?[\s-]*facing|\b(east|west)[\s-]*facing|facing[\s:]*(north|south|east|west)(?:[\s-]?(east|west))?/))) {
    const word = m[1] ? m[1] + (m[2] || '') : m[3] ? m[3] : m[4] + (m[5] || '');
    q.facing = { north: 0, northeast: 45, east: 90, southeast: 135, south: 180, southwest: 225, west: 270, northwest: 315 }[word]; if (q.facing != null) said('Faces', cap(word));
  }
  if ((m = t.match(/(\d+(?:\.\d+)?)\s*(lakhs?|lacs?|crores?|cr\b)/))) { q.budget = +m[1] * (m[2][0] === 'c' ? 1e7 : 1e5); said('Budget', `₹${m[1]} ${m[2]}`); }
  else if ((m = t.match(/(?:budget|₹|rs\.?|inr)\D{0,12}(\d{5,10})/))) { q.budget = +m[1]; said('Budget', '₹' + (+m[1]).toLocaleString('en-IN')); }
  if ((m = t.match(/(\d+)\s*(?:people|persons?|seats?|seater|pax|guests|capacity|members|staff|employees)/))) { q.people = +m[1]; said('People', m[1]); }
  if ((m = t.match(new RegExp(NUM + '\\s*(?:car(?:s| parks?| parking)\\b)')))) { q.cars = toNum(m[1]); said('Car parking', String(q.cars)); }
  if ((m = t.match(new RegExp(NUM + '\\s*(?:bikes?|two[- ]wheelers?)')))) { q.bikes = toNum(m[1]); said('Two-wheelers', String(q.bikes)); }
  if ((m = t.match(/(\d+(?:\.\d+)?)\s*kwp?\s*(?:solar)?|solar\D{0,10}(\d+(?:\.\d+)?)\s*kw/))) { q.solar = +(m[1] || m[2]); said('Solar', q.solar + ' kW'); }
  for (const [key, re, label] of [['lift', /\blifts?\b|elevator/, 'Lift'], ['atrium', /atrium|central courtyard|courtyard|double height/, 'Open atrium'], ['vastu', /va?asth?u|vasthu|vastu/, 'Vastu placement'], ['garden', /garden|lawn|landscap/, 'Landscaping'], ['wall', /compound wall|boundary wall/, 'Compound wall'], ['ac', /\ba\/?c\b|air[- ]condition/, 'Air conditioning'], ['ramp', /\bramp\b|wheel ?chair/, 'Ramp'], ['verandah', /verand?ah|portico|thinnai|sit[- ]?out/, 'Verandah'], ['glass', /glass (?:front|facade|façade|elevation)|glazed/, 'Glass front'], ['jaali', /jaali|jali/, 'Brick jaali'], ['stone', /stone (?:clad|front|wall|facade)/, 'Stone front'], ['borewell', /bore ?well/, 'Borewell'], ['stp', /\bstp\b|sewage treatment/, 'Sewage treatment']])
    if (re.test(t)) { q.features[key] = true; said('Feature', label); }
  if (/athangudi/.test(t)) { q.floorMat = 'athangudi'; said('Floor', 'Athangudi tile'); } else if (/granite/.test(t)) q.floorMat = 'stone'; else if (/epoxy/.test(t)) q.floorMat = 'epoxy';
  const styleWords = [['traditional', /traditional|south indian|chettinad|heritage/], ['colonial', /colonial/], ['mediterranean', /mediterranean|spanish/], ['tropical', /tropical|kerala/], ['rustic', /rustic/], ['minimalist', /minimal/], ['industrial', /industrial (?:style|look|design)/], ['corporate', /corporate|glass building/], ['contemporary', /contemporary|modern/], ['farmhouse', /farm ?house style/]];
  q.style = styleWords.find(([, re]) => re.test(t))?.[0]; if (q.style) said('Style', STYLES[q.style].label);
  const roofWords = [['hip', /hip(?:ped)? roof/], ['flat', /flat roof|rcc roof|terrace/], ['gable', /gable|pitched roof/], ['mono', /single slope|skillion|lean[- ]to/], ['butterfly', /butterfly/], ['curved', /curved roof|arch(?:ed)? roof/], ['mansard', /mansard/], ['gambrel', /gambrel|barn roof/], ['pyramid', /pyramid roof/], ['sawtooth', /saw ?tooth|north light/], ['monitor', /monitor roof|clerestory/]];
  q.roof = roofWords.find(([k, re]) => ROOF_SHAPES[k] && re.test(t))?.[0]; if (q.roof) said('Roof', ROOF_SHAPES[q.roof]);
  if (/(?:tiled?|mangalore|clay tile) roof|roof(?:ing)? (?:with )?(?:clay )?tiles?/.test(t)) { q.roofMat = 'tile'; said('Roofing', 'Clay tile'); }

  if ((m = raw.match(/\b(?:for|client)\s*:?\s+((?:Mr|Mrs|Ms|Dr|Thiru|Tmt)\.?\s*[A-Z][\w.]*(?:\s+[A-Z][\w.]*)?|M\/s\.?\s*[A-Z][\w&.]*(?:\s+[A-Z][\w&.]*){0,3})/))) { q.client = m[1].trim().replace(/\.$/, ''); said('Client', q.client); }
  if ((m = raw.match(/\b(?:in|at|near)\s+([A-Z][a-zA-Z]{3,}(?:\s+[A-Z][a-zA-Z]+){0,3}(?:,\s*(?!Ground|First|Second|Third|Stilt|Atrium|Lift|Shops|Parking|Facing|Plot|Solar|Glass|Vastu|With)[A-Z][a-z]{3,})?)/)) && !/^(Ground|First|Second|Third|Stilt|Each|Front|Back|North|South|East|West|The|Vastu)/.test(m[1])) { q.place = m[1]; said('Place', q.place); }

  // rooms, noting any floor named in the same sentence or clause
  const body = t.replace(dim, ' ').replace(/\bg\s*\+\s*\d/g, ' ').replace(/stilt\s*(?:\+\s*\d+|parking|floor)?/g, ' ')
    .replace(/\d+(?:\.\d+)?\s*(?:cents?|grounds?|acres?|sq\.? ?f(?:ee)?t|sft|sqft|sq\.? ?m\w*|sqm|lakhs?|lacs?|crores?|cr\b|people|persons?|seats?|seater|pax|guests|kwp?|bhk|(?:upper )?floors?\b|storeys?|stor(?:y|ies))/g, ' ');
  let first = true;
  for (const sentence of body.split(/[;\n!]|\.(?!\d)/)) {
    let heading = null;
    for (let c of sentence.split(/,|\band\b|\bplus\b|\bthen\b/)) {
      if (!c.trim()) continue;
      const f = FLOOR_WORDS.find(([re]) => re.test(c));
      // a floor named first heads the clauses that follow; named afterwards it belongs to this one only
      if (f && c.slice(0, c.search(f[0])).replace(/\b(?:on|in|at|the|also|with|for)\b|[^a-z0-9]/g, '') === '') heading = f[1];
      const floor = f ? f[1] : heading;
      for (const [pat, kind, name, area, big] of ROOM_WORDS) {
        const re = new RegExp(`(?:\\b${NUM}\\s*(?:nos?\\.?\\s*(?:of\\s*)?)?(?:(?!(?:with|on|in|of|for|floor|has|have)\\b)[a-z]+ ){0,1}?)?\\b(?:${pat})\\b`, 'g');
        c = c.replace(re, (all, n, at) => {
          const count = n ? Math.max(1, Math.round(toNum(n))) : 0;
          // "a G+2 office on 5 cents": the building itself, not a room in it
          if (!count && first && !f && !/(?:with|floor|include\w*|needs?|wants?|having|:)\s*(?:the\s*)?$/.test(c.slice(0, at))) return ' § ';
          q.rooms.push({ kind, name, area, big: !!big, count: Math.min(count || 1, 60), given: !!n, plural: /s\b/.test(all.trim()), floor }); return ' § ';
        });
      }
      let w;
      if ((w = c.match(new RegExp(NUM + '\\s*(?:nos?\\.? )?(?:attached )?(?:common )?(?:toilets?|bath ?rooms?|restrooms?|wash ?rooms?|wcs?)')))) { q.toilets = (q.toilets || 0) + Math.round(toNum(w[1])); if (typeof floor === 'number') (q.toiletFloor ||= {})[floor] = Math.round(toNum(w[1])); }
      first = false;
    }
  }
  if ((m = t.match(/(\d)\s*bhk/))) { q.bhk = +m[1]; said('Home', `${m[1]} BHK`); }
  if (q.toilets) said('Toilets', String(q.toilets));
  // merge repeats
  const merged = new Map();
  for (const r of q.rooms) { const k = r.name + '|' + r.floor, o = merged.get(k); if (!o) merged.set(k, r); else if (r.given) { if (o.given) o.count += r.count; else Object.assign(o, r); } }
  q.rooms = [...merged.values()];
  // a building-type word on its own ("a showroom building") is not a separate room request
  const FN = { top: 'top floor', upper: 'upper floors' };
  for (const r of q.rooms) said(r.floor == null ? 'Room' : `Room (${FN[r.floor] ?? ['ground floor', 'first floor', 'second floor', 'third floor', 'fourth floor', 'fifth floor'][r.floor]})`, `${r.given && r.count > 1 ? r.count + ' × ' : ''}${r.name}`);
  return q;
}

// ---------- the programme: what goes on each floor ----------
const R = (kind, name, area, big, count = 1) => ({ kind, name, area, big: !!big, count });
function baseProgram(use, i, n) {
  const g = i === 0;
  switch (use) {
    case 'restaurant': return g ? [R('dining', 'Dining hall', 70, 1), R('kitchen', 'Kitchen', 24), R('store', 'Store', 10), R('cash', 'Billing', 6), R('wash', 'Wash area', 5)] : [R('dining', 'Family dining', 80, 1), R('store', 'Service pantry', 8)];
    case 'hall': return g ? [R('hall', 'Main hall', 180, 1), R('bedroom', 'Green room', 12, 0, 2), R('store', 'Store', 10)] : [R('dining', 'Dining hall', 140, 1), R('kitchen', 'Kitchen', 24), R('wash', 'Wash area', 8)];
    case 'meditation': return [R('pooja', g ? 'Meditation floor' : 'Practice floor', 110, 1), R('office', 'Office', 9), R('store', 'Store', 7)];
    case 'farmhouse': return n === 1 ? [R('living', 'Living and dining', 30, 1), R('bedroom', 'Master bedroom', 16), R('bedroom', 'Bedroom', 13), R('kitchen', 'Kitchen', 12), R('pooja', 'Pooja', 4)] : g ? [R('living', 'Living and dining', 30, 1), R('kitchen', 'Kitchen', 12), R('bedroom', 'Bedroom', 13), R('pooja', 'Pooja', 4)] : [R('living', 'Family lounge', 18, 1), R('bedroom', 'Master bedroom', 16), R('bedroom', 'Bedroom', 13)];
    case 'office': return g ? [R('entrance', 'Reception', 18, 1), R('office', 'Workspace', 60, 1), R('office', 'Manager cabin', 12), R('office', 'Meeting room', 18), R('store', 'Pantry', 8)] : [R('office', 'Workspace', 80, 1), R('office', 'Cabin', 9, 0, 2), R('office', 'Meeting room', 18)];
    case 'warehouse': return g ? [R('store', 'Storage bay', 300, 1), R('office', 'Office', 14), R('electrical', 'Electrical room', 8)] : [R('store', 'Mezzanine storage', 150, 1)];
    case 'workshop': return g ? [R('machine', 'Production floor', 220, 1), R('office', 'Office', 12), R('store', 'Material store', 20), R('electrical', 'Electrical room', 8)] : [R('office', 'Design office', 40, 1), R('store', 'Parts store', 20)];
    case 'showroom': return g ? [R('showroom', 'Display floor', 110, 1), R('cash', 'Billing', 6), R('store', 'Store', 16)] : [R('showroom', 'Display floor', 120, 1), R('store', 'Store', 12)];
    default: return [R('parking', 'Covered bay', 120, 1)];
  }
}
const TOILETS = { restaurant: 2, hall: 6, meditation: 2, farmhouse: 1, office: 2, warehouse: 1, workshop: 2, showroom: 2, shed: 0 };

export function programme(q, n) {
  const floors = Array.from({ length: n }, (_, i) => baseProgram(q.use, i, n));
  const want = q.rooms.map(r => ({ ...r }));
  if (q.bhk) { floors.forEach((f, i) => { floors[i] = f.filter(r => r.kind !== 'bedroom'); }); if (!want.some(r => r.kind === 'bedroom')) for (let b = 0; b < q.bhk; b++) floors[n > 1 ? 1 + b % (n - 1) : 0].push(R('bedroom', b ? `Bedroom ${b + 1}` : 'Master bedroom', b ? 13 : 16)); }
  const shops = want.filter(r => r.name === 'Shop');
  if (shops.length) floors.forEach((f, i) => { floors[i] = f.filter(r => r.name !== 'Display floor' && r.name !== 'Billing'); });
  // floors the client described completely lose their usual rooms
  // above a stilt, "first floor" is the first one with rooms
  const idx = f => f === 'top' ? n - 1 : typeof f === 'number' ? clamp(f - (q.stilt && f > 0 ? 1 : 0), 0, n - 1) : f;
  const described = new Set(want.filter(r => r.floor != null && !(r.floor === 'upper' && n === 1)).flatMap(r => r.floor === 'upper' ? floors.map((_, i) => i).slice(1) : [idx(r.floor)]));
  for (const i of described) floors[i] = [];
  for (const r of want) {
    const same = o => o.name === r.name || (o.kind === r.kind && o.big === r.big && !['office', 'bedroom', 'showroom'].includes(r.kind));
    const add = (i, count) => { if (count > 0) floors[i].push({ ...r, count, asked: true }); };
    if (r.floor === 'upper') { for (let i = Math.min(1, n - 1); i < n; i++) { floors[i] = floors[i].filter(o => !same(o)); add(i, r.count); } }
    else if (r.floor != null) { const i = idx(r.floor); floors[i] = floors[i].filter(o => o.from || !same(o)); add(i, r.count); floors[i].at(-1).from = 1; }
    else {
      const open = floors.map((_, i) => i).filter(i => !described.has(i)), at = open.length ? open : floors.map((_, i) => i);
      for (const i of at) floors[i] = floors[i].filter(o => o.from || !same(o));
      if (r.given && r.count > 1) { let left = r.count; at.forEach((i, k) => { const c = Math.ceil(left / (at.length - k)); add(i, c); if (c > 0) floors[i].at(-1).from = 1; left -= c; }); }
      else if (r.plural && ['showroom', 'bedroom', 'office'].includes(r.kind) && !r.big) at.forEach(i => { add(i, 2); floors[i].at(-1).from = 1; });
      else { const up = r.name === 'Food court' ? at.at(-1) : r.kind === 'bedroom' && at.length > 1 ? at[1] : at[0]; add(up, 1); floors[up].at(-1).from = 1; }
    }
  }
  // toilets
  return floors.map((rooms, i) => {
    const t = q.toiletFloor?.[Object.keys(q.toiletFloor || {}).find(f => idx(+f) === i)] ?? (q.toilets ? Math.ceil(q.toilets / n) : TOILETS[q.use]);
    return { rooms: rooms.filter(r => r.count > 0), toilets: t };
  });
}

// ---------- layouts ----------
export const SCHEMES = {
  hall: ['Open front hall', 'One large space at the front with services in a band along the back.'],
  corridor: ['Central corridor', 'Rooms on both sides of a straight corridor, with stair and toilets at the back.'],
  wing: ['Service wing', 'Rooms stacked down one side, leaving a wide open floor beside them.'],
  side: ['Side passage', 'A passage along one side serving full-width rooms. Suits narrow plots.'],
  atrium: ['Atrium gallery', 'Rooms around a central open court with galleries on the upper floors.'],
};
const fits = (k, W, L) => k === 'corridor' ? W >= 7.2 && L >= 8 : k === 'atrium' ? W >= 11 && L >= 14 : k === 'wing' ? W >= 7 && L >= 7 : true;
function schemeOrder(q, n) {
  const shops = q.rooms.some(r => r.name === 'Shop'), big = ['restaurant', 'hall', 'meditation', 'warehouse', 'workshop', 'shed'].includes(q.use) || (q.use === 'showroom' && !shops);
  let list = big ? ['hall', 'wing', 'corridor', 'side'] : shops ? ['atrium', 'corridor', 'side', 'wing'] : q.use === 'farmhouse' ? ['wing', 'corridor', 'hall', 'side'] : ['corridor', 'wing', 'atrium', 'hall', 'side'];
  if (q.features.atrium) list = ['atrium', ...list.filter(k => k !== 'atrium')];
  return list;
}

const SIDE = { front: 0, right: 1, back: 2, left: 3 };
const rect = (x0, x1, z0, z1) => ({ x0, x1, z0, z1, w: x1 - x0, d: z1 - z0 });

// Share a length between rooms in proportion to their areas, keeping each above a minimum.
function share(list, length, min) {
  let use = list.slice(); while (use.length > 1 && use.length * min > length + .01) use.pop();
  const out = use.map(r => r.area); let fixed = new Set(), sizes;
  for (let pass = 0; pass < use.length + 1; pass++) {
    const rest = length - fixed.size * min, sum = out.reduce((a, v, i) => fixed.has(i) ? a : a + v, 0) || 1;
    sizes = out.map((v, i) => fixed.has(i) ? min : v / sum * rest); const low = sizes.findIndex((v, i) => v < min - 1e-6 && !fixed.has(i)); if (low < 0) break; fixed.add(low);
  }
  return { rooms: use, sizes, left: list.slice(use.length) };
}
const expand = rooms => rooms.flatMap(r => Array.from({ length: r.count }, (_, i) => ({ ...r, count: 1, name: r.count > 1 ? `${r.name} ${i + 1}` : r.name })));

// Lay out one floor. Returns rooms with rectangles, the open atrium (if any) and what did not fit.
function layoutFloor(scheme, W, L, floor, i, n, core) {
  const hw = W / 2, hl = L / 2, out = [], missed = [], list = expand(floor.rooms);
  const big = list.filter(r => r.big), cells = list.filter(r => !r.big);
  const put = (r, rc, door, extra = {}) => out.push({ ...r, rc, door, ...extra });
  const cd = core.depth, cw = core.width;
  const tn = floor.toilets, tw = tn ? clamp(tn * 1.25, 1.8, Math.max(1.8, Math.min(W - cw - .2, 6))) : 0, td = Math.min(Math.max(cd || 3, 2.6), 3.6);
  const toiletRooms = (rc, door) => { if (!tn) return; if (tn >= 2 && rc.w >= 3) { put(R('toilet', 'Toilet (M)', 0), rect(rc.x0, (rc.x0 + rc.x1) / 2, rc.z0, rc.z1), door); put(R('toilet', 'Toilet (F)', 0), rect((rc.x0 + rc.x1) / 2, rc.x1, rc.z0, rc.z1), door); } else put(R('toilet', 'Toilet', 0), rc, door); };
  let atrium = null;
  if (scheme === 'corridor') {
    const total = [...cells, ...big].length, tight = total * 2.3 > 2 * L - (cd || 0) - (tn ? td : 0) - .4, low = tight ? 1.75 : 2.3;
    const c = tight ? 1.1 : W > 14 ? 2.4 : 1.6, colW = (W - c) / 2;
    const leftStart = -hl + (cd ? cd + .2 : 0), rightStart = -hl + (tn ? td : 0);
    if (tn) toiletRooms(rect(hw - Math.min(colW, Math.max(tw, 2.4)), hw, -hl, -hl + td), 'front');
    const cols = [{ x0: -hw, x1: -c / 2, z0: leftStart, door: 'right', rooms: [] }, { x0: c / 2, x1: hw, z0: rightStart, door: 'left', rooms: [] }];
    const all = [...cells, ...big].sort((a, b) => b.area - a.area);
    for (const r of all) { const col = cols.map(k => [k, (hl - k.z0) - k.rooms.reduce((a, o) => a + Math.max(low, o.area / colW), 0) - (tight ? k.rooms.length * 3 : 0)]).sort((a, b) => b[1] - a[1])[0][0]; col.rooms.push(r); }
    for (const col of cols) {
      const len = hl - col.z0, order = [...col.rooms].sort((a, b) => rank(a) - rank(b));
      if (!order.length) continue;
      const need = order.reduce((a, r) => a + r.area / colW, 0), used = clamp(need * 1.7, Math.min(len, order.length * low), len);
      const s = share(order, used, low); let z = hl;
      s.rooms.forEach((r, k) => { put(r, rect(col.x0, col.x1, z - s.sizes[k], z), col.door); z -= s.sizes[k]; }); missed.push(...s.left);
    }
  } else if (scheme === 'wing' || scheme === 'side') {
    const open = scheme === 'wing' && big.length > 0, pass = scheme === 'side' ? Math.min(1.5, W * .25) : 0;
    const colW = open ? clamp(W * .36, 3, 6) : W - pass, x0 = hw - colW;
    const zStart = -hl + (tn ? td : 0);
    if (tn) toiletRooms(rect(hw - Math.min(colW, Math.max(tw, 2.2)), hw, -hl, zStart), 'front');
    const inCol = open ? cells : [...big, ...cells];
    const len = hl - zStart, colRooms = [...inCol].sort((a, b) => rank(a) - rank(b));
    // with a side passage the stair at the back left keeps its own corner
    const bx = scheme === 'side' && cd ? Math.max(x0, -hw + cw + .2) : x0, zCore = -hl + cd + .2;
    if (colRooms.length) {
      const low = colRooms.length * 2.2 > len ? 1.75 : 2.2, need = colRooms.reduce((a, r) => a + r.area / colW, 0), used = open ? clamp(need * 1.4, Math.min(len, colRooms.length * low), len) : len;
      const s = share(colRooms, used, low); let z = hl;
      s.rooms.forEach((r, k) => { const a = z - s.sizes[k]; put(r, rect(a < zCore - .1 ? bx : x0, hw, a, z), 'left'); z = a; }); missed.push(...s.left);
    }
    if (open) { const s = share(big, L - (cd ? cd + .2 : 0), 2.5); let z = hl; s.rooms.forEach((r, k) => { put(r, rect(-hw, x0 - .05, z - s.sizes[k], z), null, { open: true }); z -= s.sizes[k]; }); missed.push(...s.left); }
  } else if (scheme === 'atrium') {
    const sd = clamp((W - 5.4) * .24, 2.8, 7.5), bd = Math.max(cd || 0, tn ? td : 0, 3.2);
    if (tn) toiletRooms(rect(hw - Math.max(tw, 2.4), hw, -hl, -hl + td), 'front');
    const mx0 = -hw + Math.max(cw + .3, sd + .1), mx1 = hw - Math.max(tn ? Math.max(tw, 2.4) + .1 : .1, sd + .1);
    const len = L - bd - .2, upperBig = i > 0 ? big : [];
    const frontDepth = upperBig.length ? clamp(upperBig.reduce((a, r) => a + r.area, 0) / W, 4, len * .45) : 0, room = len - frontDepth;
    // rooms go round the court: shared between the two sides and the back according to the length of each
    const runs = [{ x0: -hw, x1: -hw + sd, door: 'right', len: room, rooms: [] }, { x0: hw - sd, x1: hw, door: 'left', len: room, rooms: [] }, { back: true, len: Math.max(0, mx1 - mx0), rooms: [] }];
    const widthIn = (k, r) => k.back ? clamp(r.area / Math.min(bd, 4.6), 2.6, 7) : Math.max(2.3, r.area / sd);
    for (const r of [...cells].sort((a, b) => rank(a) - rank(b) || b.area - a.area)) { const open = runs.map(k => [k, k.rooms.reduce((a, o) => a + widthIn(k, o), 0)]).filter(([k, u]) => u + (k.back ? 2.6 : 2.3) <= k.len + .01).sort((a, b) => a[1] / a[0].len - b[1] / b[0].len)[0]; if (open) open[0].rooms.push(r); else missed.push(r); }
    for (const k of runs) {
      if (!k.rooms.length) continue;
      if (k.back) { const need = k.rooms.reduce((a, r) => a + widthIn(k, r), 0), s = share(k.rooms, Math.min(k.len, need * 1.25), 2.6); let x = mx0 + (k.len - s.sizes.reduce((a, v) => a + v, 0)) / 2; s.rooms.forEach((r, j) => { put(r, rect(x, x + s.sizes[j], -hl, -hl + Math.min(bd, 4.8)), 'front'); x += s.sizes[j]; }); missed.push(...s.left); }
      else { const need = k.rooms.reduce((a, r) => a + widthIn(k, r), 0), s = share(k.rooms, Math.min(k.len, Math.max(need * 1.5, k.rooms.reduce((a, r) => a + (r.kind === 'showroom' ? 8 : 4), 0))), 2.3); let z = hl - frontDepth; s.rooms.forEach((r, j) => { put(r, rect(k.x0, k.x1, z - s.sizes[j], z), k.door); z -= s.sizes[j]; }); missed.push(...s.left); }
    }
    if (upperBig.length) { const s = share(upperBig, W, 3); let x = -hw; s.rooms.forEach((r, k) => { put(r, rect(x, x + s.sizes[k], hl - frontDepth, hl), null, { open: true }); x += s.sizes[k]; }); }
    const a = rect(-hw + sd + 2, hw - sd - 2, -hl + bd + 2.4, hl - Math.max(frontDepth + 2, 4.5));
    if (a.w >= 2.4 && a.d >= 2.4) atrium = a;
    if (i === 0 && big.length) { const s = share(big, L - bd - .4, 2.5); let z = hl - .1; s.rooms.forEach((r, k) => { put(r, rect(-hw + sd + .1, hw - sd - .1, z - s.sizes[k], z), null, { open: true }); z -= s.sizes[k]; }); }
  } else { // hall: open front, service band at the back
    const bandW = W - cw - (tn ? tw + .1 : 0) - .2;
    const minW = r => clamp(r.area / 3.6, 2.1, 6), total = cells.reduce((a, r) => a + minW(r), 0);
    const rows = cells.length && total > bandW + .01 ? 2 : 1, bd = Math.min(L * .48, Math.max(cd || 0, tn ? td : 0, cells.length ? 3.4 : 0));
    if (tn) toiletRooms(rect(hw - tw, hw, -hl, -hl + td), 'front');
    const first = [], second = []; let used = 0;
    for (const r of cells) { if (used + minW(r) <= bandW + .01) { first.push(r); used += minW(r); } else second.push(r); }
    if (first.length) { const s = share(first, Math.min(bandW, Math.max(used, bandW * .8)), 2.1); let x = -hw + cw + .1; s.rooms.forEach((r, k) => { put(r, rect(x, x + s.sizes[k], -hl, -hl + Math.min(bd, 4.6)), 'front'); x += s.sizes[k]; }); }
    let top = -hl + bd;
    if (second.length) { const d2 = Math.min(3.6, (L - bd) * .35), s = share(second, W, 2.1); let x = -hw; const w2 = s.sizes.map(v => Math.min(v, 6)); s.rooms.forEach((r, k) => { put(r, rect(x, x + w2[k], top + 1.5, top + 1.5 + d2), 'front'); x += w2[k]; }); top += 1.5 + d2; missed.push(...s.left); }
    if (big.length) { const s = share(big, hl - top - .1, 2.5); let z = hl; s.rooms.forEach((r, k) => { put(r, rect(-hw, hw, z - s.sizes[k], z), null, { open: true }); z -= s.sizes[k]; }); missed.push(...s.left); }
  }
  return { rooms: out, atrium, missed };
}
const rank = r => ({ entrance: 0, cash: 1, showroom: 2, living: 2, dining: 3, hall: 3, office: 4, machine: 4, bedroom: 6, pooja: 5, kitchen: 7, wash: 8, store: 9, electrical: 10 })[r.kind] ?? 5;

// swap names between similar sized rooms so that kitchen, prayer and bedrooms sit where Vastu advises
function vastuSwap(rooms, north) {
  const pref = { kitchen: [135, 315], pooja: [45, 90, 0], bedroom: [225, 270, 180], store: [180, 225, 270], cash: [0], entrance: [0, 90, 45], electrical: [135] };
  // the front (+z) faces bearing `north`
  const bearing = r => { const x = (r.rc.x0 + r.rc.x1) / 2, z = (r.rc.z0 + r.rc.z1) / 2; return (north + Math.atan2(-x, z) * 180 / Math.PI + 360) % 360; };
  const miss = (kind, r) => pref[kind] ? Math.min(...pref[kind].map(p => Math.abs((bearing(r) - p + 540) % 360 - 180))) : 60;
  const movable = rooms.filter(r => !r.open && r.kind !== 'toilet');
  for (let pass = 0; pass < 4; pass++) for (const a of movable) for (const b of movable) {
    if (a === b || a.kind === b.kind) continue; const ratio = a.rc.w * a.rc.d / (b.rc.w * b.rc.d); if (ratio < .6 || ratio > 1.7) continue;
    if (miss(a.kind, b) + miss(b.kind, a) < miss(a.kind, a) + miss(b.kind, b) - 1) { for (const k of ['kind', 'name', 'area', 'big']) [a[k], b[k]] = [b[k], a[k]]; }
  }
}

// ---------- building size ----------
function size(q, s, prog) {
  const tight = q.plot && (q.plot[0] < 11 || q.plot[1] < 15);
  let plot = q.plot ? [...q.plot] : null;
  if (!plot && q.plotArea) { const w = Math.sqrt(q.plotArea / 1.45); plot = [w, q.plotArea / w]; q.assumed.push(`Plot taken as a ${(w / FT).toFixed(0)} × ${(q.plotArea / w / FT).toFixed(0)} ft rectangle of that area. Enter the real sides on the Site screen.`); }
  const need = Math.max(...prog.map(f => f.rooms.reduce((a, r) => a + r.area * r.count, 0) + f.toilets * 2.4)) * 1.28 + (prog.length > 1 ? 16 : 0);
  const set = tight ? { setFront: 1.5, setOther: .75 } : { setFront: 3, setOther: 1.5 };
  const canopy = tight ? Math.min(q.features.verandah ? 1.2 : .9, s.canopy || 1.2) : q.features.verandah ? Math.max(2.1, s.canopy) : s.canopy;
  let W, L;
  if (q.size) { [W, L] = q.size; if (plot && (W > plot[0] || L > plot[1]) && L <= plot[0] && W <= plot[1]) [W, L] = [L, W]; }
  if (plot) {
    const maxW = plot[0] - 2 * set.setOther, maxL = plot[1] - set.setFront - set.setOther - canopy - .05;
    if (!W) {
      W = maxW; L = maxL;
      const wanted = q.floorArea || (q.builtArea ? q.builtArea / prog.length : ['showroom', 'warehouse', 'workshop'].includes(q.use) ? Infinity : need * (q.use === 'farmhouse' ? 1.15 : 1.35));
      if (W * L > wanted) { L = Math.max(Math.min(L, wanted / W), Math.min(L, 7)); if (W > L * 1.5) W = Math.max(5, Math.sqrt(wanted * 1.1)), L = Math.min(maxL, wanted / W); }
    } else if (W > maxW + .01 || L > maxL + .01) q.assumed.push('The requested building is larger than the plot allows after setbacks. It has been reduced to fit.');
    W = Math.min(W, maxW); L = Math.min(L, maxL);
  } else {
    if (!W) { const a = q.floorArea || (q.builtArea ? q.builtArea / prog.length : need); W = clamp(Math.sqrt(a / 1.45), 5.4, 40); L = clamp(a / W, 6, 90); q.assumed.push('No plot size was given, so the building is sized from the rooms and a plot drawn around it.'); }
    plot = [W + 2 * set.setOther + 5, L + canopy + set.setFront + set.setOther + 5];
  }
  W = Math.max(3.6, Math.floor(W * 10) / 10); L = Math.max(4.5, Math.floor(L * 10) / 10);
  if (tight) q.assumed.push('Small plot: setbacks reduced to 1.5 m in front and 0.75 m elsewhere. Check the local building rules.');
  return { W, L, canopy, plotW: Math.round(plot[0] * 10000) / 10000, plotD: Math.round(plot[1] * 10000) / 10000, ...set };
}

// Rooms are never drawn over one another: where two would overlap, the larger one gives way.
function giveWay(rooms, dropped) {
  for (const big of [...rooms].sort((p, q) => q.rc.w * q.rc.d - p.rc.w * p.rc.d)) {
    const a = big.rc;
    for (const o of rooms) {
      if (o === big || o.rc.w * o.rc.d > a.w * a.d) continue;
      const c = o.rc, ox = Math.min(a.x1, c.x1) - Math.max(a.x0, c.x0), oz = Math.min(a.z1, c.z1) - Math.max(a.z0, c.z0);
      if (ox < .02 || oz < .02) continue;
      const k = oz <= ox ? 'z' : 'x', lo = k + '0', hi = k + '1';
      if (a[lo] + a[hi] > c[lo] + c[hi]) a[lo] = c[hi]; else a[hi] = c[lo];
      a.w = Math.max(0, a.x1 - a.x0); a.d = Math.max(0, a.z1 - a.z0);
    }
  }
  return rooms.filter(r => { const ok = r.rc.w >= .9 && r.rc.d >= .9; if (!ok) dropped(r); return ok; });
}

// ---------- one complete design ----------
function compose(q, scheme, styleKey, base) {
  let s = defaults(q.use);
  Object.assign(s, { client: base?.client || '', project: base?.project || 'New project', place: base?.place || '', northSet: !!base?.northSet });
  if (q.client) s.client = q.client; if (q.place) s.place = q.place;
  s.request = q.text.slice(0, 4000);
  s.storeys = q.storeys || 1; s.stilt = !!q.stilt;
  if (styleKey && styleKey !== s.style) s = applyStyle(s, styleKey);
  if (s.storeys + (s.stilt ? 1 : 0) > 1) { if (s.spans > 2) s.spans = 2; s.floorH = q.use === 'showroom' || q.use === 'hall' ? 3.9 : ['warehouse', 'workshop'].includes(q.use) ? 4.2 : 3.2; s.eave = s.floorH; }
  if (q.roof) s.roof = q.roof; if (q.roofMat) s.roofMat = q.roofMat; if (q.floorMat) s.floor = q.floorMat;
  if (s.roof === 'flat') s.slope = 2;
  if (q.features.glass) s.front = 'glass'; if (q.features.stone) s.front = 'stone'; if (q.features.jaali) { s.left = 'jaali'; s.right = 'jaali'; }
  const n = s.storeys, prog = programme(q, n);
  const z = size(q, s, prog);
  Object.assign(s, { W: z.W, L: z.L, canopy: z.canopy, plotShape: 'rect', plotW: z.plotW, plotD: z.plotD, setFront: z.setFront, setOther: z.setOther, mainPos: null });
  s.spans = Math.max(s.roof === 'butterfly' || s.roof === 'multi' ? 2 : 1, Math.ceil(z.W / 14));
  s.bay = clamp(z.L / Math.max(1, Math.round(z.L / 5.5)), 2.5, 12);
  if (q.facing != null) { s.north = (q.facing - 180 + 360) % 360; s.northSet = true; }
  const facing = (s.north + 180) % 360;
  if (q.cars != null) s.cars = q.cars; if (q.bikes != null) s.bikes = q.bikes; if (q.solar) s.solarKW = q.solar; if (q.people) s.people = q.people; if (q.budget) s.budget = q.budget;
  if (q.features.garden) { s.ground = 'lawn'; s.trees = Math.max(s.trees, 8); s.shrubs = Math.max(s.shrubs, 20); }
  if (q.features.wall) s.boundary = 'wall'; if (q.features.vastu) s.vastuPlace = true; if (q.features.ac && s.cooling === 'none') s.cooling = 'split';
  if (q.features.borewell) s.water = 'borewell'; if (q.features.stp) s.drainage = 'stp';
  s = sanitize(s);

  const levels = levelsOf(s), nLv = levels.length, off = s.stilt ? 1 : 0;
  const stairNeeded = nLv > 1, lift = stairNeeded && (q.features.lift || nLv >= 4);
  const stairW = clamp(s.W * .24, 2.2, 2.8), stairD = clamp(s.L * .3, 3.6, 4.8);
  const core = { width: stairNeeded ? stairW + (lift ? 2.0 : 0) + .1 : 0, depth: stairNeeded ? stairD + .15 : 0 };
  if (scheme === 'corridor' && core.width > (s.W - 1.6) / 2 + .2) core.depth = Math.max(core.depth, stairD + .15);
  const fr = frameFor(s, fitSite(s)), rot = fr.ang * 180 / Math.PI, P = (x, zz) => fr.plot(x, zz), hw = s.W / 2, hl = s.L / 2;
  const items = [], blocks = [], openings = [], manual = [], missed = [], left = [];
  if (stairNeeded) {
    items.push(newItem('stair', 0, 0, 0, { ...P(-hw + stairW / 2 + .1, -hl + stairD / 2 + .1), rot, w: stairW, d: stairD, all: true }));
    if (lift) items.push(newItem('lift', 0, 0, 0, { ...P(-hw + stairW + 1.1, -hl + 1.15), rot, w: 1.8, d: 1.9, all: true }));
  }
  if (q.features.ramp) items.push(newItem('ramp', 0, 0, 0, { ...P(hw * .55, hl + .9), rot: rot, w: 1.5, d: 1.8 }));
  const winType = windowType(s);
  const roomList = [];
  levels.forEach(lv => {
    const i = lv.i;
    manual.push('main|' + i);
    let rooms = [], atrium = null;
    if (!lv.stilt) {
      const floor = prog[i - off] || prog.at(-1);
      let usual = floor.rooms, r;
      // if everything does not fit, leave out the usual rooms before the ones the client asked for
      for (;;) { r = layoutFloor(scheme, s.W, s.L, { ...floor, rooms: usual }, i - off, n, core); if (!r.missed.length) break; const spare = usual.filter(o => !o.asked && !o.big).sort((a, b) => a.area - b.area)[0]; if (!spare) break; usual = usual.filter(o => o !== spare); left.push(`${spare.name} (${lv.name.toLowerCase()})`); }
      rooms = r.rooms; atrium = r.atrium;
      if (q.features.vastu) vastuSwap(rooms, facing);
      missed.push(...r.missed.map(m => `${m.name} (${lv.name.toLowerCase()})`));
      rooms = giveWay(rooms, m => missed.push(`${m.name} (${lv.name.toLowerCase()})`));
    }
    // seats and planters round the court on the entry floor
    if (atrium && i === off && !rooms.some(r => r.open)) for (const [x, z, type] of [[atrium.x0, atrium.z0, 'plant'], [atrium.x1, atrium.z0, 'plant'], [atrium.x0, atrium.z1, 'plant'], [atrium.x1, atrium.z1, 'plant'], [(atrium.x0 + atrium.x1) / 2, atrium.z0 + .6, 'bench'], [(atrium.x0 + atrium.x1) / 2, atrium.z1 - .6, 'bench'], [(atrium.x0 + atrium.x1) / 2, (atrium.z0 + atrium.z1) / 2, 'tree']]) items.push(newItem(type, i, 0, 0, { ...P(x, z), rot }));
    if (atrium && i > off) items.push(newItem('void', i, 0, 0, { ...P((atrium.x0 + atrium.x1) / 2, (atrium.z0 + atrium.z1) / 2), rot, w: atrium.w, d: atrium.d }));
    for (const r of rooms) {
      const c = P((r.rc.x0 + r.rc.x1) / 2, (r.rc.z0 + r.rc.z1) / 2);
      const b = newBlock(r.kind, c.x, c.y, { name: r.name, w: r.rc.w - .012, d: r.rc.d - .012, level: i, rot, h: lv.top ? lv.h : lv.h - .15, h2: lv.h, wall: r.open ? 'open' : s.use === 'farmhouse' || s.use === 'restaurant' && r.kind === 'kitchen' ? 'brick' : 'board', roof: 'open', floor: ['toilet', 'wash', 'kitchen'].includes(r.kind) ? 'tile' : lv.floor });
      blocks.push(b); manual.push(b.id); roomList.push({ ...r, level: i, id: b.id });
      if (r.open || !r.door) continue;
      const edge = SIDE[r.door], len = edge % 2 ? r.rc.d : r.rc.w, shop = r.kind === 'showroom' && !r.big;
      const type = r.kind === 'toilet' ? 'door' : shop ? 'sliding' : ['hall', 'dining'].includes(r.kind) || r.big ? 'double' : 'door';
      const w = r.kind === 'toilet' ? .8 : shop ? Math.min(2.4, len * .7) : Math.min(OPENINGS[type][1], len - .3);
      openings.push(newOpening(type, i, b.id, edge, .5, { w, h: OPENINGS[type][2], sill: 0 }));
    }
    if (lv.stilt) return;
    // doors and windows in the outside walls
    const sides = [['front', s.W, rc => Math.abs(rc.z1 - hl) < .2 && [rc.x0 + hw, rc.x1 + hw]], ['right', s.L, rc => Math.abs(rc.x1 - hw) < .2 && [hl - rc.z1, hl - rc.z0]], ['back', s.W, rc => Math.abs(rc.z0 + hl) < .2 && [hw - rc.x1, hw - rc.x0]], ['left', s.L, rc => Math.abs(rc.x0 + hw) < .2 && [rc.z0 + hl, rc.z1 + hl]]];
    sides.forEach(([side, len, span], edge) => {
      const wall = lv.walls[side]; if (wall === 'open' || wall === 'half') return;
      const add = (type, at, extra = {}) => openings.push(newOpening(type, i, 'main', edge, at / len, { w: OPENINGS[type][1], h: OPENINGS[type][2], sill: OPENINGS[type][3], ...extra }));
      let entrance = null;
      if (side === 'front' && i === off) {
        const w = Math.min(s.use === 'warehouse' || s.use === 'workshop' ? 3.6 : s.W > 9 ? 2.4 : 1.5, s.W * .4), type = s.use === 'warehouse' || s.use === 'workshop' ? 'shutter' : w >= 2.2 ? 'main' : 'double';
        const front = rooms.filter(r => Math.abs(r.rc.z1 - hl) < .2);
        const at = scheme === 'side' ? Math.max(w / 2 + .1, .8) : scheme === 'wing' && front.some(r => !r.open) ? Math.max(w / 2 + .2, (front.find(r => !r.open).rc.x0 + hw) / 2) : s.W / 2;
        const width = scheme === 'corridor' ? Math.min(w, 1.5) : scheme === 'side' ? Math.min(w, 1.3) : w;
        add(scheme === 'corridor' || scheme === 'side' ? 'double' : type, at, { w: width, h: Math.min(lv.h - .4, type === 'shutter' ? 3.6 : 2.7), sill: 0 }); entrance = [at - width / 2 - .2, at + width / 2 + .2];
      }
      if (wall === 'glass' || wall === 'jaali' || wall === 'louvre') return;
      const taken = [];
      for (const r of rooms) {
        const sp = span(r.rc); if (!sp) continue; let [a, b] = sp; taken.push(sp); if (entrance && a < entrance[1] && b > entrance[0]) { if (entrance[0] - a > b - entrance[1]) b = entrance[0]; else a = entrance[1]; }
        const run = b - a; if (run < 1) continue;
        if (r.kind === 'showroom' && !r.big && side === 'front' && i === off) { add('shutter', (a + b) / 2, { w: Math.min(3.2, run - .3), h: Math.min(2.8, lv.h - .5) }); continue; }
        const wet = r.kind === 'toilet' || r.kind === 'wash' || r.kind === 'store' || r.kind === 'electrical';
        const k = wet ? 1 : Math.max(1, Math.floor(run / 3.2));
        for (let j = 0; j < k; j++) add(wet ? 'vent' : winType, a + run * (j + .5) / k, wet ? { w: Math.min(.9, run - .4), sill: Math.max(1.8, lv.h - 1), h: .45 } : { w: Math.min(OPENINGS[winType][1], run / k - .5) });
      }
      // stretches of outside wall with no room against them
      const used = [...taken, ...(entrance ? [entrance] : []), ...(stairNeeded && side === 'back' ? [[len - core.width - .1, len]] : []), ...(stairNeeded && side === 'left' ? [[0, core.depth]] : [])].sort((a, b) => a[0] - b[0]);
      let from = 0; for (const [a, b] of [...used, [len, len]]) { const run = a - from; if (run > 2) { const k = Math.max(1, Math.floor(run / 3.4)); for (let j = 0; j < k; j++) add(winType, from + run * (j + .5) / k, { w: Math.min(OPENINGS[winType][1], run / k - .6) }); } from = Math.max(from, b); }
    });
  });
  if (s.stilt) { /* the stilt floor stays open for parking */ }
  s = sanitize({ ...s, items: items.filter(Boolean), blocks, openings: openings.filter(Boolean), manual, doors: 1, windows: 0, toilets: prog.reduce((a, f) => a + f.toilets, 0), basins: Math.max(s.basins, prog.reduce((a, f) => a + Math.min(f.toilets, 3), 0)), zones: roomList.filter(r => r.level === off).map(r => `${r.name}, ${Math.max(1, Math.round(r.rc.w * r.rc.d))}`).join('\n') || s.zones });
  // outdoor things the user did not ask for are trimmed to what the plot can actually hold
  const placed = siteLayout(s, null).placed;
  for (const [key, kind] of [['cars', 'car'], ['bikes', 'bike'], ['trucks', 'truck'], ['trees', 'tree'], ['shrubs', 'shrub'], ['olights', 'olight'], ['benches', 'bench']]) if (!(key === 'cars' && q.cars != null) && !(key === 'bikes' && q.bikes != null) && s[key] > (placed[kind] || 0)) s[key] = placed[kind] || 0;
  return { s, rooms: roomList, missed, left };
}

const ALT = { restaurant: ['contemporary', 'tropical', 'traditional'], hall: ['traditional', 'contemporary', 'colonial'], meditation: ['minimalist', 'tropical', 'traditional'], farmhouse: ['farmhouse', 'tropical', 'contemporary'], office: ['contemporary', 'corporate', 'minimalist'], warehouse: ['industrial', 'minimalist', 'contemporary'], workshop: ['industrial', 'contemporary', 'minimalist'], showroom: ['contemporary', 'corporate', 'mediterranean'], shed: ['industrial', 'rustic', 'minimalist'] };

// Three different concepts for one request.
export function generate(text, base) {
  const q = parseRequest(text), n = q.storeys || 1, asked = [...q.assumed];
  const probe = defaults(q.use); probe.storeys = n;
  const z = size(q, probe, programme(q, n)); q.assumed = asked.slice();
  let order = schemeOrder(q, n).filter(k => fits(k, z.W, z.L)); if (!order.length) order = ['hall', 'side'];
  const styles = [q.style, ...ALT[q.use]].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i);
  // try every layout, then keep the three that hold the most of what was asked, in the preferred order
  const tried = order.map((scheme, rank) => { q.assumed = asked.slice(); const d = compose(q, scheme, styles[0], base); return { scheme, rank, bad: d.missed.length * 10 + d.left.length * 3 }; });
  const chosen = tried.sort((a, b) => a.bad - b.bad || a.rank - b.rank).slice(0, 3);
  if (q.features.atrium) chosen.sort((a, b) => (b.scheme === 'atrium') - (a.scheme === 'atrium'));
  while (chosen.length < 3) chosen.push(chosen[chosen.length % Math.max(1, tried.length)]);
  const options = chosen.map(({ scheme }, i) => {
    q.assumed = asked.slice();
    const d = compose(q, scheme, styles[i % styles.length], base), letter = 'ABC'[i], style = STYLES[d.s.style].label;
    const named = String(text).match(/\b(retail mall|shopping mall|mall|shopping complex|commercial complex|clinic|school|hostel|apartment|villa|gym|showroom)\b/i)?.[1].toLowerCase();
    const use = named || USES[q.use].label.split(' /')[0].toLowerCase(), project = base?.project && base.project !== 'New project' ? base.project : q.place ? `Proposed ${use} at ${q.place}` : `Proposed ${use}`;
    d.s.project = project;
    return { letter, scheme, title: SCHEMES[scheme][0], about: SCHEMES[scheme][1], style, s: d.s, rooms: d.rooms.length, missed: d.missed, left: d.left, assumed: q.assumed.slice() };
  });
  return { query: q, understood: q.understood, options };
}
