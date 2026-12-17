// A stand-in for Cloudflare on this machine: the real api() over an in-memory SQLite database. No sign-in, test use only.
import http from 'http'; import fs from 'fs'; import { DatabaseSync } from 'node:sqlite';
import { api } from '../server/worker.js';
export function start(port = 0) {
  const sql = new DatabaseSync(':memory:'); sql.exec(fs.readFileSync(new URL('../server/schema.sql', import.meta.url), 'utf8'));
  const db = { prepare(q) { let args = []; const st = { bind(...a) { args = a; return st; }, async all() { return { results: sql.prepare(q).all(...args) }; }, async run() { return { meta: { changes: Number(sql.prepare(q).run(...args).changes) } }; } }; return st; } };
  const type = { html: 'text/html', js: 'text/javascript', png: 'image/png', webmanifest: 'application/manifest+json' };
  const server = http.createServer(async (req, res) => {
    const url = `http://${req.headers.host}${req.url}`;
    if (req.url.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const r = await api(new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }), db);
      res.writeHead(r.status, Object.fromEntries(r.headers)); return res.end(await r.text());
    }
    const f = new URL('../dist' + (req.url === '/' ? '/index.html' : req.url.split('?')[0]), import.meta.url);
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': type[f.pathname.split('.').pop()] || 'text/plain' }); res.end(fs.readFileSync(f));
  });
  return new Promise(ok => server.listen(port, '127.0.0.1', () => ok(server)));
}
