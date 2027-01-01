// Trackers: your mastery progress (saved on this device) and decoration checklists (saved online, shared by link
// like a Google Sheet: a view link for everyone, an edit link for whoever keeps it up to date).
// Loaded only when the Trackers page opens. app.js passes in its helpers as `h`.

const MASTERY_KEY = 'framedex.mastery';
const LISTS_KEY = 'framedex.lists';
const WIKI_IMG = 'https://wiki.warframe.com/w/Special:FilePath/';

// ---------- reading a pasted or opened spreadsheet (Google Sheets and Excel copy as tab-separated; files as CSV) ----------
function splitRow(line, delim) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"' && !cur) q = true;
    else if (c === delim) { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}
export function parseSheet(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n').filter(l => l.trim());
  if (!lines.length) return [];
  const first = lines[0];
  const delim = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  return lines.map(l => splitRow(l, delim));
}
// which column holds what, from the header row when there is one
function sheetColumns(rows, norm) {
  const head = rows[0].map(c => norm(c));
  const find = re => head.findIndex(c => re.test(c));
  let cols = { name: find(/\b(item|name|weapon|warframe|frame|decoration)\b/), mastered: find(/master|done|complete|finished/), owned: find(/\b(own|owned|have|got|built)\b/), rank: find(/\brank\b|\blevel\b/), note: find(/note|comment/), qty: find(/\b(qty|quantity|amount|count)\b/), by: find(/donat|\bby\b|\bwho\b|player|member/) };
  const hasHeader = Object.values(cols).some(i => i >= 0);
  if (!hasHeader) {
    // no header: names in the first column that's mostly text, a tick or rank in the next one
    const textCol = rows[0].findIndex((_, i) => rows.filter(r => r[i] && !/^[\d.,\s]+$/.test(r[i])).length > rows.length / 2);
    cols = { name: Math.max(0, textCol), mastered: textCol + 1 < rows[0].length ? textCol + 1 : -1, owned: -1, rank: -1, note: -1, qty: -1, by: -1 };
  } else if (cols.name < 0) cols.name = 0;
  return { cols, body: hasHeader ? rows.slice(1) : rows };
}
const truthy = v => /^(true|yes|y|x|✓|✔|☑|1|done|mastered|owned|have)$/i.test(String(v || '').trim());

// ---------- writing a spreadsheet: a .csv download, or tab-separated text that pastes into Google Sheets as columns ----------
const csvCell = v => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const toCSV = rows => rows.map(r => r.map(csvCell).join(',')).join('\r\n');
const toTSV = rows => rows.map(r => r.map(v => String(v ?? '').replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
const fileName = title => `${String(title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'framedex'}-${new Date().toISOString().slice(0, 10)}.csv`;
function downloadCSV(name, rows) {
  // the byte-order mark makes Excel read accents and symbols correctly
  const url = URL.createObjectURL(new Blob(['\ufeff' + toCSV(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const SHEETS_HOW = 'In Google Sheets, click cell A1 and paste, or open the .csv with File → Import. For tick boxes, select the TRUE/FALSE columns and choose Insert → Checkbox. For search and filters, choose Data → Create a filter.';
// the export controls for both trackers; `rows(onlyShown)` returns the header row and then one row per item
function exportBox(id, what) {
  return `<div class="export-box" id="${id}">
    <label class="toggle"><input type="checkbox" data-x="shown"> Only the ${what} shown below</label>
    <div class="actions"><button class="btn" type="button" data-x="copy">Copy for Google Sheets</button><button class="btn" type="button" data-x="csv">Download .csv</button></div>
    <p class="note">${SHEETS_HOW}</p></div>`;
}
function wireExport(box, h, name, rows) {
  const only = () => box.querySelector('[data-x="shown"]').checked;
  box.querySelector('[data-x="csv"]').addEventListener('click', () => { const r = rows(only()); downloadCSV(name(), r); h.announce(`Downloaded ${r.length - 1} rows`); });
  box.querySelector('[data-x="copy"]').addEventListener('click', () => {
    const r = rows(only());
    navigator.clipboard?.writeText(toTSV(r)).then(() => h.toast(`Copied ${h.fmt(r.length - 1)} rows. Paste them into cell A1 of a Google Sheet.`), () => h.toast('Couldn’t copy. Your browser blocked the clipboard; use Download .csv instead.'));
  });
}

const load = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

// what each group's note says about which part gives mastery
const GROUP_NOTES = {
  kitgun: 'Only the chamber gives mastery, and each chamber counts once, whether you build it as a primary or a secondary. The grip and loader don’t count.',
  railjack: 'The Plexus, your Railjack’s mod and loadout frame.',
  intrinsic: 'Tick Mastered once every rank is maxed: 50 Railjack ranks and 40 Drifter ranks, 1,500 points each.',
  zaw: 'Only the strike gives mastery. The grip and link don’t count.',
  amp: 'Only the prism gives mastery (and the Mote Amp and Sirocco). Scaffolds and braces don’t count.',
  kdrive: 'Only the board gives mastery.',
  companion: 'Sentinels, Kubrows, Kavats, MOAs, Hounds, Vulpaphylas, Predasites and Venari.',
};

export function render(tab, h) {
  const tabs = [['mastery', 'Mastery'], ['dojo', 'Decorations']];
  const head = `<h2 class="page-title">Trackers</h2>
    <nav class="seg track-tabs" aria-label="Trackers">${tabs.map(([k, t]) => `<a href="#/track/${k}" aria-current="${k === tab ? 'page' : 'false'}">${t}</a>`).join('')}</nav>`;
  if (tab === 'dojo') return renderDojo(h, head);
  return renderMastery(h, head);
}

// ---------- mastery: on this device ----------
function renderMastery(h, head) {
  const { esc, fmt, norm, icon } = h;
  const { groups, items } = h.data.mastery;
  const gLabel = Object.fromEntries(groups);
  // store: { v: 1, s: { key: [owned 0/1, mastered 0/1, note] } }
  const store = load(MASTERY_KEY, { v: 1, s: {} });
  const get = k => store.s[k] || [0, 0, ''];
  const put = (k, v) => { if (!v[0] && !v[1] && !v[2]) delete store.s[k]; else store.s[k] = v; save(MASTERY_KEY, store); };
  const ui = load('framedex.mastery-view', { g: 'all', f: 'all', q: '' });

  const totals = () => {
    let owned = 0, mastered = 0, pts = 0, all = 0;
    for (const it of items) { const s = get(it[0]); all += it[3]; if (s[0]) owned++; if (s[1]) { mastered++; pts += it[3]; } }
    return { owned, mastered, pts, all };
  };
  // Mastery Rank from points: rank n needs 2,500 × n² in total (MR 30 is 2,250,000), and each Legendary rank after
  // that needs 147,500 more
  const rankOf = pts => {
    if (pts < 2250000) { const n = Math.floor(Math.sqrt(pts / 2500)); return { now: `MR ${n}`, next: `MR ${n + 1}`, need: 2500 * (n + 1) ** 2 - pts }; }
    const l = Math.floor((pts - 2250000) / 147500);
    return { now: l ? `Legendary ${l}` : 'MR 30', next: `Legendary ${l + 1}`, need: 2250000 + (l + 1) * 147500 - pts };
  };
  const summary = () => {
    const t = totals(), pct = t.all ? (t.pts / t.all) * 100 : 0, r = rankOf(t.pts);
    return `<div class="track-sum">
      <div><b>${fmt(t.mastered)}</b> of ${fmt(items.length)} mastered <span class="muted">· ${fmt(t.owned)} owned</span></div>
      <div class="bar" role="img" aria-label="${Math.round(pct)}% of mastery points"><i style="width:${pct.toFixed(2)}%"></i></div>
      <div class="muted">${fmt(t.pts)} of ${fmt(t.all)} mastery points</div>
      <div class="mr-line"><b>${r.now}</b> <span class="muted">from what’s ticked here · ${fmt(r.need)} points to ${r.next}</span></div></div>`;
  };
  const matches = it => {
    const s = get(it[0]);
    if (ui.g !== 'all' && it[2] !== ui.g) return false;
    if (ui.f === 'craft' && (s[0] || s[1])) return false;
    if (ui.f === 'level' && (!s[0] || s[1])) return false;
    if (ui.f === 'done' && !s[1]) return false;
    if (ui.q && !norm(it[1]).includes(norm(ui.q)) && !norm(s[2] || '').includes(norm(ui.q))) return false;
    return true;
  };
  const row = it => {
    const [key, name, , pts, img, id] = it, s = get(key);
    return `<div class="trow${s[1] ? ' done' : ''}" data-k="${esc(key)}">
      <span class="tname">${h.img(img, 'thumb sm')}${id ? `<a href="#/i/${esc(id)}">${esc(name)}</a>` : `<span>${esc(name)}</span>`}</span>
      <label class="tick-box"><input type="checkbox" data-f="0" ${s[0] ? 'checked' : ''} aria-label="${esc(name)} owned"><span>Owned</span></label>
      <label class="tick-box"><input type="checkbox" data-f="1" ${s[1] ? 'checked' : ''} aria-label="${esc(name)} mastered"><span>Mastered</span></label>
      <input class="tnote" type="text" maxlength="80" value="${esc(s[2] || '')}" placeholder="Note" aria-label="Note for ${esc(name)}">
      <span class="tpts">${fmt(pts)}</span></div>`;
  };
  const table = () => {
    const shown = items.filter(matches);
    if (!shown.length) return `<p class="muted" style="margin:16px 0 0">${ui.q ? `Nothing matches “${esc(ui.q)}”.` : 'Nothing in this view.'}</p>`;
    const out = [];
    for (const [g, label] of groups) {
      const rows = shown.filter(it => it[2] === g);
      if (!rows.length) continue;
      const inGroup = items.filter(it => it[2] === g), done = inGroup.filter(it => get(it[0])[1]).length;
      out.push(`<div class="tgroup"><h3>${esc(label)} <small>${done} of ${inGroup.length} mastered</small></h3>
        ${GROUP_NOTES[g] ? `<p class="note">${GROUP_NOTES[g]}</p>` : ''}
        <div class="thead" aria-hidden="true"><span>Item</span><span>Owned</span><span>Mastered</span><span>Note</span><span>Points</span></div>
        ${rows.map(row).join('')}</div>`);
    }
    return out.join('');
  };
  const counts = Object.fromEntries(groups.map(([g]) => [g, items.filter(it => it[2] === g).length]));
  const filt = [['all', 'All'], ['craft', 'To build'], ['level', 'To level'], ['done', 'Mastered']];

  h.showDetail(`${head}
    <div class="card">${summary()}
      <p class="note">Tick <b>Owned</b> when you have it built, and <b>Mastered</b> once it’s rank 30 (40 for Kuva, Tenet, Coda and Necramechs). Points are 100 per rank for weapons and Amps, 200 for Warframes, companions, Archwings, Necramechs and K-Drives. Star Chart nodes, junctions and the Steel Path also give mastery but aren’t listed here. Checked against the <a href="https://wiki.warframe.com/w/Mastery_Rank_Checklist" target="_blank" rel="noopener">wiki’s checklist</a>. Saved on this device only.</p>
      <div class="actions">
        <button class="btn" type="button" id="m-export">${icon('share')} Copy backup code</button>
        <button class="btn" type="button" id="m-import-open">Restore from a code</button>
      </div>
      <div class="m-import" id="m-import" hidden>
        <label for="m-code">Paste a backup code from your other device</label>
        <textarea id="m-code" rows="3" spellcheck="false"></textarea>
        <div class="actions"><button class="btn primary" type="button" id="m-import-go">Replace my progress with it</button></div>
      </div>
    </div>
    <div class="card"><h2>Spreadsheets</h2>
      <div class="label" style="margin-top:0">Export</div>
      <p style="margin-top:0">Every item with its Owned and Mastered ticks, points and note, for Google Sheets or Excel.</p>
      ${exportBox('m-exp', 'items')}
      <div class="label">Import</div>
      <p style="margin-top:0">Already keep track in a spreadsheet? Tick everything in one go. It only adds ticks, never removes them, and you can undo.</p>
      <p class="note" style="margin-top:0">Copy the cells from Google Sheets or Excel and paste them here, or open a .csv file. A column of item names is enough; columns called Mastered, Owned, Rank or Notes are picked up too.</p>
      <textarea id="m-sheet" class="sheet-in" rows="4" spellcheck="false" placeholder="Item	Mastered&#10;Rhino	TRUE&#10;Braton Prime	TRUE" aria-label="Pasted spreadsheet"></textarea>
      <div class="actions"><button class="btn" type="button" id="m-sheet-go">Read it</button><label class="btn file-btn">Open a .csv file<input type="file" id="m-file" accept=".csv,.tsv,.txt,text/csv" hidden></label></div>
      <div id="m-sheet-out" role="status"></div>
    </div>
    <div class="card">
      <div class="track-tools">
        <input type="search" id="m-q" placeholder="Find an item or note" value="${esc(ui.q)}" aria-label="Find an item or note">
        <select id="m-g" aria-label="Group"><option value="all">All groups</option>${groups.map(([g, l]) => `<option value="${g}" ${ui.g === g ? 'selected' : ''}>${esc(l)} (${counts[g]})</option>`).join('')}</select>
        <span class="seg" role="group" aria-label="Show">${filt.map(([k, t]) => `<button type="button" data-mf="${k}" aria-pressed="${ui.f === k}">${t}</button>`).join('')}</span>
      </div>
      <div id="m-table">${table()}</div>
    </div>`, 'Mastery tracker · Framedex');

  const root = document.getElementById('detail');
  const refresh = () => { root.querySelector('#m-table').innerHTML = table(); save('framedex.mastery-view', ui); };
  const refreshSum = () => { root.querySelector('.track-sum').outerHTML = summary(); };
  root.querySelector('#m-q').addEventListener('input', e => { ui.q = e.target.value; refresh(); });
  root.querySelector('#m-g').addEventListener('change', e => { ui.g = e.target.value; refresh(); });
  root.querySelectorAll('[data-mf]').forEach(b => b.addEventListener('click', () => {
    ui.f = b.dataset.mf;
    root.querySelectorAll('[data-mf]').forEach(x => x.setAttribute('aria-pressed', x === b));
    refresh();
  }));
  // ticks and notes save as you go; the row and the counts update in place
  root.querySelector('#m-table').addEventListener('change', e => {
    const r = e.target.closest('.trow'); if (!r) return;
    const k = r.dataset.k, s = [...get(k)];
    if (e.target.matches('input[type=checkbox]')) s[+e.target.dataset.f] = e.target.checked ? 1 : 0;
    else if (e.target.matches('.tnote')) s[2] = e.target.value.trim().slice(0, 80);
    put(k, s);
    r.classList.toggle('done', !!s[1]);
    const g = r.closest('.tgroup');
    if (g) { const grp = items.find(it => it[0] === k)?.[2]; const inGroup = items.filter(it => it[2] === grp); g.querySelector('h3 small').textContent = `${inGroup.filter(it => get(it[0])[1]).length} of ${inGroup.length} mastered`; }
    refreshSum();
  });
  // export: the same columns the import reads back (Item, Owned, Mastered, Notes)
  wireExport(root.querySelector('#m-exp'), h, () => fileName('framedex mastery'), onlyShown => [
    ['Item', 'Group', 'Owned', 'Mastered', 'Mastery points', 'Notes'],
    ...(onlyShown ? items.filter(matches) : items).map(it => { const s = get(it[0]); return [it[1], gLabel[it[2]] || it[2], s[0] ? 'TRUE' : 'FALSE', s[1] ? 'TRUE' : 'FALSE', it[3], s[2] || '']; }),
  ]);
  // a backup code: the saved progress, base64 so it pastes cleanly into chat or a note
  root.querySelector('#m-export').addEventListener('click', e => {
    const code = 'FDX1:' + btoa(unescape(encodeURIComponent(JSON.stringify(store))));
    navigator.clipboard?.writeText(code).then(() => { e.currentTarget.innerHTML = `${icon('check')} Copied`; h.announce('Backup code copied'); }, () => h.toast('Couldn’t copy. Your browser blocked the clipboard.'));
  });
  // ----- filling it in: a preview of what would be ticked, then Apply (with Undo) -----
  const BIG = new Set(['warframe', 'companion', 'archwing', 'necramech', 'kdrive', 'railjack']);
  const byNorm = new Map(items.map(it => [norm(it[1]), it]));
  const apply = (changes, label) => {
    const before = JSON.stringify(store);
    let n = 0;
    for (const [k, own, mas, note] of changes) {
      const s = [...get(k)];
      const next = [s[0] || (own ? 1 : 0), s[1] || (mas ? 1 : 0), s[2] || note || ''];
      if (next.join('|') !== s.join('|')) { put(k, next); n++; }
    }
    h.toast(n ? `${label}: ${fmt(n)} ${n === 1 ? 'item' : 'items'} updated.` : 'Nothing new to tick.', n ? 'Undo' : undefined, n ? () => { Object.assign(store, JSON.parse(before)); save(MASTERY_KEY, store); h.rerender(); } : undefined);
    if (n) h.rerender();
  };
  const preview = (out, changes, lines, label) => {
    // count only what isn't ticked yet, so re-importing an export shows just the new ticks
    const mas = changes.filter(c => c[2] && !get(c[0])[1]).length, own = changes.filter(c => c[1] && !c[2] && !get(c[0])[0]).length;
    const notes = changes.filter(c => c[3] && !get(c[0])[2]).length;
    const any = mas || own || notes;
    out.innerHTML = `<div class="import-preview"><p style="margin:0">${lines.map(esc).join(' ')}</p>
      <p style="margin:8px 0 0">${any ? `<b>${fmt(mas)}</b> mastered and <b>${fmt(own)}</b> owned to tick${notes ? `, and <b>${fmt(notes)}</b> ${notes === 1 ? 'note' : 'notes'} to add` : ''}.` : 'Everything in it is already ticked here.'}</p>
      ${any ? `<div class="actions"><button class="btn primary" type="button" data-apply>Tick these</button></div>` : ''}</div>`;
    out.querySelector('[data-apply]')?.addEventListener('click', () => apply(changes, label));
  };

  const readSheet = text => {
    const out = root.querySelector('#m-sheet-out');
    const rows = parseSheet(text);
    if (!rows.length) { out.innerHTML = '<p class="note">Paste some cells first.</p>'; return; }
    const { cols, body } = sheetColumns(rows, norm);
    const changes = [], unmatched = [];
    for (const r of body) {
      const raw = r[cols.name]; if (!raw) continue;
      const it = byNorm.get(norm(raw)) || byNorm.get(norm(raw.replace(/\s*\((primary|secondary)\)$/i, '').replace(/\s+blueprint$/i, '')));
      if (!it) { unmatched.push(raw); continue; }
      const rank = cols.rank >= 0 ? parseInt(r[cols.rank], 10) : NaN;
      const cap = it[3] / (BIG.has(it[2]) ? 200 : 100);
      const mastered = (cols.mastered >= 0 && truthy(r[cols.mastered])) || (!isNaN(rank) && rank >= cap);
      const owned = mastered || (cols.owned >= 0 && truthy(r[cols.owned])) || (!isNaN(rank) && rank > 0) || (cols.mastered < 0 && cols.owned < 0 && isNaN(rank));
      changes.push([it[0], owned ? 1 : 0, mastered ? 1 : 0, cols.note >= 0 ? (r[cols.note] || '').slice(0, 80) : '']);
    }
    preview(out, changes, [`Matched ${fmt(changes.length)} of ${fmt(changes.length + unmatched.length)} rows.`, unmatched.length ? `Not recognised: ${unmatched.slice(0, 8).join(', ')}${unmatched.length > 8 ? ` and ${unmatched.length - 8} more` : ''}.` : ''], 'From your spreadsheet');
  };
  root.querySelector('#m-sheet-go').addEventListener('click', () => readSheet(root.querySelector('#m-sheet').value));
  root.querySelector('#m-file').addEventListener('change', async e => { const f = e.target.files?.[0]; if (f) { const t = await f.text(); root.querySelector('#m-sheet').value = t.slice(0, 20000); readSheet(t); } });

  root.querySelector('#m-import-open').addEventListener('click', () => { const box = root.querySelector('#m-import'); box.hidden = !box.hidden; if (!box.hidden) root.querySelector('#m-code').focus(); });
  root.querySelector('#m-import-go').addEventListener('click', () => {
    const raw = root.querySelector('#m-code').value.trim();
    let next;
    try { next = JSON.parse(decodeURIComponent(escape(atob(raw.replace(/^FDX1:/, ''))))); } catch { next = null; }
    if (!next?.s || typeof next.s !== 'object') { h.toast('That isn’t a Framedex backup code.'); return; }
    const before = JSON.stringify(store);
    store.s = next.s; save(MASTERY_KEY, store);
    h.toast(`Restored ${Object.keys(next.s).length} items.`, 'Undo', () => { Object.assign(store, JSON.parse(before)); save(MASTERY_KEY, store); h.rerender(); });
    h.rerender();
  });
}

// ---------- Decorations: a shareable collection checklist ----------
// Every decoration in the item data (Orbiter ones from WFCD, Dojo ones from the wiki), with how many you have.
// A list is shared like a Google Sheet: a view link for everyone, an edit link for whoever keeps it up to date.
const PAGE = 150;
async function renderDojo(h, head) {
  const { esc, fmt, icon } = h;
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const id = params.get('l'), key = params.get('k');
  const mine = load(LISTS_KEY, []);
  const decos = h.data.decos; // [name, category, image, "o" Orbiter or "d" Dojo]
  const catalog = new Map(decos.map(d => [d[0].toLowerCase(), d]));
  const cats = [...new Set(decos.map(d => d[1]))].sort((a, b) => (a.startsWith('Dojo') - b.startsWith('Dojo')) || (a === 'Other') - (b === 'Other') || a.localeCompare(b));
  const decoImg = name => {
    const d = catalog.get(String(name).toLowerCase());
    if (!d?.[2]) return '<span class="thumb sm"></span>';
    return d[3] === 'd'
      ? `<img class="thumb sm" src="${WIKI_IMG}${encodeURIComponent(d[2])}" alt="" loading="lazy" decoding="async" onerror="this.removeAttribute('src');this.classList.add('noimg')">`
      : h.img(d[2], 'thumb sm');
  };
  const api = async (path, opts) => {
    const r = await fetch(`/api/lists${path}`, opts);
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(body.error || `HTTP ${r.status}`), { status: r.status });
    return body;
  };
  const linkFor = (lid, k) => `${location.origin}${location.pathname}#/track/dojo?l=${encodeURIComponent(lid)}${k ? `&k=${encodeURIComponent(k)}` : ''}`;
  const notOn = 'Shared lists aren’t switched on for the site yet. The site owner needs to finish one setup step.';

  // no list open: make one, or reopen one of yours
  if (!id) {
    h.showDetail(`${head}
      <div class="card"><h2>Decoration checklists</h2>
        <p style="margin-top:0">Every decoration in the game, from Noggles and plushies to Dojo pieces, with how many you have. Keep one for yourself, or one for the clan’s Dojo: share its <b>view link</b> with everyone and its <b>edit link</b> with whoever keeps it up to date.</p>
        <form class="track-new" id="d-new"><input id="d-title" maxlength="60" placeholder="List name, e.g. Planarcadia Dojo" aria-label="List name" required>
          <button class="btn primary" type="submit">Make a checklist</button></form>
        <p class="note" id="d-msg" role="status"></p></div>
      ${mine.length ? `<div class="card"><h2>Your checklists <small>on this device</small></h2><ul class="list">${mine.map(l => `<li><a href="#/track/dojo?l=${encodeURIComponent(l.id)}${l.key ? `&k=${encodeURIComponent(l.key)}` : ''}">${esc(l.title)}</a> <span class="node">${l.key ? 'can edit' : 'view only'}</span></li>`).join('')}</ul></div>` : ''}`, 'Decorations · Framedex');
    document.getElementById('d-new').addEventListener('submit', async e => {
      e.preventDefault();
      const msg = document.getElementById('d-msg');
      msg.textContent = 'Making the checklist…';
      try {
        const made = await api('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: document.getElementById('d-title').value.trim() }) });
        save(LISTS_KEY, [{ id: made.id, title: made.title, key: made.key }, ...mine.filter(l => l.id !== made.id)]);
        location.hash = `#/track/dojo?l=${encodeURIComponent(made.id)}&k=${encodeURIComponent(made.key)}&new=1`;
      } catch (err) { msg.textContent = err.status === 503 ? notOn : `Couldn’t make the checklist: ${err.message}`; }
    });
    return;
  }

  h.showDetail(`${head}<div class="card"><p class="muted" style="margin:0">Loading the checklist…</p></div>`, 'Decorations · Framedex');
  let list;
  try { list = await api(`/${encodeURIComponent(id)}`); }
  catch (err) {
    if (!h.isCurrent()) return;
    if (err.status === 404) save(LISTS_KEY, mine.filter(l => l.id !== id)); // deleted, or never existed
    h.showDetail(`${head}<div class="card"><p style="margin:0">${esc(err.status === 404 ? 'No checklist with that link. It may have been deleted, or the link is incomplete.' : err.status === 503 ? notOn : `Couldn’t load the checklist: ${err.message}`)}</p></div>`, 'Decorations · Framedex');
    return;
  }
  if (!h.isCurrent()) return;
  const canEdit = !!key;
  save(LISTS_KEY, [{ id, title: list.title, key: key || mine.find(l => l.id === id)?.key || null }, ...mine.filter(l => l.id !== id)]);

  // how many of each item, by lower-case name
  let have = new Map(list.rows.map(r => [r.item.toLowerCase(), r.qty]));
  const qtyOf = name => have.get(name.toLowerCase()) || 0;
  const ui = { ...load('framedex.deco-view', { cat: 'all', f: 'all' }), q: '', shown: PAGE };
  const when = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const words = () => h.norm(ui.q).split(' ').filter(Boolean);
  const matches = d => {
    const q = qtyOf(d[0]);
    if (ui.cat !== 'all' && d[1] !== ui.cat) return false;
    if (ui.f === 'have' && !q) return false;
    if (ui.f === 'missing' && q) return false;
    const w = words();
    if (w.length) { const n = h.norm(d[0]); if (!w.every(x => n.includes(x))) return false; }
    return true;
  };
  // items on the list that aren't in the item data (older rows, or names typed by hand)
  const extras = () => list.rows.filter(r => !catalog.has(r.item.toLowerCase()));

  const sumHTML = () => {
    const pool = ui.cat === 'all' ? decos : decos.filter(d => d[1] === ui.cat);
    const got = pool.filter(d => qtyOf(d[0])).length, pct = pool.length ? (got / pool.length) * 100 : 0;
    const pieces = list.rows.reduce((t, r) => t + r.qty, 0);
    return `<div class="track-sum"><div><b>${fmt(got)}</b> of ${fmt(pool.length)} ${ui.cat === 'all' ? 'decorations' : esc(ui.cat)} <span class="muted">· ${fmt(pieces)} pieces in total</span></div>
      <div class="bar" role="img" aria-label="${Math.round(pct)}% collected"><i style="width:${pct.toFixed(2)}%"></i></div>
      <div class="muted">Updated ${when(list.updated)}</div></div>`;
  };
  const rowHTML = d => {
    const q = qtyOf(d[0]);
    return `<div class="crow${q ? ' have' : ''}" data-item="${esc(d[0])}">
      <span class="tname">${decoImg(d[0])}<span>${esc(d[0])}<small>${esc(d[1])}</small></span></span>
      ${canEdit
        ? `<span class="qty"><button type="button" class="icon-btn" data-d="-1" aria-label="One fewer ${esc(d[0])}"${q ? '' : ' disabled'}>−</button><input type="number" min="0" max="999" value="${q}" aria-label="How many ${esc(d[0])}"><button type="button" class="icon-btn" data-d="1" aria-label="One more ${esc(d[0])}">+</button></span>`
        : `<span class="qty-view">${q ? `×${fmt(q)}` : '<span class="muted">–</span>'}</span>`}</div>`;
  };
  const tableHTML = () => {
    const shown = decos.filter(matches);
    const rest = shown.length - ui.shown;
    const ex = ui.f !== 'missing' && ui.cat === 'all' && !words().length ? extras() : [];
    return `${shown.slice(0, ui.shown).map(rowHTML).join('')}
      ${rest > 0 ? `<button class="more" type="button" id="c-more">Show ${fmt(Math.min(PAGE, rest))} more of ${fmt(rest)}</button>` : ''}
      ${!shown.length ? `<p class="muted" style="margin:12px 0 0">${ui.f === 'have' ? 'Nothing ticked here yet.' : 'Nothing matches.'}</p>` : ''}
      ${ex.length ? `<div class="label">Not in the item data</div>${ex.map(r => rowHTML([r.item, 'Added by hand', null, 'o'])).join('')}` : ''}`;
  };
  const historyHTML = () => list.history.length ? `<details class="more-list"><summary>Recent changes</summary><ul class="list">${list.history.map(x =>
    `<li>${esc({ set: 'Set', add: 'Added', edit: 'Changed', remove: 'Removed', restore: 'Put back', rename: 'Renamed to', import: 'Imported' }[x.action] || x.action)} ${esc(x.summary || '')}<div class="sub">${new Date(x.at).toLocaleString()}</div></li>`).join('')}</ul></details>` : '';

  h.showDetail(`${head}
    <div class="card">
      <div class="d-title">${canEdit ? `<input id="d-rename" value="${esc(list.title)}" maxlength="60" aria-label="Checklist name">` : `<h2 style="margin:0">${esc(list.title)}</h2>`}
        <span class="badge">${canEdit ? 'You can edit' : 'View only'}</span></div>
      <div id="d-sum">${sumHTML()}</div>
      <div class="actions">
        <button class="btn" type="button" data-copy="${esc(linkFor(id))}">${icon('link')} Copy view link</button>
        ${canEdit ? `<button class="btn" type="button" data-copy="${esc(linkFor(id, key))}">${icon('share')} Copy edit link</button>` : ''}
      </div>
      ${canEdit ? '<p class="note">Anyone with the edit link can change this checklist, so share it only with people who keep it up to date. Recent changes lists every edit.</p>' : ''}
      ${params.get('new') ? '<p class="note"><b>Save the edit link somewhere safe.</b> It’s the only way to edit this checklist from another device.</p>' : ''}
      <details class="more-list" id="d-exp-wrap"><summary>Export to Google Sheets or a .csv</summary>
        <p class="note" style="margin-top:8px">Every decoration with its category, where it goes and how many this checklist has.</p>
        ${exportBox('d-exp', 'decorations')}</details>
      ${canEdit ? `<details class="more-list" id="d-bulk"><summary>Import from a spreadsheet</summary>
        <p class="note" style="margin-top:8px">Copy rows from Google Sheets or Excel, or open a .csv, including one exported from here. A column of decoration names is enough; a Quantity column sets the counts, and 0 takes an item off.</p>
        <textarea id="d-sheet" class="sheet-in" rows="4" spellcheck="false" placeholder="Decoration	Quantity&#10;Noggle Statue - Alad V	2" aria-label="Pasted spreadsheet"></textarea>
        <div class="actions"><button class="btn" type="button" id="d-sheet-go">Read it</button><label class="btn file-btn">Open a .csv file<input type="file" id="d-file" accept=".csv,.tsv,.txt,text/csv" hidden></label></div>
        <div id="d-sheet-out" role="status"></div></details>
      <details class="more-list" id="d-del"><summary>Delete this checklist</summary>
        <p class="note" style="margin-top:8px">This deletes the checklist, every count on it and its recent changes, for everyone who has the link. It can’t be undone.</p>
        <div class="actions"><button class="btn btn-danger" type="button" id="d-del-go">Delete for everyone</button></div></details>` : ''}
    </div>
    <div class="card">
      <div class="track-tools">
        <input type="search" id="d-q" placeholder="Find a decoration" aria-label="Find a decoration">
        <select id="d-cat" aria-label="Category"><option value="all">All categories</option>${cats.map(c => `<option value="${esc(c)}"${ui.cat === c ? ' selected' : ''}>${esc(c)} (${fmt(decos.filter(d => d[1] === c).length)})</option>`).join('')}</select>
        <span class="seg" role="group" aria-label="Show">${[['all', 'All'], ['have', 'Have'], ['missing', 'Missing']].map(([k, t]) => `<button type="button" data-cf="${k}" aria-pressed="${ui.f === k}">${t}</button>`).join('')}</span>
      </div>
      <div id="d-table" class="ctable">${tableHTML()}</div>
      <div id="d-hist">${historyHTML()}</div>
    </div>`, `${list.title} · Decorations · Framedex`);

  const root = document.getElementById('detail');
  const redraw = () => { root.querySelector('#d-table').innerHTML = tableHTML(); save('framedex.deco-view', { cat: ui.cat, f: ui.f }); };
  const refreshMeta = () => { root.querySelector('#d-sum').innerHTML = sumHTML(); root.querySelector('#d-hist').innerHTML = historyHTML(); };
  const send = async body => {
    list = await api(`/${encodeURIComponent(id)}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-edit-key': key }, body: JSON.stringify(body) });
    have = new Map(list.rows.map(r => [r.item.toLowerCase(), r.qty]));
    if (h.isCurrent()) refreshMeta();
  };

  root.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', () => {
    navigator.clipboard?.writeText(b.dataset.copy).then(() => { h.announce('Link copied'); h.toast('Link copied.'); }, () => h.toast('Couldn’t copy. Your browser blocked the clipboard.'));
  }));
  root.querySelector('#d-q').addEventListener('input', e => { ui.q = e.target.value; ui.shown = PAGE; redraw(); });
  root.querySelector('#d-cat').addEventListener('change', e => { ui.cat = e.target.value; ui.shown = PAGE; redraw(); refreshMeta(); });
  root.querySelectorAll('[data-cf]').forEach(b => b.addEventListener('click', () => {
    ui.f = b.dataset.cf; ui.shown = PAGE;
    root.querySelectorAll('[data-cf]').forEach(x => x.setAttribute('aria-pressed', x === b));
    redraw();
  }));
  root.querySelector('#d-table').addEventListener('click', e => { if (e.target.closest('#c-more')) { ui.shown += PAGE; redraw(); } });
  // export: everyone can, view link or edit link; the columns read straight back into the import
  wireExport(root.querySelector('#d-exp'), h, () => fileName(list.title), onlyShown => {
    const pool = onlyShown ? decos.filter(matches) : decos;
    const rows = pool.map(d => { const q = qtyOf(d[0]); return [d[0], d[1], d[3] === 'd' ? 'Dojo' : 'Orbiter', q, q ? 'TRUE' : 'FALSE']; });
    const extraShown = !onlyShown || (ui.f !== 'missing' && ui.cat === 'all' && !words().length);
    const extra = (extraShown ? extras() : []).map(r => [r.item, 'Added by hand', '', r.qty, 'TRUE']);
    return [['Decoration', 'Category', 'Where', 'Quantity', 'Have'], ...rows, ...extra];
  });
  if (!canEdit) return;

  root.querySelector('#d-del-go').addEventListener('click', async e => {
    const b = e.currentTarget;
    b.disabled = true;
    try {
      await api(`/${encodeURIComponent(id)}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-edit-key': key }, body: JSON.stringify({ op: 'destroy' }) });
      save(LISTS_KEY, load(LISTS_KEY, []).filter(l => l.id !== id));
      h.toast(`Deleted ${list.title}.`);
      location.hash = '#/track/dojo';
    } catch (err) { b.disabled = false; h.toast(`Couldn’t delete: ${err.message}`); }
  });
  root.querySelector('#d-rename').addEventListener('change', async e => {
    const t = e.target.value.trim();
    if (t && t !== list.title) try { await send({ op: 'rename', title: t }); h.announce('Checklist renamed'); } catch (err) { h.toast(`Couldn’t save: ${err.message}`); }
  });
  // counts change on the page at once; quick clicks on one item are saved together a moment later
  const pending = new Map();
  const setQty = (row, q) => {
    const name = row.dataset.item;
    q = Math.max(0, Math.min(999, q | 0));
    if (q) have.set(name.toLowerCase(), q); else have.delete(name.toLowerCase());
    row.classList.toggle('have', q > 0);
    row.querySelector('input').value = q;
    row.querySelector('[data-d="-1"]').disabled = !q;
    root.querySelector('#d-sum').innerHTML = sumHTML();
    clearTimeout(pending.get(name));
    pending.set(name, setTimeout(async () => {
      pending.delete(name);
      try { await send({ op: 'set', item: name, qty: q }); }
      catch (err) { h.toast(err.status === 403 ? 'This link can only view the checklist.' : `Couldn’t save ${name}: ${err.message}`); }
    }, 500));
  };
  root.querySelector('#d-table').addEventListener('click', e => {
    const b = e.target.closest('[data-d]'); if (!b) return;
    const row = b.closest('.crow');
    setQty(row, (parseInt(row.querySelector('input').value, 10) || 0) + Number(b.dataset.d));
  });
  root.querySelector('#d-table').addEventListener('change', e => {
    if (!e.target.matches('.crow input')) return;
    setQty(e.target.closest('.crow'), parseInt(e.target.value, 10) || 0);
  });

  // a pasted spreadsheet: preview, then set every count at once
  const readSheet = text => {
    const out = root.querySelector('#d-sheet-out');
    const rows = parseSheet(text);
    if (!rows.length) { out.innerHTML = '<p class="note">Paste some cells first.</p>'; return; }
    const { cols, body } = sheetColumns(rows, h.norm);
    // with a Quantity column the sheet sets exact counts (0 takes an item off); without one, each name counts as 1
    const all = body.filter(r => r[cols.name]).map(r => {
      const n = cols.qty >= 0 ? parseInt(r[cols.qty], 10) : 1;
      return { item: catalog.get(r[cols.name].toLowerCase())?.[0] || r[cols.name], qty: Math.min(999, Math.max(0, isNaN(n) ? 1 : n)) };
    });
    // only what would change, so a whole exported sheet doesn't resend thousands of rows
    const sets = all.filter(s => s.qty !== qtyOf(s.item));
    const unknown = sets.filter(s => s.qty && !catalog.has(s.item.toLowerCase()));
    const adds = sets.filter(s => s.qty && !qtyOf(s.item)).length, offs = sets.filter(s => !s.qty).length, edits = sets.length - adds - offs;
    out.innerHTML = `<div class="import-preview"><p style="margin:0">${sets.length
      ? `${[adds && `<b>${fmt(adds)}</b> to add`, edits && `<b>${fmt(edits)}</b> new ${edits === 1 ? 'count' : 'counts'}`, offs && `<b>${fmt(offs)}</b> to take off`].filter(Boolean).join(', ')}.`
      : `Nothing to change: the ${fmt(all.length)} rows match this checklist.`}${unknown.length ? ` ${fmt(unknown.length)} aren’t in the item data and are added as typed: ${unknown.slice(0, 6).map(s => esc(s.item)).join(', ')}${unknown.length > 6 ? '…' : ''}.` : ''}</p>
      ${sets.length ? '<div class="actions"><button class="btn primary" type="button" data-bulk>Apply</button></div>' : ''}</div>`;
    out.querySelector('[data-bulk]')?.addEventListener('click', async e => {
      e.currentTarget.disabled = true;
      try {
        for (let i = 0; i < sets.length; i += 500) await send({ op: 'setmany', rows: sets.slice(i, i + 500) });
        redraw(); out.innerHTML = '<p class="note">Done. Recent changes lists the import.</p>'; root.querySelector('#d-sheet').value = '';
      } catch (err) { e.currentTarget.disabled = false; h.toast(`Couldn’t save: ${err.message}`); }
    });
  };
  root.querySelector('#d-sheet-go').addEventListener('click', () => readSheet(root.querySelector('#d-sheet').value));
  root.querySelector('#d-file').addEventListener('change', async e => { const f = e.target.files?.[0]; if (f) { const t = await f.text(); root.querySelector('#d-sheet').value = t.slice(0, 50000); readSheet(t); } });

  // other people may be editing too: pick up their changes when you come back to the tab
  const reload = async () => {
    if (!h.isCurrent() || document.hidden || pending.size || document.activeElement?.closest?.('#detail input, #detail textarea')) return;
    try { list = await api(`/${encodeURIComponent(id)}`); have = new Map(list.rows.map(r => [r.item.toLowerCase(), r.qty])); if (h.isCurrent()) { redraw(); refreshMeta(); } } catch { /* keep what's shown */ }
  };
  document.addEventListener('visibilitychange', reload);
  const timer = setInterval(() => { if (!h.isCurrent()) { clearInterval(timer); document.removeEventListener('visibilitychange', reload); return; } reload(); }, 60000);
}
