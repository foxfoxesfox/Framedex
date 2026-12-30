// Trackers: your mastery progress (saved on this device) and shared Dojo decoration lists (saved online, shared
// by link like a Google Sheet: a view link for everyone, an edit link for whoever records donations).
// Loaded only when the Trackers page opens. app.js passes in its helpers as `h`.

const MASTERY_KEY = 'framedex.mastery';
const LISTS_KEY = 'framedex.lists';
const NAME_KEY = 'framedex.myname';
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
  const tabs = [['mastery', 'Mastery'], ['dojo', 'Dojo decorations']];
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
  const summary = () => {
    const t = totals(), pct = t.all ? (t.pts / t.all) * 100 : 0;
    return `<div class="track-sum">
      <div><b>${fmt(t.mastered)}</b> of ${fmt(items.length)} mastered <span class="muted">· ${fmt(t.owned)} owned</span></div>
      <div class="bar" role="img" aria-label="${Math.round(pct)}% of mastery points"><i style="width:${pct.toFixed(2)}%"></i></div>
      <div class="muted">${fmt(t.pts)} of ${fmt(t.all)} mastery points</div></div>`;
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
    <div class="card"><h2>Fill it in for me</h2>
      <p style="margin-top:0">Two ways to tick what you’ve already done. Both only add ticks, never remove them, and you can undo.</p>
      <div class="label" style="margin-top:0">From your Warframe profile</div>
      <ol class="steps">
        <li><span>Type your in-game name and open your profile data. It opens Warframe’s own page in a new tab.</span>
          <form class="track-new" id="m-prof" autocomplete="off">
            <input id="m-ign" maxlength="40" placeholder="Your in-game name" aria-label="Your in-game name" value="${esc(load('framedex.ign', ''))}" required>
            <button class="btn primary" type="submit">${icon('external')} Open my profile data</button></form></li>
        <li><span>On that page, select everything (Ctrl+A), copy it, and paste it here. If you see a formatted view, pick <b>Raw Data</b> first.</span>
          <textarea id="m-prof-json" class="sheet-in" rows="3" spellcheck="false" placeholder="{&quot;Results&quot;:[{&quot;DisplayName&quot;: …" aria-label="Pasted profile data"></textarea>
          <div class="actions"><button class="btn" type="button" id="m-prof-go">Read it</button></div></li>
      </ol>
      <p class="note">This is your public profile, the same data the game shows under View Profile. Warframe’s server won’t answer other websites, so your browser fetches it and this page reads it on your device. Anything with mastery XP counts as owned, and anything at max rank as mastered. Items you’ve since sold still count as owned. Easiest on a computer.</p>
      <div id="m-prof-out" role="status"></div>
      <div class="label">From a spreadsheet</div>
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
  // a backup code: the saved progress, base64 so it pastes cleanly into chat or a note
  root.querySelector('#m-export').addEventListener('click', e => {
    const code = 'FDX1:' + btoa(unescape(encodeURIComponent(JSON.stringify(store))));
    navigator.clipboard?.writeText(code).then(() => { e.currentTarget.innerHTML = `${icon('check')} Copied`; h.announce('Backup code copied'); }, () => h.toast('Couldn’t copy. Your browser blocked the clipboard.'));
  });
  // ----- filling it in: a preview of what would be ticked, then Apply (with Undo) -----
  const BIG = new Set(['warframe', 'companion', 'archwing', 'necramech', 'kdrive', 'railjack']);
  const byNorm = new Map(items.map(it => [norm(it[1]), it]));
  const byUnique = new Map(items.flatMap(it => (it[6] || []).map(u => [u, it])));
  // the XP an item needs for its last rank: 500 × rank² for weapons, 1,000 × rank² for Warframes and the like
  const maxXP = it => { const big = BIG.has(it[2]); const cap = it[3] / (big ? 200 : 100); return (big ? 1000 : 500) * cap * cap; };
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
    const mas = changes.filter(c => c[2]).length, own = changes.filter(c => c[1] && !c[2]).length;
    out.innerHTML = `<div class="import-preview"><p style="margin:0">${lines.map(esc).join(' ')}</p>
      <p style="margin:8px 0 0"><b>${fmt(mas)}</b> mastered and <b>${fmt(own)}</b> owned to tick.</p>
      ${changes.length ? `<div class="actions"><button class="btn primary" type="button" data-apply>Tick these</button></div>` : ''}</div>`;
    out.querySelector('[data-apply]')?.addEventListener('click', () => apply(changes, label));
  };

  // step 1: open Warframe's profile page for that name in a new tab (it refuses requests from other sites, so the
  // visitor's own browser has to open it)
  root.querySelector('#m-prof').addEventListener('submit', e => {
    e.preventDefault();
    const name = root.querySelector('#m-ign').value.trim();
    save('framedex.ign', name);
    window.open(`https://content.warframe.com/dynamic/getProfileViewingData.php?n=${encodeURIComponent(name)}`, '_blank', 'noopener');
    root.querySelector('#m-prof-json').focus();
  });
  // step 2: read what they pasted: the profile's XP list, matched by the game's internal item names
  root.querySelector('#m-prof-go').addEventListener('click', () => {
    const out = root.querySelector('#m-prof-out');
    try {
      const raw = root.querySelector('#m-prof-json').value.trim();
      if (!raw) throw new Error('Paste the text from your profile page first.');
      let data;
      try { data = JSON.parse(raw); } catch { throw new Error('That doesn’t look like the whole profile page. Select everything on it (Ctrl+A) and copy again.'); }
      const prof = data?.Results?.[0];
      const list = prof?.LoadOutInventory?.XPInfo;
      if (!Array.isArray(list)) throw new Error('That profile has no item list. It may be set to private in the game’s privacy settings.');
      const p = { name: prof.DisplayName || root.querySelector('#m-ign').value.trim(), mr: typeof prof.PlayerLevel === 'number' ? prof.PlayerLevel : null, xp: list.filter(x => x?.ItemType && typeof x.XP === 'number').map(x => [x.ItemType, x.XP]) };
      const changes = [], unknown = [];
      for (const [type, xp] of p.xp) {
        const it = byUnique.get(type);
        if (!it) { unknown.push(type); continue; }
        if (xp > 0) changes.push([it[0], 1, xp >= maxXP(it) ? 1 : 0, '']);
      }
      // one item can appear under two internal names (a Kitgun chamber built as a primary and a secondary): keep the best
      const best = new Map();
      for (const c of changes) { const b = best.get(c[0]); if (!b || c[2] > b[2]) best.set(c[0], c); }
      preview(out, [...best.values()], [`Found ${p.name}${p.mr != null ? `, Mastery Rank ${p.mr}` : ''}.`, `${fmt(best.size)} of the tracker’s items have mastery XP.`, unknown.length ? `${fmt(unknown.length)} other ${unknown.length === 1 ? 'entry was' : 'entries were'} skipped: parts, the Operator, or things this tracker doesn’t list.` : ''], 'From your profile');
    } catch (err) { out.innerHTML = `<p class="note">${esc(err.message)}</p>`; }
  });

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

// ---------- Dojo decorations: shared lists ----------
async function renderDojo(h, head) {
  const { esc, fmt, icon } = h;
  const params = new URLSearchParams((location.hash.split('?')[1] || ''));
  const id = params.get('l'), key = params.get('k');
  const mine = load(LISTS_KEY, []);
  const catalog = new Map(h.data.decos.map(d => [d[0].toLowerCase(), d]));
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

  // no list open: make one, or reopen one of yours
  if (!id) {
    h.showDetail(`${head}
      <div class="card"><h2>Shared decoration lists</h2>
        <p style="margin-top:0">Keep track of the decorations and Noggles your clan has donated to the Dojo, like a shared spreadsheet. Make a list, then share its <b>view link</b> with everyone and its <b>edit link</b> with whoever records donations.</p>
        <form class="track-new" id="d-new"><input id="d-title" maxlength="60" placeholder="List name, e.g. Planarcadia Dojo" aria-label="List name" required>
          <button class="btn primary" type="submit">Make a list</button></form>
        <p class="note" id="d-msg" role="status"></p></div>
      ${mine.length ? `<div class="card"><h2>Your lists <small>on this device</small></h2><ul class="list">${mine.map(l => `<li><a href="#/track/dojo?l=${encodeURIComponent(l.id)}${l.key ? `&k=${encodeURIComponent(l.key)}` : ''}">${esc(l.title)}</a> <span class="node">${l.key ? 'can edit' : 'view only'}</span></li>`).join('')}</ul></div>` : ''}`, 'Dojo decorations · Framedex');
    document.getElementById('d-new').addEventListener('submit', async e => {
      e.preventDefault();
      const title = document.getElementById('d-title').value.trim();
      const msg = document.getElementById('d-msg');
      msg.textContent = 'Making the list…';
      try {
        const made = await api('', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title }) });
        save(LISTS_KEY, [{ id: made.id, title: made.title, key: made.key }, ...mine.filter(l => l.id !== made.id)]);
        location.hash = `#/track/dojo?l=${encodeURIComponent(made.id)}&k=${encodeURIComponent(made.key)}&new=1`;
      } catch (err) { msg.textContent = err.status === 503 ? 'Shared lists aren’t switched on for the site yet. The site owner needs to finish one setup step.' : `Couldn’t make the list: ${err.message}`; }
    });
    return;
  }

  h.showDetail(`${head}<div class="card"><p class="muted" style="margin:0">Loading the list…</p></div>`, 'Dojo decorations · Framedex');
  let list;
  try { list = await api(`/${encodeURIComponent(id)}`); }
  catch (err) {
    if (!h.isCurrent()) return;
    h.showDetail(`${head}<div class="card"><p style="margin:0">${esc(err.status === 404 ? 'No list with that link. Check you copied all of it.' : err.status === 503 ? 'Shared lists aren’t switched on for the site yet.' : `Couldn’t load the list: ${err.message}`)}</p></div>`, 'Dojo decorations · Framedex');
    return;
  }
  if (!h.isCurrent()) return;
  const canEdit = !!key;
  // remember the list on this device, with its key when this link has one
  save(LISTS_KEY, [{ id, title: list.title, key: key || mine.find(l => l.id === id)?.key || null }, ...mine.filter(l => l.id !== id)]);
  const ui = { q: '', by: '', sort: 'new' };
  let myName = load(NAME_KEY, '');

  const when = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const donors = () => {
    const m = new Map();
    for (const r of list.rows) if (r.by) m.set(r.by, (m.get(r.by) || 0) + r.qty);
    return [...m].sort((a, b) => b[1] - a[1]);
  };
  const shownRows = () => {
    const q = h.norm(ui.q);
    const rows = list.rows.filter(r => (!ui.by || r.by === ui.by) && (!q || h.norm(`${r.item} ${r.note || ''} ${r.by || ''}`).includes(q)));
    const by = { new: (a, b) => b.added - a.added, name: (a, b) => h.coll.compare(a.item, b.item), donor: (a, b) => h.coll.compare(a.by || '~', b.by || '~') || h.coll.compare(a.item, b.item) }[ui.sort];
    return rows.sort(by);
  };
  const rowHTML = r => canEdit
    ? `<div class="drow" data-row="${r.id}">
        <span class="tname">${decoImg(r.item)}<input class="d-item" value="${esc(r.item)}" maxlength="80" aria-label="Item"></span>
        <input class="d-qty" type="number" min="1" max="999" value="${r.qty}" aria-label="Quantity">
        <input class="d-by" value="${esc(r.by || '')}" maxlength="40" placeholder="Who" aria-label="Donated by">
        <input class="d-note" value="${esc(r.note || '')}" maxlength="200" placeholder="Note" aria-label="Note">
        <span class="d-when">${when(r.added)}</span>
        <button class="icon-btn" type="button" data-del="${r.id}" aria-label="Remove ${esc(r.item)}">${icon('close')}</button></div>`
    : `<div class="drow view" data-row="${r.id}">
        <span class="tname">${decoImg(r.item)}<span>${esc(r.item)}</span></span>
        <span class="d-qty">${fmt(r.qty)}</span><span class="d-by">${esc(r.by || '–')}</span><span class="d-note">${esc(r.note || '')}</span><span class="d-when">${when(r.added)}</span><span></span></div>`;
  const tableHTML = () => {
    const rows = shownRows();
    return rows.length
      ? `<div class="dhead" aria-hidden="true"><span>Item</span><span>Qty</span><span>Donated by</span><span>Note</span><span>Added</span><span></span></div>${rows.map(rowHTML).join('')}`
      : `<p class="muted" style="margin:12px 0 0">${list.rows.length ? 'Nothing matches.' : canEdit ? 'Nothing here yet. Add the first donation above.' : 'Nothing here yet.'}</p>`;
  };
  const historyHTML = () => list.history.length ? `<details class="more-list"><summary>Recent changes</summary><ul class="list">${list.history.map(x => {
    const gone = x.action === 'remove' && x.row_id && !list.rows.some(r => r.id === x.row_id);
    return `<li>${esc({ add: 'Added', edit: 'Changed', remove: 'Removed', restore: 'Put back', rename: 'Renamed to', import: 'Imported' }[x.action] || x.action)} ${esc(x.summary || '')}
      <div class="sub">${x.who ? `${esc(x.who)} · ` : ''}${new Date(x.at).toLocaleString()}${gone && canEdit ? ` · <button class="linkish" type="button" data-restore="${x.row_id}">Put it back</button>` : ''}</div></li>`;
  }).join('')}</ul></details>` : '';
  const sumHTML = () => {
    const total = list.rows.reduce((t, r) => t + r.qty, 0), d = donors();
    return `<div class="muted">${fmt(total)} ${total === 1 ? 'decoration' : 'decorations'} in ${fmt(list.rows.length)} ${list.rows.length === 1 ? 'row' : 'rows'}${d.length ? ` · ${d.length} ${d.length === 1 ? 'donor' : 'donors'}` : ''} · updated ${when(list.updated)}</div>
      ${d.length ? `<div class="pills donors">${d.slice(0, 12).map(([n, q]) => `<button class="pill" type="button" data-donor="${esc(n)}" aria-pressed="${ui.by === n}">${esc(n)} <b>${fmt(q)}</b></button>`).join('')}</div>` : ''}`;
  };

  const draw = () => {
    h.showDetail(`${head}
      <div class="card">
        <div class="d-title">${canEdit ? `<input id="d-rename" value="${esc(list.title)}" maxlength="60" aria-label="List name">` : `<h2 style="margin:0">${esc(list.title)}</h2>`}
          <span class="badge">${canEdit ? 'You can edit' : 'View only'}</span></div>
        <div id="d-sum">${sumHTML()}</div>
        <div class="actions">
          <button class="btn" type="button" data-copy="${esc(linkFor(id))}">${icon('link')} Copy view link</button>
          ${canEdit ? `<button class="btn" type="button" data-copy="${esc(linkFor(id, key))}">${icon('share')} Copy edit link</button>` : ''}
        </div>
        ${canEdit ? '<p class="note">Anyone with the edit link can change this list, so share it only with people who record donations. Every change is listed under Recent changes, and removed rows can be put back.</p>' : ''}
        ${params.get('new') ? '<p class="note"><b>Save the edit link somewhere safe.</b> It’s the only way to edit this list from another device.</p>' : ''}
      </div>
      ${canEdit ? `<div class="card"><h2>Add a donation</h2>
        <form class="d-add" id="d-add" autocomplete="off">
          <span class="d-pick"><input id="d-a-item" maxlength="80" placeholder="Decoration, e.g. Noggle Statue - Ordis" aria-label="Decoration" required aria-autocomplete="list" aria-controls="d-sugg"><ul class="d-sugg" id="d-sugg" role="listbox" hidden></ul></span>
          <input id="d-a-qty" type="number" min="1" max="999" value="1" aria-label="Quantity">
          <input id="d-a-by" maxlength="40" placeholder="Donated by" value="${esc(myName)}" aria-label="Donated by">
          <input id="d-a-note" maxlength="200" placeholder="Note (room, colour…)" aria-label="Note">
          <button class="btn primary" type="submit">Add</button>
        </form>
        <details class="more-list" id="d-bulk"><summary>Paste from a spreadsheet</summary>
          <p class="note" style="margin-top:8px">Copy rows from Google Sheets or Excel, or open a .csv. A column of decoration names is enough; columns called Quantity, Donated by (or Who) and Note are picked up too.</p>
          <textarea id="d-sheet" class="sheet-in" rows="4" spellcheck="false" placeholder="Decoration	Quantity	Donated by&#10;Noggle Statue - Ordis	2	Miku" aria-label="Pasted spreadsheet"></textarea>
          <div class="actions"><button class="btn" type="button" id="d-sheet-go">Read it</button><label class="btn file-btn">Open a .csv file<input type="file" id="d-file" accept=".csv,.tsv,.txt,text/csv" hidden></label></div>
          <div id="d-sheet-out" role="status"></div>
        </details></div>` : ''}
      <div class="card">
        <div class="track-tools">
          <input type="search" id="d-q" placeholder="Find a decoration, donor or note" aria-label="Find" value="${esc(ui.q)}">
          <label class="sort">Sort <select id="d-sort"><option value="new">Newest</option><option value="name">Name</option><option value="donor">Donor</option></select></label>
        </div>
        <div id="d-table" class="dtable${canEdit ? ' edit' : ''}">${tableHTML()}</div>
        <div id="d-hist">${historyHTML()}</div>
      </div>`, `${list.title} · Dojo decorations · Framedex`);
    wire();
  };

  const change = async (body, okMsg) => {
    try {
      list = await api(`/${encodeURIComponent(id)}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-edit-key': key }, body: JSON.stringify({ ...body, who: myName || undefined }) });
      if (!h.isCurrent()) return;
      document.getElementById('d-sum').innerHTML = sumHTML();
      document.getElementById('d-table').innerHTML = tableHTML();
      document.getElementById('d-hist').innerHTML = historyHTML();
      if (okMsg) h.announce(okMsg);
      return true;
    } catch (err) { h.toast(err.status === 403 ? 'This link can only view the list.' : `Couldn’t save: ${err.message}`); return false; }
  };

  function wire() {
    const root = document.getElementById('detail');
    root.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', () => {
      navigator.clipboard?.writeText(b.dataset.copy).then(() => { h.announce('Link copied'); h.toast('Link copied.'); }, () => h.toast('Couldn’t copy. Your browser blocked the clipboard.'));
    }));
    const redrawTable = () => { document.getElementById('d-table').innerHTML = tableHTML(); };
    root.querySelector('#d-q').addEventListener('input', e => { ui.q = e.target.value; redrawTable(); });
    const sort = root.querySelector('#d-sort'); sort.value = ui.sort;
    sort.addEventListener('change', e => { ui.sort = e.target.value; redrawTable(); });
    root.querySelector('#d-sum').addEventListener('click', e => {
      const b = e.target.closest('[data-donor]'); if (!b) return;
      ui.by = ui.by === b.dataset.donor ? '' : b.dataset.donor;
      document.getElementById('d-sum').innerHTML = sumHTML(); redrawTable();
    });
    if (!canEdit) return;

    root.querySelector('#d-rename').addEventListener('change', e => { const t = e.target.value.trim(); if (t && t !== list.title) change({ op: 'rename', title: t }, 'List renamed'); });
    // the add form: suggestions from every known decoration, with pictures
    const item = root.querySelector('#d-a-item'), sugg = root.querySelector('#d-sugg');
    const pick = name => { item.value = name; sugg.hidden = true; root.querySelector('#d-a-qty').focus(); };
    item.addEventListener('input', () => {
      const q = h.norm(item.value);
      if (q.length < 2) { sugg.hidden = true; return; }
      // every word typed must appear ("nog ordis" finds "Noggle Statue - Ordis"); names starting with the first word first
      const words = q.split(' ');
      const hits = h.data.decos.filter(d => { const n = h.norm(d[0]); return words.every(w => n.includes(w)); })
        .sort((a, b) => (h.norm(b[0]).startsWith(words[0]) - h.norm(a[0]).startsWith(words[0])) || a[0].length - b[0].length).slice(0, 8);
      sugg.innerHTML = hits.map(d => `<li role="option" tabindex="-1" data-name="${esc(d[0])}">${decoImg(d[0])}<span>${esc(d[0])}<small>${esc(d[1])}</small></span></li>`).join('');
      sugg.hidden = !hits.length;
    });
    item.addEventListener('keydown', e => { if (e.key === 'ArrowDown' && !sugg.hidden) { e.preventDefault(); sugg.querySelector('li')?.focus(); } if (e.key === 'Escape') sugg.hidden = true; });
    sugg.addEventListener('click', e => { const li = e.target.closest('li'); if (li) pick(li.dataset.name); });
    sugg.addEventListener('keydown', e => {
      const li = e.target.closest('li'); if (!li) return;
      if (e.key === 'Enter') { e.preventDefault(); pick(li.dataset.name); }
      if (e.key === 'ArrowDown') { e.preventDefault(); (li.nextElementSibling || li).focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); (li.previousElementSibling || item).focus(); }
      if (e.key === 'Escape') { sugg.hidden = true; item.focus(); }
    });
    root.querySelector('#d-add').addEventListener('submit', async e => {
      e.preventDefault();
      const by = root.querySelector('#d-a-by').value.trim();
      if (by && by !== myName) { myName = by; save(NAME_KEY, by); }
      const ok = await change({ op: 'add', item: item.value.trim(), qty: root.querySelector('#d-a-qty').value, by, note: root.querySelector('#d-a-note').value.trim() }, `Added ${item.value.trim()}`);
      if (ok) { item.value = ''; root.querySelector('#d-a-qty').value = 1; root.querySelector('#d-a-note').value = ''; sugg.hidden = true; item.focus(); }
    });
    // a pasted spreadsheet: preview the rows, then add them all at once
    const readDecoSheet = text => {
      const out = root.querySelector('#d-sheet-out');
      const rows = parseSheet(text);
      if (!rows.length) { out.innerHTML = '<p class="note">Paste some cells first.</p>'; return; }
      const { cols, body } = sheetColumns(rows, h.norm);
      const add = body.filter(r => r[cols.name]).map(r => ({
        item: r[cols.name], qty: cols.qty >= 0 ? parseInt(r[cols.qty], 10) || 1 : 1,
        by: cols.by >= 0 ? r[cols.by] : (myName || ''), note: cols.note >= 0 ? r[cols.note] : '',
      }));
      const known = add.filter(r => catalog.has(r.item.toLowerCase())).length;
      const donorsIn = new Set(add.map(r => r.by).filter(Boolean)).size;
      out.innerHTML = `<div class="import-preview"><p style="margin:0"><b>${fmt(add.length)}</b> ${add.length === 1 ? 'row' : 'rows'} to add, ${fmt(known)} of them known decorations${donorsIn ? `, from ${donorsIn} ${donorsIn === 1 ? 'donor' : 'donors'}` : ''}.${add.length > 500 ? ' Only the first 500 are added at a time.' : ''}</p>
        ${add.length ? '<div class="actions"><button class="btn primary" type="button" data-bulk>Add them</button></div>' : ''}</div>`;
      out.querySelector('[data-bulk]')?.addEventListener('click', async () => {
        if (await change({ op: 'bulk', rows: add.slice(0, 500) }, `Added ${Math.min(add.length, 500)} rows`)) { out.innerHTML = '<p class="note">Added. Check them in the table below; Recent changes lists the import.</p>'; root.querySelector('#d-sheet').value = ''; }
      });
    };
    root.querySelector('#d-sheet-go').addEventListener('click', () => readDecoSheet(root.querySelector('#d-sheet').value));
    root.querySelector('#d-file').addEventListener('change', async e => { const f = e.target.files?.[0]; if (f) { const t = await f.text(); root.querySelector('#d-sheet').value = t.slice(0, 50000); readDecoSheet(t); } });

    // the table edits in place, like a spreadsheet: a changed cell saves its row
    const table = root.querySelector('#d-table');
    table.addEventListener('change', e => {
      const r = e.target.closest('.drow'); if (!r) return;
      change({ op: 'update', row: +r.dataset.row, item: r.querySelector('.d-item').value, qty: r.querySelector('.d-qty').value, by: r.querySelector('.d-by').value, note: r.querySelector('.d-note').value }, 'Saved');
    });
    table.addEventListener('click', async e => {
      const b = e.target.closest('[data-del]'); if (!b) return;
      const rowId = +b.dataset.del, name = list.rows.find(r => r.id === rowId)?.item || 'row';
      if (await change({ op: 'delete', row: rowId })) h.toast(`Removed ${name}.`, 'Undo', () => change({ op: 'restore', row: rowId }, `Put back ${name}`));
    });
    root.querySelector('#d-hist').addEventListener('click', e => {
      const b = e.target.closest('[data-restore]'); if (b) change({ op: 'restore', row: +b.dataset.restore }, 'Put back');
    });
  }

  draw();
  // other people may be editing too: pick up their changes when you come back to the tab
  const reload = async () => {
    if (!h.isCurrent() || document.hidden || document.activeElement?.closest?.('#detail input, #detail select')) return;
    try { list = await api(`/${encodeURIComponent(id)}`); if (h.isCurrent()) { document.getElementById('d-sum').innerHTML = sumHTML(); document.getElementById('d-table').innerHTML = tableHTML(); document.getElementById('d-hist').innerHTML = historyHTML(); } } catch { /* keep what's shown */ }
  };
  document.addEventListener('visibilitychange', reload);
  const timer = setInterval(() => { if (!h.isCurrent()) { clearInterval(timer); document.removeEventListener('visibilitychange', reload); return; } reload(); }, 60000);
}
