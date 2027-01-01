// Cloudflare Pages Function: shared lists, like a Google Sheet with a view link and an edit link.
// Used by the Trackers page for things like the clan's Dojo decorations.
//   POST /api/lists                 { title }                 -> { id, key }   (a new list; the key is shown once)
//   GET  /api/lists/:id                                       -> the list, its rows and recent history
//   POST /api/lists/:id   x-edit-key: key   { op, ... }       -> the list after the change
// Anyone with the id can read; changes need the edit key. Only a hash of the key is stored.
// Storage is a D1 database bound as DB (see the README). Tables are created on first use.

const LIMITS = { title: 60, item: 80, by: 40, note: 200, rows: 2000, qty: 999 };
const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
const fail = (status, error) => json({ error }, status);

const ALPHA = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomId = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => ALPHA[b % ALPHA.length]).join('');
async function hashKey(key) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);

let ready = false;
async function setup(DB) {
  if (ready) return;
  await DB.batch([
    DB.prepare('CREATE TABLE IF NOT EXISTS lists (id TEXT PRIMARY KEY, key_hash TEXT NOT NULL, title TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL)'),
    DB.prepare('CREATE TABLE IF NOT EXISTS list_rows (id INTEGER PRIMARY KEY AUTOINCREMENT, list_id TEXT NOT NULL, item TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 1, by TEXT, note TEXT, added INTEGER NOT NULL, updated INTEGER NOT NULL, deleted INTEGER)'),
    DB.prepare('CREATE INDEX IF NOT EXISTS list_rows_list ON list_rows (list_id)'),
    DB.prepare('CREATE TABLE IF NOT EXISTS list_history (id INTEGER PRIMARY KEY AUTOINCREMENT, list_id TEXT NOT NULL, at INTEGER NOT NULL, who TEXT, action TEXT NOT NULL, row_id INTEGER, summary TEXT)'),
    DB.prepare('CREATE INDEX IF NOT EXISTS list_history_list ON list_history (list_id, at)'),
  ]);
  ready = true;
}

async function readList(DB, id) {
  const list = await DB.prepare('SELECT id, title, created, updated FROM lists WHERE id = ?').bind(id).first();
  if (!list) return null;
  const rows = (await DB.prepare('SELECT id, item, qty, by, note, added, updated FROM list_rows WHERE list_id = ? AND deleted IS NULL ORDER BY added DESC, id DESC').bind(id).all()).results;
  const history = (await DB.prepare('SELECT at, who, action, row_id, summary FROM list_history WHERE list_id = ? ORDER BY at DESC, id DESC LIMIT 30').bind(id).all()).results;
  return { ...list, rows, history };
}

export async function onRequest({ request, env, params }) {
  const DB = env?.DB;
  if (!DB) return fail(503, 'Shared lists aren’t switched on for this site yet.');
  await setup(DB);
  const path = [].concat(params?.path || []).filter(Boolean);
  const now = Date.now();

  // a new list
  if (!path.length) {
    if (request.method !== 'POST') return fail(405, 'Use POST to create a list.');
    const body = await request.json().catch(() => ({}));
    const title = text(body.title, LIMITS.title) || 'Untitled list';
    const id = randomId(10), key = randomId(24);
    await DB.prepare('INSERT INTO lists (id, key_hash, title, created, updated) VALUES (?, ?, ?, ?, ?)').bind(id, await hashKey(key), title, now, now).run();
    return json({ id, key, title });
  }

  const id = text(path[0], 20);
  if (request.method === 'GET') {
    const list = await readList(DB, id);
    return list ? json(list) : fail(404, 'No list with that link.');
  }
  if (request.method !== 'POST') return fail(405, 'Use GET to read or POST to change a list.');

  const owner = await DB.prepare('SELECT key_hash FROM lists WHERE id = ?').bind(id).first();
  if (!owner) return fail(404, 'No list with that link.');
  const key = request.headers.get('x-edit-key') || '';
  if (!key || await hashKey(key) !== owner.key_hash) return fail(403, 'This link can only view the list. Ask for the edit link.');

  const b = await request.json().catch(() => ({}));
  const who = text(b.who, LIMITS.by) || null;
  const log = (action, rowId, summary) => DB.prepare('INSERT INTO list_history (list_id, at, who, action, row_id, summary) VALUES (?, ?, ?, ?, ?, ?)').bind(id, now, who, action, rowId, text(summary, 160));
  const touch = DB.prepare('UPDATE lists SET updated = ? WHERE id = ?').bind(now, id);
  const qty = v => Math.min(LIMITS.qty, Math.max(1, parseInt(v, 10) || 1));

  // deleting the whole list: its rows, its history and the list itself, for good
  if (b.op === 'destroy') {
    await DB.batch([
      DB.prepare('DELETE FROM list_rows WHERE list_id = ?').bind(id),
      DB.prepare('DELETE FROM list_history WHERE list_id = ?').bind(id),
      DB.prepare('DELETE FROM lists WHERE id = ?').bind(id),
    ]);
    return json({ deleted: id });
  }

  if (b.op === 'add') {
    const item = text(b.item, LIMITS.item);
    if (!item) return fail(400, 'Name the item.');
    const count = await DB.prepare('SELECT COUNT(*) AS n FROM list_rows WHERE list_id = ? AND deleted IS NULL').bind(id).first();
    if ((count?.n || 0) >= LIMITS.rows) return fail(400, `A list holds up to ${LIMITS.rows} rows.`);
    const r = await DB.prepare('INSERT INTO list_rows (list_id, item, qty, by, note, added, updated) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(id, item, qty(b.qty), text(b.by, LIMITS.by) || null, text(b.note, LIMITS.note) || null, now, now).run();
    await DB.batch([log('add', r.meta?.last_row_id ?? null, `${qty(b.qty)}× ${item}`), touch]);
  } else if (b.op === 'set' || b.op === 'setmany') {
    // a checklist: one row per item holding how many you have; 0 takes the item off
    const sets = (b.op === 'set' ? [b] : Array.isArray(b.rows) ? b.rows : [])
      .map(r => ({ item: text(r?.item, LIMITS.item), qty: Math.min(LIMITS.qty, Math.max(0, parseInt(r?.qty, 10) || 0)) }))
      .filter(r => r.item).slice(0, 500);
    if (!sets.length) return fail(400, 'Name the item.');
    for (const r of sets) {
      const row = await DB.prepare('SELECT id, qty FROM list_rows WHERE list_id = ? AND deleted IS NULL AND lower(item) = lower(?)').bind(id, r.item).first();
      if (row && r.qty === 0) await DB.prepare('UPDATE list_rows SET deleted = ?, updated = ? WHERE id = ?').bind(now, now, row.id).run();
      else if (row) { if (row.qty !== r.qty) await DB.prepare('UPDATE list_rows SET qty = ?, updated = ? WHERE id = ?').bind(r.qty, now, row.id).run(); }
      else if (r.qty > 0) {
        const count = await DB.prepare('SELECT COUNT(*) AS n FROM list_rows WHERE list_id = ? AND deleted IS NULL').bind(id).first();
        if ((count?.n || 0) >= LIMITS.rows) return fail(400, `A list holds up to ${LIMITS.rows} items.`);
        await DB.prepare('INSERT INTO list_rows (list_id, item, qty, added, updated) VALUES (?, ?, ?, ?, ?)').bind(id, r.item, r.qty, now, now).run();
      }
    }
    await DB.batch([log(b.op === 'set' ? 'set' : 'import', null, b.op === 'set' ? `${sets[0].item}: ${sets[0].qty}` : `${sets.length} items from a spreadsheet`), touch]);
  } else if (b.op === 'bulk') {
    // a pasted spreadsheet: up to 500 rows at once, one history entry
    const rows = (Array.isArray(b.rows) ? b.rows : []).map(r => ({ item: text(r?.item, LIMITS.item), qty: qty(r?.qty), by: text(r?.by, LIMITS.by) || null, note: text(r?.note, LIMITS.note) || null })).filter(r => r.item).slice(0, 500);
    if (!rows.length) return fail(400, 'No rows with an item name.');
    const count = await DB.prepare('SELECT COUNT(*) AS n FROM list_rows WHERE list_id = ? AND deleted IS NULL').bind(id).first();
    if ((count?.n || 0) + rows.length > LIMITS.rows) return fail(400, `A list holds up to ${LIMITS.rows} rows.`);
    await DB.batch([
      ...rows.map((r, i) => DB.prepare('INSERT INTO list_rows (list_id, item, qty, by, note, added, updated) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, r.item, r.qty, r.by, r.note, now + i, now + i)),
      log('import', null, `${rows.length} ${rows.length === 1 ? 'row' : 'rows'} from a spreadsheet`), touch,
    ]);
  } else if (b.op === 'update') {
    const row = await DB.prepare('SELECT item FROM list_rows WHERE id = ? AND list_id = ? AND deleted IS NULL').bind(b.row, id).first();
    if (!row) return fail(404, 'That row is gone.');
    const item = text(b.item, LIMITS.item) || row.item;
    await DB.batch([
      DB.prepare('UPDATE list_rows SET item = ?, qty = ?, by = ?, note = ?, updated = ? WHERE id = ? AND list_id = ?')
        .bind(item, qty(b.qty), text(b.by, LIMITS.by) || null, text(b.note, LIMITS.note) || null, now, b.row, id),
      log('edit', b.row, item), touch,
    ]);
  } else if (b.op === 'delete' || b.op === 'restore') {
    const row = await DB.prepare('SELECT item, qty FROM list_rows WHERE id = ? AND list_id = ?').bind(b.row, id).first();
    if (!row) return fail(404, 'That row is gone.');
    await DB.batch([
      DB.prepare('UPDATE list_rows SET deleted = ?, updated = ? WHERE id = ? AND list_id = ?').bind(b.op === 'delete' ? now : null, now, b.row, id),
      log(b.op === 'delete' ? 'remove' : 'restore', b.row, `${row.qty}× ${row.item}`), touch,
    ]);
  } else if (b.op === 'rename') {
    const title = text(b.title, LIMITS.title);
    if (!title) return fail(400, 'Give the list a name.');
    await DB.batch([DB.prepare('UPDATE lists SET title = ?, updated = ? WHERE id = ?').bind(title, now, id), log('rename', null, title)]);
  } else {
    return fail(400, 'Unknown change.');
  }
  return json(await readList(DB, id));
}
