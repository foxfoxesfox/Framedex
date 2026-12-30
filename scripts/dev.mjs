// Tiny local server: serves public/ and runs the Pages Functions in functions/api.
// Usage: node scripts/dev.mjs  →  http://localhost:8787
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { onRequest as live } from '../functions/api/live.js';
import { onRequest as price } from '../functions/api/price/[slug].js';
import { onRequest as lists } from '../functions/api/lists/[[path]].js';
import { onRequest as profile } from '../functions/api/profile.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');

// a stand-in for Cloudflare D1 (the shared lists' database), kept in .wrangler/ which git ignores
const DEV_DB = join(ROOT, '..', '.wrangler', 'dev-lists.sqlite');
mkdirSync(dirname(DEV_DB), { recursive: true });
const sqlite = new DatabaseSync(DEV_DB);
class Stmt {
  constructor(sql, args = []) { this.sql = sql; this.args = args; }
  bind(...args) { return new Stmt(this.sql, args.map(a => (a === undefined ? null : a))); }
  async all() { return { results: sqlite.prepare(this.sql).all(...this.args) }; }
  async first() { return sqlite.prepare(this.sql).get(...this.args) ?? null; }
  async run() { const r = sqlite.prepare(this.sql).run(...this.args); return { meta: { last_row_id: Number(r.lastInsertRowid), changes: r.changes } }; }
}
const env = { DB: { prepare: sql => new Stmt(sql), batch: async stmts => { const out = []; for (const s of stmts) out.push(await s.run()); return out; } } };
const PORT = Number(process.env.PORT) || 8787;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

// mirrors Cloudflare Pages file-based routing for the functions
function apiRoute(path) {
  if (path === '/api/live') return [live, {}];
  if (path === '/api/profile') return [profile, {}];
  const m = path.match(/^\/api\/price\/([^/]+)$/);
  if (m) return [price, { slug: decodeURIComponent(m[1]) }];
  const l = path.match(/^\/api\/lists(?:\/(.*))?$/);
  if (l) return [lists, { path: (l[1] || '').split('/').filter(Boolean).map(decodeURIComponent) }];
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const api = apiRoute(url.pathname);
  if (api) {
    // the method, headers and body go through, so POSTs work as they do on Cloudflare
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length && !/^(GET|HEAD)$/.test(req.method) ? Buffer.concat(chunks) : undefined;
    const request = new Request(url, { method: req.method, headers: req.headers, body });
    const r = await api[0]({ request, params: api[1], env, waitUntil: () => {} });
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(Buffer.from(await r.arrayBuffer()));
  }
  const rel = normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '') || 'index.html';
  const file = join(ROOT, rel.endsWith('/') || rel.endsWith('\\') ? rel + 'index.html' : rel);
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  try {
    const data = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  } catch {
    res.writeHead(404); res.end('Not found');
  }
}).listen(PORT, () => console.log(`Framedex running at http://localhost:${PORT}`));
