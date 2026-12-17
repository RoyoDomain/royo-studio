// Sync for the self-hosted web version. The device copy is the working copy; the server only passes changes on.
// Nothing is silently lost: if the same project changed on two devices, this device's copy is kept beside the other.
const BASE = 'royo.sync.base';

export function webSync({ store, apply, status, fetcher = (...a) => fetch(...a), memory = globalThis.localStorage }) {
  let base = {}, timer = 0, running = null, again = false;
  try { base = JSON.parse(memory.getItem(BASE)) || {}; } catch {}
  const remember = () => { try { memory.setItem(BASE, JSON.stringify(base)); } catch {} };
  const call = async (path, options) => {
    const r = await fetcher(path, { credentials: 'same-origin', redirect: 'manual', cache: 'no-store', ...options });
    if (r.status === 409) return { conflict: true };
    if (!r.ok) throw new Error('sync ' + r.status);
    return r.json();
  };

  async function pull() {
    const { docs } = await call('/api/docs');
    const mine = new Map(store.documents().map(d => [d.key, d]));
    const incoming = [];
    for (const d of docs) {
      const seen = base[d.key] || 0, local = mine.get(d.key);
      if (d.updatedAt === seen) continue;                 // the server has not changed since we last met
      const edited = local && local.updatedAt !== seen && local.updatedAt !== d.updatedAt && local.updatedAt > 0;
      if (edited && d.key.startsWith('p_')) {
        if (local.value.deleted) { if (d.value.deleted) base[d.key] = d.updatedAt; else incoming.push(d); continue; }
        store.keepCopy(local.value);                      // both sides changed: keep ours as a second project
      }
      if (edited && d.key === 'settings' && local.updatedAt > d.updatedAt) { base[d.key] = d.updatedAt; continue; }
      incoming.push(d);
    }
    if (incoming.length) { apply(incoming); for (const d of incoming) base[d.key] = d.updatedAt; }
    remember();
  }

  async function push() {
    let clash = false;
    for (const d of store.documents()) {
      if (!d.updatedAt || d.updatedAt === base[d.key]) continue;
      const r = await call('/api/docs/' + encodeURIComponent(d.key), { method: 'PUT', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ base: base[d.key] || 0, updatedAt: d.updatedAt, value: d.value }) });
      if (r.conflict) clash = true; else { base[d.key] = d.updatedAt; remember(); }
    }
    return clash;
  }

  function sync() {
    clearTimeout(timer);
    if (running) { again = true; return running; }
    running = (async () => {
      try {
        await pull(); status('saving');
        for (let i = 0; i < 3 && await push(); i++) await pull();
        status('cloud');
      } catch { status('local'); timer = setTimeout(sync, 60000); }
      running = null;
      if (again) { again = false; await sync(); }
    })();
    return running;
  }
  const changed = () => { clearTimeout(timer); timer = setTimeout(sync, 2000); };
  return { sync, changed };
}
