// Framedex by Planarcadia — quick-lookup catalogue for Warframe items.
const IMG = 'https://cdn.warframestat.us/img/';
// each category owns one cabinet colour (chips, row squares, the item marquee)
const HUE = {
  warframe: 'var(--magenta)', primary: 'var(--yellow)', secondary: 'var(--orange)', melee: 'var(--cyan)',
  archwing: 'var(--violet)', companion: 'var(--lime)', mod: 'var(--cyan)', arcane: 'var(--violet)',
  relic: 'var(--yellow)', resource: 'var(--resource)', all: 'var(--magenta)',
};
const TIER_HUE = { Lith: 'var(--lith)', Meso: 'var(--meso)', Neo: 'var(--neo)', Axi: 'var(--axi)', Requiem: 'var(--requiem)', Omnia: 'var(--omnia)' };
const hueOf = it => (it.cat === 'relic' && TIER_HUE[it.tier]) || HUE[it.cat] || 'var(--magenta)';

// wishlist: kept on this device, shared with clanmates by link
const WISH_KEY = 'framedex.wishlist';
const wish = new Set((() => { try { return JSON.parse(localStorage.getItem(WISH_KEY) || '[]'); } catch { return []; } })());
const saveWish = () => { try { localStorage.setItem(WISH_KEY, JSON.stringify([...wish])); } catch { /* storage full or blocked */ } showWishCount(); };
// how many items are saved, beside "Wishlist" in the menu
function showWishCount() {
  const el = $('#wish-n');
  if (el) { el.hidden = !wish.size; el.textContent = wish.size; }
}
const WS_DIRECT = 'https://api.warframestat.us/pc/?language=en';
const PAGE = 80;

const CATS = [
  ['all', 'All'], ['warframe', 'Warframes'], ['primary', 'Primary'], ['secondary', 'Secondary'],
  ['melee', 'Melee'], ['archwing', 'Archwing'], ['companion', 'Companions'], ['mod', 'Mods'],
  ['arcane', 'Arcanes'], ['relic', 'Relics'], ['resource', 'Resources'],
];
const CAT_LABEL = Object.fromEntries(CATS);
const ORDER = CATS.map(c => c[0]);
const TIERS = ['Lith', 'Meso', 'Neo', 'Axi', 'Requiem', 'Omnia'];
const DMG_COLORS = {
  impact: '#8aa0c8', puncture: '#c9ced8', slash: '#e27a6f', heat: '#f29a4a', cold: '#8fd3ff',
  electricity: '#b98cff', toxin: '#8ee08a', blast: '#f2c94c', radiation: '#e0e36b', gas: '#9bd18a',
  magnetic: '#6fa8ff', viral: '#d977b0', corrosive: '#b6d957', void: '#62d2c3', tau: '#f5f0dc', true: '#ffffff',
};
const POL = { madurai: 'Madurai', vazarin: 'Vazarin', naramon: 'Naramon', zenurik: 'Zenurik', unairu: 'Unairu', penjaga: 'Penjaga', umbra: 'Umbra', aura: 'Aura', any: 'Any' };

// one stroke icon set, 24px grid, 2px stroke
const ICONS = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  next: '<path d="M9 18l6-6-6-6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
  heart: '<path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"/>',
  share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4M8.2 13.2l7.6 4"/>',
  discord: '<path d="M8.5 7.5c2.3-.7 4.7-.7 7 0M7 16.5c3.3 1.3 6.7 1.3 10 0M8 7.6 6.5 5.5C5 6 3.8 6.8 3 7.9 2 11 2 14 3 17c1.2 1 2.6 1.6 4 2l1-2M16 7.6l1.5-2.1c1.5.5 2.7 1.3 3.5 2.4 1 3.1 1 6.1 0 9.1-1.2 1-2.6 1.6-4 2l-1-2"/><circle cx="9.3" cy="12.6" r="1.2"/><circle cx="14.7" cy="12.6" r="1.2"/>',
};
// a high-score board: rows of { tag, tier, name (html), sub, score, cls }
// cls: 'ranked' (value-ordered: rows are numbered and #1 earns gold) and/or 'notag' (single-tier board, the card already names the tier)
const hiscore = (rows, cls = '') => `<ol class="hiscore ${cls}">${rows.map((r, i) => `<li>
  <span class="hs-tag t-${esc(r.tier || '')}" ${r.hue ? `style="--tier:${r.hue}"` : ''}>${esc(r.tag || '')}</span>
  <span class="hs-name">${r.name}${r.sub ? `<small>${r.sub}</small>` : ''}</span>
  <span class="hs-score ${r.cls || ''}" style="--i:${i}">${/</.test(r.score) ? r.score : price(r.score)}</span></li>`).join('')}</ol>`;
const icon = (n, cls = '') => `<svg class="i${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
// names with numbers sort the way players read them: V8 before V10
const coll = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
const ARROW = '<span class="arrow" aria-hidden="true">→</span><span class="sr-only"> to </span>';

const $ = s => document.querySelector(s);
const phone = () => matchMedia('(max-width: 960px)').matches;
// height of the header part that stays on screen (on phones the logo row scrolls away and only the search row sticks)
const topStuck = () => { const t = $('.top'); return t.offsetHeight + Math.min(0, parseFloat(getComputedStyle(t).top) || 0); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (typeof n === 'number' ? n.toLocaleString('en-US') : n);
const plat = n => (n == null ? '–' : `${Math.round(n * 10) / 10}p`);
const img = (name, cls = 'thumb') => name
  ? `<img class="${cls}" src="${IMG}${encodeURIComponent(name)}" alt="" loading="lazy" decoding="async" onerror="this.removeAttribute('src');this.classList.add('noimg')">`
  : `<span class="${cls}"></span>`;
const link = (id, text) => (id ? `<a href="#/i/${esc(id)}">${esc(text)}</a>` : esc(text));
// "Rhino Prime Chassis Blueprint" (a relic reward) is the part "Rhino Prime Chassis" of Rhino Prime
const partBase = s => norm(s).replace(/ blueprint$/, '');
// a link to the item that also opens at the named part
const partLink = (id, name) => {
  const p = id && state.byId.get(id)?.parts?.find(x => partBase(x.n) === partBase(name));
  return id ? `<a href="#/i/${esc(id)}${p ? `?part=${esc(slugify(p.n))}` : ''}">${esc(name)}</a>` : esc(name);
};
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const slugify = s => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const locSlug = l => slugify(String(l).replace(/,\s*Rotation [A-Z]$/, ''));
// what a mod fits, with the item data's shouting ("WARFRAME") turned into normal case
const fits = s => String(s || '').replace(/\b[A-Z]{3,}\b/g, w => w[0] + w.slice(1).toLowerCase());
// "A", "A and B", "A, B and C"
const andList = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const fmtDate = d =>new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const state = {
  items: [], byId: new Map(), byName: new Map(), wfm: {}, locs: [], locSet: new Set(),
  q: '', cat: 'all', prime: false, unvaulted: false, tradable: false, sort: 'name',
  results: [], shown: 0, active: -1, current: null, view: 0, listY: 0,
};

// ---------- data ----------
async function loadItems() {
  const res = await fetch('data/items.json');
  if (!res.ok) throw new Error(res.status);
  const data = await res.json();
  state.items = data.items;
  state.wfm = data.wfm || {};
  state.locs = (data.locs || []).map(([slug, n, count]) => ({ loc: true, id: slug, n, count, _name: norm(n) }));
  state.locSet = new Set(state.locs.map(l => l.id));
  for (const it of data.items) {
    state.byId.set(it.id, it);
    const key = norm(it.n);
    if (!state.byName.has(key)) state.byName.set(key, it);
    // search: the name, then each part / relic reward on its own (so words from two different parts never combine), then type and mod fit
    it._name = key;
    // Primed mods come marked prime in the data, but they aren't Prime items: no badge, no "Prime only" match
    if (it.prime && /^Primed /.test(it.n) && (it.cat === 'mod' || it.cat === 'arcane')) it.prime = false;
    it._subs = [...(it.parts || []), ...(it.rewards || [])].map(p => [norm(p.n), p.n]);
    it._extra = norm([it.t, it.mod?.compat, it.incarnon ? 'incarnon genesis' : ''].filter(Boolean).join(' '));
  }
  $('#built').textContent = `updated ${fmtDate(data.built)}`;
}
const findByName = name => (name && state.byName.get(norm(name.replace(/ Blueprint$/i, '')))) || state.byName.get(norm(name || ''));

// daily prices for every prime part and set, saved with the site when it's built (warframe.market refuses
// requests from Cloudflare, so a daily GitHub Action fetches them); `priceDay` is the UTC day they cover
let p48Promise = null, priceDay = null;
const fmtDay = day => new Date(day + 'T00:00:00Z').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function load48() {
  p48Promise ||= fetch('data/prices.json').then(r => (r.ok ? r.json() : Promise.reject(r.status))).then(j => {
    priceDay = /^\d{4}-\d\d-\d\d$/.test(j.day || '') ? j.day : null;
    const m = new Map();
    for (const [id, [p, v, d]] of Object.entries(j.prices || {})) { const s = state.wfm[id]; if (s) m.set(s, { p, v, d }); }
    return m;
  }).catch(() => new Map());
  return p48Promise;
}
// live orders for one item. Where warframe.market refuses the site's server (the hosted site), the first
// failure switches live prices off for the visit, so pages don't keep asking
const orderCache = new Map();
let liveOrders = true;
function loadOrders(slug) {
  if (!liveOrders) return Promise.resolve(null);
  if (!orderCache.has(slug)) orderCache.set(slug, fetch(`/api/price/${encodeURIComponent(slug)}`).then(r => {
    if (r.status >= 500 || !(r.headers.get('content-type') || '').includes('json')) { liveOrders = false; return null; }
    return r.ok ? r.json() : null;
  }).catch(() => { liveOrders = false; return null; }));
  return orderCache.get(slug);
}
let locPromise = null;
const loadLocations = () => (locPromise ||= fetch('data/locations.json').then(r => r.json()));

function skeletonRows(n = 9) {
  $('#rows').innerHTML = Array.from({ length: n }, () => `<li class="skel"><div class="row"><span class="thumb"></span><span><i></i><i></i></span><span></span></div></li>`).join('');
  $('#count').textContent = 'Loading…';
}

// ---------- live context (fissures, Baro, invasions, Circuit) ----------
let ws = null, fissMode = 'normal';
function openFissures() {
  const now = Date.now(), byTier = new Map();
  for (const f of ws?.fissures || []) {
    // a fissure with under two minutes left can't be reached in time, so it's left off
    if (f.expired || new Date(f.expiry) - now < 120000) continue;
    const t = byTier.get(f.tier) || { normal: [], hard: [], storm: [] };
    (f.isStorm ? t.storm : f.isHard ? t.hard : t.normal).push(f);
    byTier.set(f.tier, t);
  }
  return byTier;
}
// fissures a relic of `tier` can be opened in: its own tier, plus Omnia fissures, which take a relic of any tier
function openFor(tiers, tier) {
  const own = tiers.get(tier), omnia = tier !== 'Omnia' && tiers.get('Omnia');
  return { own: own ? [...own.normal, ...own.hard] : [], omnia: omnia ? [...omnia.normal, ...omnia.hard] : [] };
}
const openCount = (tiers, tier) => { const o = openFor(tiers, tier); return o.own.length + o.omnia.length; };
// how old the world state is; past 10 minutes the live panels say so instead of showing it as current
const wsAge = () => (ws?.timestamp ? Date.now() - new Date(ws.timestamp) : 0);
const wsStale = () => wsAge() > 10 * 60 * 1000;
const ago = ms => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min ago` : m < 48 * 60 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)} days ago`; };
function liveSources() {
  const out = new Map(); // normalized name -> label
  const add = (name, label) => { if (name) out.set(norm(name.replace(/ Blueprint$/i, '')), label); };
  const now = Date.now(), b = ws?.voidTrader;
  if (b && new Date(b.activation) <= now && new Date(b.expiry) > now) for (const i of b.inventory || []) add(i.item, "Baro Ki’Teer has it");
  for (const inv of ws?.invasions || []) if (!inv.completed) for (const side of [inv.attacker, inv.defender]) for (const c of side?.reward?.countedItems || []) add(c.type, 'Invasion reward now');
  for (const ch of ws?.duviriCycle?.choices || []) for (const c of ch.choices || []) add(c, ch.category === 'hard' ? 'Incarnon in the Circuit this week' : 'In the Circuit this week');
  return out;
}

// ---------- list ----------
// the part or relic reward that holds the search words the item's own name doesn't: [normalized, display name]
function viaMatch(it, tokens) {
  const rest = tokens.filter(t => !it._name.includes(t));
  if (!rest.length) return null;
  const hits = (it._subs || []).filter(([s]) => rest.every(t => s.includes(t)));
  if (hits.length < 2) return hits[0] || null;
  // prefer a real component (Neuroptics) over a crafting resource (Neurodes), then the closest name
  const isRes = s => state.byName.get(s)?.cat === 'resource';
  return hits.sort((a, b) => isRes(a[0]) - isRes(b[0]) || tokens.filter(t => b[0].includes(t)).length - tokens.filter(t => a[0].includes(t)).length || a[0].length - b[0].length)[0];
}

// relevance: the item itself, then the item that owns a matching part, then relics that drop it, then type matches
function score(it, tokens, q) {
  if (!tokens.length) return 1;
  if (tokens.every(t => it._name.includes(t))) {
    if (it._name === q) return 100;
    if (it._name.startsWith(q)) return it.loc ? 70 : 80;
    return it.loc ? 50 : 60;
  }
  const via = viaMatch(it, tokens);
  if (via) {
    if (it.parts?.some(p => norm(p.n) === via[0])) {
      if (q.startsWith(it._name + ' ')) return 90; // "rhino prime chassis" → Rhino Prime
      return 40 + Math.round(10 * tokens.filter(t => it._name.includes(t)).length / tokens.length);
    }
    return 25; // a relic with it as a reward
  }
  if (it._extra && tokens.every(t => it._name.includes(t) || it._extra.includes(t))) return 15; // "rifle", or what a mod fits
  return 0;
}

// bounded edit distance: is a within `max` edits of b? (for "brton prme" → Braton Prime)
function near(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < best) best = cur[j];
    }
    if (best > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}
const fuzzyHit = (t, words) => words.some(w => w.includes(t) || (t.length >= 4 && near(t, w, t.length >= 7 ? 2 : 1)));

function applyFilters() {
  const q = norm(state.q);
  const tokens = q ? q.split(' ') : [];
  const narrowed = state.cat !== 'all' || state.prime || state.unvaulted || state.tradable;
  const out = [];
  for (const it of state.items) {
    if (state.cat !== 'all' && it.cat !== state.cat) continue;
    if (state.prime && !it.prime && !/\bprime\b/i.test(it.n)) continue;
    if (state.unvaulted && it.vaulted) continue;
    if (state.tradable && !it.tradable) continue;
    const s = score(it, tokens, q);
    if (s) out.push([s, it]);
  }
  if (q.length >= 3 && !narrowed) for (const l of state.locs) { const s = score(l, tokens, q); if (s >= 50) out.push([s, l]); }
  // nothing found: retry by name with small typos allowed, shortest names first
  let fuzzy = false;
  if (!out.length && q.length >= 4 && !narrowed) {
    for (const it of [...state.items, ...state.locs]) {
      const words = it._name.split(' ');
      if (tokens.every(t => fuzzyHit(t, words))) out.push([30 - words.length - (it.loc ? 5 : 0), it]);
    }
    fuzzy = out.length > 0;
  }
  const by = {
    // with no search in "All", group by category (Warframes first) instead of a pure A–Z list
    name: !tokens.length && state.cat === 'all'
      ? (a, b) => ORDER.indexOf(a[1].cat) - ORDER.indexOf(b[1].cat) || coll.compare(a[1].n, b[1].n)
      : (a, b) => coll.compare(a[1].n, b[1].n),
    new: (a, b) => (b[1].added || '').localeCompare(a[1].added || '') || coll.compare(a[1].n, b[1].n),
    mr: (a, b) => (b[1].mr || 0) - (a[1].mr || 0) || coll.compare(a[1].n, b[1].n),
  }[state.sort];
  // a search that matches equally well lists what you can still get first: vaulted relics and items go last
  out.sort((a, b) => (tokens.length ? b[0] - a[0] || !!a[1].vaulted - !!b[1].vaulted : 0) || by(a, b));
  state.results = out.map(x => x[1]);
  state.shown = 0;
  state.listY = 0; // a changed list starts at its top
  state.active = tokens.length && state.results.length ? 0 : -1;
  $('#rows').innerHTML = '';
  $('#count').textContent = `${fmt(state.results.length)} ${state.results.length === 1 ? 'result' : 'results'}`;
  // the heading stays short; the search itself goes on its own line so a long one is never cut off
  $('#list-title').textContent = state.q ? (fuzzy ? 'Close matches' : 'Results') : state.cat === 'all' ? 'All items' : CAT_LABEL[state.cat];
  $('#list-q').hidden = !state.q;
  $('#list-q').innerHTML = state.q ? `${fuzzy ? 'No exact match for' : 'For'} <b>“${esc(state.q)}”</b>${state.cat !== 'all' ? ` in ${esc(CAT_LABEL[state.cat])}` : ''} · <button type="button">Clear</button>` : '';
  updateLiveHint();
  if (!state.results.length) {
    $('#rows').innerHTML = `<li class="empty"><b>Nothing matches${state.q ? ` “${esc(state.q)}”` : ''}</b>
      ${narrowed ? 'Filters are hiding some items.' : 'Check the spelling, or try a part (“chassis”), relic (“lith g1”) or mission (“fossa”).'}
      ${narrowed ? `<br><button class="btn" type="button" id="clear-filters">Clear filters</button>` : ''}</li>`;
  }
  renderMore();
}

// a search for something that lives in the game's world state ("incarnon", "baro", "sortie") leads with a row that
// opens its page or its card in the live panel; it shows only when there's something to show right now
const worldHint = key => () => { const t = timeline(WORLDS[key], 1); return t.length ? `${cap1(t[0].state)} now, ${t[1].state} at ${clock(t[1].start)}` : ''; };
const LIVE_HINTS = [
  [/\bcetus\b|\beidolons?\b/, 'cetus', 'Cetus right now', worldHint('cetus')],
  [/\bvallis\b|\bfortuna\b/, 'vallis', 'Orb Vallis right now', worldHint('vallis')],
  [/\bcambion\b|\bnecralisk\b/, 'cambion', 'Cambion Drift right now', worldHint('cambion')],
  [/\bduviri\b/, 'duviri', 'Duviri right now', worldHint('duviri')],
  [/\bzariman\b/, 'zariman', 'Zariman right now', worldHint('zariman')],
  [/\b(incarnons?|circuit|genesis)\b/, 'circuit', 'This week in the Circuit', () => ((ws?.duviriCycle?.choices || []).find(c => c.category === 'hard')?.choices || []).join(', ')],
  [/\bbaro\b|\bki ?teer\b|\bvoid trader\b/, 'baro', 'Baro Ki’Teer', () => { const b = ws?.voidTrader; return !b ? '' : new Date(b.activation) <= Date.now() ? `At ${b.location}, leaves in ${left(b.expiry)}` : `Arrives in ${left(b.activation)}`; }],
  [/\bsorties?\b/, 'sortie', 'Today’s Sortie', () => ws?.sortie?.boss || ''],
  [/\barchons?\b|\bshards?\b/, 'archon', 'This week’s Archon Hunt', () => { const a = archonOf(ws?.archonHunt?.boss); return a ? `${a.boss}, ${a.shard} shard` : ''; }],
  [/\bnightwave\b/, 'nightwave', 'Nightwave acts', () => ''],
  [/\balerts?\b/, 'alerts', 'Alerts', () => ''],
  [/\b(varzia|resurgence)\b/, 'varzia', 'Prime Resurgence', () => ''],
  [/\bteshin\b|\bsteel essence\b|\bhonou?rs\b/, 'steel', 'Steel Path honors', () => ws?.steelPath?.currentReward?.name || ''],
  [/\bdarvo\b/, 'darvo', 'Darvo’s deal', () => (ws?.dailyDeals || [])[0]?.item || ''],
  [/\barbitrations?\b/, 'arbitration', 'Arbitration', () => ''],
];
function updateLiveHint() {
  let el = $('#live-hint');
  if (!el) { el = document.createElement('div'); el.id = 'live-hint'; $('#rows').before(el); }
  const q = norm(state.q || '');
  const hit = q && LIVE_HINTS.find(([re, sec]) => re.test(q) && (ws && WORLDS[sec] || $(`#live [data-sec="${sec}"]`)));
  if (!hit) { el.innerHTML = ''; return; }
  const [, sec, title, sub] = hit;
  const detail = sub();
  el.innerHTML = `<a class="live-hint" href="#/live${LIVE_PAGES.has(sec) ? '/' : '?s='}${sec}">${icon('bolt')}<span><b>${esc(title)}</b>${detail ? `<small>${esc(detail)}</small>` : ''}</span>${icon('next')}</a>`;
}

function clearFilters() {
  Object.assign(state, { cat: 'all', prime: false, unvaulted: false, tradable: false });
  for (const id of ['#f-prime', '#f-unvaulted', '#f-tradable']) $(id).checked = false;
  markCat();
  applyFilters();
  syncSearchURL(); syncListLinks();
}
// the category shows as chips on wide screens and as a menu on phones; both follow state.cat
function markCat() {
  document.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.cat === state.cat));
  $('#f-cat').value = state.cat;
}
function setCat(k) {
  state.cat = k;
  markCat();
  applyFilters();
  syncSearchURL(); syncListLinks();
}

function rowMeta(it) {
  const bits = [`<span class="hue" style="--hue:${hueOf(it)}"></span>${esc(it.t || CAT_LABEL[it.cat])}`];
  if (it.mr) bits.push(`MR ${it.mr}`);
  if (it.mod?.compat && it.cat === 'mod') bits.push(esc(fits(it.mod.compat)));
  if (it.mod?.rarity) bits.push(`<span class="r-${esc(it.mod.rarity)}">${esc(it.mod.rarity)}</span>`);
  const q = norm(state.q);
  const via = q && viaMatch(it, q.split(' '));
  if (via) bits.push(`has <mark>${esc(via[1])}</mark>`);
  return bits.join(' · ');
}

// when a search matched one of an item's parts, its link jumps to that part
function matchedPart(it) {
  const q = norm(state.q);
  const via = q && it.parts && viaMatch(it, q.split(' '));
  return via && it.parts.some(p => norm(p.n) === via[0]) ? slugify(via[1]) : null;
}
const itemHref = it => (it.loc ? `#/loc/${it.id}` : `#/i/${it.id}${matchedPart(it) ? `?part=${matchedPart(it)}` : ''}`);

// Founders items: given to 2012–2013 Founders only, never tradable, never coming back
const FOUNDERS = new Set(['Excalibur Prime', 'Lato Prime', 'Skana Prime']);
const isPrimed = it => (it.cat === 'mod' || it.cat === 'arcane') && /^Primed /.test(it.n);

function statusBadge(it) {
  if (FOUNDERS.has(it.n)) return '<span class="badge vaulted">Founders</span>';
  if (isPrimed(it)) return '';
  if (it.vaulted) return '<span class="badge vaulted">Vaulted</span>';
  if (it.cat === 'relic' || it.prime) return '<span class="badge avail">Unvaulted</span>';
  return '';
}

function rowHTML(it, i) {
  if (it.loc) {
    return `<li><a class="row" href="#/loc/${esc(it.id)}" data-i="${i}" ${state.current === 'loc:' + it.id ? 'aria-current="true"' : ''}>
      <span class="thumb glyph">${icon('pin')}</span>
      <span><div class="row-name">${esc(it.n)}</div><div class="row-meta">Drop location · ${fmt(it.count)} ${it.count === 1 ? 'drop' : 'drops'}</div></span><span></span></a></li>`;
  }
  return `<li><a class="row" href="${esc(itemHref(it))}" data-id="${esc(it.id)}" data-i="${i}" ${state.current === it.id ? 'aria-current="true"' : ''}>
    ${img(it.img)}
    <span><div class="row-name">${esc(it.n)}</div><div class="row-meta">${rowMeta(it)}</div></span>
    <span class="row-tags">${wish.has(it.id) ? `<span class="wish-dot" title="On your wishlist">${icon('heart')}</span>` : ''}${statusBadge(it)}</span></a></li>`;
}

function renderMore() {
  const next = state.results.slice(state.shown, state.shown + PAGE);
  if (!next.length) return;
  $('#rows').insertAdjacentHTML('beforeend', next.map((it, k) => rowHTML(it, state.shown + k)).join(''));
  state.shown += next.length;
  markActive();
}

function markActive() {
  document.querySelectorAll('.row.kbd').forEach(r => r.classList.remove('kbd'));
  if (state.active < 0) return;
  const el = document.querySelector(`.row[data-i="${state.active}"]`);
  if (el) { el.classList.add('kbd'); el.scrollIntoView({ block: 'nearest' }); }
}

// ---------- shared detail pieces ----------
const fmtTime = s => { if (!s) return ''; const d = Math.floor(s / 86400), h = Math.round((s % 86400) / 3600); return d ? `${d}d${h ? ` ${h}h` : ''}` : h ? `${h}h` : `${Math.round(s / 60)}m`; };
const chance = d => (d.chR != null ? `<b>${d.ch}%</b>${ARROW}${d.chR}%` : d.ch != null ? `<b>${d.ch}%</b>` : '');
const relicTier = name => (name.match(/^(Lith|Meso|Neo|Axi|Requiem)/) || [])[1];
const locLink = l => (state.locSet.has(locSlug(l)) ? `<a href="#/loc/${esc(locSlug(l))}">${esc(l)}</a>` : esc(l));

function dropRow(d, tiers) {
  let tag = '';
  if (d.id) {
    if (d.vaulted) tag = '<span class="badge vaulted">Vaulted</span>';
    else {
      const tier = relicTier(d.l), o = openFor(tiers, tier);
      const title = o.own.length ? `${tier} fissure open now` : 'Omnia fissure open now';
      // phones show just "Open", so the row stays one line; the full name is kept for screen readers
      tag = o.own.length || o.omnia.length ? `<a class="badge live" href="#/farm" title="${esc(title)}" aria-label="${esc(title)}">${icon('bolt')}<span class="lbl-l">Fissure open</span><span class="lbl-s">Open</span></a>` : '<span class="badge avail">Unvaulted</span>';
    }
  }
  const sq = d.id && TIER_HUE[relicTier(d.l)] ? `<span class="hue" style="--hue:${TIER_HUE[relicTier(d.l)]}"></span>` : '';
  return `<li><span class="loc${d.vaulted ? ' vaulted' : ''}">${sq}${d.id ? link(d.id, d.l) : locLink(d.l)}${tag}</span><span class="ch">${chance(d)}</span></li>`;
}
const moreButton = (rest, label) => `<li><button class="more" type="button" data-more='${esc(JSON.stringify(rest))}'>${label} ${icon('down')}</button></li>`;
// sources in the order you'd use them: a relic with a fissure open now, then other unvaulted relics and missions
// (best odds first), and vaulted relics folded away at the end
function dropsHTML(drops, cap = 4, foldVaulted = true) {
  if (!drops?.length) return '';
  const tiers = openFissures();
  const rank = d => (d.id && d.vaulted ? 2 : d.id && openCount(tiers, relicTier(d.l)) ? 0 : 1);
  const sorted = [...drops].sort((a, b) => rank(a) - rank(b) || (b.ch ?? 0) - (a.ch ?? 0) || coll.compare(a.l, b.l));
  const vaulted = foldVaulted ? sorted.filter(d => d.id && d.vaulted) : [];
  const live = foldVaulted ? sorted.filter(d => !(d.id && d.vaulted)) : sorted;
  const rest = live.slice(cap);
  return live.slice(0, cap).map(d => dropRow(d, tiers)).join('')
    + (rest.length ? moreButton(rest, `${rest.length} more ${rest.length === 1 ? 'source' : 'sources'}`) : '')
    + (vaulted.length ? moreButton(vaulted, `${vaulted.length} vaulted ${vaulted.length === 1 ? 'relic' : 'relics'}`) : '');
}

const stat = (k, v) => `<div class="stat"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
const fact = (k, v) => (v == null || v === '' ? '' : `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`);
const pips = n => `<span class="pips" role="img" aria-label="${n} of 5">${[1, 2, 3, 4, 5].map(i => `<span class="${i <= n ? 'on' : ''}"></span>`).join('')}</span>`;
const isOwnBlueprint = (it, p) => norm(p.n) === norm(it.n + ' Blueprint');

function marketURL(slug) { return `https://warframe.market/items/${encodeURIComponent(slug)}`; }

// ---------- how to get it: a written route built from the data ----------
// vendors (wiki data and Syndicate offerings): [vendor, cost, currency, 1 when it's the blueprint that's sold, rank needed]
const priceOf = ([, cost, cur]) => `${cost != null ? `${fmt(cost)} ` : ''}${esc(cur)}`;
// "Red Veil (Exalted) for 125,000 Standing", or "NecraLoid (Clearance Modus, Standing)" when the price isn't known.
// Shops are alternatives, so they're joined with "or"
function vendorLine(sold, lead) {
  const shown = sold.slice(0, 2).map(s => (s[1] != null
    ? `${esc(s[0])}${s[4] ? ` (${esc(s[4])})` : ''} for ${priceOf(s)}`
    : `${esc(s[0])} (${[s[4], s[2]].filter(Boolean).map(esc).join(', ')})`));
  const more = sold.length > 2 ? `, plus ${sold.length - 2} more` : '';
  return `${lead || (sold[0][3] ? 'The blueprint is sold by' : 'Sold by')} ${shown.join(' or ')}${more}.`;
}
// weapon families whose source is the same for every member, known from the name
const WEAPON_CATS = new Set(['primary', 'secondary', 'melee', 'archwing', 'companion']);
function familyLine(it) {
  if (!WEAPON_CATS.has(it.cat) || it.prime) return '';
  if (/^Kuva /.test(it.n)) return 'Earned from a Kuva Lich that carries it.';
  if (/^Tenet /.test(it.n)) return 'Earned from a Sister of Parvos who carries it.';
  if (/^(Dual )?Coda /.test(it.n)) return 'Earned from a Technocyte Coda that carries it.';
  if (/^Prisma /.test(it.n)) return 'Baro Ki’Teer sells it on some visits.';
  if (/ (Wraith|Vandal)$/.test(it.n)) return 'It comes from limited-time sources: events, invasions or Baro Ki’Teer.';
  if (/^Mk1-/.test(it.n)) return 'Sold in the in-game Market for credits.';
  if (/^Dex /.test(it.n)) return 'A Warframe anniversary gift.';
  return '';
}
// when the data has no source at all
const noSource = it => `No source in our data${it.tradable ? ', but you can trade for it' : ''}. The wiki may know more.`;

function howToGet(it) {
  const lines = [];
  const family = familyLine(it);
  // the family's source, then any vendor; a Tenet weapon a vendor sells is Ergo Glast's, not a Sister's
  const famOrVendor = () => {
    if (!it.sold?.length) return family;
    if (/^Tenet /.test(it.n)) return vendorLine(it.sold);
    return [family, vendorLine(it.sold)].filter(Boolean).join(' ');
  };
  const parts = (it.parts || []).filter(p => p.drops?.length || p.ducats || isOwnBlueprint(it, p));
  const tiers = openFissures();
  if (FOUNDERS.has(it.n)) {
    lines.push('A 2012–2013 Founders reward. It can’t be traded or obtained now.');
  } else if (isPrimed(it)) {
    const here = liveSources().get(it._name)?.startsWith('Baro');
    lines.push(here ? 'Baro Ki’Teer has it this visit. You can also trade for it.' : 'Baro Ki’Teer sells it on some visits. You can also trade for it.');
  } else if (it.parts?.length && it.prime) {
    if (it.vaulted) {
      lines.push('Vaulted, so trade for it.');
    } else {
      // what only Framedex can say: how many parts have a fissure open for their relics right now
      const relicParts = parts.filter(p => p.drops?.some(d => d.id && !d.vaulted));
      const openNow = relicParts.filter(p => p.drops.some(d => d.id && !d.vaulted && openCount(tiers, relicTier(d.l))));
      const n = relicParts.length, k = openNow.length;
      lines.push(!ws || wsStale() || !n ? 'Farm the relics below.'
        : k === n ? (n === 1 ? 'A fissure is open now for its part.' : `Fissures open now for all ${n} parts.`)
        : k ? `Fissures open now for ${k} of ${n} parts.`
        : n === 1 ? 'No fissure open for its part right now.' : `No fissure open for any of its ${n} parts right now.`);
    }
  } else if (it.parts?.length) {
    const bp = it.parts.find(p => isOwnBlueprint(it, p));
    if (bp?.drops?.length) lines.push(`The blueprint drops from ${locLink(bp.drops[0].l)}${bp.drops[0].ch ? ` (${bp.drops[0].ch}%)` : ''}.`);
    else if (it.bpDrops?.length) lines.push(`The blueprint drops from ${locLink(it.bpDrops[0].l)}${it.bpDrops[0].ch ? ` (${it.bpDrops[0].ch}%)` : ''}.`);
    else if (it.build?.bp) lines.push(`Buy the blueprint from the in-game Market for ${fmt(it.build.bp)} credits.`);
    else lines.push(famOrVendor() || 'Where the blueprint comes from isn’t in our data. The wiki may know.');
    const where = [...new Set(it.parts.filter(p => !isOwnBlueprint(it, p) && p.drops?.length).map(p => p.drops[0].l))];
    if (where.length) {
      const shown = where.slice(0, 3).map(locLink), extra = where.length - 3;
      lines.push(`The parts drop from ${extra > 0 ? `${shown.join(', ')} and ${extra} more ${extra === 1 ? 'place' : 'places'}` : andList(shown)}.`);
    }
    if (it.build?.plat) lines.push(`Or buy it ready-built from the in-game Market for ${fmt(it.build.plat)} platinum.`);
  } else if (it.drops?.length && it.cat !== 'relic') {
    const best = it.drops[0];
    // several sources can share the top chance; naming one of them "best" would mislead
    const tied = it.drops.filter(d => d.ch === best.ch).length;
    const where = best.id ? link(best.id, best.l) : locLink(best.l);
    const odds = !best.ch ? `Best odds: ${where}.` : tied > 1 ? `Best odds: ${best.ch}%, at ${where} and ${tied - 1} more.` : `Best odds: ${where} at ${best.ch}%.`;
    lines.push(`It drops in ${it.drops.length >= 12 ? 'many places' : `${it.drops.length} ${it.drops.length === 1 ? 'place' : 'places'}`}. ${odds}${it.tradable ? ' You can also trade for it.' : ''}`);
    if (it.sold?.length) lines.push(vendorLine(it.sold, 'Or buy it from'));
  } else if (it.cat === 'relic') {
    // an unvaulted relic needs no sentence: the list of where it drops follows
    if (it.vaulted) lines.push('Vaulted. Trade for one or wait for Prime Resurgence.');
    if (it.sold?.length) lines.push(vendorLine(it.sold));
  } else if (it.cat !== 'resource' || it.sold?.length) {
    const src = famOrVendor();
    lines.push(src ? `${src}${it.tradable && !/trade/.test(src) ? ' You can also trade for it.' : ''}` : noSource(it));
  }
  // Prime Resurgence and other shops that sell a Prime item or a Primed mod
  if ((it.prime || isPrimed(it)) && it.sold?.length && !FOUNDERS.has(it.n)) lines.push(vendorLine(it.sold, 'Also sold by'));
  return lines;
}

// ---------- resources: where to farm them ----------
// Planet resource tables and node details come from the Warframe wiki (CC BY-SA); enemy odds from DE's drop tables.
// The build ranks the nodes: a Dark Sector's resource bonus first, then endless mission type, then lower level.
// "on Ceres or Saturn", but "in the Void"
const orList = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`);
function wherePlaces(planets) {
  const inside = planets.filter(p => /^(Void|Kuva Fortress)$/.test(p)).map(p => `the ${p}`);
  const on = planets.filter(p => !/^(Void|Kuva Fortress)$/.test(p));
  return [on.length && `on ${orList(on)}`, inside.length && `in ${orList(inside)}`].filter(Boolean).join(', or ');
}
function farmCard(it, f) {
  const lines = [];
  if (f.planets?.length) {
    const rar = f.rarity ? ` It’s ${/^[aeiou]/i.test(f.rarity) ? 'an' : 'a'} ${f.rarity.toLowerCase()} drop${f.amt ? `, ${f.amt[0]}–${f.amt[1]} at a time` : ''}.` : '';
    // planets in the order of their best farming spot
    const order = p => { const k = (f.spots || []).findIndex(sp => sp.planet === p); return k < 0 ? 99 : k; };
    const planets = [...f.planets].sort((a, b) => order(a) - order(b));
    lines.push(`Any enemy ${wherePlaces(planets)} can drop it.${rar}`);
  } else if (f.enemies?.length) {
    lines.push('Only the sources below drop it.');
  }
  if (it.sold?.length) lines.push(vendorLine(it.sold, 'You can also buy it from'));
  if (it.tradable) lines.push('You can also trade for it.');
  // three spots up front, the rest folded, so the card answers without a wall of rows
  const spotRow = sp => `<li>
      <span class="loc"><span><b class="node">${esc(sp.n)}</b>, ${esc(sp.planet)}<small class="spot-meta">${[sp.ds != null ? `Dark Sector ${sp.type}` : sp.type, sp.enemy, sp.lo != null ? `level ${sp.lo}–${sp.hi}` : ''].filter(Boolean).map(esc).join(' · ')}</small></span></span>
      <span class="ch">${sp.ds ? `<b>+${sp.ds}%</b><span class="ch-unit"> drop rate</span>` : ''}</span></li>`;
  const restSpots = (f.spots || []).slice(3);
  const spots = f.spots?.length ? `<div class="label">Best places to farm</div><ul class="drops flat spots">${f.spots.slice(0, 3).map(spotRow).join('')}</ul>
    ${restSpots.length ? `<details class="more-list"><summary>${restSpots.length} more ${restSpots.length === 1 ? 'place' : 'places'}</summary><ul class="drops flat spots">${restSpots.map(spotRow).join('')}</ul></details>` : ''}
    <p class="note">DE doesn’t publish the odds of an ordinary enemy dropping a planet’s resources, so these are ranked by what raises your haul: a Dark Sector’s bonus to resource drop rates, then endless missions (more enemies), then lower level. Data from the <a href="https://wiki.warframe.com/w/Resources" target="_blank" rel="noopener">Warframe Wiki</a> (CC BY-SA).</p>` : '';
  const boostRow = (k, v) => `<li><span class="loc">${k}</span><span class="ch">${v}</span></li>`;
  const boosters = f.boost != null || f.chance != null ? `<div class="label">Boosters</div><ul class="drops flat">
      ${f.boost != null ? boostRow('Resource Booster', f.boost ? '<b>Doubles</b> each pickup' : 'No effect') : ''}
      ${f.chance != null ? boostRow('Resource Drop Chance Booster', f.chance ? '<b>Doubles</b> how often it drops' : 'No effect') : ''}</ul>` : '';
  // the drop tables give some sources no odds: those rows name the source and leave the number out
  const anyOdds = f.enemies?.some(([, ch]) => ch != null);
  // per kill (or per container opened), with roughly how many it takes on average
  const kills = ch => (ch >= 50 ? '' : ` · about ${fmt(Math.round(100 / ch))} kills`);
  const enemies = f.enemies?.length ? `<div class="label">Dropped by <span class="muted">· chance per kill or container</span></div><ul class="drops flat">${f.enemies.map(([n, ch]) => `<li><span class="loc">${esc(n)}</span><span class="ch">${ch != null ? `<b>${ch}%</b>${kills(ch)}` : ''}</span></li>`).join('')}</ul>
    <p class="note">${anyOdds ? 'From DE’s drop tables; kills are the average it takes.' : 'DE’s drop tables list these sources without odds.'}${f.moreEnemies ? ` ${fmt(f.moreEnemies)} more ${f.moreEnemies === 1 ? 'source drops' : 'sources drop'} it${f.moreMax != null ? `, at ${f.moreMax}% or less` : ''}.` : ''}</p>` : '';
  const missions = it.drops?.length ? `<div class="label">Mission rewards and caches</div><ul class="drops flat">${dropsHTML(it.drops, 4)}</ul>` : '';
  return `<div class="card"><h2>How to get it</h2>
    ${lines.length ? `<div class="route">${lines.map(l => `<p>${l}</p>`).join('')}</div>` : ''}
    ${spots}${missions}${enemies}${boosters}</div>`;
}

function renderDetail(it) {
  const live = liveSources().get(it._name);
  // the item's type ("Pistol", "Warframe") is on the line under the name, so the badges only carry status
  const tags = [];
  if (it.prime) tags.push('<span class="badge prime">Prime</span>');
  const sb = statusBadge(it); if (sb) tags.push(sb);
  if (live) tags.push(`<a class="badge live" href="#/live">${icon('bolt')}${esc(live)}</a>`);
  if (it.tradable) tags.push('<span class="badge">Tradable</span>');

  const ducatsTotal = (it.parts || []).reduce((t, p) => t + (p.ducats || 0) * (p.qty || 1), 0);
  const factList = [
    ['Mastery rank', it.mr ? `MR ${it.mr}` : null],
    // with a parts list, the build cost is on its label instead
    ['Build cost', it.build?.credits && !it.parts?.length ? `${fmt(it.build.credits)} cr${it.build.time ? ` · ${fmtTime(it.build.time)}` : ''}` : null],
    ['Blueprint', it.build?.bp ? `${fmt(it.build.bp)} cr` : null],
    ['In-game Market', it.build?.plat ? `${fmt(it.build.plat)}p` : null],
    ['Ducats', ducatsTotal ? `${fmt(ducatsTotal)} for all parts` : null],
    ['Vaulted since', it.vaultDate ? fmtDate(it.vaultDate) : null],
    ['Released', it.added ? fmtDate(it.added) : null],
  ].filter(f => f[1] != null);
  // one or two facts and no description don't need a card: they join the line under the name
  const factsInline = !it.desc && factList.length <= 2;
  const facts = factsInline ? '' : factList.map(([k, v]) => fact(k, v)).join('');
  const subLine = [esc(it.t || CAT_LABEL[it.cat] || ''), ...(factsInline ? factList.map(([k, v]) => (k === 'Mastery rank' ? v : `${k} ${v}`)) : [])].filter(Boolean).join(' · ');

  // the answer sits in the header: a mod's effect at max rank, and the price (filled in by fillPrices)
  const modMax = it.mod?.max?.length ? `<p class="answer-k">At max rank${it.mod.rank != null ? ` (${it.mod.rank})` : ''}</p><ul class="modlines">${it.mod.max.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : '';
  const priced = !FOUNDERS.has(it.n) && (it.m || it.rewards?.length || (it.prime && it.parts?.some(p => p.m)));
  const answer = modMax || priced ? `<div class="answer">${modMax}${priced ? '<div id="price" aria-live="polite"><p class="answer-note">Loading prices…</p></div>' : ''}</div>` : '';

  const s = [];
  s.push(`<a class="sticky-title" data-list href="${esc(listHref())}" aria-label="Back to the list">${icon('back')}<span>${esc(it.n)}</span></a>${crumbs(it.n, it.cat)}<div class="card marquee" style="--hue:${hueOf(it)}">
    <div class="hero">${img(it.img, 'thumb lg')}<div><h2>${esc(it.n)}</h2>
    <div class="sub">${subLine}</div>
    ${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}</div></div>
    ${answer}
    <div class="actions">
      ${FOUNDERS.has(it.n) ? '' : wishButton(it)}
      ${it.wiki ? `<a class="btn" href="${esc(it.wiki)}" target="_blank" rel="noopener">Wiki ${icon('external', 'ext')}</a>` : ''}
      ${it.m ? `<a class="btn" href="${marketURL(it.m)}" target="_blank" rel="noopener"><span class="lbl-l">warframe.market</span><span class="lbl-s">Market</span> ${icon('external', 'ext')}</a>` : ''}
      <button class="btn" id="copy-link" type="button" aria-label="Copy link">${icon('link')} <span class="lbl-l">Copy link</span></button>
    </div></div>`);
  // a resource's farming card names its planets, so the description's "Location:" line would repeat them
  const farm = it.cat === 'resource' && it.farm;
  const desc = farm?.planets?.length ? (it.desc || '').replace(/\s*Location:[\s\S]*$/i, '').trim() : it.desc;
  // answer first: description and facts follow the route
  const infoCard = desc || facts ? `<div class="card info"><h2>About</h2>
    ${desc ? `<p class="desc" style="margin-top:0">${esc(desc)}</p>` : ''}
    ${facts ? `<dl class="facts">${facts}</dl>` : ''}</div>` : '';

  const route = howToGet(it);
  // a part whose relics are all vaulted collapses to one line
  const partDrops = drops => (drops.every(d => d.id && d.vaulted)
    ? `<details class="more-list vaulted-drops"><summary>${drops.length} ${drops.length === 1 ? 'relic' : 'relics'} · all vaulted</summary><ul class="drops">${dropsHTML(drops, drops.length, false)}</ul></details>`
    : `<ul class="drops">${dropsHTML(drops)}</ul>`);
  if (farm) s.push(farmCard(it, farm));
  // a farmable resource's recipe matters only when its blueprint has a known source
  const bpKnown = it.parts?.some(p => isOwnBlueprint(it, p) && p.drops?.length) || it.bpDrops?.length || it.build?.bp;
  if (it.parts?.length && !(farm?.planets?.length && !bpKnown)) {
    // components first, crafting resources (Orokin Cell, Neurodes) after
    const isRes = p => state.byName.get(norm(p.n))?.cat === 'resource';
    const parts = [...it.parts].sort((a, b) => isRes(a) - isRes(b));
    const relicOdds = it.parts.some(p => p.drops?.some(d => d.id && d.chR != null));
    const partPrices = it.parts.some(p => p.m && p.ducats);
    s.push(`<div class="card"><h2>${farm ? 'Or craft it' : 'How to get it'}</h2>
      ${route.length ? `<div class="route">${route.map(l => `<p>${l}</p>`).join('')}</div>` : ''}
      <div class="label">Parts${it.build?.credits ? ` <span class="muted">· ${fmt(it.build.credits)} credits${it.build.time ? ` and ${fmtTime(it.build.time)}` : ''} to build</span>` : ''}${relicOdds ? ` <span class="muted">· relic odds Intact${ARROW}Radiant</span>` : ''}${partPrices ? ' <span class="muted">· ≈ daily average price</span>' : ''}</div>
      ${parts.map(p => {
        const own = isOwnBlueprint(it, p) && !p.drops?.length;
        const src = own ? (it.bpDrops?.length ? partDrops(it.bpDrops) : it.build?.bp ? `<p class="part-src">In-game Market · ${fmt(it.build.bp)} credits</p>` : '') : p.drops?.length ? partDrops(p.drops) : '';
        return `<div class="part" data-part="${esc(slugify(p.n))}"><div class="part-head">${img(p.img, 'thumb sm')}
          <div><div class="nm">${p.id ? link(p.id, p.n) : esc(p.n)}</div>${p.qty > 1 ? `<div class="meta">×${fmt(p.qty)}</div>` : ''}</div>
          <div class="part-val">${p.m && p.ducats ? `<span class="pp" data-p48="${esc(p.m)}" data-ducats="${p.ducats}"></span>` : ''}${p.ducats ? `<span class="ducats">${p.ducats} ducats</span>` : ''}</div></div>
          ${src}</div>`;
      }).join('')}</div>`);
  } else if (route.length && it.cat !== 'relic' && !farm) {
    s.push(`<div class="card"><h2>How to get it</h2><div class="route">${route.map(l => `<p>${l}</p>`).join('')}</div>
      ${it.drops?.length && it.cat !== 'relic' ? `<div class="label">${it.cat === 'resource' ? 'Drops from' : 'All sources'}</div><ul class="drops flat">${dropsHTML(it.drops, 6)}</ul>` : ''}</div>`);
  }

  if (!it.rewards?.length) s.push(infoCard);

  if (it.rewards?.length) {
    const RAR = { Common: 'var(--common)', Uncommon: 'var(--uncommon)', Rare: 'var(--rare)' };
    s.push(`<div class="card"><h2>Rewards <small>odds Intact${ARROW}Radiant · ≈ daily average price</small></h2>
      ${hiscore(it.rewards.map(r => ({
        tag: rewardRarity(r), hue: RAR[rewardRarity(r)],
        name: partLink(r.id, r.n), sub: `${r.ch}%${r.chR != null ? `${ARROW}${r.chR}%` : ''}`,
        score: r.m ? `<span data-p48="${esc(r.m)}">…</span>` : '<span class="none">no price</span>',
      })))}</div>`);
    s.push(`<div class="card"><h2>How to get it</h2>${route.length ? `<div class="route">${route.map(l => `<p>${l}</p>`).join('')}</div>` : ''}
      ${it.drops?.length ? `<div class="label">Where this relic drops</div><ul class="drops flat">${dropsHTML(it.drops, 6)}</ul>` : ''}</div>`);
    s.push(infoCard);
  }

  if (it.mod) {
    const m = it.mod;
    // the item data flags some general mods (Primed Flow) as augments; a real augment fits one named Warframe or weapon
    const augFor = m.augment && m.compat && findByName(m.compat);
    // the effect at max rank is in the header; this card is the reference detail
    s.push(`<div class="card"><h2>Details</h2><dl class="stats">
      ${m.rarity ? stat('Rarity', `<span class="r-${esc(m.rarity)}">${esc(m.rarity)}</span>`) : ''}
      ${m.pol ? stat('Polarity', esc(POL[m.pol] || m.pol)) : ''}
      ${m.drain != null ? stat('Base drain', m.drain) : ''}
      ${m.compat && !augFor ? stat('Fits', esc(fits(m.compat))) : ''}
      ${m.set ? stat('Set', esc(m.set)) : ''}
      ${augFor ? stat('Augment for', link(augFor.id, augFor.n)) : ''}
      ${m.exilus ? stat('Exilus', 'Yes') : ''}</dl></div>`);
  }

  if ((it.stats && Object.keys(it.stats).length) || it.dispo) {
    // sprint speed is a multiplier (1 = normal speed)
    const statVal = (k, v) => (k === 'Sprint speed' && typeof v === 'number' ? `${v.toFixed(2)}×` : fmt(v));
    s.push(`<div class="card"><h2>Stats</h2><dl class="stats">${Object.entries(it.stats || {}).map(([k, v]) => stat(k, esc(statVal(k, v)))).join('')}
      ${it.aura ? stat('Aura', esc(POL[it.aura] || it.aura)) : ''}
      ${it.pol?.length ? stat('Polarities', esc(it.pol.map(p => POL[p] || p).join(', '))) : ''}
      ${it.exilus ? stat('Exilus', esc(POL[it.exilus] || it.exilus)) : ''}
      ${it.dispo ? stat('Riven disposition', pips(it.dispo)) : ''}</dl>
      ${it.dmg && Object.keys(it.dmg).length ? dmgHTML(it.dmg) : ''}</div>`);
  }

  if (it.abilities?.length) {
    // the item data leaves passive numbers as |PLACEHOLDERS|; show them as "?" and say so
    const gaps = /\|[A-Z_]+\|/.test(it.passive || '');
    const passive = gaps ? esc(it.passive).replace(/\|[A-Z_]+\|/g, '<span class="gap">?</span>') : esc(it.passive || '');
    s.push(`<div class="card"><h2>Abilities</h2><ol class="abil">
      ${it.passive ? `<li><span class="n"></span><b>Passive</b><p>${passive}</p>${gaps ? `<p class="note">? is a number the item data leaves out.${it.wiki ? ` <a href="${esc(it.wiki)}" target="_blank" rel="noopener">The wiki has it</a>.` : ''}</p>` : ''}</li>` : ''}
      ${it.abilities.map((a, i) => `<li><span class="n">${i + 1}</span><b>${esc(a.n)}</b><p>${esc(a.d)}</p></li>`).join('')}</ol></div>`);
  }

  if (it.cat === 'resource' && !it.drops?.length && !farm?.planets?.length) {
    const where = it.desc?.match(/Location:\s*(.+)/i);
    if (where) s.push(`<div class="card"><h2>Where to find it</h2><p style="margin:0">${esc(where[1])}</p></div>`);
  }

  if (it.usedIn?.length) {
    s.push(`<div class="card"><h2>Used in <small>${fmt(it.usedCount)} ${it.usedCount === 1 ? 'recipe' : 'recipes'}</small></h2><div class="pills">
      ${it.usedIn.map(id => state.byId.get(id)).filter(Boolean).map(u => `<a class="pill" href="#/i/${esc(u.id)}">${esc(u.n)}</a>`).join('')}
      ${it.usedCount > it.usedIn.length ? `<span class="pill muted">and ${it.usedCount - it.usedIn.length} more</span>` : ''}</div></div>`);
  }

  showDetail(s.join(''), `${it.n} · Framedex`);
  watchStickyTitle();
  return fillPrices(it, state.view);
}

// prices arrive after the page renders; `view` guards against filling a page the user already left
// a part's price chip; the "Better as ducats" badge goes first so the platinum figures line up on the right
const ppHTML = (p, ratio) => `${ratio >= 10 ? '<span class="badge" title="10+ ducats per platinum">Better as ducats</span>' : ''}<span class="pv">${price(p)}</span>`;
const cap1 = s => s[0].toUpperCase() + s.slice(1);
async function fillPrices(it, view) {
  const needs48 = it.prime || it.cat === 'relic';
  const [p48, orders] = await Promise.all([needs48 ? load48() : Promise.resolve(new Map()), it.m ? loadOrders(it.m) : Promise.resolve(null)]);
  if (view !== state.view) return;
  const root = $('#detail');

  // the parts list and the relic's reward board: daily averages, marked ≈
  root.querySelectorAll('[data-p48]').forEach(el => {
    const p = p48.get(el.dataset.p48);
    if (!p) { el.innerHTML = el.closest('.hs-score') ? '<span class="none">no price</span>' : ''; return; }
    if (el.classList.contains('pp')) el.innerHTML = ppHTML(`≈${plat(p.p)}`, el.dataset.ducats / p.p);
    else if (el.closest('.hs-score')) el.innerHTML = price('≈' + plat(p.p));
    else el.textContent = plat(p.p);
  });
  // spelled out once under the parts, because the badge's tooltip never shows on a phone
  const ducatNote = () => {
    const card = root.querySelector('.part .badge')?.closest('.card');
    if (card && !card.querySelector('.ducat-note')) card.insertAdjacentHTML('beforeend', '<p class="note ducat-note">“Better as ducats”: 10+ ducats per platinum.</p>');
  };
  ducatNote();

  const box = root.querySelector('#price');
  if (!box) return;
  const online = o => o.s === 'ingame' || o.s === 'online';
  const tradeParts = (it.parts || []).filter(p => p.m);
  const isSet = !!(it.prime && it.m && tradeParts.length);
  const median = it.m && p48.get(it.m);
  const cells = [], notes = [];
  const cell = (k, v) => cells.push(`<div><dt>${cap1(k)}</dt><dd>${v}</dd></div>`);
  const render = extra => {
    const all = [...notes, ...(extra ? [extra] : [])];
    // the one place on the page that gives the price date
    if (cells.some(c => c.includes('≈'))) all.push(`≈ daily average${priceDay ? `, ${fmtDay(priceDay)}` : ''}`);
    box.innerHTML = `${cells.length ? `<dl class="answer-grid${twoCol ? ' two' : ''}">${cells.join('')}</dl>` : ''}${all.length ? all.map(n => `<p class="answer-note">${n}</p>`).join('') : ''}`;
  };

  // live orders where the site can reach warframe.market (not the hosted site); the daily average otherwise
  let setSell = null, crossed = false, twoCol = false;
  if (orders && !orders.missing) {
    const ranked = ['mod', 'arcane'].includes(it.cat) && it.mod?.rank;
    // unranked and max rank on their own rows, seller then buyer, instead of wrapping 3 + 1
    twoCol = !!ranked;
    const groups = ranked ? [['unranked · ', o => !o.r], [`rank ${it.mod.rank} · `, o => o.r === it.mod.rank]] : [['', () => true]];
    for (const [label, f] of groups) {
      const sell = orders.sell.filter(o => online(o) && f(o)).map(o => o.p);
      const buy = orders.buy.filter(o => online(o) && f(o)).map(o => o.p);
      if (!sell.length && !buy.length) continue;
      if (!label && sell.length) setSell = Math.min(...sell);
      cell(`${label}${isSet ? 'set · ' : ''}cheapest seller online`, sell.length ? price(plat(Math.min(...sell))) : '<span class="none">None online</span>');
      cell(`${label}best buy offer`, buy.length ? price(plat(Math.max(...buy))) : '<span class="none">No offers</span>');
      if (sell.length && buy.length && Math.max(...buy) > Math.min(...sell)) crossed = true;
    }
    if (crossed) notes.push('Best buy is above cheapest sell, so one listing is probably stale. Check warframe.market before you trade.');
  } else if (median) cell(isSet ? 'set' : it.cat === 'relic' ? 'relic' : 'daily average', price('≈' + plat(median.p)));

  // relic: average platinum per opening, Intact and Radiant, solo and in a squad of 4 (best of the four rewards)
  if (it.rewards?.some(r => r.m && p48.has(r.m))) {
    const worth = r => p48.get(r.m)?.p ?? 0;
    const [i1, r1, i4, r4] = [[0, 1], [3, 1], [0, 4], [3, 4]].map(([k, n]) => relicValue(it.rewards, worth, k, n));
    twoCol = true;
    cell('Intact · solo', price('≈' + plat(i1)));
    cell('Radiant · solo', price('≈' + plat(r1)));
    cell('Intact · squad of 4', price('≈' + plat(i4)));
    cell('Radiant · squad of 4', price('≈' + plat(r4)));
    const o = openFor(openFissures(), it.tier), k = o.own.length + o.omnia.length;
    const where = [o.own.length && `${o.own.length} ${esc(it.tier)}`, o.omnia.length && `${o.omnia.length} Omnia`].filter(Boolean).join(' and ');
    notes.push(`Average value of one opening. In a squad, everyone can take the best reward shown. Radiant costs 100 Void Traces${r1 - i1 >= 0.5 ? ` and adds about ${plat(r1 - i1)} solo` : ', for little gain solo'}.${k && !it.vaulted ? ` Open now in ${where} ${k === 1 ? 'fissure' : 'fissures'}: <a href="#/farm">see what to run</a>.` : ''}`);
  }

  // set or parts: waits until every part has a price, then answers once
  if (isSet) {
    const n = tradeParts.length;
    const trades = k => `${k} ${k === 1 ? 'trade' : 'trades'}`;
    const live = new Map();
    // one part at a time, to stay gentle on warframe.market (skipped when live prices are off)
    for (const [k, p] of liveOrders ? tradeParts.entries() : []) {
      render(`Checking live prices (${k} of ${n} parts)…`);
      const o = await loadOrders(p.m);
      if (view !== state.view) return;
      const sells = (o?.sell || []).filter(online).map(x => x.p);
      if (sells.length) {
        live.set(p.m, Math.min(...sells));
        const chip = root.querySelector(`.pp[data-p48="${CSS.escape(p.m)}"]`);
        if (chip) { chip.innerHTML = ppHTML(plat(live.get(p.m)), chip.dataset.ducats / live.get(p.m)); ducatNote(); }
      }
      if (!liveOrders) break;
      if (k < n - 1) await new Promise(r => setTimeout(r, 350));
    }
    if (setSell != null && live.size === n) {
      const sum = tradeParts.reduce((t, p) => t + live.get(p.m) * (p.qty || 1), 0);
      const diff = Math.round(setSell - sum), buy = crossed ? 'Probably buy' : 'Buy';
      cell(`parts · cheapest sellers · ${trades(n)}`, price(plat(sum)));
      notes.unshift(Math.abs(diff) < 3 ? '<b>About the same</b> either way.'
        : diff < 0 ? `<b>${buy} the set</b>, about ${plat(-diff)} less than the parts.`
        : `<b>${buy} the parts</b>, about ${plat(diff)} less than the set.`);
    } else if (median && tradeParts.every(p => p48.has(p.m))) {
      const sum = tradeParts.reduce((t, p) => t + p48.get(p.m).p * (p.qty || 1), 0);
      const diff = Math.round(median.p - sum);
      // live set orders are up, but a comparison needs every part: fall back to daily averages for both
      if (orders && !orders.missing) cell('set · daily average', price('≈' + plat(median.p)));
      cell(`parts · ${trades(n)}`, price('≈' + plat(sum)));
      const why = orders && !orders.missing && liveOrders ? (setSell == null ? ' No one is selling the set online.' : ' A part has no seller online.') : '';
      notes.unshift((Math.abs(diff) < 3 ? '<b>Usually about the same</b> either way.'
        : diff < 0 ? `<b>The set is usually cheaper</b>, by about ${plat(-diff)}.`
        : `<b>The parts are usually cheaper</b>, by about ${plat(diff)}.`) + why);
    }
  }

  if (!cells.length) {
    // nothing to show: the warframe.market button below the header has the listings
    const ans = box.parentElement;
    box.remove();
    if (!ans.children.length) ans.remove();
    return;
  }
  render();
}

function dmgHTML(dmg) {
  const total = Object.values(dmg).reduce((a, b) => a + b, 0) || 1;
  const e = Object.entries(dmg).sort((a, b) => b[1] - a[1]);
  const name = k => k[0].toUpperCase() + k.slice(1);
  return `<div class="label">Damage</div><div class="dmgbar" role="img" aria-label="${esc(e.map(([k, v]) => `${name(k)} ${v}`).join(', '))}">${e.map(([k, v]) => `<span style="flex:${v / total};background:${DMG_COLORS[k] || 'var(--faint)'}"></span>`).join('')}</div>
    <div class="dmglegend">${e.map(([k, v]) => `<span><i style="background:${DMG_COLORS[k] || 'var(--faint)'}"></i>${esc(name(k))}<b>${fmt(v)}</b></span>`).join('')}</div>`;
}

// phones: once the item header scrolls away, a slim bar under the search keeps the item name in view
let stickyObserver = null;
function watchStickyTitle() {
  stickyObserver?.disconnect();
  const bar = $('#detail .sticky-title'), head = $('#detail .marquee');
  if (!bar || !head || !phone()) return;
  stickyObserver = new IntersectionObserver(([e]) => {
    bar.style.top = `${topStuck()}px`;
    bar.classList.toggle('on', !e.isIntersecting && e.boundingClientRect.top < 0);
  });
  stickyObserver.observe(head);
}

function showDetail(html, title) {
  const el = $('#detail');
  el.innerHTML = html;
  el.hidden = false;
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  $('#live').hidden = true;
  $('#side').scrollTop = 0;
  document.title = title;
  $('#copy-link')?.addEventListener('click', e => {
    const b = e.currentTarget;
    navigator.clipboard?.writeText(location.href).then(() => {
      b.classList.add('done'); b.innerHTML = `${icon('check')} <span class="lbl-l">Link copied</span>`;
      b.setAttribute('aria-label', 'Link copied'); announce('Link copied');
      setTimeout(() => { b.classList.remove('done'); b.innerHTML = `${icon('link')} <span class="lbl-l">Copy link</span>`; b.setAttribute('aria-label', 'Copy link'); }, 1600);
    });
  });
}
// Close (and Esc) return to the list the page was opened from; a location page opened from an item goes back to it
const listHref = () => {
  const p = [state.q && `q=${encodeURIComponent(state.q)}`, state.cat !== 'all' && `c=${state.cat}`].filter(Boolean);
  return p.length ? `#/?${p.join('&')}` : '#/';
};
const listName = () => (state.q ? 'Results' : state.cat === 'all' ? 'All items' : CAT_LABEL[state.cat]);
const closeLink = from => (from
  ? `<a class="detail-close" href="#/i/${esc(from.id)}">${icon('back')} ${esc(from.n)}</a>`
  : `<a class="detail-close" data-list href="${esc(listHref())}"><span class="d">${icon('close')} Close</span><span class="m">${icon('back')} <span class="list-name">${esc(listName())}</span></span></a>`);
// the bar above an item or location. Wide screens: "Warframes / Rhino Prime" and Close, always in view; phones: the way back
const crumbs = (name, cat, from) => `<div class="crumbs"><nav class="trail" aria-label="You are here">${cat ? `<a href="#/?c=${esc(cat)}">${esc(CAT_LABEL[cat] || '')}</a>` : '<span>Drop locations</span>'}<span aria-hidden="true">/</span><b>${esc(name)}</b></nav>${closeLink(from)}</div>`;
// typing a new search while a page is open (desktop): Close and the phone title bar lead to the new results
function syncListLinks() {
  document.querySelectorAll('[data-list]').forEach(a => { a.href = listHref(); a.querySelector('.list-name')?.replaceChildren(listName()); });
}
// bring a marked row into view: the side panel scrolls on desktop, the page on a phone
function scrollToHit(hit) {
  requestAnimationFrame(() => {
    const side = $('#side');
    if (getComputedStyle(side).overflowY !== 'visible' && side.scrollHeight > side.clientHeight + 4) side.scrollTop = hit.offsetTop - 80;
    else window.scrollTo(0, hit.getBoundingClientRect().top + window.scrollY - topStuck() - 52);
  });
}

// ---------- location pages ----------
function fissureAt(base) {
  // "Venus/Fossa (Assassination)" ↔ fissure node "Fossa (Venus)"
  const m = base.match(/^([^/]+)\/([^(]+?)\s*\(/);
  if (!m) return null;
  const node = `${m[2].trim()} (${m[1].trim()})`;
  return (ws?.fissures || []).find(f => !f.expired && new Date(f.expiry) > Date.now() && f.node === node) || null;
}
async function renderLocation(slug, view, from) {
  showDetail(`${crumbs('Loading…', null, from)}<div class="card"><p class="muted" style="margin:0">Loading drops…</p></div>`, 'Framedex');
  let L;
  try { L = (await loadLocations())[slug]; } catch { L = null; }
  if (view !== state.view) return;
  if (!L) { showDetail(`${crumbs('Not found', null, from)}<div class="card"><h2>Location not found</h2><p class="muted" style="margin:0">Not in the drop data. Try searching for it.</p></div>`, 'Framedex'); return; }
  const mission = /\//.test(L.n);
  const fis = fissureAt(L.n);
  const groups = new Map(), seen = new Set();
  for (const e of L.e) {
    // the drop data can list one reward under two items ("Carmine Penta Blueprint" under Penta too); show it once
    const k = e[4] || '', key = `${k}|${e[1]}|${e[2]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  // only endless missions cycle A, A, B, C; caches and bounties use their rotations differently
  const endless = /\((?!Mobile Defense)[^)]*(Survival|Defense|Excavation|Interception|Disruption|Defection|Salvage|Flood|Cascade|Armageddon|Alchemy)/.test(L.n);
  const ids = new Set(L.e.map(e => e[0]));
  // locations use violet: cyan is reserved for "live"
  const html = [`${crumbs(L.n, null, from)}<div class="card marquee" style="--hue:var(--violet)">
    <div class="hero">${`<span class="thumb lg glyph">${icon('pin')}</span>`}<div><h2>${esc(L.n)}</h2>
    <div class="sub">${mission ? 'Mission' : 'Enemy or activity'} · ${fmt(seen.size)} ${seen.size === 1 ? 'drop' : 'drops'} from ${fmt(ids.size)} ${ids.size === 1 ? 'item' : 'items'}${groups.size > 1 && endless ? ' · rotations A, A, B, C' : ''}</div>
    ${fis ? `<div class="tags"><a class="badge live" href="#/farm">${icon('bolt')}${esc(fis.tier)} fissure here now${fis.isHard ? ' · Steel Path' : ''}</a></div>` : ''}</div></div></div>`];
  for (const [rot, list] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    // a rarity every row shares says nothing; it's shown only where it tells drops apart
    const mixed = new Set(list.map(e => e[3])).size > 1;
    html.push(`<div class="card"><h2>${rot ? `Rotation ${esc(rot)}` : 'Drops'} <small>${list.length} ${list.length === 1 ? 'drop' : 'drops'}</small></h2><ul class="drops flat">
      ${list.map(([id, label, ch, r]) => { const it = state.byId.get(id); return `<li${from && id === from.id ? ' class="hit"' : ''}><span class="loc">${it ? `<a href="#/i/${esc(id)}">${esc(label)}</a>` : esc(label)}${r && mixed ? ` <span class="r-${esc(r)} rar">${esc(r)}</span>` : ''}</span><span class="ch"><b>${ch}%</b></span></li>`; }).join('')}
    </ul></div>`);
  }
  showDetail(html.join(''), `${L.n} · Framedex`);
  // opened from an item: its drop here is marked and brought into view
  const hit = $('#detail li.hit');
  if (hit) scrollToHit(hit);
}

// ---------- relic value: refinement, squad and currency ----------
// A relic holds three common, two uncommon and one rare reward. The game's chances per rarity at each refinement:
const REFINES = ['Intact', 'Exceptional', 'Flawless', 'Radiant'];
const TRACES = [0, 25, 50, 100]; // Void Traces it costs to refine an Intact relic
const REFINE_CH = { Common: [25.33, 23.33, 20, 16.67], Uncommon: [11, 13, 17, 20], Rare: [2, 4, 6, 10] };
// the item data mislabels relic rewards, so rarity comes from the Intact chance (25.33% common, 11% uncommon, 2% rare)
const rewardRarity = r => (r.ch >= 20 ? 'Common' : r.ch >= 5 ? 'Uncommon' : 'Rare');
const chanceAt = (r, k) => (k === 0 ? r.ch : k === 3 && r.chR != null ? r.chR : REFINE_CH[rewardRarity(r)][k]);
// Average value of one opening. In a squad, each player opens the same relic and anyone can take the best of the
// rewards shown, so the value is the average of the best of n openings:
// P(the best is reward i) = (1 − chance of anything better)^n − (1 − chance of anything better − chance of i)^n
function relicValue(rewards, valueOf, refine = 0, squad = 1) {
  const rows = rewards.map(r => ({ p: chanceAt(r, refine) / 100, v: valueOf(r) })).sort((a, b) => b.v - a.v);
  if (squad <= 1) return rows.reduce((t, x) => t + x.p * x.v, 0);
  let better = 0, total = 0;
  for (const x of rows) {
    total += x.v * ((1 - better) ** squad - Math.max(0, 1 - better - x.p) ** squad);
    better += x.p;
  }
  return total;
}
// ducats for a relic reward: the matching prime part ("X Chassis Blueprint" reward ↔ "X Chassis" part)
const rewardDucats = x => (x.id && state.byId.get(x.id)?.parts?.find(p => partBase(p.n) === partBase(x.n))?.ducats) || 0;

// Farm now settings, kept between visits
const FARM_KEY = 'framedex-farm';
const farmPrefs = (() => {
  try { const p = JSON.parse(localStorage.getItem(FARM_KEY) || '{}'); return { refine: REFINES[p.refine] ? p.refine : 0, squad: p.squad === 4 ? 4 : 1, by: p.by === 'ducats' ? 'ducats' : 'plat' }; }
  catch { return { refine: 0, squad: 1, by: 'plat' }; }
})();
const saveFarmPrefs = () => { try { localStorage.setItem(FARM_KEY, JSON.stringify(farmPrefs)); } catch { /* storage blocked */ } };

// ---------- farm now ----------
async function renderFarm(view, quiet = false) {
  if (!quiet) showDetail(`<div class="card"><h2 class="page-title">Farm now</h2><p class="muted">Loading live missions and prices…</p></div>`, 'Farm now · Framedex');
  const p48 = await load48();
  if (!ws) await liveReady;
  if (view !== state.view) return;
  const tiers = openFissures();
  const relics = state.items.filter(i => i.cat === 'relic' && !i.vaulted && i.rewards?.length);
  const havePrices = p48.size > 0;
  // scores follow the settings: refinement, solo or squad of 4, platinum or ducats (ducats when prices didn't load)
  const { refine, squad } = farmPrefs;
  const byDucats = farmPrefs.by === 'ducats' || !havePrices;
  const valueOf = byDucats ? rewardDucats : x => p48.get(x.m)?.p ?? 0;

  // per open tier: its relics ranked by value, and its fissures (closing soonest first); Omnia fissures take any relic.
  // Tiers keep the game's order (Lith to Omnia), so each one is where it was on the last visit
  const score = v => (byDucats ? `≈${Math.round(v)}d` : `≈${plat(v)}`);
  const topReward = r => [...r.rewards].sort((a, b) => valueOf(b) - valueOf(a))[0];
  const ranked = relics.map(r => ({ r, v: relicValue(r.rewards, valueOf, refine, squad) })).sort((a, b) => b.v - a.v);
  const tierRows = TIERS.map(tier => {
    const t = tiers.get(tier);
    if (!t || !(t.normal.length + t.hard.length + t.storm.length)) return null;
    const list = [...t.normal, ...t.hard, ...t.storm].sort((a, b) => new Date(a.expiry) - new Date(b.expiry));
    const best = ranked.filter(({ r }) => tier === 'Omnia' || r.tier === tier);
    // the fissure to recommend: a normal one with the most time left, else Steel Path
    const runIn = [...t.normal].sort((a, b) => new Date(b.expiry) - new Date(a.expiry))[0] || [...t.hard].sort((a, b) => new Date(b.expiry) - new Date(a.expiry))[0];
    return { tier, t, list, best, runIn };
  }).filter(Boolean);

  // a jump row: every open tier and how many fissures it has, one tap from its board
  const jump = tierRows.length > 1 ? `<nav class="jump" aria-label="Fissure tiers">${tierRows.map(({ tier, list }) =>
    `<button type="button" data-jump="${esc(tier)}"><span class="hue" style="--hue:${TIER_HUE[tier]}"></span>${esc(tier)} <b>${list.length}</b></button>`).join('')}</nav>` : '';
  // settings: what a score means, changed in place and remembered
  const seg = (key, opts, label) => `<span class="seg" role="group" aria-label="${label}">${opts.map(([v, t]) =>
    `<button type="button" data-farm="${key}:${v}" aria-pressed="${String(farmPrefs[key]) === String(v)}">${t}</button>`).join('')}</span>`;
  const unit = byDucats ? 'ducats' : 'platinum';
  const what = `${REFINES[refine]} opening${squad === 4 ? ', taking the best of a squad of 4' : ''}`;
  const settings = `<div class="farm-set">
      ${seg('refine', REFINES.map((t, k) => [k, t]), 'Refinement')}
      ${seg('squad', [[1, 'Solo'], [4, 'Squad of 4']], 'Squad')}
      ${havePrices ? seg('by', [['plat', 'Platinum'], ['ducats', 'Ducats']], 'Value in') : ''}</div>`;
  const how = `<details class="how"><summary>How scores work</summary>
      <p>Solo: each reward’s chance times its value, added up. That’s the average you get from one opening.</p>
      <p>Squad of 4: four players open the same relic and each can take any reward shown, so the score is the average value of the best of the four.</p>
      <p>Refining raises the odds of the uncommon and rare rewards, for Void Traces: Exceptional 25, Flawless 50, Radiant 100.</p>
      <p>${byDucats ? 'Ducats: what each part trades for at a relay’s ducat kiosk, to spend at Baro Ki’Teer.' : `Prices: warframe.market daily averages${priceDay ? ` of ${fmtDay(priceDay)}` : ''}. Untradable rewards like Forma count as 0.`}</p></details>`;
  const html = [`<div class="card marquee" style="--hue:var(--violet)"><h2 class="page-title">Farm now</h2>
    <p class="sub" style="margin:8px 0 0;max-width:62ch">${havePrices || byDucats ? `Average ${unit} per ${what}${havePrices ? '' : '.'}` : ''}${!havePrices ? ' Prices didn’t load, so scores are in ducats.' : ''}</p>${settings}${how}${jump}</div>`];

  // the answer first: the three best relics you can open right now, and where (its own tier's fissure before an Omnia one)
  const seenRelic = new Set();
  const lead = tierRows.filter(x => x.runIn).flatMap(x => x.best.slice(0, 3).map(b => ({ ...b, x })))
    .sort((a, b) => b.v - a.v || (a.x.tier === 'Omnia') - (b.x.tier === 'Omnia'))
    .filter(({ r }) => !seenRelic.has(r.id) && seenRelic.add(r.id)).slice(0, 3);
  if (lead.length) {
    html.push(`<div class="card"><h2>Best relics right now</h2>${hiscore(lead.map(({ r, v, x }) => ({
      tag: r.tier, tier: r.tier, name: `<a href="#/i/${esc(r.id)}">${esc(r.n)}</a>`,
      sub: [x.tier === 'Omnia' ? 'Omnia fissure' : '', fisMission(x.runIn), fisWhere(x.runIn), x.runIn.isHard ? 'Steel Path' : '', `${cd(x.runIn.expiry)} left`].filter(Boolean).join(' · '), score: score(v),
    })), 'ranked')}</div>`);
  } else {
    // no fissure to open a relic in (none open, or the game data is old): still answer with the best relics by value
    const why = !ws ? 'Live game data didn’t load.'
      : wsStale() ? `Game data is from ${ago(wsAge())}, so fissures are hidden until it updates.`
      : 'No fissures are open right now.';
    const boards = ['Lith', 'Meso', 'Neo', 'Axi'].map(tier => {
      const rows = ranked.filter(({ r }) => r.tier === tier).slice(0, 3);
      return rows.length ? `<div class="label"><span class="hue" style="--hue:${TIER_HUE[tier]}"></span>${tier}</div>${hiscore(rows.map(({ r, v }) => ({ tag: tier, tier, name: `<a href="#/i/${esc(r.id)}">${esc(r.n)}</a>`, sub: `best: ${esc(topReward(r).n)}`, score: score(v) })), 'ranked notag')}` : '';
    }).join('');
    html.push(`<div class="card"><h2>High scores <small>best unvaulted relics by tier</small></h2>
      <p class="note" style="margin-top:0">${why}</p>${boards}</div>`);
  }

  // the wishlist card is always on the page, so "Farm my wishlist" never lands on nothing;
  // with nothing to farm it waits at the bottom instead of pushing the tier boards down
  const wishRows = wishFarmRows(tiers);
  const vaultedWish = [...wish].map(id => state.byId.get(id)).filter(it => it?.vaulted);
  const wishCard = `<div class="card"><h2>For your wishlist <small>parts you can farm now</small></h2>
    ${wishRows.length ? hiscore(wishRows) : wish.size
      ? `<p class="muted" style="margin:0">Nothing on your wishlist has a fissure open.${vaultedWish.length ? ` ${(() => {
        const names = vaultedWish.slice(0, 3).map(it => `<a href="#/i/${esc(it.id)}">${esc(it.n)}</a>`), extra = vaultedWish.length - 3;
        return extra > 0 ? `${names.join(', ')} and ${extra} more` : andList(names);
      })()} ${vaultedWish.length === 1 ? 'is' : 'are'} vaulted: trade for ${vaultedWish.length === 1 ? 'it' : 'them'}.` : ''}</p>`
      : '<p class="muted" style="margin:0">Your wishlist is empty.</p>'}<p class="note"><a href="#/wishlist">Open your wishlist</a></p></div>`;
  if (wishRows.length) html.push(wishCard);

  // each tier: top three relics and the next three fissures, the rest behind "show more"
  const more = (rows, cls, n) => (rows.length > 3 ? `<details class="more-list"><summary>${rows.length - 3} more ${rows.length - 3 === 1 ? n.replace(/s$/, '') : n}</summary>${hiscore(rows.slice(3), cls)}</details>` : '');
  const boards = tierRows.map(({ tier, t, list, best }) => {
    const counts = [t.normal.length && `${t.normal.length} normal`, t.hard.length && `${t.hard.length} Steel Path`, t.storm.length && `${t.storm.length} Void Storm`].filter(Boolean).join(' · ');
    // Omnia boards mix tiers, so their rows keep the tier tag
    const cls = tier === 'Omnia' ? '' : 'notag';
    const relicRows = best.slice(0, 8).map(({ r, v }) => ({ tag: r.tier, tier: r.tier, name: `<a href="#/i/${esc(r.id)}">${esc(r.n)}</a>`, sub: `best: ${esc(topReward(r).n)}`, score: score(v) }));
    const fisRows = list.map(fisRow);
    return `<div class="card" data-tier="${esc(tier)}" tabindex="-1"><h2><span><span class="hue" style="--hue:${TIER_HUE[tier]}"></span>${esc(tier)} fissures</span> <small>${counts}</small></h2>
      ${relicRows.length ? `<div class="label" style="margin-top:0">High scores</div>${hiscore(relicRows.slice(0, 3), `ranked ${cls}`)}${more(relicRows, cls, 'relics')}`
        : (tier === 'Requiem' ? '' : `<p class="note" style="margin-top:0">No unvaulted ${esc(tier)} relics in the data.</p>`)}
      <div class="label">Open now</div>${hiscore(fisRows.slice(0, 3), 'notag')}${more(fisRows, 'notag', 'fissures')}</div>`;
  });
  if (boards.length) html.push(`<div class="farm-grid">${boards.join('')}</div>`);
  if (!wishRows.length) html.push(wishCard);

  const inv = uniqueInvasions(ws?.invasions);
  if (inv.length) html.push(`<div class="card"><h2>Invasions <small>${inv.length} active</small></h2><ul class="list">${inv.map(i => {
    const rw = side => (side?.reward?.countedItems || []).map(c => `${c.count > 1 ? c.count + '× ' : ''}${nameLink(c.type)}`).join(', ');
    const a = rw(i.attacker), d = rw(i.defender);
    return `<li><b>${esc(i.desc)}</b> <span class="node">${esc(i.node)}</span><div class="sub">${[a, d].filter(Boolean).join(' <span class="muted">or</span> ') || '<span class="muted">Credits only</span>'}</div></li>`;
  }).join('')}</ul></div>`);

  // a settings change swaps the content without the entrance animation or a jump to the top
  if (quiet) $('#detail').innerHTML = html.join('');
  else showDetail(html.join(''), 'Farm now · Framedex');
}

// the world state sometimes lists the same invasion twice; show each once
function uniqueInvasions(list) {
  const seen = new Set();
  return (list || []).filter(i => !i.completed && !seen.has(`${i.desc}|${i.node}`) && seen.add(`${i.desc}|${i.node}`));
}

// ---------- fissure rows, wishlist, clan ----------
function fisRow(f) {
  const kind = f.isHard ? 'Steel Path' : f.isStorm ? 'Void Storm' : '';
  return { tag: f.tier, tier: f.tier, name: fisMission(f), sub: [fisWhere(f), kind].filter(Boolean).join(' · '), score: cd(f.expiry) };
}

// wishlist parts whose relics have a fissure of their tier open right now
function wishFarmRows(tiers) {
  const rows = [];
  for (const id of wish) {
    const it = state.byId.get(id);
    if (!it) continue;
    for (const p of it.parts || []) for (const d of p.drops || []) {
      if (!d.id || d.vaulted) continue;
      const tier = relicTier(d.l), k = openCount(tiers, tier);
      if (!k) continue;
      rows.push({ tag: tier, tier, name: `<a href="#/i/${esc(d.id)}">${esc(d.l)}</a>`, sub: `${esc(p.n)} · ${d.ch}% at Intact`, score: `${k} ${k === 1 ? 'fissure' : 'fissures'}`, cls: 'cool', ch: d.ch });
    }
  }
  return rows.sort((a, b) => b.ch - a.ch).slice(0, 8);
}

function wishButton(it) {
  const on = wish.has(it.id);
  return `<button class="btn ${on ? 'on' : 'primary'}" type="button" data-wish="${esc(it.id)}" aria-pressed="${on}">${icon('heart')} <span class="lbl-l">${on ? 'On your wishlist' : 'Add to wishlist'}</span><span class="lbl-s">${on ? 'Saved' : 'Wishlist'}</span></button>`;
}
// read out to screen readers only, for changes that are already visible on screen (e.g. "Link copied" on a button)
function announce(text) {
  let el = $('#announce');
  if (!el) { el = document.createElement('div'); el.id = 'announce'; el.className = 'sr-only'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.textContent = '';
  setTimeout(() => { el.textContent = text; }, 50);
}
// a short-lived message at the bottom of the screen, with an optional action (e.g. Undo)
let toastTimer = null;
function toast(text, actionLabel, onAction) {
  let el = $('#toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.append(el); }
  el.innerHTML = `<span>${esc(text)}</span>${actionLabel ? `<button type="button">${esc(actionLabel)}</button>` : ''}`;
  el.classList.add('on');
  el.querySelector('button')?.addEventListener('click', () => { el.classList.remove('on'); onAction?.(); }, { once: true });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 6000);
}

function toggleWish(id, btn) {
  if (wish.has(id)) wish.delete(id); else wish.add(id);
  saveWish();
  if (btn) btn.outerHTML = wishButton(state.byId.get(id));
  const row = document.querySelector(`.row[href="#/i/${CSS.escape(id)}"] .row-tags`);
  if (row) row.innerHTML = `${wish.has(id) ? `<span class="wish-dot" title="On your wishlist">${icon('heart')}</span>` : ''}${statusBadge(state.byId.get(id))}`;
}

let clanPromise = null;
const loadClan = () => (clanPromise ||= fetch('clan.json').then(r => (r.ok ? r.json() : {})).catch(() => ({})));

async function renderClan(view) {
  const clan = await loadClan();
  if (view !== state.view) return;
  const html = [`<div class="card marquee" style="--hue:var(--violet)">
    <div class="hero"><img class="thumb lg clan-mark" src="mark.svg" alt=""><div><h2>${esc(clan.name || 'Planarcadia')}</h2>
    <div class="sub">${esc(clan.tagline || 'Warframe clan · Framedex is our lookup tool')}</div></div></div></div>`];
  // the owner fills these in public/clan.json; until then the gaps are marked, not hidden
  html.push(`<div class="card"><h2>About the clan</h2>
    ${clan.about ? `<p class="desc" style="margin-top:0">${esc(clan.about)}</p>` : '<p class="desc nodename" style="margin-top:0">Clan description: waiting on the clan owner.</p>'}
    ${clan.discord
      ? `<div class="actions"><a class="btn primary" href="${esc(clan.discord)}" target="_blank" rel="noopener">${icon('discord')} Join our Discord</a></div>`
      : '<p class="note">Ask in clan chat for the Discord invite.</p>'}</div>`);
  showDetail(html.join(''), `${clan.name || 'Planarcadia'} clan · Framedex`);
}

// the wishlist: yours, and a clanmate's when the link carries one (#/wishlist?w=…, or the older #/clan?w=…)
function renderWishlist() {
  const shared = (location.hash.match(/[?&]w=([^&]+)/) || [])[1];
  const sharedIds = shared ? decodeURIComponent(shared).split(',').filter(id => state.byId.has(id)) : [];
  const listHTML = (ids, removable) => ids.length ? `<ul class="wish-list">${ids.map(id => {
    const it = state.byId.get(id);
    const why = FOUNDERS.has(it.n) ? 'Founders only · can’t be traded'
      : isPrimed(it) ? 'Baro Ki’Teer or trade'
      : it.vaulted ? 'Vaulted · trade for it'
      : it.prime ? 'Unvaulted · farm its relics'
      : it.cat === 'mod' || it.cat === 'arcane' ? 'Drops or trade' : 'See how to get it';
    return `<li>${img(it.img, 'thumb sm')}<span><a href="#/i/${esc(id)}">${esc(it.n)}</a><span class="why">${why}</span></span>
      ${removable ? `<button class="icon-btn" type="button" data-unwish="${esc(id)}" aria-label="Remove ${esc(it.n)} from wishlist">${icon('close')}</button>` : '<span></span>'}</li>`;
  }).join('')}</ul>` : '';

  const html = ['<h2 class="page-title">Wishlist</h2>'];
  if (sharedIds.length) {
    html.push(`<div class="card"><h2>A clanmate’s wishlist <small>${sharedIds.length} ${sharedIds.length === 1 ? 'item' : 'items'}</small></h2>${listHTML(sharedIds, false)}
      <div class="actions"><button class="btn primary" type="button" id="wish-import">${icon('heart')} Add all to my wishlist</button></div></div>`);
  }
  const mine = [...wish].filter(id => state.byId.has(id));
  html.push(`<div class="card"><h2>Your wishlist <small>${mine.length} ${mine.length === 1 ? 'item' : 'items'} · saved on this device</small></h2>
    ${mine.length ? listHTML(mine, true) : '<p class="muted" style="margin:0">Nothing saved yet. Press “Add to wishlist” on any item, and Farm now shows which of its relics you can open.</p><div class="actions"><a class="btn primary" href="#/">Browse items</a></div>'}
    ${mine.length ? `<div class="actions"><button class="btn primary" type="button" id="wish-share">${icon('share')} <span>Copy link for the clan</span></button><a class="btn" href="#/farm">${icon('bolt')} Farm my wishlist</a></div>` : ''}</div>`);
  showDetail(html.join(''), 'Wishlist · Framedex');

  $('#wish-share')?.addEventListener('click', e => {
    const b = e.currentTarget;
    const url = `${location.origin}${location.pathname}#/wishlist?w=${encodeURIComponent([...wish].join(','))}`;
    navigator.clipboard?.writeText(url).then(() => {
      b.classList.add('done'); b.innerHTML = `${icon('check')} <span>Copied. Paste it in clan chat.</span>`; announce('Link copied. Paste it in clan chat.');
      setTimeout(() => { b.classList.remove('done'); b.innerHTML = `${icon('share')} <span>Copy link for the clan</span>`; }, 2500);
    });
  });
  $('#wish-import')?.addEventListener('click', () => { sharedIds.forEach(id => wish.add(id)); saveWish(); renderWishlist(); });
}

// ---------- trackers: mastery (on this device) and shared Dojo decoration lists ----------
// the page's code and data load only when it's opened, so the rest of the site stays as quick as before
let trackersData = null;
async function renderTrack(tab, view) {
  showDetail('<h2 class="page-title">Trackers</h2><div class="card"><p class="muted" style="margin:0">Loading…</p></div>', 'Trackers · Framedex');
  try {
    trackersData ||= fetch('data/trackers.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
    const [mod, data] = await Promise.all([import('./trackers.js'), trackersData]);
    if (view !== state.view) return;
    await mod.render(tab, {
      data, esc, fmt, norm, icon, img, coll, showDetail, toast, announce,
      isCurrent: () => view === state.view, rerender: () => renderTrack(tab, state.view),
    });
  } catch (err) {
    trackersData = null;
    if (view === state.view) showDetail(`<h2 class="page-title">Trackers</h2><div class="card"><p style="margin:0">The trackers didn’t load (${esc(err.message)}). Check your connection and try again.</p></div>`, 'Trackers · Framedex');
  }
}

// ---------- routing ----------
// Live now, Farm now, Wishlist and Clan fill the page; items and locations open beside the list (on phones, instead of it)
const FULL = new Set(['live', 'farm', 'wishlist', 'clan', 'track']);
const fullPage = k => FULL.has(k) || /^live:/.test(k || '');
const listShown = () => !state.current || (!phone() && !fullPage(state.current));
// where each visited page was scrolled to, so going back returns to the same spot
const places = new Map();
let placeKey = null, lastHash = null;
function route() {
  const listWasShown = listShown(), prev = state.current, moved = lastHash != null && lastHash !== location.hash;
  if (placeKey) places.set(placeKey, [window.scrollY, $('#side').scrollTop]);
  if (listWasShown) state.listY = window.scrollY;
  // a new page has no key yet; one reached with Back or Forward brings its own
  placeKey = history.state?.k;
  if (!placeKey) history.replaceState({ k: placeKey = `${Date.now()}-${state.view}` }, '');
  const place = places.get(placeKey);
  lastHash = location.hash;
  state.view++;
  const h = location.hash;
  let m;
  const item = (m = h.match(/^#\/i\/([^?]+)/)) && state.byId.get(decodeURIComponent(m[1]));
  const part = item && (h.match(/[?&]part=([^&]+)/) || [])[1];
  const loc = (m = h.match(/^#\/loc\/(.+)$/)) && decodeURIComponent(m[1]);
  const topic = (m = h.match(/^#\/live\/(\w+)/)) && LIVE_PAGES.has(m[1]) && m[1];
  const live = !topic && /^#\/live([?/]|$)/.test(h);
  const farm = h === '#/farm';
  const wishes = /^#\/wishlist(\?|$)/.test(h) || /^#\/clan\?(.*&)?w=/.test(h); // older shared wishlists are #/clan?w=…
  const clan = !wishes && /^#\/clan(\?|$)/.test(h);
  // Trackers: #/track/mastery (the default) or #/track/dojo?l=list&k=edit-key
  const track = (m = h.match(/^#\/track(?:\/(\w+))?(?:[?]|$)/)) && (m[1] === 'dojo' ? 'dojo' : 'mastery');
  const page = item || loc || topic || farm || wishes || clan || track;
  // the item page this one was opened from, so a location page can lead back to it
  const prevItem = state.current && state.byId.get(state.current);
  state.current = item ? item.id : loc ? 'loc:' + loc : topic ? 'live:' + topic : live ? 'live' : farm ? 'farm' : wishes ? 'wishlist' : clan ? 'clan' : track ? 'track' : null;
  document.body.classList.toggle('item', !!page);
  document.body.classList.toggle('full', fullPage(state.current));
  document.body.classList.toggle('live', live);
  document.body.classList.toggle('narrow', !!(wishes || clan || topic));
  // the menu always marks a section; an item or location belongs to Items
  const section = topic ? '#/live' : FULL.has(state.current) ? `#/${state.current}` : '#/';
  document.querySelectorAll('.nav a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') !== section ? 'false' : item || loc || topic ? 'true' : 'page'));
  document.querySelectorAll('.row[aria-current]').forEach(r => r.removeAttribute('aria-current'));
  if (item) document.querySelector(`.row[data-id="${CSS.escape(item.id)}"]`)?.setAttribute('aria-current', 'true');
  if (loc) document.querySelector(`.row[href="#/loc/${CSS.escape(loc)}"]`)?.setAttribute('aria-current', 'true');
  let done, prices;
  if (item) {
    prices = renderDetail(item);
    // came from a part search: jump to that part and mark it
    const hit = part && $('#detail').querySelector(`.part[data-part="${CSS.escape(decodeURIComponent(part))}"]`);
    if (hit) {
      hit.classList.add('hit');
      hit.querySelector('details')?.setAttribute('open', '');
      // on a phone the sticky title keeps the item name in view
      scrollToHit(hit);
    }
  }
  else if (loc) done = renderLocation(loc, state.view, prevItem || null);
  else if (topic) done = renderLivePage(topic, state.view);
  else if (farm) done = renderFarm(state.view);
  else if (wishes) renderWishlist();
  else if (clan) done = renderClan(state.view);
  else if (track) done = renderTrack(track, state.view);
  else {
    $('#detail').hidden = true;
    $('#live').hidden = false;
    $('#side').scrollTop = 0;
    document.title = live ? 'Live now · Framedex' : 'Framedex by Planarcadia · Warframe fan wiki and trackers';
    // the search and category live in the link (#/?q=…&c=…), so back, reload and shared links keep them
    if (h.startsWith('#/?')) {
      const q = decodeURIComponent((h.match(/[?&]q=([^&]*)/) || [])[1] || '').replace(/\+/g, ' ');
      const c = (h.match(/[?&]c=(\w+)/) || [])[1], cat = CAT_LABEL[c] ? c : 'all';
      if (q !== state.q || cat !== state.cat) {
        $('#q').value = q; state.q = q; state.cat = cat;
        markCat();
        if (state.items.length) applyFilters();
      }
    } else if (!live) syncSearchURL();
  }
  // a strip item opens the live page at its card (#/live?s=sortie)
  const sec = live && (h.match(/^#\/live\?s=(\w+)/) || [])[1];
  // Back returns to the same spot, the list reopens where you left it, and a new page starts at its top
  const view = state.view;
  const settle = () => {
    if (view !== state.view || sec || part) return;
    if (listShown()) { if (!listWasShown) window.scrollTo(0, state.listY); }
    else window.scrollTo(0, place ? place[0] : 0);
    if (place) $('#side').scrollTop = place[1];
  };
  Promise.resolve(done).then(() => { settle(); if (sec && view === state.view) jumpToLive(sec); });
  // an item's prices fill in a moment later and push the page down: put it back once more, unless that took long enough to start reading
  const t0 = Date.now();
  if (place) prices?.then(() => { if (Date.now() - t0 < 600) settle(); });
  // keyboard and screen reader users carry on from the page that opened, or from the row they came from
  if (moved && document.activeElement !== $('#q')) {
    const to = page ? $('#detail') : live ? $('#live') : prev && document.querySelector(`.row[data-id="${CSS.escape(prev)}"]`);
    if (to) to.focus({ preventScroll: true });
  }
}
// keep the home link in step with the search box (no history entry per keystroke)
function syncSearchURL() {
  if (state.current) return;
  const want = listHref();
  if (location.hash !== want && !(want === '#/' && !location.hash)) { history.replaceState(history.state, '', want); lastHash = want; }
}

// ---------- live pages: one page per world or activity (#/live/duviri) — what's on, what's next, what it's good for ----------
// Cycle lengths, mood order and what each state changes: Warframe Wiki, checked December 2026.
// Earth's forest missions have shared Cetus's clock since Update 38.5; the feed's own Earth timer still runs the old 4 hours, so it isn't used.
const names = xs => andList(xs.map(nameLink));
const WORLDS = {
  cetus: { name: 'Cetus', place: 'Plains of Eidolon, Earth', feed: 'cetusCycle', order: { day: 100, night: 50 },
    does: {
      day: () => ['Grineer patrol the Plains, and the Eidolons stay away', 'Day fish: Mawfish, Khut-Khut, Yogwun and Tralok', 'Sunlight plants: Threshcone, Dragonlily and Jadeleaf'],
      night: () => ['Eidolons rise: Teralyst, Gantulyst and Hydrolyst', 'Night fish: Norg, Cuthol and Glappid', 'Moonlight plants, and Vasca Kavats'],
    },
    note: 'Earth’s forest missions run on this same clock.', drops: /^Earth\/Cetus|^Eidolon (?!.*Capture)/ },
  vallis: { name: 'Orb Vallis', place: 'Fortuna, Venus', feed: 'vallisCycle', order: { warm: 20 / 3, cold: 20 },
    does: {
      warm: () => ['Warm fish: Eye-Eye, Echowinder, Longwinder, Brickie and Kriller'],
      cold: () => ['Cold fish: Tink, Sapcaddy, Recaster and the rare Tromyzon'],
    },
    note: 'The temperature also decides which animals you can track. Scrubber, Mirewinder, Charamote and Synathid swim in both.', drops: /^Venus\/Orb Vallis|^Orb Vallis -|^Exploiter Orb$|^Profit-Taker$/ },
  cambion: { name: 'Cambion Drift', place: 'Necralisk, Deimos', feed: 'cambionCycle', order: { fass: 100, vome: 50 },
    does: {
      fass: () => ['More Infested about. Blue Vome Residue speeds you up and heals you', 'Fish: Cryptosuctus and Ostimyr', 'Rare animals: Panzer Vulpaphyla, Pharaoh Predasite, Viscid Avichaea and Vaporous Undazoa'],
      vome: () => ['Fewer Infested about. Red Fass Residue slows you a little', 'Fish: Lobotriscid, Glutinox, Aquapulmo and Myxostomata', 'Rare animals: Crescent Vulpaphyla, Medjay Predasite, Sporule Avichaea and Howler Undazoa'],
    },
    note: 'Fass runs while it’s day on the Plains of Eidolon, Vome while it’s night. The residue an Isolation Vault asks for also depends on which is up.', drops: /^Deimos\/Cambion Drift|^Necramech/ },
  duviri: { name: 'Duviri', place: 'The mood of the Duviri Paradox', feed: 'duviriCycle', order: { joy: 120, anger: 120, envy: 120, sorrow: 120, fear: 120 },
    does: {
      joy: () => ['Enemies carry Void damage', 'Open: Archarbor and the Amphitheater'],
      anger: () => ['Enemies carry Heat damage', 'Open: Kullervo’s Hold and the Amphitheater'],
      envy: () => ['Enemies carry Toxin damage', 'Open: Archarbor and the Amphitheater'],
      sorrow: () => ['Enemies carry Cold damage', 'Open: Kullervo’s Hold and Archarbor'],
      fear: () => ['Enemies carry Electricity damage', 'Open: Kullervo’s Hold and the Amphitheater'],
    },
    noteHTML: () => `Kullervo and his ${nameLink('Kullervo’s Bane')} are only there in Anger, Sorrow and Fear. Looking for Incarnons? See <a href="#/live/circuit">the Circuit</a>.`, drops: /^Duviri (?!Circuit)|^Kullervo's Hold$/ },
  zariman: { name: 'Zariman', place: 'Zariman Ten Zero', feed: 'zarimanCycle', order: { corpus: 150, grineer: 150 },
    does: {
      corpus: () => ['Missions and bounties pit you against the Corpus'],
      grineer: () => ['Missions and bounties pit you against the Grineer'],
    },
    note: 'All Zariman missions share one faction, picked again every 2h 30m. The times above assume the two take turns.', drops: /^Zariman/ },
};
// weekly rotations, in order. What comes next is only shown while this week's choices match a week here exactly
const FRAME_WEEKS = ['Excalibur, Trinity, Ember', 'Loki, Mag, Rhino', 'Ash, Frost, Nyx', 'Saryn, Vauban, Nova', 'Nekros, Valkyr, Oberon', 'Hydroid, Mirage, Limbo', 'Mesa, Chroma, Atlas', 'Ivara, Inaros, Titania', 'Nidus, Octavia, Harrow', 'Gara, Khora, Revenant', 'Garuda, Baruuk, Hildryn'].map(s => s.split(', '));
const INCARNON_WEEKS = ['Braton, Lato, Skana, Paris, Kunai', 'Boar, Gammacor, Angstrum, Gorgon, Anku', 'Bo, Latron, Furis, Furax, Strun', 'Lex, Magistar, Boltor, Bronco, Ceramic Dagger', 'Torid, Dual Toxocyst, Dual Ichor, Miter, Atomos', 'Ack & Brunt, Soma, Vasto, Nami Solo, Burston', 'Zylok, Sibear, Dread, Despair, Hate', 'Dera, Sybaris, Cestra, Sicarus, Okina', 'Vectis, Stug, Ballistica, Destreza, Obex'].map(s => s.split(', '));
const ARCHON_WEEKS = ['Archon Boreal', 'Archon Amar', 'Archon Nira'];
const DAY = 86400e3, WEEK = 7 * DAY;
const weeksAfter = (weeks, now, n) => {
  const same = w => w.length === now.length && now.every(x => w.includes(x)), at = weeks.findIndex(same);
  return at < 0 ? [] : Array.from({ length: n }, (_, k) => weeks[(at + 1 + k) % weeks.length]);
};

// moves worlds whose state has run out on to the one they're in now, so their timers never wait for the game data
function rollWorlds() {
  let moved = false;
  for (const w of Object.values(WORLDS)) {
    if (!(new Date(ws?.[w.feed]?.expiry) <= Date.now())) continue;
    const [now] = timeline(w, 0);
    if (now) { ws[w.feed] = { ...ws[w.feed], state: now.state, expiry: new Date(now.end).toISOString() }; moved = true; }
  }
  return moved;
}

// what a world is now and the changes after it, worked out from when this state ends and how long each one lasts
function timeline(w, n = 6) {
  const c = ws?.[w.feed], states = Object.keys(w.order);
  let i = states.indexOf(c?.state), end = +new Date(c?.expiry);
  if (i < 0 || !end) return [];
  const step = () => { i = (i + 1) % states.length; end += w.order[states[i]] * 60000; };
  while (end <= Date.now()) step();
  const out = [{ state: states[i], end }];
  for (let k = 0; k < n; k++) { const start = end; step(); out.push({ state: states[i], start, end }); }
  return out;
}
const capital = s => s.replace(/^\w/, c => c.toUpperCase());
// a state in the middle of a sentence: night and cold are plain words; moods, factions, Fass and Vome are names
const stateName = s => (/^(day|night|warm|cold)$/.test(s) ? s : capital(s));
const nextState = key => timeline(WORLDS[key], 1)[1]?.state || '';
const clock = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const dayName = t => (new Date(t).toDateString() === new Date().toDateString() ? 'Today' : new Date(t).toDateString() === new Date(Date.now() + DAY).toDateString() ? 'Tomorrow' : new Date(t).toLocaleDateString(undefined, t - Date.now() < 6 * DAY ? { weekday: 'long' } : { day: 'numeric', month: 'short' }));
const spell = min => { const m = Math.floor(min), s = Math.round((min - m) * 60), h = Math.floor(m / 60); return [h && `${h}h`, m % 60 && `${m % 60}m`, s && `${s}s`].filter(Boolean).join(' '); };
// the departures board: when (your time), what, and how long until then
const departures = (all, small = 'your local time') => { const rows = all.filter(r => new Date(r.at) > Date.now()); return !rows.length ? '' : `<div class="card"><h2>What’s next <small>${small}</small></h2><ol class="hiscore departures">
  ${rows.map(r => `<li${r.weekly ? ' class="weekly"' : ''}><span class="dep-at">${r.weekly ? esc(dayName(r.at)) : `${esc(clock(r.at))}<small>${esc(dayName(r.at))}</small>`}</span><span class="hs-name">${r.name}${r.sub ? `<small>${r.sub}</small>` : ''}</span><span class="hs-score">${cd(new Date(r.at).toISOString())}</span></li>`).join('')}</ol></div>`; };
const facts = (title, xs) => `<div class="card"><h2>${title}</h2><ul class="facts-list">${xs.filter(Boolean).map(x => `<li>${x}</li>`).join('')}</ul></div>`;
const essence = (title, rows) => `<div class="card"><h2>${title}</h2><ul class="drops flat">${rows.map(([what, n]) => `<li><span class="loc">${what}</span><span class="ch"><b>${fmt(n)}</b> essence</span></li>`).join('')}</ul></div>`;
// "Earth/Cetus (Level 10 - 30 Cetus Bounty)" → "Cetus Bounty, level 10–30"
function dropLabel(n) {
  const m = n.match(/\(Level\s+(\d+) - (\d+) (.+)\)$/);
  // the Circuit's tables: "Duviri/Endless: Tier 1 (Hard)" → "Tier 1, Steel Path"
  const c = n.match(/^Duviri\/Endless: (.+) \((Hard|Normal)\)$/);
  if (c) return `${capital(c[1].toLowerCase())}, ${c[2] === 'Hard' ? 'Steel Path' : 'normal'}`;
  if (!m) return n.replace(/^[^/]+\//, '').replace(/^(.+) \(\1\)$/, '$1');
  return `${m[3].replace('PROFIT-TAKER - PHASE', 'Profit-Taker, phase')}, level ${m[1] === m[2] ? m[1] : `${m[1]}–${m[2]}`}`;
}
function dropsCard(re) {
  const level = l => +(l.n.match(/Level\s+(\d+)/) || [])[1] || 999;
  const rows = state.locs.filter(l => re.test(l.n)).sort((a, b) => level(a) - level(b) || dropLabel(a.n).localeCompare(dropLabel(b.n))).map((l, _, all) => `<li><span class="loc"><a href="#/loc/${esc(l.id)}">${all.length > 1 ? esc(dropLabel(l.n)) : 'Every reward and its chance'}</a></span></li>`);
  if (!rows.length) return '';
  const list = xs => `<ul class="drops flat">${xs.join('')}</ul>`;
  return `<div class="card"><h2>What you can get${rows.length > 1 ? ' <small>drops and their odds</small>' : ''}</h2>${list(rows.slice(0, 8))}${rows.length > 8 ? `<details class="more-list"><summary>${rows.length - 8} more ${rows.length === 9 ? 'place' : 'places'}</summary>${list(rows.slice(8))}</details>` : ''}</div>`;
}
// the same card the live panel shows, without its link to this page
function cardFrom(sec, title) {
  const c = $(`#live [data-sec="${sec}"]`)?.cloneNode(true);
  if (!c) return '';
  c.querySelector('.card-more')?.remove();
  if (title && c.querySelector('h2')) c.querySelector('h2').textContent = title;
  return `<div class="card">${c.innerHTML}</div>`;
}

// each activity: { name, sub, until, left (word after the timer), next (one line), cards }
const ACTIVITIES = {
  baro: () => {
    const b = ws.voidTrader; if (!b) return null;
    const here = new Date(b.activation) <= Date.now() && new Date(b.expiry) > Date.now(), first = +new Date(b.activation);
    return { name: 'Baro Ki’Teer', sub: `${here ? 'At' : 'Lands at'} ${esc(b.location)}`, until: here ? b.expiry : b.activation, left: here ? 'left' : 'to go',
      cards: [here ? cardFrom('baro', 'His stock') : '<div class="card"><h2>His stock</h2><p style="margin:0">The list shows up here once he lands</p></div>', departures([0, 1, 2, 3].slice(here ? 1 : 0).slice(0, 3).map(k => ({ at: first + k * 2 * WEEK, name: 'Baro arrives', sub: k ? 'If he keeps to every two weeks' : esc(b.location) }))),
        facts('How it works', ['He visits a relay every two weeks and stays 48 hours.', 'He takes ducats and credits. You get ducats by trading in Prime parts at the ducat kiosk in any relay.', '<a href="#/farm">Farm now</a> can rank relics by ducats.'])] };
  },
  alerts: () => ({ name: 'Alerts', sub: 'Limited-time missions with a set reward', cards: [cardFrom('alerts', 'Running now') || '<div class="card"><p style="margin:0">No alerts running right now.</p></div>', facts('What’s next', ['The game data only lists alerts once they’ve started, so upcoming ones can’t be shown.'])] }),
  arbitration: () => { const a = ws.arbitration; const on = !!$('#live [data-sec="arbitration"]');
    return { name: 'Arbitration', sub: 'One endless mission, changing every hour', until: on ? a.expiry : null, left: 'left',
      cards: [cardFrom('arbitration', 'This hour') || '<div class="card"><p style="margin:0">The game data doesn’t have the current Arbitration right now.</p></div>', facts('How it works', ['Unlocked by a task in the Eris Junction on Pluto. Needs a rank 30 Warframe.', `Each finished rotation gives ${nameLink('Vitus Essence')}, spent at the Arbiters of Hexis in any relay.`]), dropsCard(/^Arbitrations$/)] }; },
  sortie: () => {
    const s = ws.sortie; if (!s?.variants?.length) return null;
    const lv = ['50–60', '65–80', '80–100'];
    return { name: 'Sortie', sub: esc(s.boss), until: s.expiry, left: 'left',
      cards: [`<div class="card"><h2>Today’s missions</h2><ul class="list">${s.variants.map((v, i) => `<li><b>${esc(v.missionType)}</b> <span class="node">${esc(v.node)}${lv[i] ? ` · level ${lv[i]}` : ''}</span><div class="sub">${esc(v.modifier)}</div>${v.modifierDescription ? `<div class="sub muted">${esc(v.modifierDescription)}</div>` : ''}</li>`).join('')}</ul></div>`,
        departures([{ at: s.expiry, name: 'New Sortie', sub: 'Every day at this time' }]),
        facts('How it works', ['Three missions in order. Finish all three for one random reward a day.', 'Unlocked by The War Within, at Mastery Rank 5. Needs a rank 30 Warframe.']), dropsCard(/^Sorties$/)] };
  },
  archon: () => {
    const a = ws.archonHunt, now = archonOf(a?.boss); if (!now) return null;
    const next = weeksAfter(ARCHON_WEEKS.map(x => [x]), [a.boss], 3);
    return { name: 'Archon Hunt', sub: `${esc(a.boss)} · ${esc(now.shard)} shard`, until: a.expiry, left: 'left',
      cards: [cardFrom('archon', 'This week’s missions'), next.length ? departures(next.map(([boss], k) => ({ at: +new Date(a.expiry) + k * WEEK, weekly: true, name: `${esc(ARCHONS[boss])} shard`, sub: esc(boss) })), 'a new Archon each week') : '',
        facts('How it works', ['Three missions at levels 130 to 150, ending with the Archon, who always drops a shard.', 'A shard has a 20% chance to be Tauforged. Each normal one adds 20% to your next, counted per colour, until you get one.', 'Unlocked by Veilbreaker. Needs a rank 30 Warframe.'])] };
  },
  circuit: () => {
    const ch = ws.duviriCycle?.choices || [], pick = k => ch.find(c => c.category === k)?.choices || [];
    if (!ch.length) return null;
    const hard = weeksAfter(INCARNON_WEEKS, pick('hard'), 4), frames = weeksAfter(FRAME_WEEKS, pick('normal'), 4), at = ws.archonHunt?.expiry;
    const rows = at ? [0, 1, 2, 3].map(k => ({ at: +new Date(at) + k * WEEK, weekly: true, name: hard[k] ? names(hard[k]) : names(frames[k] || []), sub: hard[k] && frames[k] ? `Normal: ${names(frames[k])}` : '' })).filter(r => r.name) : [];
    return { name: 'The Circuit', sub: 'Incarnon Genesis and Warframe parts', until: at, left: 'left',
      cards: [cardFrom('circuit', 'This week'), rows.length ? departures(rows, 'Steel Path Incarnons, then Warframes') : '',
        facts('How it works', ['Steel Path: pick two of the five Incarnon Genesis adapters each week. The first comes at tier 5, the second at tier 10.', 'Normal: pick one Warframe. Its parts come at tiers 2, 5 and 8, and the main blueprint at tier 10.', 'Each tier pays out once a week. New choices arrive on Monday (00:00 UTC).']), dropsCard(/^Duviri\/|^Duviri Circuit$/)] };
  },
  steel: () => {
    const s = ws.steelPath; if (!s?.currentReward) return null;
    const rot = s.rotation || [], k = rot.findIndex(r => r.name === s.currentReward.name), end = +new Date(s.expiry);
    const next = k < 0 ? [] : rot.slice(1).map((_, i) => ({ at: end + 1000 + i * WEEK, weekly: true, name: nameLink(rot[(k + 1 + i) % rot.length].name), sub: `${rot[(k + 1 + i) % rot.length].cost} Steel Essence` }));
    return { name: 'Steel Path honors', sub: 'Teshin’s weekly offer, in any relay', until: s.expiry, left: 'left',
      cards: [`<div class="card"><h2>This week</h2><p style="margin:0"><b>${nameLink(s.currentReward.name)}</b> for ${s.currentReward.cost} Steel Essence</p></div>`, next.length ? departures(next, 'one offer a week') : '',
        s.evergreens?.length ? essence('Always available', s.evergreens.map(e => [nameLink(e.name), e.cost])) : '',
        essence('Earning Steel Essence', [['Clearing a whole planet on the Steel Path', 25], ['Each Steel Path Incursion, 6 a day', 5], ['Each Acolyte in a Steel Path mission', 2], ['Each relic opened in a Steel Path fissure', 1]])] };
  },
};
const LIVE_PAGES = new Set([...Object.keys(WORLDS), ...Object.keys(ACTIVITIES)]);

function worldPage(key) {
  const w = WORLDS[key], t = timeline(w);
  if (!t.length) return null;
  const [now, next] = t, seen = [...new Set(t.map(x => x.state))];
  return { name: w.name, sub: w.place, big: now.state, until: new Date(now.end).toISOString(), left: 'left', next: `Then ${stateName(next.state)} at ${clock(next.start)}`,
    cards: [departures(t.slice(1).map(x => ({ at: x.start, name: `<span class="cap">${x.state}</span>`, sub: `Lasts ${spell(w.order[x.state])}` }))),
      `<div class="card"><h2>What changes</h2><ul class="list states">${seen.map(s => `<li><b class="cap">${s}</b>${s === now.state ? ' <span class="badge avail">Now</span>' : ''}${w.does[s]().map(x => `<div class="sub">${x}</div>`).join('')}</li>`).join('')}</ul><p class="note">${w.noteHTML ? w.noteHTML() : w.note}</p></div>`,
      dropsCard(w.drops)] };
}
const liveCrumbs = name => `<div class="crumbs live-crumbs"><nav class="trail" aria-label="You are here"><a href="#/live">Live now</a><span aria-hidden="true">/</span><b>${name}</b></nav><a class="detail-close" href="#/live">${icon('back')} Live now</a></div>`;
async function renderLivePage(key, view, quiet = false) {
  if (!ws) { showDetail(`${liveCrumbs('Loading…')}<div class="card"><p class="muted" style="margin:0">Loading live game data…</p></div>`, 'Framedex'); await liveReady; }
  if (view !== state.view) return;
  const p = ws && (WORLDS[key] ? worldPage(key) : ACTIVITIES[key]());
  const html = p ? `${liveCrumbs(p.name)}<div class="card marquee live-head" style="--hue:var(--cyan)"><h2>${p.name}</h2><div class="sub">${p.sub}</div>
    ${p.until ? `<div class="head-now">${p.big ? `<b class="cap">${p.big}</b>` : ''}${flapCd(p.until)}<span>${p.left}</span></div>` : ''}${p.next ? `<div class="sub">${p.next}</div>` : ''}</div>
    ${p.cards.join('')}
    <p class="note">${wsStale() ? `Game data from ${ago(wsAge())}, still checking for newer. ` : ''}Game facts from the <a href="https://wiki.warframe.com">Warframe Wiki</a>.</p>`
    : `${liveCrumbs('Not available')}<div class="card"><p style="margin:0">${ws ? 'The live game data doesn’t have this right now.' : 'Live game data didn’t load.'} It’s checked again every few minutes.</p></div>`;
  // the 5-minute refresh swaps the content without moving the page, closing folds or replaying anything
  if (quiet) {
    const el = $('#detail'), open = [...el.querySelectorAll('details')].map(d => d.open), at = [...el.querySelectorAll('a, summary')].indexOf(document.activeElement);
    el.innerHTML = html; el.querySelectorAll('details').forEach((d, i) => { d.open = !!open[i]; });
    if (at >= 0) el.querySelectorAll('a, summary')[at]?.focus({ preventScroll: true });
    return;
  }
  showDetail(html, `${p ? p.name : 'Live now'} · Framedex`);
  rollIn($('#detail'));
}

// ---------- live world state ----------
let liveResolve, liveSettled = false; const liveReady = new Promise(r => (liveResolve = () => { liveSettled = true; r(); }));
function liveSkeleton() {
  $('#live').innerHTML = `<div class="live-title"><h2>Live now</h2><span>PC · your local time</span></div>` +
    [3, 6, 4].map(n => `<div class="card skel">${Array.from({ length: n }, () => '<i style="margin:12px 0"></i>').join('')}</div>`).join('');
}
let lastFetch = 0;
// the last game data this browser saw, for when none can be loaded; older than a week it says too little
const LIVE_KEY = 'framedex-live';
const savedLive = () => { try { const old = JSON.parse(localStorage.getItem(LIVE_KEY)); return Date.now() - new Date(old.timestamp) < 7 * 86400e3 ? old : null; } catch { return null; } };
const newer = (a, b) => !b || !(new Date(a.timestamp) < new Date(b.timestamp));
function showSaved() {
  const old = !ws && savedLive();
  if (old) useLive(old);
}
function useLive(data) {
  // in an outage the server can hold an older copy than the one on screen
  if (newer(data, ws)) ws = data;
  // the Circuit's choices carry no end date of their own: they change with the week, like the Archon Hunt
  if (ws.duviriCycle && new Date(ws.archonHunt?.expiry) <= Date.now()) ws.duviriCycle.choices = [];
  renderLive();
  liveResolve();
}
async function grabLive(url, ms) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) throw new Error('no game data');
  const data = await res.json();
  if (!data?.timestamp) throw new Error('no game data');
  return data;
}
async function loadLive() {
  lastFetch = Date.now();
  // slow to answer: show the saved copy meanwhile
  const slow = setTimeout(showSaved, 2500);
  try {
    const data = await grabLive('/api/live', 9000).then(d => {
      const old = savedLive();
      if (!newer(d, old)) return old;
      try { localStorage.setItem(LIVE_KEY, JSON.stringify(d)); } catch { /* storage full or blocked */ }
      return d;
    }, () => grabLive(WS_DIRECT, 8000));
    clearTimeout(slow);
    useLive(data);
  } catch {
    showSaved();
    if (ws) renderLive(); // the age it shows moves on
    else {
      $('#live').innerHTML = `<div class="live-title"><h2>Live now</h2></div><div class="card"><p style="margin:0">Live game data didn’t load. Search still works; retrying every minute.</p></div>`;
      $('#worlds').innerHTML = '<span class="muted">Live game data unavailable</span>';
    }
  }
  liveResolve();
}

// lists and the strip read "1h 16m" (seconds only in the last minute); a full timer, on an activity's own page, runs to the second
function left(exp, full = false) {
  const ms = new Date(exp) - Date.now();
  if (!(ms > 0)) return 'ended';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  if (full) return [[d, 'd'], [h, 'h'], [m, 'm'], [s % 60, 's']].slice(d ? 0 : h ? 1 : m ? 2 : 3).map(([n, u]) => n + u).join(' ');
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m` : `${s}s`;
}
// just ended: "updating…" while the next state loads; if the game data still hasn't moved on after 3 minutes, say so
const cdText = (exp, prefix, full) => {
  const t = left(exp, full);
  if (t !== 'ended') return prefix + t;
  return Date.now() - new Date(exp) < 180000 ? 'updating…' : 'waiting for game data';
};
// a whole platinum price in a column that also has decimals ("6p" under "6.1p") is marked, so CSS can keep their digits lined up
const price = s => `<span class="${/\.\d+p$/.test(s) ? 'dec' : /\dp$/.test(s) ? 'int' : ''}">${esc(s)}</span>`;
// every timer looks the same: words in grey, the time in bold white, pink in its last ten minutes
const soon = exp => { const ms = new Date(exp) - Date.now(); return ms > 0 && ms < 10 * 60 * 1000; };
const cdHTML = (exp, prefix) => (left(exp) === 'ended' ? esc(cdText(exp, prefix)) : `${esc(prefix)}<span class="cd-t">${left(exp)}</span>`);
const cd = (exp, prefix = '') => `<span class="cd${soon(exp) ? ' soon' : ''}" data-exp="${esc(exp)}" data-prefix="${esc(prefix)}">${cdHTML(exp, prefix)}</span>`;
// the exception: the big timer on an activity's own page is a split-flap board that runs to the second.
// Every unit after the first keeps two digits ("1h 05m 09s"), so the tiles stay put. Screen readers get the plain text.
const FLAP_TIME = /^\d+[dhms]( \d+[dhms])*$/;
function flapHTML(t) {
  if (!FLAP_TIME.test(t)) return esc(t);
  const tiles = n => [...n].map(d => `<span class="flap" data-d="${d}">${d}</span>`).join('');
  return `<span class="sr-only">${t}</span><span class="flaps" aria-hidden="true">${t.split(' ').map((p, i) => `${tiles(p.slice(0, -1).padStart(i ? 2 : 1, '0'))}<span class="u">${p.slice(-1)}</span>`).join('')}</span>`;
}
const flapCd = exp => { const t = cdText(exp, '', true); return `<span class="cd flapped" data-exp="${esc(exp)}" data-t="${esc(t)}">${flapHTML(t)}</span>`; };
const calm = matchMedia('(prefers-reduced-motion: reduce)');
// turn one tile from its old digit to the one it now shows: the old top half falls, the new bottom half lands
function flip(tile, from, delay = 0) {
  if (calm.matches || document.hidden || !tile.offsetParent) return;
  tile.style.setProperty('--wait', `${delay}ms`);
  tile.insertAdjacentHTML('beforeend', `<span class="fx old-low">${from}</span><span class="fx old-top">${from}</span><span class="fx new-low">${tile.dataset.d}</span>`);
  tile.lastElementChild.addEventListener('animationend', () => tile.querySelectorAll('.fx').forEach(e => e.remove()));
}
// only the digits that changed turn, counted from the right so 10m → 9m 59s lines up
function setFlaps(el, t) {
  if (el.dataset.t === t) return;
  const tiles = () => [...el.querySelectorAll('.flap')].reverse(), before = tiles(), old = before.map(f => f.dataset.d);
  const next = document.createElement('span');
  el.dataset.t = t; next.innerHTML = flapHTML(t);
  // same tiles, new digits: only the changed ones are touched, so the others can finish turning
  if (next.textContent.replace(/\d/g, '') === el.textContent.replace(/\d/g, '') && next.querySelectorAll('.flap').length === before.length && before.length) {
    el.querySelector('.sr-only').textContent = t;
    const now = [...next.querySelectorAll('.flap')].reverse();
    before.forEach((f, i) => { if (f.dataset.d !== now[i].dataset.d) f.dataset.d = f.textContent = now[i].dataset.d; else now[i] = null; });
    before.forEach((f, i) => { if (now[i]) flip(f, old[i], i * 40); });
    return;
  }
  el.innerHTML = next.innerHTML;
  tiles().forEach((f, i) => { if (old[i] !== f.dataset.d) flip(f, old[i] ?? '', i * 40); });
}
// a board that has just appeared rattles into place once
const rollIn = root => root.querySelectorAll('.flapped').forEach((el, r) => el.querySelectorAll('.flap').forEach((f, i) => flip(f, '', Math.min(r, 10) * 45 + i * 40)));
const nameLink = name => { const it = findByName(name); return it ? link(it.id, name) : esc(name); };
// upstream sometimes sends raw internal names for new nodes ("TauNode156", "Convoy_defense")
const rawNode = s => /^[A-Za-z]*Node\d+$/.test(s || '');
const fisMission = f => esc((f.missionType || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()));
// a node the game data only knows by its internal name is said to be unnamed, rather than shown as "TauNode104"
const fisWhere = f => [rawNode(f.node) ? '<span class="unnamed">Unnamed new node</span>' : esc(f.node), f.enemy && !rawNode(f.enemy) ? esc(f.enemy) : ''].filter(Boolean).join(' · ');

// Baro's stock: items with a Framedex page first, by category; the rest (internal names, cosmetics) folded away
function baroStock(inventory) {
  const rows = inventory.map(i => ({ i, it: findByName(i.item) }));
  const known = rows.filter(x => x.it).sort((a, b) => ORDER.indexOf(a.it.cat) - ORDER.indexOf(b.it.cat) || a.it.n.localeCompare(b.it.n));
  const other = rows.filter(x => !x.it);
  const tidy = s => s.replace(/\bKiteer\b/gi, '').replace(/\bItem [A-Z]\b/g, '').replace(/\s+/g, ' ').trim();
  const li = ({ i, it }) => `<li><span>${it ? `${link(it.id, i.item)} <small class="muted">${esc(CAT_LABEL[it.cat] || '')}</small>` : esc(tidy(i.item))}</span><span class="ducats">${fmt(i.ducats)} ducats <span class="cr">· ${fmt(i.credits)} cr</span></span></li>`;
  return `${known.length ? `<ul class="baro-inv">${known.map(li).join('')}</ul>` : ''}
    ${other.length ? `<details class="more-list"><summary>${other.length} ${known.length ? 'other ' : ''}${other.length === 1 ? 'item' : 'items'}, mostly cosmetics</summary><ul class="baro-inv">${other.map(li).join('')}</ul></details>` : ''}`;
}

// the feed's raw names, made readable: "FC_DAZANNAH" → "Dazannah"; a node known only as "TauNode151" says so
const factionName = f => (/^FC_/.test(f || '') ? f.slice(3).toLowerCase().replace(/(^|_)\w/g, c => c.replace('_', ' ').toUpperCase()) : f || '');
const nodeName = n => (rawNode(n) ? '<span class="unnamed">Unnamed new node</span>' : esc(n));
// a mission's rewards: "Forma, Orokin Reactor and 10,000 credits", items linked to their pages
function rewardList(reward) {
  const parts = [
    ...(reward?.countedItems || []).map(c => `${c.count > 1 ? `${fmt(c.count)}× ` : ''}${nameLink(c.type)}`),
    ...(reward?.items || []).map(nameLink),
    reward?.credits ? `${fmt(reward.credits)} credits` : '',
  ].filter(Boolean);
  return parts.length ? andList(parts) : '';
}
// Varzia's stock comes with store names: "Prime Ballistica" → "Ballistica Prime", "Nautilus Prime Sentinel Power Suit" → "Nautilus Prime"
const varziaName = s => s.replace(/^M P V /, '').replace(/ (Sentinel Power Suit|Sidearm Weapon|Sentinel Weapon)$/, '').replace(/^Prime (.+)$/, '$1 Prime');
// each Archon drops shards of one colour
const ARCHONS = { 'Archon Amar': 'Crimson', 'Archon Nira': 'Amber', 'Archon Boreal': 'Azure' };
const archonOf = boss => (ARCHONS[boss] ? { boss, shard: ARCHONS[boss] } : null);

// bring a live card into view and mark it for a moment; before the game data arrives, renderLive does it later
let liveJump = null;
function jumpToLive(sec) {
  const card = $(`#live [data-sec="${CSS.escape(sec)}"]`);
  if (!card) { liveJump = sec; return; }
  liveJump = null;
  scrollToHit(card);
  card.focus({ preventScroll: true });
  card.classList.remove('flash'); void card.offsetWidth; card.classList.add('flash');
}

// the fissure board's scores tally in when it first appears (or you switch its type); the 5-minute refresh just updates it
let liveShown = false;
function renderLive(animate = !liveShown) {
  liveShown = true;
  if (!ws) return;
  rollWorlds();
  const now = Date.now();
  const baro = ws.voidTrader;
  const baroHere = baro && new Date(baro.activation) <= now && new Date(baro.expiry) > now;
  const cyc = [
    ...Object.entries(WORLDS).map(([key, w]) => [w.name, ws[w.feed], key]),
  ].filter(c => c[1]);
  // alerts still running, and the Arbitration when the feed has a real one (it sometimes sends an expired placeholder)
  const alerts = (ws.alerts || []).filter(a => !a.expired && new Date(a.expiry) > now && a.mission);
  const arbi = ws.arbitration && !ws.arbitration.expired && new Date(ws.arbitration.expiry) > now && ws.arbitration.type !== 'Unknown' ? ws.arbitration : null;

  // the game data can lag behind (upstream or cache); past 10 minutes say how old it is instead of showing it as current
  const stale = wsStale();
  // a cycle still past its end is in a state rollWorlds doesn't know: the strip says so, the card greys it
  const over = c => now - new Date(c.expiry) > 180000;

  // the strip: open worlds in fixed places, so each is always where you last saw it. "Day 1h 16m" is the time left of Day.
  // Each opens its own page (#/live/cetus); everything else that's live is in the "More live" menu.
  const cell = (sec, name, state, time, tip = '') => `<a class="world" href="#/live/${sec}"${tip ? ` title="${esc(tip)}"` : ''}><span class="k"><span class="n">${name}</span>${state ? ` <b>${esc(state)}</b>` : ''}</span><span class="v">${time}</span></a>`;
  const worlds = cyc.map(([n, c, key]) => over(c) ? cell(key, n, '', 'no new data')
    : cell(key, n.replace('Orb ', '<span class="lbl-w">Orb </span>').replace(' Drift', '<span class="lbl-w"> Drift</span>'), c.state, cd(c.expiry), nextState(key) ? `Then ${stateName(nextState(key))}` : ''));
  const here = '<span class="dot"></span>';
  $('#worlds').innerHTML = (stale ? `<span class="world tick-stale"><span class="k">Game data</span><span class="v">${ago(wsAge())}</span></span>` : '') + worlds.join('')
    + (baroHere ? cell('baro', `${here}Baro Ki’Teer`, 'Here', cd(baro.expiry)).replace('class="world"', 'class="world baro"') : '');

  // one row per thing: what it is, what it gives or who's in it, and the time left
  const row = (sec, name, what, time) => `<li><a class="live-row" href="#/live/${sec}"><span class="k">${name}</span><b>${what}</b>${time}</a></li>`;
  const today = [], week = [];
  if (baro) today.push(row('baro', baroHere ? `${here}Baro Ki’Teer` : 'Baro Ki’Teer', esc(baro.location), baroHere ? cd(baro.expiry) : cd(baro.activation, 'in ')));
  // an alert names what it gives, the reason to run it
  for (const a of alerts) {
    const items = (a.mission.reward?.countedItems || []).map(c => c.type).concat(a.mission.reward?.items || []);
    if (items.length) today.push(row('alerts', 'Alert', items.map(esc).join(', '), cd(a.expiry)));
  }
  if (arbi) today.push(row('arbitration', 'Arbitration', esc(arbi.type), cd(arbi.expiry)));
  if (ws.sortie?.boss) today.push(row('sortie', 'Sortie', esc(ws.sortie.boss), cd(ws.sortie.expiry)));
  // weekly: the Archon's shard, the Steel Path Circuit's Incarnon choices and Teshin's Steel Path honors
  const archon = archonOf(ws.archonHunt?.boss);
  if (archon) week.push(row('archon', 'Archon Hunt', `${esc(archon.shard)} shard`, cd(ws.archonHunt.expiry)));
  const incarnons = (ws.duviriCycle?.choices || []).find(ch => ch.category === 'hard')?.choices || [];
  if (incarnons.length) week.push(row('circuit', 'Incarnons', incarnons.map(esc).join(', '), ws.archonHunt?.expiry ? cd(ws.archonHunt.expiry) : ''));
  if (ws.steelPath?.currentReward) week.push(row('steel', 'Steel Path honors', esc(ws.steelPath.currentReward.name), cd(ws.steelPath.expiry)));
  // a refresh while the menu is open keeps the keyboard where it was
  const menu = $('#live-menu'), at = menu.contains(document.activeElement) ? [...menu.querySelectorAll('a')].indexOf(document.activeElement) : -1;
  menu.innerHTML = `<div class="menu-worlds"><p class="label">Worlds</p><div class="worlds">${worlds.join('')}</div></div>`
    + [['Events', today], ['This week', week]].map(([l, rows]) => rows.length ? `<p class="label">${l}</p><ul>${rows.join('')}</ul>` : '').join('')
    + `<a class="all-live" href="#/live">Open Live now ${icon('next')}</a>`;
  if (at >= 0) menu.querySelectorAll('a')[at]?.focus();
  $('#more-live').hidden = false;
  $('#more-live').classList.toggle('has-baro', !!baroHere);

  const cards = [];
  const title = `<div class="live-title"><h2>Live now</h2><span>PC · your local time</span></div>`
    + (stale ? `<p class="stale-note">Game data from ${ago(wsAge())}, still checking for newer. World timers keep counting from it.</p>` : '');

  // the signature board leads: open fissures, closing soonest first; always shown, so an empty board says why
  const fis = (ws.fissures || []).filter(f => !f.expired && new Date(f.expiry) - now >= 120000);
  const pick = f => fissMode === 'storm' ? f.isStorm : fissMode === 'hard' ? f.isHard && !f.isStorm : !f.isHard && !f.isStorm;
  const list = fis.filter(pick).sort((a, b) => new Date(a.expiry) - new Date(b.expiry));
  const none = stale ? `No open fissures in the latest game data, from ${ago(wsAge())}.` : fis.length ? 'None of this type open right now.' : 'No fissures open right now.';
  cards.push(`<div class="card"><h2>Void Fissures ${fis.length ? `<span class="seg" id="fiss-seg" role="group" aria-label="Fissure type">
    ${[['normal', 'Normal'], ['hard', 'Steel Path'], ['storm', 'Void Storm']].map(([k, l]) => `<button type="button" data-mode="${k}" aria-pressed="${fissMode === k}">${l}</button>`).join('')}</span>` : ''}</h2>
    ${list.length ? hiscore(list.map(fisRow), animate ? '' : 'still') : `<p class="muted" style="margin:0">${none}</p>`}
    <p class="note"><a href="#/farm" style="display:inline-flex;align-items:center;gap:4px">${fis.length ? 'Which relics to open' : 'Best relics to open'} ${icon('next')}</a></p></div>`);

  // each card the strip or its menu can open carries data-sec, and can take focus when it's opened
  const sec = k => `data-sec="${k}" tabindex="-1"`;
  if (cyc.length) cards.push(`<div class="card" ${sec('worlds')}><h2>Open worlds</h2><div class="cycles">${cyc.map(([n, c, key]) => `<a class="cycle${over(c) ? ' old' : ''}" href="#/live/${key}"><div class="where">${n}</div><div class="state st-${esc(c.state)}">${esc(c.state)}</div><div class="left">${cd(c.expiry, nextState(key) ? `${capital(nextState(key))} in ` : 'Changes in ')}</div></a>`).join('')}</div></div>`);

  // the Circuit's weekly choices: Warframes in the normal Circuit, Incarnon Genesis weapons in the Steel Path one
  const pillFor = c => { const it = findByName(c); return it ? `<a class="pill" href="#/i/${esc(it.id)}">${esc(c)}</a>` : `<span class="pill">${esc(c)}</span>`; };
  const circuit = ws.duviriCycle?.choices || [];
  if (circuit.length) cards.push(`<div class="card" ${sec('circuit')}><h2>The Circuit this week</h2>
    ${circuit.map(ch => `<div class="label"${ch === circuit[0] ? ' style="margin-top:0"' : ''}>${ch.category === 'hard' ? 'Steel Path · Incarnon Genesis' : 'Normal · Warframe parts'}</div><div class="pills">${ch.choices.map(pillFor).join('')}</div>`).join('')}</div>`);

  // Baro: while he's here, his stock; before that, where and when he lands, in your local time
  const when = d => new Date(d).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  if (baro) cards.push(`<div class="card" ${sec('baro')}><h2>Baro Ki’Teer <small>${baroHere ? `${esc(baro.location)} · ${cd(baro.expiry, 'leaves in ')}` : `${cd(baro.activation, 'arrives in ')}`}</small></h2>
    ${baroHere && baro.inventory?.length ? baroStock(baro.inventory) : `<p style="margin:0">He lands at <b>${esc(baro.location)}</b> on ${esc(when(baro.activation))}. His stock shows up here when he does.</p>`}</div>`);

  // alerts: what each one is, where, against whom, and what it gives
  if (alerts.length) cards.push(`<div class="card" ${sec('alerts')}><h2>Alerts <small>${alerts.length} active</small></h2><ul class="list">
    ${alerts.map(a => { const m = a.mission; return `<li><b>${esc(m.type)}</b> <span class="node">${nodeName(m.node)}</span>
      <div class="sub">${[factionName(m.faction), m.minEnemyLevel != null ? `level ${m.minEnemyLevel}–${m.maxEnemyLevel}` : '', m.nightmare ? 'Nightmare' : '', m.archwingRequired ? 'Archwing' : ''].filter(Boolean).map(esc).join(' · ')} · ${cd(a.expiry, 'ends in ')}</div>
      ${rewardList(m.reward) ? `<div class="sub">Rewards ${rewardList(m.reward)}</div>` : ''}</li>`; }).join('')}</ul></div>`);

  if (ws.sortie?.variants?.length) cards.push(`<div class="card" ${sec('sortie')}><h2>Sortie <small>${esc(ws.sortie.boss)} · ${cd(ws.sortie.expiry, 'ends in ')}</small></h2><ul class="list">
    ${ws.sortie.variants.map(v => `<li><b>${esc(v.missionType)}</b> <span class="node">${esc(v.node)}</span><div class="sub">${esc(v.modifier)}</div></li>`).join('')}</ul></div>`);

  if (ws.archonHunt?.missions?.length) cards.push(`<div class="card" ${sec('archon')}><h2>Archon Hunt <small>${ws.archonHunt.boss ? `${esc(ws.archonHunt.boss)} · ` : ''}${cd(ws.archonHunt.expiry, 'ends in ')}</small></h2>
    ${archon ? `<p style="margin:0 0 8px">Rewards ${/^[AEIOU]/.test(archon.shard) ? 'an' : 'a'} <b>${esc(archon.shard)} Archon Shard</b></p>` : ''}<ul class="list">
    ${ws.archonHunt.missions.map(m => `<li><b>${esc(m.type)}</b> <span class="node">${esc(m.node)}</span></li>`).join('')}</ul></div>`);

  if (arbi) cards.push(`<div class="card" ${sec('arbitration')}><h2>Arbitration <small>${cd(arbi.expiry, 'ends in ')}</small></h2>
    <p style="margin:0"><b>${esc(arbi.type)}</b> <span class="node">${nodeName(arbi.node)}</span>${arbi.enemy ? ` · ${esc(factionName(arbi.enemy))}` : ''}</p></div>`);

  // Teshin's weekly item, and the next two in his rotation
  if (ws.steelPath?.currentReward) {
    const rot = ws.steelPath.rotation || [], k = rot.findIndex(r => r.name === ws.steelPath.currentReward.name);
    const next = k < 0 ? [] : [1, 2].map(d => rot[(k + d) % rot.length]).filter(Boolean);
    cards.push(`<div class="card" ${sec('steel')}><h2>Steel Path honors <small>${cd(ws.steelPath.expiry, 'changes in ')}</small></h2>
    <p style="margin:0">Teshin has <b>${nameLink(ws.steelPath.currentReward.name)}</b> for ${ws.steelPath.currentReward.cost} Steel Essence</p>
    ${next.length ? `<p class="note">Next week: ${nameLink(next[0].name)} for ${next[0].cost}${next[1] ? `, then ${nameLink(next[1].name)} for ${next[1].cost}` : ''}</p>` : ''}</div>`);
  }

  const inv = uniqueInvasions(ws.invasions);
  if (inv.length) cards.push(`<div class="card"><h2>Invasions</h2><ul class="list">${inv.map(i => {
    const rw = side => (side?.reward?.countedItems || []).map(c => `${c.count > 1 ? c.count + '× ' : ''}${nameLink(c.type)}`).join(', ');
    const a = rw(i.attacker), d = rw(i.defender);
    return `<li><b>${esc(i.desc)}</b> <span class="node">${esc(i.node)}</span><div class="sub">${[a, d].filter(Boolean).join(' <span class="muted">or</span> ') || '<span class="muted">Credits only</span>'}</div></li>`;
  }).join('')}</ul></div>`);

  // unfinished game strings arrive as "[PH] …"; a challenge without a real title is left out, a placeholder description is dropped
  const ph = s => /^\s*\[PH\]/i.test(s || '');
  const nw = (ws.nightwave?.activeChallenges || []).filter(c => !ph(c.title));
  // the week's acts lead (elite first, they're worth the most); the dailies fold away
  const nwRow = c => `<li><b>${esc(c.title)}</b> <span class="node">${fmt(c.reputation)} standing${c.isElite ? ' · elite' : ''}</span>${c.desc && !ph(c.desc) ? `<div class="sub">${esc(c.desc)}</div>` : ''}</li>`;
  const weekly = nw.filter(c => !c.isDaily).sort((a, b) => b.reputation - a.reputation), daily = nw.filter(c => c.isDaily);
  if (nw.length) cards.push(`<div class="card" ${sec('nightwave')}><h2>Nightwave <small>season ${esc(ws.nightwave.season)}${weekly[0] ? ` · ${cd(weekly[0].expiry, 'new acts in ')}` : ''}</small></h2>
    ${weekly.length ? `<ul class="list">${weekly.map(nwRow).join('')}</ul>` : ''}
    ${daily.length ? `<details class="more-list"><summary>${daily.length} daily ${daily.length === 1 ? 'act' : 'acts'}</summary><ul class="list">${daily.map(nwRow).join('')}</ul></details>` : ''}</div>`);

  // Varzia's Prime Resurgence: the Primes she has, linked; bundles and cosmetics counted
  const vt = ws.vaultTrader;
  if (vt?.inventory?.length && new Date(vt.expiry) > now) {
    const primes = [...new Map(vt.inventory.map(i => findByName(varziaName(i.item))).filter(it => it && it.prime).map(it => [it.id, it])).values()]
      .sort((a, b) => ORDER.indexOf(a.cat) - ORDER.indexOf(b.cat) || a.n.localeCompare(b.n));
    const rest = vt.inventory.length - vt.inventory.filter(i => findByName(varziaName(i.item))?.prime).length;
    cards.push(`<div class="card" ${sec('varzia')}><h2>Prime Resurgence <small>Varzia · ${esc(vt.location)} · ${cd(vt.expiry, 'ends in ')}</small></h2>
      ${primes.length ? `<div class="pills">${primes.map(it => `<a class="pill" href="#/i/${esc(it.id)}">${esc(it.n)}</a>`).join('')}</div>` : ''}
      <p class="note">${primes.length ? 'Back from the Vault for Aya while she has them.' : ''}${rest ? ` Plus ${rest} ${rest === 1 ? 'bundle or cosmetic' : 'bundles and cosmetics'}.` : ''}</p></div>`);
  }

  // Darvo's deal of the day
  const deal = (ws.dailyDeals || []).find(d => new Date(d.expiry) > now);
  if (deal) cards.push(`<div class="card" ${sec('darvo')}><h2>Darvo’s deal <small>${cd(deal.expiry, 'ends in ')}</small></h2>
    <p style="margin:0">${nameLink(deal.item)} for <b>${fmt(deal.salePrice)} platinum</b> <span class="muted">(${deal.discount}% off ${fmt(deal.originalPrice)})</span>${deal.total ? ` · ${deal.sold >= deal.total ? 'sold out' : `${fmt(deal.total - deal.sold)} of ${fmt(deal.total)} left`}` : ''}</p></div>`);

  $('#live').innerHTML = `${title}<div class="live-cards">${cards.join('')}</div>`;
  // cards with a page of their own link to it
  $('#live').querySelectorAll('[data-sec]').forEach(el => { if (LIVE_PAGES.has(el.dataset.sec)) el.insertAdjacentHTML('beforeend', `<p class="note card-more"><a href="#/live/${el.dataset.sec}">What’s next and how it works ${icon('next')}</a></p>`); });
  if (/^live:/.test(state.current || '') && liveSettled) renderLivePage(state.current.slice(5), state.view, true);
  $('#fiss-seg')?.addEventListener('click', e => { const m = e.target.closest('button')?.dataset.mode; if (m) { fissMode = m; renderLive(true); } });
  // a strip item clicked before the game data arrived: open its card now
  if (liveJump) jumpToLive(liveJump);
  // a search typed before the game data arrived gets its live row now
  updateLiveHint();
}

function tickCountdowns() {
  let ended = false;
  document.querySelectorAll('.cd[data-exp]').forEach(el => {
    if (left(el.dataset.exp) === 'ended') ended = true;
    if (el.classList.contains('flapped')) { setFlaps(el, cdText(el.dataset.exp, '', true)); return; }
    if (el.textContent === cdText(el.dataset.exp, el.dataset.prefix)) return;
    el.innerHTML = cdHTML(el.dataset.exp, el.dataset.prefix);
    el.classList.toggle('soon', soon(el.dataset.exp));
  });
  // a world just changed: show its next state straight away
  const moved = rollWorlds();
  if (moved) renderLive();
  // a cycle or mission just rolled over: fetch the next state instead of showing "ended" for minutes
  if ((ended || moved || !ws) && Date.now() - lastFetch > 60_000) loadLive();
}

// ---------- events ----------
function bind() {
  // plain toggle buttons (aria-pressed): they filter one list, so they're not tabs with panels
  $('#cats').innerHTML = CATS.map(([k, l]) => `<button class="chip" type="button" data-cat="${k}" aria-pressed="${k === state.cat}" style="--hue:${HUE[k]}">${l}</button>`).join('');
  $('#cats').addEventListener('click', e => {
    const k = e.target.closest('.chip')?.dataset.cat; if (k) setCat(k);
  });
  $('#f-cat').innerHTML = CATS.map(([k, l]) => `<option value="${k}">${k === 'all' ? 'All items' : l}</option>`).join('');
  $('#f-cat').addEventListener('change', e => setCat(e.target.value));
  showWishCount();
  // route() puts pages back where they were, once their content is there
  history.scrollRestoration = 'manual';
  let timer;
  const flush = () => {
    clearTimeout(timer);
    if (state.q === $('#q').value.trim()) return;
    state.q = $('#q').value.trim();
    applyFilters();
    // where the list isn't on screen (phones, Farm now), typing on a page switches to the results, or nothing visible would change
    if (!listShown() && state.q) location.hash = listHref();
    else { syncSearchURL(); syncListLinks(); }
  };
  const clearSearch = () => { $('#q').value = ''; flush(); };
  $('#list-q').addEventListener('click', e => { if (e.target.closest('button')) { clearSearch(); $('#q').focus(); } });
  // the logo starts over; so does Items when the list is already open. From another page, Items returns to the list as you left it
  const startOver = () => { clearTimeout(timer); $('#q').value = ''; state.q = ''; clearFilters(); };
  $('.brand').addEventListener('click', startOver);
  $('.nav a[href="#/"]').addEventListener('click', e => { if (!state.current) { e.preventDefault(); startOver(); window.scrollTo(0, 0); } });
  $('#q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(flush, 90); });
  $('#q').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); flush();
      const n = state.results.length; if (!n) return;
      state.active = Math.max(0, Math.min(n - 1, state.active + (e.key === 'ArrowDown' ? 1 : -1)));
      while (state.active >= state.shown) renderMore();
      markActive();
    } else if (e.key === 'Enter') {
      flush();
      const it = state.results[Math.max(0, state.active)];
      if (it) location.hash = itemHref(it);
    } else if (e.key === 'Escape') {
      // first Esc clears the search; with it already empty, Esc closes the open page
      if (e.target.value) { e.target.value = ''; flush(); } else if (state.current) location.hash = listHref();
    }
  });
  const menu = $('#live-menu'), more = $('#more-live');
  const openMenu = on => { menu.hidden = !on; more.setAttribute('aria-expanded', on); };
  more.addEventListener('click', () => openMenu(menu.hidden));
  document.addEventListener('pointerdown', e => { if (!menu.hidden && !e.target.closest('#live-menu, #more-live')) openMenu(false); });
  // tabbing past either end closes it
  $('#ticker').addEventListener('focusout', e => { if (e.relatedTarget && !menu.hidden && !e.relatedTarget.closest('#live-menu, #more-live')) openMenu(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !menu.hidden) { openMenu(false); more.focus(); return; }
    const typing = /input|select|textarea/i.test(document.activeElement.tagName);
    if (e.key === '/' && !typing) { e.preventDefault(); $('#q').focus(); $('#q').select(); }
    // Esc on a page goes back to the list it came from, search included
    if (e.key === 'Escape' && state.current && !typing) location.hash = /^live:/.test(state.current) ? '#/live' : listHref();
  });
  $('#ticker').addEventListener('click', e => {
    if (e.target.closest('a')) openMenu(false);
  });
  for (const [id, key] of [['#f-prime', 'prime'], ['#f-unvaulted', 'unvaulted'], ['#f-tradable', 'tradable']]) {
    $(id).addEventListener('change', e => { state[key] = e.target.checked; applyFilters(); });
  }
  $('#f-sort').addEventListener('change', e => { state.sort = e.target.value; applyFilters(); });
  $('#rows').addEventListener('click', e => { if (e.target.closest('#clear-filters')) clearFilters(); });
  $('#detail').addEventListener('click', e => {
    const w = e.target.closest('[data-wish]');
    if (w) { toggleWish(w.dataset.wish, w); return; }
    const u = e.target.closest('[data-unwish]');
    if (u) {
      const id = u.dataset.unwish;
      wish.delete(id); saveWish(); renderWishlist();
      toast(`Removed ${state.byId.get(id)?.n || 'item'} from your wishlist.`, 'Undo', () => { wish.add(id); saveWish(); if (state.current === 'wishlist') renderWishlist(); });
      return;
    }
    const fb = e.target.closest('[data-farm]');
    if (fb) {
      const [key, v] = fb.dataset.farm.split(':');
      farmPrefs[key] = key === 'by' ? v : Number(v);
      saveFarmPrefs();
      // keep the reader where they were: the page re-renders in place
      const y = window.scrollY;
      renderFarm(state.view, true).then(() => { window.scrollTo(0, y); $(`#detail [data-farm="${CSS.escape(fb.dataset.farm)}"]`)?.focus({ preventScroll: true }); });
      return;
    }
    const j = e.target.closest('[data-jump]');
    if (j) {
      const card = $(`#detail [data-tier="${CSS.escape(j.dataset.jump)}"]`);
      if (card) { scrollToHit(card); card.focus({ preventScroll: true }); }
      return;
    }
    const b = e.target.closest('.more'); if (!b) return;
    // the rows go where the button was, so "more sources" opens above the vaulted fold
    const rest = JSON.parse(b.dataset.more), tiers = openFissures();
    const li = b.parentElement;
    li.insertAdjacentHTML('beforebegin', rest.map(d => dropRow(d, tiers)).join(''));
    let first = li;
    for (let k = 0; k < rest.length; k++) first = first.previousElementSibling;
    li.remove();
    first?.querySelector('a')?.focus(); // keyboard users carry on from the first new row
  });
  new IntersectionObserver(es => { if (es[0].isIntersecting) renderMore(); }, { rootMargin: '600px' }).observe($('#sentinel'));
  addEventListener('hashchange', route);
}

bind();
skeletonRows();
liveSkeleton();
loadLive();
liveReady.then(() => { if (state.items.length && state.current && state.current !== 'live' && !/^(loc|live):/.test(state.current)) route(); });
// on the second, so a full timer never skips one or shows one twice
(function tick() { tickCountdowns(); setTimeout(tick, 1005 - Date.now() % 1000); })();
setInterval(loadLive, 5 * 60 * 1000);
try {
  await loadItems();
  applyFilters();
  route();
  if (ws) renderLive(); // re-render so Baro / Circuit names link to items once the catalogue is loaded
} catch {
  $('#count').textContent = '';
  $('#rows').innerHTML = `<li class="empty"><b>The item list didn’t load</b>Check your connection, then <a href="">reload the page</a>.</li>`;
}
