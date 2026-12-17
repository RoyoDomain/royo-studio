// The project library. Kept on the device (IndexedDB, with fall-backs) and, on the hosted link, copied to the account.
import { sanitize, RATES } from './catalog.js';
import { newId } from './blocks.js';

const BRAND = 'Royo MetalFab and Infrastructure Private Limited';
const DEF = { updatedAt: 0, brand: BRAND, contact: '', logo: '', unit: 'ft', theme: 'dark', orient: 'auto', R: {}, migrated: false };
const PREFIX = 'royo4.';

function idb() {
  return new Promise((ok, no) => {
    if (typeof indexedDB === 'undefined') return no(new Error('no database'));
    const timer = setTimeout(() => no(new Error('timeout')), 4000);
    let q; try { q = indexedDB.open('royoStudio', 1); } catch (e) { clearTimeout(timer); return no(e); }
    q.onupgradeneeded = () => q.result.createObjectStore('kv');
    q.onerror = () => { clearTimeout(timer); no(q.error); };
    q.onsuccess = () => {
      clearTimeout(timer); const db = q.result;
      const run = (mode, fn) => new Promise((ok2, no2) => { const t = db.transaction('kv', mode), out = fn(t.objectStore('kv')); t.oncomplete = () => ok2(out); t.onerror = t.onabort = () => no2(t.error); });
      ok({
        mode: 'device',
        async all() { const out = new Map(); await run('readonly', st => { const c = st.openCursor(); c.onsuccess = () => { const r = c.result; if (r) { out.set(r.key, r.value); r.continue(); } }; }); return out; },
        set: (k, v) => run('readwrite', st => st.put(v, k)), del: k => run('readwrite', st => st.delete(k)),
      });
    };
  });
}
function local() {
  localStorage.setItem(PREFIX + 't', '1'); localStorage.removeItem(PREFIX + 't');
  return {
    mode: 'device',
    async all() { const out = new Map(); for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(PREFIX)) try { out.set(k.slice(PREFIX.length), JSON.parse(localStorage.getItem(k))); } catch {} } return out; },
    async set(k, v) { localStorage.setItem(PREFIX + k, JSON.stringify(v)); }, async del(k) { localStorage.removeItem(PREFIX + k); },
  };
}
const memory = () => { const m = new Map(); return { mode: 'memory', async all() { return m; }, async set(k, v) { m.set(k, v); }, async del(k) { m.delete(k); } }; };

const cleanLogo = l => typeof l === 'string' && /^data:image\/(png|jpeg);base64,[\w+/=]+$/.test(l) && l.length < 200000 ? l : '';
const cleanThumb = l => typeof l === 'string' && /^data:image\/(png|jpeg);base64,[\w+/=]+$/.test(l) && l.length < 60000 ? l : '';
function cleanSettings(d) {
  const o = { ...DEF, ...d, R: {} };
  for (const [k, v] of Object.entries(d?.R || {})) if (Object.hasOwn(RATES, k) && Number.isFinite(+v) && +v >= 0) o.R[k] = +v;
  o.unit = o.unit === 'm' ? 'm' : 'ft'; o.theme = ['dark', 'light', 'system'].includes(o.theme) ? o.theme : 'dark';
  o.orient = ['auto', 'portrait', 'landscape'].includes(o.orient) ? o.orient : 'auto';
  o.brand = String(o.brand ?? BRAND).slice(0, 80); o.contact = String(o.contact ?? '').slice(0, 300); o.logo = cleanLogo(o.logo); o.updatedAt = +o.updatedAt || 0; o.migrated = !!o.migrated;
  return o;
}
function cleanProject(d) {
  if (!d || typeof d !== 'object' || !/^[a-z0-9]{4,40}$/i.test(d.id || '')) return null;
  if (d.deleted) return { id: d.id, deleted: true, updatedAt: +d.updatedAt || 0 };
  if (!d.s || typeof d.s !== 'object') return null;
  return { id: d.id, createdAt: +d.createdAt || +d.updatedAt || Date.now(), updatedAt: +d.updatedAt || 0, s: sanitize(d.s), thumb: cleanThumb(d.thumb),
    saved: (Array.isArray(d.saved) ? d.saved : []).slice(0, 12).filter(o => o?.s).map(o => ({ name: String(o.name || 'Option').slice(0, 60), s: sanitize(o.s) })) };
}

export async function openStore(onChange = () => {}) {
  let db;
  try { db = await idb(); } catch { try { db = local(); } catch { db = memory(); } }
  let all;
  try { all = await db.all(); } catch { db = memory(); all = new Map(); }
  const projects = new Map(), bgs = new Map();
  let settings = cleanSettings(all.get('settings'));
  for (const [k, v] of all) {
    if (k.startsWith('p_')) { const p = cleanProject(v); if (p) projects.set(p.id, p); }
    if (k.startsWith('bg_') && /^data:image\/(jpeg|png);base64,/.test(v?.url || '')) bgs.set(k.slice(3), v);
  }
  const state = { failed: false };
  const waiting = new Map(); let timer = 0;
  async function flush() {
    clearTimeout(timer);
    const list = [...waiting]; waiting.clear();
    for (const [k, v] of list) try { v === null ? await db.del(k) : await db.set(k, v); state.failed = false; } catch { state.failed = true; }
    if (list.length) onChange();
  }
  const queue = (k, v) => { waiting.set(k, v); clearTimeout(timer); timer = setTimeout(flush, 350); };
  const stamp = old => Math.max(Date.now(), (old || 0) + 1);

  function legacy(d, bg) {
    // the earlier single-design version of the studio
    if (!d?.s) return;
    const id = newId().replace(/[^a-z0-9]/gi, '');
    const p = cleanProject({ id, createdAt: Date.now(), updatedAt: +d.updatedAt || Date.now(), s: d.s, saved: d.saved });
    projects.set(id, p); queue('p_' + id, p);
    settings = cleanSettings({ ...settings, brand: d.brand || settings.brand, contact: d.contact || settings.contact, logo: d.logo || settings.logo, unit: d.unit || settings.unit, R: Object.fromEntries(Object.entries(d.R || {}).filter(([k, v]) => RATES[k] !== v)), migrated: true, updatedAt: stamp(settings.updatedAt) });
    queue('settings', settings);
    if (bg) { bgs.set(id, bg); queue('bg_' + id, bg); }
  }
  if (!settings.migrated && !projects.size) {
    try { const t = localStorage.getItem('steelStudio.v1'); if (t) { let bg = null; try { bg = JSON.parse(localStorage.getItem('steelStudio.bg') || 'null'); } catch {} legacy(JSON.parse(t), bg); } } catch {}
  }

  const api = {
    get mode() { return state.failed ? 'memory' : db.mode; },
    get settings() { return settings; },
    saveSettings(patch) { settings = cleanSettings({ ...settings, ...patch, updatedAt: stamp(settings.updatedAt) }); queue('settings', settings); },
    rates: () => ({ ...RATES, ...settings.R }),
    list: () => [...projects.values()].filter(p => !p.deleted).sort((a, b) => b.updatedAt - a.updatedAt),
    get: id => { const p = projects.get(id); return p && !p.deleted ? p : null; },
    create(s, saved = []) { const id = newId().replace(/[^a-z0-9]/gi, ''); const p = cleanProject({ id, createdAt: Date.now(), updatedAt: Date.now(), s, saved }); projects.set(id, p); queue('p_' + id, p); return p; },
    put(p, touch = true) { if (touch) p.updatedAt = stamp(p.updatedAt); projects.set(p.id, p); queue('p_' + p.id, p); },
    remove(id) { const old = projects.get(id); if (!old) return; const t = { id, deleted: true, updatedAt: stamp(old.updatedAt) }; projects.set(id, t); queue('p_' + id, t); bgs.delete(id); queue('bg_' + id, null); return old; },
    revive(p) { p.updatedAt = stamp(projects.get(p.id)?.updatedAt); api.put(p, false); },
    bg: id => bgs.get(id) || null,
    setBg(id, bg) { if (bg) { bgs.set(id, bg); queue('bg_' + id, bg); } else { bgs.delete(id); queue('bg_' + id, null); } },
    flush,
    // used by sync when one project was changed on two devices
    keepCopy(p) { const s = sanitize(p.s); s.project = `${s.project} (copy from this device)`.slice(0, 120); const copy = api.create(s, p.saved); copy.thumb = p.thumb; api.put(copy); return copy; },
    // for the account copy
    documents: () => [{ key: 'settings', updatedAt: settings.updatedAt, value: settings }, ...[...projects.values()].map(p => ({ key: 'p_' + p.id, updatedAt: p.updatedAt, value: p }))],
    // force: sync has already decided that the incoming copy wins
    merge(incoming, force = false) {
      const changed = [];
      for (const { key, value } of incoming) {
        if (key === 'settings') { if ((force || (+value.updatedAt || 0) > settings.updatedAt)) { settings = cleanSettings(value); queue('settings', settings); changed.push('settings'); } }
        else if (key.startsWith('p_')) { const p = cleanProject(value), old = p && projects.get(p.id); if (p && (force || p.updatedAt > (old?.updatedAt || 0))) { projects.set(p.id, p); queue('p_' + p.id, p); changed.push(p.id); } }
        else if (key === 'studio' && !settings.migrated && !api.list().length) { legacy(value); changed.push('settings'); }
      }
      return changed;
    },
    backup: () => ({ app: 'Royo Steel Studio', version: 4, settings, projects: api.list() }),
    restore(data) {
      if (data?.s && data?.R) { legacy(data); return 1; } // a backup from the earlier version
      if (!Array.isArray(data?.projects)) throw new Error('That file is not a studio backup.');
      let n = 0;
      for (const raw of data.projects) { const p = cleanProject(raw); if (!p || p.deleted) continue; const old = projects.get(p.id); if (old && !old.deleted && old.updatedAt >= p.updatedAt) continue; if (old?.deleted) p.updatedAt = stamp(old.updatedAt); projects.set(p.id, p); queue('p_' + p.id, p); n++; }
      if (data.settings) api.saveSettings({ ...cleanSettings(data.settings), theme: settings.theme, migrated: true });
      return n;
    },
  };
  return api;
}
