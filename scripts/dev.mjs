// Tiny local server: serves public/ and runs the Pages Functions in functions/api.
// Usage: node scripts/dev.mjs  →  http://localhost:8787
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequest as live } from '../functions/api/live.js';
import { onRequest as ducats } from '../functions/api/ducats.js';
import { onRequest as price } from '../functions/api/price/[slug].js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public');
const PORT = Number(process.env.PORT) || 8787;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

// mirrors Cloudflare Pages file-based routing for the three functions
function apiRoute(path) {
  if (path === '/api/live') return [live, {}];
  if (path === '/api/ducats') return [ducats, {}];
  const m = path.match(/^\/api\/price\/([^/]+)$/);
  if (m) return [price, { slug: decodeURIComponent(m[1]) }];
}

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const api = apiRoute(url.pathname);
  if (api) {
    const r = await api[0]({ request: new Request(url), params: api[1] });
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
