import { cleanRing } from './geo.js';
import { cleanBlocks, cleanAreas, cleanLevels } from './blocks.js';
import { cleanOpenings, cleanItems, cleanLevelOpts } from './elements.js';
import { cleanDrain } from './drain.js';
import { cleanSurround } from './surround.js';
import { cleanGrid, cleanFacade, cleanCuts } from './arch.js';
import { cleanMep } from './mep.js';
import { cleanSteel, steelDefaults } from './steel.js';
import { cleanFound } from './found.js';
import { cleanRoofGroups } from './broof.js';
import { cleanRframe } from './rframe.js';
// Everything the user can choose, the starting (placeholder) rates, and safe defaults.
export const FT = 0.3048, SQFT = 10.7639, CENT = 40.4686;

export const USES = {
  restaurant: { label: 'Restaurant / takeaway', W: 12, L: 18, eave: 4.2, slope: 12, person: ['dining', 1.3], zones: 'Reception & juice, 15\nSelf-service dining, 45\nLive dum & cooking, 22\nStorage, 10\nWash area, 8', walls: ['open', 'sheet', 'half', 'half'], floor: 'concrete', style: 'contemporary' },
  hall: { label: 'Wedding / event hall', W: 13.7, L: 22, eave: 4.5, slope: 28, person: ['hall', 1.0], zones: 'Entrance foyer, 10\nSeating hall, 68\nStage, 16\nGreen room, 6', walls: ['glass', 'stone', 'jaali', 'jaali'], floor: 'athangudi', style: 'traditional' },
  meditation: { label: 'Meditation / studio', W: 12.2, L: 18.3, eave: 3.2, slope: 12, person: ['meditation', 1.8], zones: 'Foyer, 10\nMeditation floor, 75\nStage, 9\nStore, 6', walls: ['glass', 'board', 'board', 'board'], floor: 'tile', style: 'minimalist' },
  farmhouse: { label: 'Farm house', W: 10, L: 14, eave: 3.4, slope: 28, person: null, zones: 'Living and dining, 40\nKitchen, 15\nBedrooms, 38\nBath, 7', walls: ['brick', 'brick', 'brick', 'brick'], floor: 'terracotta', style: 'farmhouse' },
  office: { label: 'Office', W: 12, L: 18, eave: 3.6, slope: 8, person: ['office', 6], zones: 'Reception, 12\nOffice workspace, 62\nMeeting room, 18\nPantry, 8', walls: ['glass', 'board', 'board', 'board'], floor: 'tile', style: 'contemporary' },
  warehouse: { label: 'Warehouse', W: 18, L: 30, eave: 6, slope: 10, person: null, zones: 'Loading bay, 18\nStorage, 74\nOffice, 8', walls: ['sheet', 'sheet', 'sheet', 'sheet'], floor: 'concrete', style: 'industrial' },
  workshop: { label: 'Workshop / factory', W: 15, L: 24, eave: 6, slope: 10, person: null, zones: 'Material yard, 20\nFabrication, 55\nFinishing, 15\nOffice, 10', walls: ['sheet', 'half', 'sheet', 'sheet'], floor: 'concrete', style: 'industrial' },
  showroom: { label: 'Showroom / retail', W: 12, L: 16, eave: 4.5, slope: 8, person: ['showroom', 3], zones: 'Display, 70\nBilling, 10\nStore, 20', walls: ['glass', 'brick', 'brick', 'brick'], floor: 'tile', style: 'corporate' },
  shed: { label: 'Shed / parking', W: 10, L: 18, eave: 3.5, slope: 10, person: null, zones: 'Covered bay, 100', walls: ['open', 'open', 'open', 'open'], floor: 'concrete', style: 'industrial' },
};
export const ROOF_SHAPES = { gable: 'Gable (two slopes)', mono: 'Single slope / skillion', flat: 'Flat with parapet', hip: 'Hip (four slopes)', pyramid: 'Pyramid', mansard: 'Mansard', gambrel: 'Gambrel (barn)', saltbox: 'Saltbox (uneven gable)', butterfly: 'Butterfly (V shape)', curved: 'Curved / barrel vault', multi: 'Multi-gable (M roof)', sawtooth: 'North light / sawtooth', monitor: 'Monitor (raised vent roof)' };
export const WALLS = { aacpuf: 'AAC base, PUF panel above', open: 'Open', half: 'Half wall (1 m)', sheet: 'Colour-coated sheet', board: 'Cement board', brick: 'Brick, plastered', jaali: 'Red brick jaali', stone: 'Stone clad', glass: 'Glazed', timber: 'Timber cladding', acp: 'Aluminium composite panel', louvre: 'Louvres', puf: 'PUF insulated panel', pufglass: 'PUF panel with view glass', mesh: 'Welded mesh' };
export const ROOFS = { sheet: 'Colour-coated metal sheet', puf: 'PUF insulated panel', standing: 'Standing seam metal', tile: 'Clay / Mangalore tile', shingle: 'Roofing shingles', poly: 'Polycarbonate (translucent)', deck: 'Deck slab with waterproofing' };
export const FLOORS = { concrete: 'Fibre concrete', epoxy: 'Epoxy coated', tile: 'Vitrified tile', terracotta: 'Terracotta tile', athangudi: 'Athangudi tile', stone: 'Stone / granite', wood: 'Wooden finish' };
export const WINDOWS = { sliding: 'Sliding', tall: 'Tall casement', arched: 'Arched', ribbon: 'Long ribbon', wood: 'Timber with shutters' };
export const LIGHTS = { highbay: ['LED high bay', 150, 19500], batten: ['LED batten', 36, 3600], panel: ['LED panel', 36, 3600], downlight: ['LED downlight', 18, 1700], pendant: ['Decorative pendant', 12, 1100] };
export const OPTS = {
  roof: ROOF_SHAPES, front: WALLS, back: WALLS, left: WALLS, right: WALLS, roofMat: ROOFS, floor: FLOORS, winType: WINDOWS,
  power: { auto: 'Decide from load', single: 'Single phase', three: 'Three phase' },
  lightType: Object.fromEntries(Object.entries(LIGHTS).map(([k, v]) => [k, v[0]])),
  fanType: { none: 'None', ceiling: 'Ceiling fans', wall: 'Wall fans', hvls: 'Large slow fans (HVLS)' },
  backup: { none: 'None', inverter: 'Inverter and battery', dg: 'Diesel generator' },
  water: { municipal: 'Municipal supply', borewell: 'Borewell', both: 'Municipal and borewell', tanker: 'Tanker' },
  drainage: { septic: 'Septic tank and soak pit', stp: 'Sewage treatment plant', sewer: 'Public sewer', none: 'None' },
  hotWater: { none: 'None', electric: 'Electric geyser', solar: 'Solar water heater', heatpump: 'Heat pump', gas: 'Gas heater' },
  heating: { none: 'None', portable: 'Electric room heaters', radiant: 'Under-floor heating', fireplace: 'Fireplace' },
  cooling: { none: 'No cooling', evap: 'Evaporative (air cooler)', split: 'Split AC', cassette: 'Cassette AC', ducted: 'Ducted package AC', vrf: 'VRF system' },
  vent: { natural: 'Natural openings only', turbo: 'Roof turbo ventilators', exhaust: 'Exhaust fans', mechanical: 'Ducted fresh air and exhaust' },
  insulation: { none: 'None', wool: 'Rockwool under roof', puf: 'Spray PUF under roof' },
  ground: { natural: 'Leave as it is', lawn: 'Lawn', paver: 'Interlock paving', brick: 'Brick paving', gravel: 'Gravel', asphalt: 'Tar / asphalt' },
  boundary: { none: 'None', wall: 'Compound wall', fence: 'Metal fence', hedge: 'Green hedge' },
  treeType: { shade: 'Shade trees', palm: 'Coconut / palm', flower: 'Flowering trees', conifer: 'Tall slim trees' },
  waterBody: { none: 'None', fountain: 'Fountain', pond: 'Lily pond' },
  plotShape: { rect: 'Rectangle', tri: 'Triangle', poly: 'Any shape (set on Plot tab)', none: 'Skip' },
};

// Placeholder rates in rupees. The user must replace them with real quotes. [label, unit, group, rate]
const S1 = 'Structure and envelope', S2 = 'Electrical', S3 = 'Plumbing and heating', S4 = 'HVAC and ventilation', S5 = 'Landscape and outdoor', S6 = 'Earthwork';
const R = {
  steel: ['Structural steel, fabricated and erected', 'kg', S1, 110], footing: ['Footing with anchor bolts', 'no', S1, 12000], plinth: ['Plinth filling', 'cu m', S1, 900],
  roof_sheet: ['Roof: metal sheet', 'sq m', S1, 700], roof_puf: ['Roof: PUF panel', 'sq m', S1, 1600], roof_standing: ['Roof: standing seam', 'sq m', S1, 1400], roof_tile: ['Roof: clay tile', 'sq m', S1, 1500], roof_shingle: ['Roof: shingles', 'sq m', S1, 1700], roof_poly: ['Roof: polycarbonate', 'sq m', S1, 1100], roof_deck: ['Roof: deck slab and waterproofing', 'sq m', S1, 2600],
  wall_aacpuf: ['Wall: AAC base with PUF panel', 'sq m', S1, 1800], wall_half: ['Wall: half wall', 'sq m', S1, 1600], wall_sheet: ['Wall: metal sheet', 'sq m', S1, 650], wall_board: ['Wall: cement board', 'sq m', S1, 1500], wall_brick: ['Wall: brick, plastered', 'sq m', S1, 1900], wall_jaali: ['Wall: brick jaali', 'sq m', S1, 2800], wall_stone: ['Wall: stone clad', 'sq m', S1, 3800], wall_glass: ['Wall: glazing', 'sq m', S1, 5500], wall_timber: ['Wall: timber cladding', 'sq m', S1, 3600], wall_acp: ['Wall: composite panel', 'sq m', S1, 2600], wall_louvre: ['Wall: louvres', 'sq m', S1, 2200], wall_puf: ['Wall: PUF panel', 'sq m', S1, 1700], wall_pufglass: ['Wall: PUF panel around view glass', 'sq m', S1, 1700], wall_mesh: ['Wall: welded mesh', 'sq m', S1, 900], viewpanel: ['View glass panel with frame', 'no', S1, 7500],
  floor_concrete: ['Floor: fibre concrete', 'sq m', S1, 900], floor_epoxy: ['Floor: epoxy', 'sq m', S1, 1300], floor_tile: ['Floor: vitrified tile', 'sq m', S1, 1600], floor_terracotta: ['Floor: terracotta', 'sq m', S1, 1800], floor_athangudi: ['Floor: Athangudi', 'sq m', S1, 2500], floor_stone: ['Floor: stone', 'sq m', S1, 2800], floor_wood: ['Floor: wooden finish', 'sq m', S1, 3200],
  slab: ['Upper floor deck slab with concrete', 'sq m', S1, 3200], stair: ['Staircase, one floor flight', 'no', S1, 85000], liftbase: ['Lift: car, machine and controls', 'no', S1, 850000], liftstop: ['Lift: shaft and doors per floor', 'no', S1, 140000],
  rail: ['Railing', 'm', S1, 3500], escalator: ['Escalator, one floor', 'no', S1, 1800000],
  fac_fins: ['Facade: vertical fins', 'sq m', S1, 2200], fac_shades: ['Facade: sun shade ledges', 'sq m', S1, 900], fac_curtain: ['Facade: curtain-wall grid', 'sq m', S1, 6500], fac_bands: ['Facade: floor bands', 'sq m', S1, 800], fac_screen: ['Facade: screen of slats', 'sq m', S1, 2800], ramp: ['Ramp', 'sq m', S1, 4500], door_int: ['Door: internal', 'no', S1, 11000], door_double: ['Door: double leaf', 'no', S1, 28000], door_slide: ['Door: sliding glass', 'no', S1, 48000], shutter: ['Rolling shutter', 'no', S1, 32000], arch: ['Arch opening finish', 'no', S1, 12000],
  door: ['Door / shutter', 'no', S1, 25000], window: ['Window: sliding', 'no', S1, 4500], win_tall: ['Window: tall casement', 'no', S1, 6500], win_arched: ['Window: arched', 'no', S1, 9500], win_ribbon: ['Window: ribbon', 'no', S1, 8500], win_wood: ['Window: timber shutters', 'no', S1, 9000], vent: ['Ventilator', 'no', S1, 2500], ridge: ['Ridge ventilator', 'm', S1, 900], gutter: ['Gutter and downpipes', 'm', S1, 650], parapet: ['Parapet and coping', 'm', S1, 1800], toilet: ['Toilet unit', 'no', S1, 125000],
  wiring: ['Wiring, switchboards and earthing', 'sq m', S2, 550], light_highbay: ['LED high bay', 'no', S2, 4500], light_batten: ['LED batten', 'no', S2, 700], light_panel: ['LED panel', 'no', S2, 1800], light_downlight: ['LED downlight', 'no', S2, 650], light_pendant: ['Pendant light', 'no', S2, 2500], fan_ceiling: ['Ceiling fan', 'no', S2, 2800], fan_wall: ['Wall fan', 'no', S2, 3200], fan_hvls: ['HVLS fan', 'no', S2, 150000], socket: ['Power point', 'no', S2, 650], panel3: ['Three phase panel and metering', 'no', S2, 35000], dg: ['Diesel generator', 'kVA', S2, 12000], inverter: ['Inverter and battery', 'kVA', S2, 22000], solar: ['Rooftop solar', 'kW', S2, 52000], cctv: ['CCTV camera with recorder share', 'no', S2, 7500], firealarm: ['Fire detection and alarm', 'sq m', S2, 120], arrester: ['Lightning protection', 'no', S2, 30000],
  pipe_water: ['Cold water pipe run', 'm', S3, 160], pipe_hot: ['Hot water pipe run', 'm', S3, 280], pipe_drain: ['Waste and soil pipe run', 'm', S3, 420], pipe_rain: ['Rainwater drain run', 'm', S3, 360], pipe_gas: ['Kitchen gas line', 'm', S3, 650], pipe_cable: ['Electrical conduit with wire', 'm', S3, 180],
  piping: ['Water and drainage piping', 'sq m', S3, 220], tank: ['Overhead water tank with stand', 'litre', S3, 14], sump: ['Underground sump', 'litre', S3, 18], borewell: ['Borewell', 'no', S3, 120000], pump: ['Pump set', 'no', S3, 22000], basin: ['Wash basin', 'no', S3, 6500], sink: ['Sink', 'no', S3, 9000], shower: ['Shower point', 'no', S3, 5500], septic: ['Septic tank and soak pit', 'no', S3, 95000], stp: ['Sewage treatment plant', 'kL/day', S3, 55000], sewer: ['Sewer connection', 'no', S3, 25000], rwh: ['Rainwater recharge pit', 'no', S3, 28000],
  hot_electric: ['Electric water heating', '100 L', S3, 16000], hot_solar: ['Solar water heating', '100 L', S3, 24000], hot_heatpump: ['Heat pump water heating', '100 L', S3, 45000], hot_gas: ['Gas water heating', '100 L', S3, 14000], heat_portable: ['Room heater', 'no', S3, 3500], heat_radiant: ['Under-floor heating', 'sq m', S3, 2200], heat_fireplace: ['Fireplace and flue', 'no', S3, 85000],
  ac_evap: ['Evaporative cooler with duct', 'no', S4, 65000], ac_split: ['Split AC', 'TR', S4, 38000], ac_cassette: ['Cassette AC', 'TR', S4, 48000], ac_ducted: ['Ducted package AC', 'TR', S4, 60000], ac_vrf: ['VRF air conditioning', 'TR', S4, 80000], turbo: ['Turbo ventilator', 'no', S4, 4500], exhaust: ['Exhaust fan', 'no', S4, 9500], mech: ['Ducted ventilation', '1000 cu m/h', S4, 38000], ins_wool: ['Rockwool insulation', 'sq m', S4, 280], ins_puf: ['Spray PUF insulation', 'sq m', S4, 650], hood: ['Kitchen hood, duct and blower', 'no', S4, 95000],
  fnd_excav: ['Earth excavation for foundations', 'cu m', S6, 350], fnd_refill: ['Backfilling and ramming', 'cu m', S6, 220], fnd_pcc: ['Plain cement concrete bed', 'cu m', S6, 5500], fnd_rcc: ['Reinforced concrete: footings, pedestals and tie beams', 'cu m', S6, 7500], fnd_steel: ['Reinforcement steel, cut, bent and tied', 'kg', S6, 85], fnd_form: ['Shuttering', 'sq m', S6, 450], fnd_anchor: ['Anchor bolt set with base plate grouting', 'no', S6, 2500], retain: ['Retaining wall', 'sq m', S6, 2800], excav_site: ['Site excavation to a lower level', 'cu m', S6, 350],
  cut: ['Earth cutting', 'cu m', S6, 250], fill: ['Earth filling and compaction', 'cu m', S6, 600],
  a_lawn: ['Lawn area', 'sq m', S5, 220], a_paving: ['Paved area', 'sq m', S5, 950], a_parking: ['Parking yard', 'sq m', S5, 900], a_road: ['Internal road', 'sq m', S5, 1400], a_gravel: ['Gravel yard', 'sq m', S5, 300], a_garden: ['Garden beds', 'sq m', S5, 600], a_orchard: ['Orchard planting', 'sq m', S5, 150], a_water: ['Water body', 'sq m', S5, 3500], a_court: ['Play court', 'sq m', S5, 1800], a_solar: ['Solar yard, ground mounted', 'sq m', S5, 5500],
  g_lawn: ['Lawn', 'sq m', S5, 220], g_paver: ['Interlock paving', 'sq m', S5, 950], g_brick: ['Brick paving', 'sq m', S5, 1100], g_gravel: ['Gravel', 'sq m', S5, 300], g_asphalt: ['Tar surfacing', 'sq m', S5, 850], b_wall: ['Compound wall', 'm', S5, 4800], b_fence: ['Metal fence', 'm', S5, 2000], b_hedge: ['Hedge', 'm', S5, 700], gate: ['Gate', 'no', S5, 55000], path: ['Paved walkway', 'sq m', S5, 1000], tree: ['Tree, planted', 'no', S5, 2500], shrub: ['Shrubs and planters', 'no', S5, 600], parking: ['Car parking bay', 'no', S5, 4000], olight: ['Outdoor light', 'no', S5, 7500], bench: ['Garden bench', 'no', S5, 8000], tableset: ['Outdoor table set', 'no', S5, 14000], fountain: ['Fountain', 'no', S5, 110000], pond: ['Lily pond', 'no', S5, 75000], pergola: ['Pergola', 'no', S5, 90000], cabin: ['Security cabin', 'no', S5, 95000], flag: ['Flag pole', 'no', S5, 15000], pylon: ['Entrance sign board', 'no', S5, 40000],
};
export const RATE_LABELS = R;
export const RATES = { ...Object.fromEntries(Object.entries(R).map(([k, v]) => [k, v[3]])), contingency: 5, margin: 10, gst: 18, conn: 10, blksteel: 30 };

const mep = {
  restaurant: { lightType: 'panel', lux: 200, fanType: 'ceiling', vent: 'exhaust', hood: true, drainage: 'stp', sinks: 2, basins: 3, hotWater: 'electric', equipKW: 6, ground: 'paver', boundary: 'wall', gate: true, trees: 6, treeType: 'shade', shrubs: 14, cars: 3, bikes: 8, olights: 6, benches: 2, tablesets: 3 },
  hall: { lightType: 'downlight', lux: 200, fanType: 'ceiling', vent: 'exhaust', basins: 4, backup: 'dg', roofMat: 'tile', roofColor: '#a4492f', plotW: 32, plotD: 48, ground: 'lawn', boundary: 'wall', gate: true, trees: 10, treeType: 'palm', shrubs: 24, cars: 6, bikes: 10, olights: 10, waterBody: 'fountain', pylon: true },
  meditation: { lightType: 'downlight', lux: 100, fanType: 'ceiling', vent: 'natural', windows: 6, basins: 2, ground: 'lawn', boundary: 'hedge', gate: true, trees: 8, treeType: 'flower', shrubs: 20, cars: 2, bikes: 4, olights: 6, benches: 4, waterBody: 'pond' },
  farmhouse: { lightType: 'downlight', lux: 150, fanType: 'ceiling', vent: 'natural', water: 'borewell', sinks: 1, basins: 3, showers: 2, hotWater: 'solar', ground: 'lawn', boundary: 'fence', gate: true, trees: 14, treeType: 'palm', shrubs: 24, cars: 2, bikes: 2, olights: 6, benches: 2, pergola: true },
  office: { lightType: 'panel', lux: 300, fanType: 'ceiling', vent: 'mechanical', cooling: 'cassette', roofMat: 'puf', basins: 3, sinks: 1, cctv: 4, ground: 'paver', boundary: 'wall', gate: true, trees: 6, treeType: 'conifer', shrubs: 14, cars: 5, bikes: 10, olights: 6 },
  warehouse: { lightType: 'highbay', lux: 150, fanType: 'none', vent: 'turbo', basins: 2, power: 'three', equipKW: 5, cctv: 6, ground: 'asphalt', boundary: 'fence', gate: true, trees: 4, treeType: 'conifer', cars: 3, bikes: 8, trucks: 1, olights: 6, cabin: true, plotW: 30, plotD: 45 },
  workshop: { lightType: 'highbay', lux: 300, fanType: 'wall', vent: 'turbo', basins: 3, power: 'three', equipKW: 30, cctv: 4, ground: 'gravel', boundary: 'fence', gate: true, trees: 4, cars: 2, bikes: 8, trucks: 1, olights: 4, cabin: true },
  showroom: { lightType: 'panel', lux: 400, fanType: 'none', vent: 'exhaust', cooling: 'cassette', roofMat: 'puf', roof: 'mono', basins: 1, cctv: 4, ground: 'paver', trees: 4, treeType: 'palm', shrubs: 10, cars: 4, bikes: 6, olights: 6, pylon: true },
  shed: { lightType: 'batten', lux: 100, fanType: 'none', vent: 'natural', ground: 'gravel', boundary: 'fence', trees: 2, olights: 2 },
};

export function defaults(use = 'restaurant') {
  const u = USES[use], base = {
    client: '', project: 'New project', place: '', use, style: u.style,
    W: u.W, L: u.L, eave: u.eave, plinth: 0.45, roof: 'gable', slope: u.slope, bay: 6, spans: 1,
    front: u.walls[0], back: u.walls[1], left: u.walls[2], right: u.walls[3],
    roofMat: use === 'meditation' ? 'puf' : use === 'farmhouse' ? 'tile' : 'sheet', floor: u.floor, steelColor: '#f2f2ee', roofColor: use === 'farmhouse' ? '#a4492f' : '#4a5258', sheetColor: '#d8d3c4',
    canopy: use === 'warehouse' ? 0 : use === 'farmhouse' ? 2.7 : 1.8, doors: 1, doorW: use === 'farmhouse' ? 1.8 : 3, windows: use === 'farmhouse' ? 8 : use === 'office' ? 6 : 0, winType: use === 'farmhouse' ? 'wood' : 'sliding', vents: 6, ridge: true, toilets: use === 'shed' ? 0 : 2, sign: '', zones: u.zones,
    storeys: 1, floorH: 3.3, stilt: false, stiltH: 3, levelOpts: [], openings: [], items: [], manual: [], furnishAuto: true, request: '', steel: steelDefaults(),
    unit: '', viewAng: null, viewLock: false, mainOn: true, mainPos: null, keepInside: true, roofGroups: [], rframe: cleanRframe(), found: cleanFound(), gutters: true, drain: cleanDrain(), surround: cleanSurround(), grid: cleanGrid(), facade: cleanFacade(), cuts: [], mep: { own: {} }, blocks: [], areas: [], levels: [], plotPts: [], frontEdge: 0, north: 270, northSet: false, lat: 0, lon: 0, vastuPlace: false,
    plotShape: 'rect', plotW: 24, plotD: 34, triA: 31.3, triB: 49.8, triC: 50.2, setFront: 3, setOther: 1.5, line: 0, lineClear: 3.7, budget: 0, extras: '',
    power: 'auto', lightType: 'panel', lux: 200, fanType: 'ceiling', sockets: 0, equipKW: 0, backup: 'none', solarKW: 0, cctv: 0, fireAlarm: use !== 'shed' && use !== 'farmhouse', arrester: false,
    water: 'municipal', people: 0, basins: use === 'shed' ? 0 : 2, sinks: 0, showers: 0, drainage: use === 'shed' ? 'none' : 'septic', rwh: true, rain: 1000,
    hotWater: 'none', hotLitres: 0, heating: 'none',
    cooling: 'none', cooledPct: 100, vent: 'natural', insulation: 'none', hood: false,
    ground: 'natural', boundary: 'none', gate: false, gateW: 4, path: use !== 'shed', trees: 0, treeType: 'shade', shrubs: 0, cars: 0, bikes: 0, trucks: 0, olights: 0, benches: 0, tablesets: 0, waterBody: 'none', pergola: false, cabin: false, flag: false, pylon: false,
  };
  // a new project starts bare: no canopy, paving, boundary or path until the user asks for them
  return { ...base, ...mep[use], canopy: 0, ground: 'natural', boundary: 'none', gate: false, path: false, dado: 1.68, seatH: 0, lightCount: 0 };
}

const NUM = { dado: [.3, 4], seatH: [0, 1.2], lightCount: [0, 500, 1], storeys: [1, 8, 1], floorH: [2.7, 6], stiltH: [2.4, 4.5], north: [0, 359.99], lat: [-60, 60], lon: [-180, 180], frontEdge: [0, 59, 1], W: [3, 90], L: [3, 200], eave: [2.1, 15], plinth: [0, 2], slope: [.5, 60], bay: [2.5, 12], spans: [1, 8, 1], canopy: [0, 6], doors: [0, 60, 1], windows: [0, 60, 1], vents: [0, 60, 1], toilets: [0, 60, 1], doorW: [0.8, 8], plotW: [3, 500], plotD: [3, 500], triA: [3, 500], triB: [3, 500], triC: [3, 500], setFront: [0, 50], setOther: [0, 50], line: [0, 60], lineClear: [0, 30], budget: [0, 1e11],
  lux: [30, 1000, 1], sockets: [0, 500, 1], equipKW: [0, 2000], solarKW: [0, 500], cctv: [0, 64, 1], people: [0, 5000, 1], basins: [0, 60, 1], sinks: [0, 30, 1], showers: [0, 60, 1], rain: [0, 6000, 1], hotLitres: [0, 20000, 1], cooledPct: [0, 100, 1], gateW: [1, 12], trees: [0, 500, 1], shrubs: [0, 600, 1], cars: [0, 300, 1], bikes: [0, 300, 1], trucks: [0, 60, 1], olights: [0, 200, 1], benches: [0, 80, 1], tablesets: [0, 80, 1] };
export function sanitize(s) {
  const d = defaults(USES[s?.use] ? s.use : 'restaurant'), o = { ...d, ...s };
  o.use = d.use;
  for (const [k, [a, b, whole]] of Object.entries(NUM)) { let v = parseFloat(o[k]); v = Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d[k]; o[k] = whole ? Math.round(v) : v; }
  for (const [k, set] of Object.entries(OPTS)) if (!Object.hasOwn(set, o[k])) o[k] = d[k];
  for (const k in d) { if (typeof d[k] === 'boolean') o[k] = !!o[k]; if (typeof d[k] === 'string') o[k] = String(o[k] ?? ''); }
  if (!Object.hasOwn(STYLE_KEYS, o.style)) o.style = d.style;
  for (const k of ['steelColor', 'roofColor', 'sheetColor']) if (!/^#[0-9a-f]{6}$/i.test(o[k])) o[k] = d[k];
  o.plotPts = cleanRing(Array.isArray(o.plotPts) ? o.plotPts : []);
  o.openings = cleanOpenings(o.openings); o.items = cleanItems(o.items); o.levelOpts = cleanLevelOpts(o.levelOpts);
  o.manual = (Array.isArray(o.manual) ? o.manual : []).slice(0, 300).map(k => String(k).slice(0, 40));
  o.steel = cleanSteel(o.steel);
  if (!['', 'm', 'ft'].includes(o.unit)) o.unit = '';
  o.viewAng = o.viewAng === null || !Number.isFinite(+o.viewAng) ? null : Math.round((((+o.viewAng % 360) + 540) % 360 - 180) * 10) / 10; o.viewLock = !!o.viewLock;
  o.roofGroups = cleanRoofGroups(o.roofGroups); o.rframe = cleanRframe(o.rframe); o.found = cleanFound(o.found); o.drain = cleanDrain(o.drain); o.surround = cleanSurround(o.surround);
  o.grid = cleanGrid(o.grid); o.facade = cleanFacade(o.facade); o.cuts = cleanCuts(o.cuts); o.mep = cleanMep(o.mep);
  o.blocks = cleanBlocks(o.blocks); o.areas = cleanAreas(o.areas); o.levels = cleanLevels(o.levels);
  const m = o.mainPos; o.mainPos = m && [m.x, m.y, m.rot].every(v => Number.isFinite(+v)) ? { x: +m.x, y: +m.y, rot: +m.rot } : null;
  return o;
}
export const STYLE_KEYS = { industrial: 1, farmhouse: 1, contemporary: 1, minimalist: 1, traditional: 1, colonial: 1, mediterranean: 1, tropical: 1, rustic: 1, corporate: 1 };
