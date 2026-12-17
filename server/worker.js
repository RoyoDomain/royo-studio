// Royo Studio server: serves the page and keeps one copy of each project in D1.
// Only a sign-in verified by Cloudflare Access may use it. With no Access settings it refuses everything.
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const part = s => JSON.parse(new TextDecoder().decode(bytes(s)));
let keys = { at: 0, list: [] };

export async function signedIn(request, env, fetcher = fetch) {
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token || !env.TEAM_DOMAIN || !env.ACCESS_AUD || !env.OWNER_EMAIL) return false;
  try {
    const [h, p, sig] = token.split('.'), head = part(h), claim = part(p), issuer = `https://${env.TEAM_DOMAIN}`;
    if (head.alg !== 'RS256' || claim.iss !== issuer || ![].concat(claim.aud).includes(env.ACCESS_AUD)) return false;
    if (!(claim.exp * 1000 > Date.now()) || String(claim.email).toLowerCase() !== env.OWNER_EMAIL.toLowerCase()) return false;
    if (Date.now() - keys.at > 3600e3 || !keys.list.some(k => k.kid === head.kid)) keys = { at: Date.now(), list: (await (await fetcher(`${issuer}/cdn-cgi/access/certs`)).json()).keys };
    const jwk = keys.list.find(k => k.kid === head.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, bytes(sig), new TextEncoder().encode(`${h}.${p}`));
  } catch { return false; }
}

export async function api(request, db) {
  const url = new URL(request.url);
  if (url.pathname === '/api/docs' && request.method === 'GET') {
    const { results } = await db.prepare('SELECT key, updated_at, value FROM docs').all();
    return json({ docs: results.map(r => ({ key: r.key, updatedAt: r.updated_at, value: JSON.parse(r.value) })) });
  }
  const m = url.pathname.match(/^\/api\/docs\/(settings|p_[a-z0-9]{4,40})$/i);
  if (!m || request.method !== 'PUT') return json({ error: 'not found' }, 404);
  if (request.headers.get('origin') && request.headers.get('origin') !== url.origin) return json({ error: 'wrong origin' }, 403);
  const text = await request.text();
  if (text.length > 1_900_000) return json({ error: 'project too large to sync' }, 413);
  let d; try { d = JSON.parse(text); } catch { return json({ error: 'bad request' }, 400); }
  if (!Number.isFinite(d.updatedAt) || !Number.isFinite(d.base) || !d.value || typeof d.value !== 'object') return json({ error: 'bad request' }, 400);
  // written only if the server still holds the version this device started from
  const r = d.base === 0
    ? await db.prepare('INSERT OR IGNORE INTO docs (key, updated_at, value) VALUES (?, ?, ?)').bind(m[1], d.updatedAt, JSON.stringify(d.value)).run()
    : await db.prepare('UPDATE docs SET updated_at = ?, value = ? WHERE key = ? AND updated_at = ?').bind(d.updatedAt, JSON.stringify(d.value), m[1], d.base).run();
  return r.meta.changes ? json({ ok: true }) : json({ error: 'changed elsewhere' }, 409);
}

export default {
  async fetch(request, env) {
    if (!await signedIn(request, env)) return new Response('Sign-in required.', { status: 403 });
    return new URL(request.url).pathname.startsWith('/api/') ? api(request, env.DB) : env.ASSETS.fetch(request);
  },
};
