// Reading plot outlines and ground levels from files, and (outside the Claude link) from open elevation tiles.
import { D2R, round2, cleanRing, area, centroid, bbox } from './geo.js';

const M_LAT = 110574, mLon = lat => 111320 * Math.cos(lat * D2R);

// geo points {lat, lon, z?} to metres east and north of a reference
const metres = (p, ref) => ({ x: (p.lon - ref.lon) * mLon(ref.lat), y: (p.lat - ref.lat) * M_LAT });

function fromGeo(rings, points) {
  const ring = rings.map(r => ({ r, a: r.length > 2 ? area(r.map(p => metres(p, r[0]))) : 0 })).sort((a, b) => b.a - a.a)[0]?.r;
  const levels = points.filter(p => Number.isFinite(p.z));
  if (ring && ring.some(p => Number.isFinite(p.z) && p.z !== 0)) levels.push(...ring.filter(p => Number.isFinite(p.z)));
  if (!ring && !levels.length) throw new Error('No outline or level points were found in the file.');
  const seen = new Set(); for (let i = levels.length - 1; i >= 0; i--) { const key = levels[i].lon.toFixed(7) + ',' + levels[i].lat.toFixed(7); if (seen.has(key)) levels.splice(i, 1); else seen.add(key); }
  const ref = (ring || levels)[0];
  let pts = ring ? cleanRing(ring.map(p => metres(p, ref))) : [];
  const q = bbox(pts.length ? pts : levels.map(p => metres(p, ref))), shift = p => ({ x: round2(p.x - q.x0), y: round2(p.y - q.y0) });
  const c = pts.length > 2 ? centroid(pts) : { x: (q.x0 + q.x1) / 2, y: (q.y0 + q.y1) / 2 };
  pts = pts.map(shift);
  return { pts: pts.length > 2 ? pts : null, mid: shift(c), levels: levels.map(p => ({ ...shift(metres(p, ref)), z: round2(p.z) })), geo: true, lat: +(ref.lat + c.y / M_LAT).toFixed(6), lon: +(ref.lon + c.x / mLon(ref.lat)).toFixed(6) };
}
const tuple = t => { const [lon, lat, z] = t.split(',').map(Number); return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 ? { lat, lon, z } : null; };

export function parseKML(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('The KML file could not be read.');
  const all = (n, tag) => [...n.getElementsByTagNameNS('*', tag)];
  const coords = n => all(n, 'coordinates').flatMap(c => c.textContent.trim().split(/\s+/).map(tuple).filter(Boolean));
  const rings = all(doc, 'Polygon').map(p => coords(all(p, 'outerBoundaryIs')[0] || p));
  if (!rings.length) for (const l of all(doc, 'LineString')) { const r = coords(l); if (r.length > 2) rings.push(r); }
  const points = all(doc, 'Point').flatMap(coords).filter(p => p.z);
  return fromGeo(rings, points);
}
export function parseGeoJSON(text) {
  const j = JSON.parse(text), rings = [], points = [];
  const pt = (c, props) => ({ lon: +c[0], lat: +c[1], z: c.length > 2 ? +c[2] : parseFloat(props?.elevation ?? props?.ele ?? props?.z ?? props?.level) });
  const walk = (g, props) => { if (!g) return;
    if (g.type === 'FeatureCollection') g.features.forEach(f => walk(f));
    else if (g.type === 'Feature') walk(g.geometry, g.properties);
    else if (g.type === 'GeometryCollection') g.geometries.forEach(x => walk(x, props));
    else if (g.type === 'Polygon') rings.push(g.coordinates[0].map(c => pt(c)));
    else if (g.type === 'MultiPolygon') g.coordinates.forEach(p => rings.push(p[0].map(c => pt(c))));
    else if (g.type === 'LineString' && g.coordinates.length > 2) rings.push(g.coordinates.map(c => pt(c)));
    else if (g.type === 'Point') points.push(pt(g.coordinates, props)); };
  walk(j);
  return fromGeo(rings, points);
}
// CSV or typed lines: with a lat/lon header, or plain x, y (corners) or x, y, level (ground points) in the given unit
export function parseCSV(text, unit = 1) {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const head = (lines[0] || '').toLowerCase().split(/[,;\t]/).map(h => h.trim().replace(/"/g, ''));
  const col = (...names) => head.findIndex(h => names.includes(h));
  const la = col('lat', 'latitude'), lo = col('lon', 'lng', 'long', 'longitude');
  if (la >= 0 && lo >= 0) {
    const z = col('z', 'elevation', 'ele', 'level', 'height', 'altitude');
    const pts = lines.slice(1).map(l => l.split(/[,;\t]/)).map(c => ({ lat: parseFloat(c[la]), lon: parseFloat(c[lo]), z: z >= 0 ? parseFloat(c[z]) : NaN })).filter(p => Number.isFinite(p.lat) && Number.isFinite(p.lon));
    return z >= 0 && pts.some(p => Number.isFinite(p.z)) ? fromGeo([], pts) : fromGeo([pts], []);
  }
  const rows = lines.map(l => l.split(/[,;\t ]+/).map(Number)).filter(r => r.length >= 2 && r.slice(0, 3).every(Number.isFinite));
  if (!rows.length) throw new Error('No numbers were found. Use one point per line: x, y or x, y, level.');
  if (rows.every(r => r.length >= 3)) return { pts: null, levels: rows.map(r => ({ x: round2(r[0] * unit), y: round2(r[1] * unit), z: round2(r[2] * unit) })), geo: false };
  const pts = cleanRing(rows.map(r => ({ x: r[0] * unit, y: r[1] * unit })));
  if (pts.length < 3) throw new Error('A plot needs at least three corners.');
  return { pts, levels: [], geo: false };
}
// A KMZ file is a zip with a KML inside.
async function kmz(buf) {
  const d = new DataView(buf); let end = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (d.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('The KMZ file could not be opened.');
  let at = d.getUint32(end + 16, true);
  for (let n = d.getUint16(end + 10, true); n > 0; n--) {
    const method = d.getUint16(at + 10, true), size = d.getUint32(at + 20, true), nl = d.getUint16(at + 28, true), xl = d.getUint16(at + 30, true), cl = d.getUint16(at + 32, true), local = d.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, at + 46, nl));
    if (/\.kml$/i.test(name)) {
      if (size > 8e6) throw new Error('The map file is too large.');
      const start = local + 30 + d.getUint16(local + 26, true) + d.getUint16(local + 28, true), data = buf.slice(start, start + size);
      if (method === 0) return new TextDecoder().decode(data);
      if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot open KMZ. Save it as KML instead.');
      return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }
    at += 46 + nl + xl + cl;
  }
  throw new Error('No KML was found inside the KMZ file.');
}
export async function readSiteFile(file, unit) {
  if (file.size > 5e6) throw new Error('The file is larger than 5 MB.');
  const name = file.name.toLowerCase();
  if (name.endsWith('.kmz')) return parseKML(await kmz(await file.arrayBuffer()));
  const text = await file.text();
  if (name.endsWith('.kml') || /<kml[\s>]/i.test(text.slice(0, 600))) return parseKML(text);
  if (/^\s*\{/.test(text)) return parseGeoJSON(text);
  return parseCSV(text, unit);
}

// Ground levels from the open "Terrain Tiles" set. Works only where the page may use the internet.
// inside the Android app the tiles come through the app itself
export const TILE_URL = (z, x, y) => globalThis.RoyoNative ? `https://appassets.androidplatform.net/tiles/${z}/${x}/${y}.png` : `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
export async function fetchLevels(s, plot) {
  if (!s.lat && !s.lon) throw new Error('Enter the latitude and longitude of the middle of the plot first.');
  const c = centroid(plot), q = bbox(plot), a = s.north * D2R, Z = 14;
  const nx = Math.min(7, Math.max(3, Math.round((q.x1 - q.x0) / 30) + 1)), ny = Math.min(7, Math.max(3, Math.round((q.y1 - q.y0) / 30) + 1));
  const tiles = new Map();
  const tile = (x, y) => { const key = x + '/' + y; if (!tiles.has(key)) tiles.set(key, (async () => {
    const r = await fetch(TILE_URL(Z, x, y), { mode: 'cors' }); if (!r.ok) throw new Error('The elevation server did not answer (' + r.status + ').');
    const img = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    return { w: img.width, d: g.getImageData(0, 0, img.width, img.height).data };
  })()); return tiles.get(key); };
  const out = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = { x: q.x0 + (q.x1 - q.x0) * i / (nx - 1), y: q.y0 + (q.y1 - q.y0) * j / (ny - 1) };
    const dx = p.x - c.x, dy = p.y - c.y, east = dx * Math.cos(a) + dy * Math.sin(a), north = -dx * Math.sin(a) + dy * Math.cos(a);
    const lat = s.lat + north / M_LAT, lon = s.lon + east / mLon(s.lat), n = 2 ** Z;
    const fx = (lon + 180) / 360 * n, fy = (1 - Math.asinh(Math.tan(lat * D2R)) / Math.PI) / 2 * n, tx = Math.floor(fx), ty = Math.floor(fy);
    const t = await tile(tx, ty), px = Math.max(0, Math.min(t.w - 1.001, (fx - tx) * t.w - .5)), py = Math.max(0, Math.min(t.w - 1.001, (fy - ty) * t.w - .5));
    const h = (u, v) => { const k = (v * t.w + u) * 4; return t.d[k] * 256 + t.d[k + 1] + t.d[k + 2] / 256 - 32768; };
    const u = Math.floor(px), v = Math.floor(py), du = px - u, dv = py - v;
    const z = h(u, v) * (1 - du) * (1 - dv) + h(u + 1, v) * du * (1 - dv) + h(u, v + 1) * (1 - du) * dv + h(u + 1, v + 1) * du * dv;
    out.push({ x: round2(p.x), y: round2(p.y), z: Math.round(z * 10) / 10 });
  }
  return out;
}
