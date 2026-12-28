// Framedex by Planarcadia — quick-lookup catalogue for Warframe items.
const IMG = 'https://cdn.warframestat.us/img/';
// each category owns one cabinet colour (chips, row squares, the item marquee)
const HUE = {
  warframe: 'var(--magenta)', primary: 'var(--yellow)', secondary: 'var(--orange)', melee: 'var(--cyan)',
  archwing: 'var(--violet)', companion: 'var(--lime)', mod: 'var(--cyan)', arcane: 'var(--violet)',
  relic: 'var(--yellow)', resource: '#c9c0ea', all: 'var(--magenta)',
};
const TIER_HUE = { Lith: 'var(--lith)', Meso: 'var(--meso)', Neo: 'var(--neo)', Axi: 'var(--axi)', Requiem: 'var(--requiem)', Omnia: 'var(--omnia)' };
const hueOf = it => (it.cat === 'relic' && TIER_HUE[it.tier]) || HUE[it.cat] || 'var(--magenta)';

// wishlist: kept on this device, shared with clanmates by link
const WISH_KEY = 'framedex.wishlist';
const wish = new Set((() => { try { return JSON.parse(localStorage.getItem(WISH_KEY) || '[]'); } catch { return []; } })());
const saveWish = () => { try { localStorage.setItem(WISH_KEY, JSON.stringify([...wish])); } catch { /* storage full or blocked */ } };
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
// cls: 'ranked' (value-ordered, #1 earns gold) and/or 'notag' (single-tier board, the card already names the tier)
const SHORT_TAG = { REQUIEM: 'REQ', OMNIA: 'OMN', UNCOMMON: 'UNC', COMMON: 'COM' };
// long tags use their short form everywhere, so they never clip; the full name stays in the tooltip
const tagHTML = t => { const u = String(t || '').toUpperCase(); const s = SHORT_TAG[u]; return s ? `<abbr title="${esc(u)}">${s}</abbr>` : esc(u); };
const hiscore = (rows, cls = '') => `<ol class="hiscore ${cls}">${rows.map((r, i) => `<li>
  <span class="hs-tag t-${esc(r.tier || '')}" ${r.hue ? `style="--tier:${r.hue}"` : ''}>${tagHTML(r.tag)}</span>
  <span class="hs-name">${r.name}${r.sub ? `<small>${r.sub}</small>` : ''}</span>
  <span class="hs-score ${r.cls || ''}" style="--i:${i}">${/</.test(r.score) ? r.score : unitize(r.score)}</span></li>`).join('')}</ol>`;
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const ARROW = '<span class="arrow" aria-hidden="true">→</span><span class="sr-only"> to </span>';

const $ = s => document.querySelector(s);
const phone = () => matchMedia('(max-width: 960px)').matches;
// height of the header part that stays on screen (on phones the logo row scrolls away and only the search row sticks)
const topStuck = () => { const t = $('.top'); return t.offsetHeight + Math.min(0, parseFloat(getComputedStyle(t).top) || 0); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (typeof n === 'number' ? n.toLocaleString('en-US') : n);
const plat = n => (n == null ? '–' : `${Math.round(n * 10) / 10}p`);
const img = (name, cls = 'thumb') => name
  ? `<img class="${cls}" src="${IMG}${encodeURIComponent(name)}" alt="" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">`
  : `<span class="${cls}"></span>`;
const link = (id, text) => (id ? `<a href="#/i/${esc(id)}">${esc(text)}</a>` : esc(text));
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const slugify = s => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const locSlug = l => slugify(String(l).replace(/,\s*Rotation [A-Z]$/, ''));
const aOrAn = w => (/^[AEIOU]/i.test(w) ? 'an' : 'a');
// what a mod fits, with the item data's shouting ("WARFRAME") turned into normal case
const fits = s => String(s || '').replace(/\b[A-Z]{3,}\b/g, w => w[0] + w.slice(1).toLowerCase());
// "A", "A and B", "A, B and C"
const andList = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const fmtDate = d =>new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const state = {
  items: [], byId: new Map(), byName: new Map(), wfm: {}, locs: [], locSet: new Set(),
  q: '', cat: 'all', prime: false, unvaulted: false, tradable: false, sort: 'name',
  results: [], shown: 0, active: -1, current: null, view: 0,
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
    it._subs = [...(it.parts || []), ...(it.rewards || [])].map(p => [norm(p.n), p.n]);
    it._extra = norm([it.t, it.mod?.compat].filter(Boolean).join(' '));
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
  for (const ch of ws?.duviriCycle?.choices || []) for (const c of ch.choices || []) add(c, 'In the Circuit this week');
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
      ? (a, b) => ORDER.indexOf(a[1].cat) - ORDER.indexOf(b[1].cat) || a[1].n.localeCompare(b[1].n)
      : (a, b) => a[1].n.localeCompare(b[1].n),
    new: (a, b) => (b[1].added || '').localeCompare(a[1].added || '') || a[1].n.localeCompare(b[1].n),
    mr: (a, b) => (b[1].mr || 0) - (a[1].mr || 0) || a[1].n.localeCompare(b[1].n),
  }[state.sort];
  out.sort((a, b) => (tokens.length ? b[0] - a[0] : 0) || by(a, b));
  state.results = out.map(x => x[1]);
  state.shown = 0;
  state.active = tokens.length && state.results.length ? 0 : -1;
  $('#rows').innerHTML = '';
  $('#count').textContent = `${fmt(state.results.length)} ${state.results.length === 1 ? 'result' : 'results'}`;
  // the heading stays short; the search itself goes on its own line so a long one is never cut off
  $('#list-title').textContent = state.q ? (fuzzy ? 'Close matches' : 'Results') : state.cat === 'all' ? 'All items' : CAT_LABEL[state.cat];
  $('#list-q').hidden = !state.q;
  $('#list-q').innerHTML = state.q ? `${fuzzy ? 'No exact match for' : 'For'} <b>“${esc(state.q)}”</b>${state.cat !== 'all' ? ` in ${esc(CAT_LABEL[state.cat])}` : ''} · <button type="button">Clear</button>` : '';
  if (!state.results.length) {
    $('#rows').innerHTML = `<li class="empty"><b>Nothing matches${state.q ? ` “${esc(state.q)}”` : ''}</b>
      ${narrowed ? 'Filters are narrowing the list. Clear them to search everything.' : 'Check the spelling, or search a part name like “chassis”, a relic like “lith g1”, or a mission like “fossa”.'}
      ${narrowed ? `<br><button class="btn" type="button" id="clear-filters">Clear filters</button>` : ''}</li>`;
  }
  renderMore();
}

function clearFilters() {
  Object.assign(state, { cat: 'all', prime: false, unvaulted: false, tradable: false });
  for (const id of ['#f-prime', '#f-unvaulted', '#f-tradable']) $(id).checked = false;
  document.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.cat === 'all'));
  applyFilters();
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

function dropsHTML(drops, cap = 4) {
  if (!drops?.length) return '';
  const tiers = openFissures();
  const li = d => {
    let tag = '';
    if (d.id) {
      if (d.vaulted) tag = '<span class="badge vaulted">Vaulted</span>';
      else {
        const tier = relicTier(d.l), o = openFor(tiers, tier);
        const title = o.own.length ? `${aOrAn(tier) === 'an' ? 'An' : 'A'} ${tier} fissure is open now` : 'An Omnia fissure is open now, and it takes a relic of any tier';
        tag = o.own.length || o.omnia.length ? `<a class="badge live" href="#/farm" title="${esc(title)}">${icon('bolt')}Fissure open</a>` : '<span class="badge avail">Unvaulted</span>';
      }
    }
    const sq = d.id && TIER_HUE[relicTier(d.l)] ? `<span class="hue" style="--hue:${TIER_HUE[relicTier(d.l)]}"></span>` : '';
    return `<li><span class="loc${d.vaulted ? ' vaulted' : ''}">${sq}${d.id ? link(d.id, d.l) : locLink(d.l)}${tag}</span><span class="ch">${chance(d)}</span></li>`;
  };
  const rest = drops.slice(cap);
  return drops.slice(0, cap).map(li).join('') +
    (rest.length ? `<li><button class="more" type="button" data-more='${esc(JSON.stringify(rest))}'>${rest.length} more ${rest.length === 1 ? 'source' : 'sources'} ${icon('down')}</button></li>` : '');
}

const stat = (k, v) => `<div class="stat"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
const fact = (k, v) => (v == null || v === '' ? '' : `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`);
const pips = n => `<span class="pips" role="img" aria-label="${n} of 5">${[1, 2, 3, 4, 5].map(i => `<span class="${i <= n ? 'on' : ''}"></span>`).join('')}</span>`;
const isOwnBlueprint = (it, p) => norm(p.n) === norm(it.n + ' Blueprint');

function marketURL(slug) { return `https://warframe.market/items/${encodeURIComponent(slug)}`; }

// ---------- how to get it: a written route built from the data ----------
function howToGet(it) {
  const lines = [];
  const parts = (it.parts || []).filter(p => p.drops?.length || p.ducats || isOwnBlueprint(it, p));
  const tiers = openFissures();
  if (FOUNDERS.has(it.n)) {
    lines.push(`${esc(it.n)} was a reward for Founders, who backed Warframe in 2012 and 2013. It can’t be traded, and there’s no way to get it now.`);
  } else if (isPrimed(it)) {
    const here = liveSources().get(it._name)?.startsWith('Baro');
    lines.push(here ? 'Baro Ki’Teer has it on this visit. Primed mods also trade between players.'
      : 'Baro Ki’Teer sells Primed mods on some of his visits, and you can trade for them.');
  } else if (it.parts?.length && it.prime) {
    if (it.vaulted) {
      lines.push(`${esc(it.n)} is vaulted: its relics don’t drop in missions until Prime Resurgence brings them back. Trading is the quickest way to get it${it.m ? '<span data-set-clause></span>' : ''}.`);
    } else {
      const relicParts = parts.filter(p => p.drops?.some(d => d.id && !d.vaulted));
      const openNow = relicParts.filter(p => p.drops.some(d => d.id && !d.vaulted && openCount(tiers, relicTier(d.l))));
      const n = relicParts.length, k = openNow.length;
      const nowLine = !ws || wsStale() || !n ? ''
        : k === n ? (n === 1 ? ' Its part has a matching fissure open right now.' : ` All ${n} parts have a matching fissure open right now.`)
        : k ? ` Right now ${k} of ${n} parts ${k === 1 ? 'has' : 'have'} a matching fissure open.`
        : n === 1 ? ' Its part has no matching fissure open right now.' : ` None of the ${n} parts has a matching fissure open right now.`;
      lines.push(`Open the relics below in Void Fissures, then build it in the Foundry.${nowLine}`);
    }
  } else if (it.parts?.length) {
    const bp = it.parts.find(p => isOwnBlueprint(it, p));
    if (bp?.drops?.length) lines.push(`The blueprint drops from ${locLink(bp.drops[0].l)}${bp.drops[0].ch ? ` (${bp.drops[0].ch}%)` : ''}.`);
    else if (it.bpDrops?.length) lines.push(`The blueprint drops from ${locLink(it.bpDrops[0].l)}${it.bpDrops[0].ch ? ` (${it.bpDrops[0].ch}%)` : ''}.`);
    else if (it.build?.bp) lines.push(`Buy the blueprint from the in-game Market for ${fmt(it.build.bp)} credits.`);
    else lines.push('The blueprint isn’t a mission drop or sold for credits. Check the wiki for its source.');
    const where = [...new Set(it.parts.filter(p => !isOwnBlueprint(it, p) && p.drops?.length).map(p => p.drops[0].l))];
    if (where.length) {
      const shown = where.slice(0, 3).map(locLink), extra = where.length - 3;
      lines.push(`The parts drop from ${extra > 0 ? `${shown.join(', ')} and ${extra} more ${extra === 1 ? 'place' : 'places'}` : andList(shown)}.`);
    }
    if (it.build?.plat) lines.push(`Or buy it ready-built from the in-game Market for ${fmt(it.build.plat)} platinum.`);
  } else if (it.drops?.length && it.cat !== 'relic') {
    const best = it.drops[0];
    lines.push(`It drops in ${it.drops.length >= 12 ? 'many places' : `${it.drops.length} ${it.drops.length === 1 ? 'place' : 'places'}`}. Best odds: ${best.id ? link(best.id, best.l) : locLink(best.l)}${best.ch ? ` at ${best.ch}%` : ''}.${it.tradable ? ' You can also trade for it.' : ''}`);
  } else if (it.cat === 'relic') {
    if (it.vaulted) lines.push('This relic is vaulted and no longer drops. Trade for one, or wait for Prime Resurgence to bring it back.');
    else if (it.drops?.length) lines.push(`Best odds: ${locLink(it.drops[0].l)} at ${it.drops[0].ch}%. Open it in ${aOrAn(it.tier)} ${esc(it.tier)}${it.tier === 'Omnia' ? '' : ' or Omnia'} fissure.`);
  } else if (it.cat !== 'resource') {
    lines.push(`Not a mission drop. Check the wiki for its source${it.tradable ? ', or trade for it' : ''}.`);
  }
  return lines;
}

function renderDetail(it) {
  const live = liveSources().get(it._name);
  const tags = [`<span class="badge">${esc(it.t || CAT_LABEL[it.cat])}</span>`];
  if (it.prime) tags.push('<span class="badge prime">Prime</span>');
  const sb = statusBadge(it); if (sb) tags.push(sb);
  if (live) tags.push(`<a class="badge live" href="#/live">${icon('bolt')}${esc(live)}</a>`);
  if (it.tradable) tags.push('<span class="badge">Tradable</span>');

  const ducatsTotal = (it.parts || []).reduce((t, p) => t + (p.ducats || 0) * (p.qty || 1), 0);
  const facts = [
    fact('Mastery rank', it.mr ? `MR ${it.mr}` : null),
    fact('Build cost', it.build?.credits ? `${fmt(it.build.credits)} cr${it.build.time ? ` · ${fmtTime(it.build.time)}` : ''}` : null),
    fact('Blueprint', it.build?.bp ? `${fmt(it.build.bp)} cr` : null),
    fact('In-game Market', it.build?.plat ? `${fmt(it.build.plat)}p` : null),
    fact('Ducats', ducatsTotal ? `${fmt(ducatsTotal)} for all parts` : null),
    fact('Vaulted since', it.vaultDate ? fmtDate(it.vaultDate) : null),
    fact('Released', it.added ? fmtDate(it.added) : null),
  ].join('');

  const s = [];
  // set or parts: answered right under the name once every part has a live price (filled by fillPrices)
  const verdict = it.prime && !FOUNDERS.has(it.n) && it.m && it.parts?.some(p => p.m);
  s.push(`<a class="sticky-title" href="#/" aria-label="Back to all items">${icon('back')}<span>${esc(it.n)}</span></a><div class="card marquee" style="--hue:${hueOf(it)}"><a class="detail-close" href="#/"><span class="d">${icon('close')} Close</span><span class="m">${icon('back')} All items</span></a>
    <div class="hero">${img(it.img, 'thumb lg')}<div><h2>${esc(it.n)}</h2>
    <div class="sub">${esc(CAT_LABEL[it.cat] || '')}</div>
    <div class="tags">${tags.join('')}</div></div></div>
    ${verdict ? '<p class="verdict-strip" id="verdict" aria-live="polite">Checking live prices…</p>' : ''}
    <div class="actions">
      ${FOUNDERS.has(it.n) ? '' : wishButton(it)}
      ${it.wiki ? `<a class="btn" href="${esc(it.wiki)}" target="_blank" rel="noopener">Wiki ${icon('external')}</a>` : ''}
      ${it.m ? `<a class="btn" href="${marketURL(it.m)}" target="_blank" rel="noopener">warframe.market ${icon('external')}</a>` : ''}
      <button class="btn" id="copy-link" type="button">${icon('link')} <span>Copy link</span></button>
    </div></div>`);
  // answer first: description and facts follow the route and the price
  const infoCard = it.desc || facts ? `<div class="card info"><h2>About</h2>
    ${it.desc ? `<p class="desc" style="margin-top:0">${esc(it.desc)}</p>` : ''}
    ${facts ? `<dl class="facts">${facts}</dl>` : ''}</div>` : '';

  const route = howToGet(it);
  // vaulted items: trading is the answer, so the price comes before the parts
  const priceCard = it.m || (it.prime && it.parts?.some(p => p.m)) ? `<div class="card" id="price-card"><h2>Price <small>warframe.market · PC</small></h2><div class="price-body"><p class="muted">Loading prices…</p></div></div>` : '';
  // a part whose relics are all vaulted collapses to one line
  const partDrops = drops => (drops.every(d => d.id && d.vaulted)
    ? `<details class="more-list vaulted-drops"><summary>${drops.length} ${drops.length === 1 ? 'relic' : 'relics'} · all vaulted</summary><ul class="drops">${dropsHTML(drops, drops.length)}</ul></details>`
    : `<ul class="drops">${dropsHTML(drops)}</ul>`);
  if (it.parts?.length) {
    // components first, crafting resources (Orokin Cell, Neurodes) after
    const isRes = p => state.byName.get(norm(p.n))?.cat === 'resource';
    const parts = [...it.parts].sort((a, b) => isRes(a) - isRes(b));
    const relicOdds = it.parts.some(p => p.drops?.some(d => d.id && d.chR != null));
    s.push(`<div class="card"><h2>How to get it</h2>
      ${route.length ? `<div class="route">${route.map(l => `<p>${l}</p>`).join('')}</div>` : ''}
      <div class="label">Parts${it.build?.credits ? ` <span class="muted">· ${fmt(it.build.credits)} credits${it.build.time ? ` and ${fmtTime(it.build.time)}` : ''} to build</span>` : ''}${relicOdds ? ` <span class="muted">· relic odds Intact${ARROW}Radiant</span>` : ''}</div>
      ${parts.map(p => {
        const own = isOwnBlueprint(it, p) && !p.drops?.length;
        const src = own ? (it.bpDrops?.length ? partDrops(it.bpDrops) : it.build?.bp ? `<p class="part-src">In-game Market · ${fmt(it.build.bp)} credits</p>` : '') : p.drops?.length ? partDrops(p.drops) : '';
        return `<div class="part" data-part="${esc(slugify(p.n))}"><div class="part-head">${img(p.img, 'thumb sm')}
          <div><div class="nm">${p.id ? link(p.id, p.n) : esc(p.n)}</div>${p.qty > 1 ? `<div class="meta">×${fmt(p.qty)}</div>` : ''}</div>
          <div class="part-val">${p.m && p.ducats ? `<span class="pp" data-p48="${esc(p.m)}" data-ducats="${p.ducats}"></span>` : ''}${p.ducats ? `<span class="ducats">${p.ducats} ducats</span>` : ''}</div></div>
          ${src}</div>`;
      }).join('')}</div>`);
  } else if (route.length && it.cat !== 'relic') {
    s.push(`<div class="card"><h2>How to get it</h2><div class="route">${route.map(l => `<p>${l}</p>`).join('')}</div>
      ${it.drops?.length && it.cat !== 'relic' ? `<div class="label">${it.cat === 'resource' ? 'Drops from' : 'All sources'}</div><ul class="drops flat">${dropsHTML(it.drops, 6)}</ul>` : ''}</div>`);
  }

  if (priceCard) s.push(priceCard);
  if (!it.rewards?.length) s.push(infoCard);

  if (it.rewards?.length) {
    const RAR = { Common: ['Com', 'var(--common)'], Uncommon: ['Unc', 'var(--uncommon)'], Rare: ['Rare', 'var(--rare)'] };
    // the item data mislabels relic rewards, so rarity comes from the Intact chance (25.33% common, 11% uncommon, 2% rare)
    const rarityOf = r => (r.ch >= 20 ? 'Common' : r.ch >= 5 ? 'Uncommon' : 'Rare');
    s.push(`<div class="card"><h2>Rewards <small>odds Intact${ARROW}Radiant · ≈ daily average price</small></h2>
      ${hiscore(it.rewards.map(r => ({
        tag: RAR[rarityOf(r)][0], hue: RAR[rarityOf(r)][1],
        name: link(r.id, r.n), sub: `${r.ch}%${r.chR != null ? `${ARROW}${r.chR}%` : ''} · ${rarityOf(r)}`,
        score: r.m ? `<span data-p48="${esc(r.m)}">…</span>` : '<span class="none">no price</span>',
      })), 'norank')}
      <div class="relic-value" id="relic-value"></div></div>`);
    s.push(`<div class="card"><h2>How to get it</h2>${route.length ? `<div class="route">${route.map(l => `<p>${l}</p>`).join('')}</div>` : ''}
      ${it.drops?.length ? `<div class="label">Where this relic drops</div><ul class="drops flat">${dropsHTML(it.drops, 6)}</ul>` : ''}</div>`);
    s.push(infoCard);
  }

  if (it.mod) {
    const m = it.mod;
    // the item data flags some general mods (Primed Flow) as augments; a real augment fits one named Warframe or weapon
    const augFor = m.augment && m.compat && findByName(m.compat);
    s.push(`<div class="card"><h2>${m.rank != null ? `At max rank (${m.rank})` : 'At max rank'}</h2>
      ${m.max?.length ? `<ul class="modlines">${m.max.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      <div class="label">Details</div><dl class="stats">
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
      ${it.passive ? `<li><span class="n"></span><b>Passive</b><p>${passive}</p></li>` : ''}
      ${it.abilities.map((a, i) => `<li><span class="n">${i + 1}</span><b>${esc(a.n)}</b><p>${esc(a.d)}</p></li>`).join('')}</ol>
      ${gaps ? `<p class="note">? is a number the item data leaves out.${it.wiki ? ` <a href="${esc(it.wiki)}" target="_blank" rel="noopener">The wiki has it</a>.` : ''}</p>` : ''}</div>`);
  }

  if (it.cat === 'resource' && !it.drops?.length) {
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
  fillPrices(it, state.view);
}

// prices arrive after the page renders; `view` guards against filling a page the user already left
async function fillPrices(it, view) {
  const needs48 = it.prime || it.cat === 'relic';
  const [p48, orders] = await Promise.all([needs48 ? load48() : Promise.resolve(new Map()), it.m ? loadOrders(it.m) : Promise.resolve(null)]);
  if (view !== state.view) return;
  const root = $('#detail');

  root.querySelectorAll('[data-p48]').forEach(el => {
    const p = p48.get(el.dataset.p48);
    if (!p) { el.innerHTML = el.closest('.hs-score') ? '<span class="none">no price</span>' : ''; return; }
    if (el.classList.contains('pp')) {
      const ratio = el.dataset.ducats / p.p;
      el.innerHTML = `<span title="Estimate from warframe.market daily price data">≈${plat(p.p)}</span>${ratio >= 10 ? ' <span class="badge" title="10 or more ducats per platinum: worth more at a Ducat Kiosk">Better as ducats</span>' : ''}`;
    } else if (el.closest('.hs-score')) el.innerHTML = unitize('≈' + plat(p.p));
    else el.textContent = plat(p.p);
  });

  const online = o => o.s === 'ingame' || o.s === 'online';
  const tradeParts = (it.parts || []).filter(p => p.m);
  const median = it.m && p48.get(it.m);
  let setSell = null, stale = false;

  const body = root.querySelector('#price-card .price-body');
  if (body) {
    const rows = [];
    const ranked = ['mod', 'arcane'].includes(it.cat) && it.mod?.rank;
    const groups = ranked ? [['Unranked', o => !o.r], [`Rank ${it.mod.rank}`, o => o.r === it.mod.rank]] : [['', () => true]];
    if (orders && !orders.missing) {
      for (const [label, f] of groups) {
        const sell = orders.sell.filter(o => online(o) && f(o)).map(o => o.p);
        const buy = orders.buy.filter(o => online(o) && f(o)).map(o => o.p);
        if (!sell.length && !buy.length) continue;
        if (!label && sell.length) setSell = Math.min(...sell);
        rows.push(`<div class="price-row">${label ? `<span class="price-label">${esc(label)}</span>` : ''}
          <div><dt>Cheapest seller online</dt><dd>${sell.length ? unitize(plat(Math.min(...sell))) : '<span class="none">None online</span>'}</dd></div>
          <div><dt>Best buy offer</dt><dd>${buy.length ? unitize(plat(Math.max(...buy))) : '<span class="none">No offers</span>'}</dd></div></div>`);
        if (sell.length && buy.length && Math.max(...buy) > Math.min(...sell)) {
          if (!label) stale = true;
          rows.push('<p class="note" style="margin-top:4px">The best buy offer is above the cheapest sell offer. One of those listings is probably out of date: check warframe.market before you trade.</p>');
        }
      }
    }
    // no live orders (the hosted site can't reach warframe.market's order book): show the daily average instead
    if (!orders && median) {
      rows.push(`<div class="price-row"><div><dt>Daily average${priceDay ? ` · ${fmtDay(priceDay)}` : ''}</dt><dd>${unitize('≈' + plat(median.p))}</dd></div></div>`);
    }
    if (!orders && it.m) rows.push(`<p class="note" style="margin-top:4px">Live seller prices aren’t available on Framedex. <a href="${marketURL(it.m)}" target="_blank" rel="noopener">warframe.market</a> has the current listings.</p>`);
    // spelled out on the page, because tooltips never show on a phone
    if (it.prime && tradeParts.length) rows.push(`<p class="note">${orders ? 'Part prices in the list above are the cheapest seller online now; ≈ marks a daily average.' : `Part prices in the list above are warframe.market daily averages${priceDay ? ` from ${fmtDay(priceDay)}` : ''}.`} “Better as ducats” means a part gets 10 or more ducats for each platinum it sells for. Trade it in at a relay’s Ducat Kiosk and spend the ducats at Baro Ki’Teer.</p>`);
    // the vaulted route sentence: the clause depends on what price data exists
    const clauseEl = root.querySelector('[data-set-clause]');
    if (clauseEl) clauseEl.innerHTML = setSell != null ? `: sellers online start at <b>${plat(setSell)}</b> for the set`
      : median ? `: the set’s daily average price is about <b>${plat(median.p)}</b>` : ': check warframe.market for the set price';
    body.innerHTML = rows.length ? rows.join('') : `<p class="muted" style="margin:0">No current orders found. <a href="${marketURL(it.m || '')}" target="_blank" rel="noopener">Check warframe.market</a>.</p>`;
  }

  // the verdict under the name: waits until every part has a live price, then answers once
  const v = root.querySelector('#verdict');
  if (v && tradeParts.length) {
    const n = tradeParts.length;
    const trades = k => `${k} ${k === 1 ? 'trade' : 'trades'}`;
    const live = new Map();
    if (liveOrders) v.textContent = `Checking live prices (0 of ${n} parts)…`;
    // one part at a time, to stay gentle on warframe.market (skipped when live prices are off)
    for (const [k, p] of liveOrders ? tradeParts.entries() : []) {
      const o = await loadOrders(p.m);
      if (view !== state.view) return;
      const sells = (o?.sell || []).filter(online).map(x => x.p);
      if (sells.length) {
        live.set(p.m, Math.min(...sells));
        const chip = root.querySelector(`.pp[data-p48="${CSS.escape(p.m)}"]`);
        if (chip) {
          const ratio = chip.dataset.ducats / live.get(p.m);
          chip.innerHTML = `<span>${plat(live.get(p.m))}</span>${ratio >= 10 ? ' <span class="badge">Better as ducats</span>' : ''}`;
        }
      }
      v.textContent = `Checking live prices (${k + 1} of ${n} parts)…`;
      if (!liveOrders) break;
      if (k < n - 1) await new Promise(r => setTimeout(r, 350));
    }
    if (setSell != null && live.size === n) {
      const sum = tradeParts.reduce((t, p) => t + live.get(p.m) * (p.qty || 1), 0);
      const diff = Math.round(setSell - sum);
      const buy = stale ? 'Probably buy' : 'Buy';
      v.innerHTML = (Math.abs(diff) < 3
        ? `<b>About the same:</b> the set is ${plat(setSell)} in one trade, and the parts come to ${plat(sum)} over ${trades(n)}.`
        : diff < 0 ? `<b>${buy} the set:</b> ${plat(setSell)} in one trade, against ${plat(sum)} for the parts over ${trades(n)}.`
        : `<b>${buy} the parts:</b> ${plat(sum)} over ${trades(n)}, against ${plat(setSell)} for the set in one trade.`)
        + (stale ? ' One set listing looks out of date. Check warframe.market first.' : '');
    } else if (median && tradeParts.every(p => p48.has(p.m))) {
      const sum = tradeParts.reduce((t, p) => t + p48.get(p.m).p * (p.qty || 1), 0);
      const diff = Math.round(median.p - sum);
      const when = priceDay ? ` from ${fmtDay(priceDay)}` : '';
      const note = !orders || !liveOrders ? `These are warframe.market daily averages${when}.`
        : `These are daily averages${when}, because ${setSell == null ? 'nobody is selling the set online right now' : 'a part has no seller online right now'}.`;
      v.innerHTML = `${Math.abs(diff) < 3 ? '<b>Usually about the same:</b>' : diff < 0 ? '<b>The set is usually cheaper:</b>' : '<b>The parts are usually cheaper:</b>'} set ≈${plat(median.p)}, parts ≈${plat(sum)} over ${trades(n)}. ${note}`;
    } else v.remove();
  }

  // relic: expected value per opening at Intact and Radiant
  const rv = root.querySelector('#relic-value');
  if (rv && it.rewards?.length) {
    const ev = key => it.rewards.reduce((t, r) => t + ((r[key] ?? r.ch) / 100) * (p48.get(r.m)?.p ?? 0), 0);
    const known = it.rewards.filter(r => r.m && p48.has(r.m)).length;
    if (!known) { rv.innerHTML = ''; return; }
    const intact = ev('ch'), radiant = ev('chR'), gain = radiant - intact;
    const o = openFor(openFissures(), it.tier), k = o.own.length + o.omnia.length;
    const where = [o.own.length && `${o.own.length} ${esc(it.tier)}`, o.omnia.length && `${o.omnia.length} Omnia`].filter(Boolean).join(' and ');
    rv.innerHTML = `<dl class="value-grid">
      <div><dt>Average value · Intact</dt><dd>${unitize('≈' + plat(intact))}</dd></div>
      <div><dt>Average value · Radiant</dt><dd>${unitize('≈' + plat(radiant))}</dd></div></dl>
      <p class="note">Refining to Radiant (100 Void Traces) ${gain >= 0.5 ? `adds about ${plat(gain)} per opening` : 'barely changes the value'}.${k && !it.vaulted ? ` You can open it in ${where} ${k === 1 ? 'fissure' : 'fissures'} now. <a href="#/farm">See what to run</a>.` : ''}</p>`;
  }
}

function dmgHTML(dmg) {
  const total = Object.values(dmg).reduce((a, b) => a + b, 0) || 1;
  const e = Object.entries(dmg).sort((a, b) => b[1] - a[1]);
  const name = k => k[0].toUpperCase() + k.slice(1);
  return `<div class="label">Damage</div><div class="dmgbar" role="img" aria-label="${esc(e.map(([k, v]) => `${name(k)} ${v}`).join(', '))}">${e.map(([k, v]) => `<span style="flex:${v / total};background:${DMG_COLORS[k] || '#8d83b4'}"></span>`).join('')}</div>
    <div class="dmglegend">${e.map(([k, v]) => `<span><i style="background:${DMG_COLORS[k] || '#8d83b4'}"></i>${esc(name(k))}<b>${fmt(v)}</b></span>`).join('')}</div>`;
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
      b.classList.add('done'); b.innerHTML = `${icon('check')} <span>Link copied</span>`;
      setTimeout(() => { b.classList.remove('done'); b.innerHTML = `${icon('link')} <span>Copy link</span>`; }, 1600);
    });
  });
}
const closeLink = `<a class="detail-close" href="#/"><span class="d">${icon('close')} Close</span><span class="m">${icon('back')} All items</span></a>`;

// ---------- location pages ----------
function fissureAt(base) {
  // "Venus/Fossa (Assassination)" ↔ fissure node "Fossa (Venus)"
  const m = base.match(/^([^/]+)\/([^(]+?)\s*\(/);
  if (!m) return null;
  const node = `${m[2].trim()} (${m[1].trim()})`;
  return (ws?.fissures || []).find(f => !f.expired && new Date(f.expiry) > Date.now() && f.node === node) || null;
}
async function renderLocation(slug, view) {
  showDetail(`<div class="card">${closeLink}<p class="muted">Loading drops…</p></div>`, 'Framedex');
  let L;
  try { L = (await loadLocations())[slug]; } catch { L = null; }
  if (view !== state.view) return;
  if (!L) { showDetail(`<div class="card">${closeLink}<h2>Location not found</h2><p class="muted" style="margin:0">That location isn’t in the drop data. Try searching for it instead.</p></div>`, 'Framedex'); return; }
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
  const html = [`<div class="card marquee" style="--hue:var(--violet)">${closeLink}
    <div class="hero">${`<span class="thumb lg glyph">${icon('pin')}</span>`}<div><h2>${esc(L.n)}</h2>
    <div class="sub">${mission ? 'Mission' : 'Enemy or activity'} · ${fmt(seen.size)} ${seen.size === 1 ? 'drop' : 'drops'} from ${fmt(ids.size)} ${ids.size === 1 ? 'item' : 'items'}</div>
    ${fis ? `<div class="tags"><a class="badge live" href="#/farm">${icon('bolt')}${esc(fis.tier)} fissure here now${fis.isHard ? ' · Steel Path' : ''}</a></div>` : ''}</div></div>
    ${groups.size > 1 && endless ? '<p class="desc">Rewards cycle A, A, B, C, then repeat.</p>' : ''}</div>`];
  for (const [rot, list] of [...groups].sort((a, b) => a[0].localeCompare(b[0]))) {
    html.push(`<div class="card"><h2>${rot ? `Rotation ${esc(rot)}` : 'Drops'} <small>${list.length} ${list.length === 1 ? 'drop' : 'drops'}</small></h2><ul class="drops flat">
      ${list.map(([id, label, ch, r]) => { const it = state.byId.get(id); return `<li><span class="loc">${it ? `<a href="#/i/${esc(id)}">${esc(label)}</a>` : esc(label)}${r ? ` <span class="r-${esc(r)} rar">${esc(r)}</span>` : ''}</span><span class="ch"><b>${ch}%</b></span></li>`; }).join('')}
    </ul></div>`);
  }
  showDetail(html.join(''), `${L.n} · Framedex`);
}

// ---------- farm now ----------
async function renderFarm(view) {
  showDetail(`<div class="card">${closeLink}<h2 class="page-title">Farm now</h2><p class="muted">Loading live missions and prices…</p></div>`, 'Farm now · Framedex');
  const p48 = await load48();
  if (!ws) await liveReady;
  if (view !== state.view) return;
  const tiers = openFissures();
  const relics = state.items.filter(i => i.cat === 'relic' && !i.vaulted && i.rewards?.length);
  const value = r => r.rewards.reduce((t, x) => t + (x.ch / 100) * (p48.get(x.m)?.p ?? 0), 0);
  // fallback ranking when prices fail: ducats of the matching prime part ("X Chassis Blueprint" reward ↔ "X Chassis" part)
  const base = s => norm(s).replace(/ blueprint$/, '');
  const ducatValue = r => r.rewards.reduce((t, x) => {
    const part = x.id && state.byId.get(x.id)?.parts?.find(p => base(p.n) === base(x.n));
    return t + (x.ch / 100) * (part?.ducats || 0);
  }, 0);
  const havePrices = p48.size > 0;

  const html = [`<div class="card marquee" style="--hue:var(--violet)">${closeLink}<h2 class="page-title">Farm now</h2>
    <p class="sub" style="margin:6px 0 0;max-width:62ch">The best relics to open in each fissure tier that’s up now. ${havePrices
      ? `Scores are the average platinum per Intact opening, from warframe.market’s daily prices${priceDay ? ` of ${fmtDay(priceDay)}` : ''}.`
      : 'Trade prices didn’t load, so scores are the average ducats per Intact opening instead.'}</p></div>`];

  // per open tier: its relics ranked by value, and its fissures (closing soonest first); Omnia fissures take any relic
  const score = v => (havePrices ? `≈${plat(v)}` : `≈${Math.round(v)}d`);
  const topReward = r => [...r.rewards].sort((a, b) => (p48.get(b.m)?.p ?? 0) - (p48.get(a.m)?.p ?? 0))[0];
  const ranked = relics.map(r => ({ r, v: havePrices ? value(r) : ducatValue(r) })).sort((a, b) => b.v - a.v);
  const tierRows = TIERS.map(tier => {
    const t = tiers.get(tier);
    if (!t || !(t.normal.length + t.hard.length + t.storm.length)) return null;
    const list = [...t.normal, ...t.hard, ...t.storm].sort((a, b) => new Date(a.expiry) - new Date(b.expiry));
    const best = ranked.filter(({ r }) => tier === 'Omnia' || r.tier === tier);
    // the fissure to recommend: a normal one with the most time left, else Steel Path
    const runIn = [...t.normal].sort((a, b) => new Date(b.expiry) - new Date(a.expiry))[0] || [...t.hard].sort((a, b) => new Date(b.expiry) - new Date(a.expiry))[0];
    return { tier, t, list, best, runIn };
  }).filter(Boolean).sort((a, b) => (b.best[0]?.v ?? -1) - (a.best[0]?.v ?? -1));

  // the answer first: the three best relics you can open right now, and where (its own tier's fissure before an Omnia one)
  const seenRelic = new Set();
  const lead = tierRows.filter(x => x.runIn).flatMap(x => x.best.slice(0, 3).map(b => ({ ...b, x })))
    .sort((a, b) => b.v - a.v || (a.x.tier === 'Omnia') - (b.x.tier === 'Omnia'))
    .filter(({ r }) => !seenRelic.has(r.id) && seenRelic.add(r.id)).slice(0, 3);
  if (lead.length) {
    html.push(`<div class="card"><h2>Best relics to open now <small>with a fissure open</small></h2>${hiscore(lead.map(({ r, v, x }) => ({
      tag: r.tier, tier: r.tier, name: `<a href="#/i/${esc(r.id)}">${esc(r.n)}</a>`,
      sub: [x.tier === 'Omnia' ? 'Omnia fissure' : '', fisMission(x.runIn), fisWhere(x.runIn), x.runIn.isHard ? 'Steel Path' : '', `${cd(x.runIn.expiry)} left`].filter(Boolean).join(' · '), score: score(v),
    })), 'ranked')}</div>`);
  } else {
    // no fissure to open a relic in (none open, or the game data is old): still answer with the best relics by value
    const why = !ws ? 'Live game data isn’t loading, so open fissures can’t be shown.'
      : wsStale() ? `The game data was last updated ${ago(wsAge())}, so open fissures can’t be shown until it catches up.`
      : 'No fissures are open right now.';
    const boards = ['Lith', 'Meso', 'Neo', 'Axi'].map(tier => {
      const rows = ranked.filter(({ r }) => r.tier === tier).slice(0, 3);
      return rows.length ? `<div class="label"><span class="hue" style="--hue:${TIER_HUE[tier]}"></span>${tier}</div>${hiscore(rows.map(({ r, v }) => ({ tag: tier, tier, name: `<a href="#/i/${esc(r.id)}">${esc(r.n)}</a>`, sub: `best: ${esc(topReward(r).n)}`, score: score(v) })), 'ranked notag')}` : '';
    }).join('');
    html.push(`<div class="card"><h2>High scores <small>best unvaulted relics by tier</small></h2>
      <p class="note" style="margin-top:0">${why} Open one of these in a fissure of its tier, or in any Omnia fissure.</p>${boards}</div>`);
  }

  // the wishlist card is always here, so "Farm my wishlist" never lands on nothing
  const wishRows = wishFarmRows(tiers);
  const vaultedWish = [...wish].map(id => state.byId.get(id)).filter(it => it?.vaulted);
  html.push(`<div class="card"><h2>For your wishlist <small>parts you can farm now</small></h2>
    ${wishRows.length ? hiscore(wishRows) : wish.size
      ? `<p class="muted" style="margin:0">Nothing on your wishlist drops from an open fissure at the moment.${vaultedWish.length ? ` ${(() => {
        const names = vaultedWish.slice(0, 3).map(it => `<a href="#/i/${esc(it.id)}">${esc(it.n)}</a>`), extra = vaultedWish.length - 3;
        return extra > 0 ? `${names.join(', ')} and ${extra} more` : andList(names);
      })()} ${vaultedWish.length === 1 ? 'is' : 'are'} vaulted. Trade for ${vaultedWish.length === 1 ? 'it' : 'them'} instead.` : ''}</p>`
      : '<p class="muted" style="margin:0">Add items to your wishlist and the parts you can farm show up here.</p>'}</div>`);

  // each tier: top three relics and the next three fissures, the rest behind "show more"
  const more = (rows, cls, n) => (rows.length > 3 ? `<details class="more-list"><summary>${rows.length - 3} more ${rows.length - 3 === 1 ? n.replace(/s$/, '') : n}</summary>${hiscore(rows.slice(3), cls)}</details>` : '');
  for (const { tier, t, list, best } of tierRows) {
    const counts = [t.normal.length && `${t.normal.length} normal`, t.hard.length && `${t.hard.length} Steel Path`, t.storm.length && `${t.storm.length} Void Storm`].filter(Boolean).join(' · ');
    // Omnia boards mix tiers, so their rows keep the tier tag
    const cls = tier === 'Omnia' ? '' : 'notag';
    const relicRows = best.slice(0, 8).map(({ r, v }) => ({ tag: r.tier, tier: r.tier, name: `<a href="#/i/${esc(r.id)}">${esc(r.n)}</a>`, sub: `best: ${esc(topReward(r).n)}`, score: score(v) }));
    const fisRows = list.map(fisRow);
    html.push(`<div class="card"><h2><span><span class="hue" style="--hue:${TIER_HUE[tier]}"></span>${esc(tier)} fissures</span> <small>${counts}</small></h2>
      ${tier === 'Omnia' ? '<p class="note" style="margin-top:0">Omnia fissures take a relic of any tier.</p>' : ''}
      ${relicRows.length ? `<div class="label"${tier === 'Omnia' ? '' : ' style="margin-top:0"'}>High scores · best relics to open</div>${hiscore(relicRows.slice(0, 3), `ranked ${cls}`)}${more(relicRows, cls, 'relics')}`
        : (tier === 'Requiem' ? '' : `<p class="note" style="margin-top:0">No unvaulted ${esc(tier)} relics in the data.</p>`)}
      <div class="label">Open now · closing soonest first</div>${hiscore(fisRows.slice(0, 3), 'notag')}${more(fisRows, 'notag', 'fissures')}</div>`);
  }

  const inv = uniqueInvasions(ws?.invasions);
  if (inv.length) html.push(`<div class="card"><h2>Invasions <small>${inv.length} active</small></h2><ul class="list">${inv.map(i => {
    const rw = side => (side?.reward?.countedItems || []).map(c => `${c.count > 1 ? c.count + '× ' : ''}${nameLink(c.type)}`).join(', ');
    const a = rw(i.attacker), d = rw(i.defender);
    return `<li>${esc(i.desc)} <span class="node">${esc(i.node)}</span><div class="sub">${[a, d].filter(Boolean).join(' <span class="muted">or</span> ') || '<span class="muted">Credits only</span>'}</div></li>`;
  }).join('')}</ul></div>`);

  showDetail(html.join(''), 'Farm now · Framedex');
}

// the world state sometimes lists the same invasion twice; show each once
function uniqueInvasions(list) {
  const seen = new Set();
  return (list || []).filter(i => !i.completed && !seen.has(`${i.desc}|${i.node}`) && seen.add(`${i.desc}|${i.node}`));
}

// ---------- fissure rows, wishlist, clan ----------
function fisRow(f) {
  const kind = f.isHard ? 'Steel Path' : f.isStorm ? 'Void Storm' : '';
  const soon = new Date(f.expiry) - Date.now() < 10 * 60 * 1000;
  return { tag: f.tier, tier: f.tier, name: fisMission(f), sub: [fisWhere(f), kind].filter(Boolean).join(' · '), score: cd(f.expiry), cls: soon ? 'soon' : '' };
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
  return `<button class="btn ${on ? 'on' : 'primary'}" type="button" data-wish="${esc(it.id)}" aria-pressed="${on}">${icon('heart')} <span>${on ? 'On your wishlist' : 'Add to wishlist'}</span></button>`;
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

  const html = [`<div class="card marquee" style="--hue:var(--violet)">${closeLink}
    <div class="hero"><img class="thumb lg clan-mark" src="mark.svg" alt=""><div><h2>${esc(clan.name || 'Planarcadia')}</h2>
    <div class="sub">${esc(clan.tagline || 'Warframe clan · Framedex is our lookup tool')}</div></div></div></div>`];
  // the owner fills these in public/clan.json; until then the gaps are marked, not hidden
  html.push(`<div class="card"><h2>About the clan</h2>
    ${clan.about ? `<p class="desc" style="margin-top:0">${esc(clan.about)}</p>` : '<p class="desc nodename" style="margin-top:0">Clan description: waiting on the clan owner.</p>'}
    ${clan.discord
      ? `<div class="actions"><a class="btn primary" href="${esc(clan.discord)}" target="_blank" rel="noopener">${icon('discord')} Join our Discord</a></div>`
      : '<p class="note">Ask in clan chat for the Discord invite.</p>'}</div>`);
  if (sharedIds.length) {
    html.push(`<div class="card"><h2>A clanmate’s wishlist <small>${sharedIds.length} ${sharedIds.length === 1 ? 'item' : 'items'}</small></h2>${listHTML(sharedIds, false)}
      <div class="actions"><button class="btn primary" type="button" id="wish-import">${icon('heart')} Add all to my wishlist</button></div></div>`);
  }
  const mine = [...wish].filter(id => state.byId.has(id));
  html.push(`<div class="card"><h2>Your wishlist <small>${mine.length} ${mine.length === 1 ? 'item' : 'items'} · saved on this device</small></h2>
    ${mine.length ? listHTML(mine, true) : '<p class="muted" style="margin:0">Nothing here yet. Open any item and press “Add to wishlist”. Farm now will then show which of their relics you can open right now.</p>'}
    ${mine.length ? `<div class="actions"><button class="btn primary" type="button" id="wish-share">${icon('share')} <span>Copy link for the clan</span></button><a class="btn" href="#/farm">${icon('bolt')} Farm my wishlist</a></div>` : ''}</div>`);
  showDetail(html.join(''), `${clan.name || 'Planarcadia'} clan · Framedex`);

  $('#wish-share')?.addEventListener('click', e => {
    const b = e.currentTarget;
    const url = `${location.origin}${location.pathname}#/clan?w=${encodeURIComponent([...wish].join(','))}`;
    navigator.clipboard?.writeText(url).then(() => {
      b.classList.add('done'); b.innerHTML = `${icon('check')} <span>Copied. Paste it in clan chat.</span>`;
      setTimeout(() => { b.classList.remove('done'); b.innerHTML = `${icon('share')} <span>Copy link for the clan</span>`; }, 2500);
    });
  });
  $('#wish-import')?.addEventListener('click', () => { sharedIds.forEach(id => wish.add(id)); saveWish(); renderClan(state.view); });
}

// ---------- routing ----------
function route() {
  state.view++;
  const h = location.hash;
  let m;
  const item = (m = h.match(/^#\/i\/([^?]+)/)) && state.byId.get(decodeURIComponent(m[1]));
  const part = item && (h.match(/[?&]part=([^&]+)/) || [])[1];
  const loc = (m = h.match(/^#\/loc\/(.+)$/)) && decodeURIComponent(m[1]);
  const farm = h === '#/farm';
  const clan = /^#\/clan(\?|$)/.test(h);
  const page = item || loc || farm || clan;
  state.current = item ? item.id : loc ? 'loc:' + loc : farm ? 'farm' : clan ? 'clan' : null;
  document.body.classList.toggle('item', !!page);
  document.body.classList.toggle('live', !page && h === '#/live');
  document.querySelectorAll('.nav a').forEach(a => a.setAttribute('aria-current', h.split('?')[0] === a.getAttribute('href') ? 'page' : 'false'));
  document.querySelectorAll('.row[aria-current]').forEach(r => r.removeAttribute('aria-current'));
  if (item) document.querySelector(`.row[data-id="${CSS.escape(item.id)}"]`)?.setAttribute('aria-current', 'true');
  if (loc) document.querySelector(`.row[href="#/loc/${CSS.escape(loc)}"]`)?.setAttribute('aria-current', 'true');
  if (item) {
    renderDetail(item);
    // came from a part search: jump to that part and mark it
    const hit = part && $('#detail').querySelector(`.part[data-part="${CSS.escape(decodeURIComponent(part))}"]`);
    if (hit) {
      hit.classList.add('hit');
      hit.querySelector('details')?.setAttribute('open', '');
      // desktop: scroll only the side panel; phone: scroll the page, the sticky title keeps the item name in view
      requestAnimationFrame(() => {
        const side = $('#side');
        if (getComputedStyle(side).overflowY !== 'visible' && side.scrollHeight > side.clientHeight + 4) side.scrollTop = hit.offsetTop - 80;
        else window.scrollTo(0, hit.getBoundingClientRect().top + window.scrollY - topStuck() - 52);
      });
    }
  }
  else if (loc) renderLocation(loc, state.view);
  else if (farm) renderFarm(state.view);
  else if (clan) renderClan(state.view);
  else {
    $('#detail').hidden = true;
    $('#live').hidden = false;
    $('#side').scrollTop = 0;
    document.title = 'Framedex by Planarcadia · Warframe item and relic lookup';
    // the search lives in the link (#/?q=…), so back, reload and shared links keep it
    const qm = h.match(/^#\/\?q=([^&]*)/);
    const q = qm ? decodeURIComponent(qm[1]).replace(/\+/g, ' ') : null;
    if (q != null && q !== state.q) { $('#q').value = q; state.q = q; if (state.items.length) applyFilters(); }
    else if (h === '#/' || !h) syncSearchURL();
  }
  if (page && phone() && !part) window.scrollTo(0, 0);
}
// keep the home link in step with the search box (no history entry per keystroke)
function syncSearchURL() {
  if (state.current) return;
  const want = state.q ? `#/?q=${encodeURIComponent(state.q)}` : '#/';
  if (location.hash !== want && !(want === '#/' && !location.hash)) history.replaceState(null, '', want);
}

// ---------- live world state ----------
let liveResolve; const liveReady = new Promise(r => (liveResolve = r));
function liveSkeleton() {
  $('#live').innerHTML = `<div class="live-title"><h2>Now in Warframe</h2><span>PC · your local time</span></div>` +
    [3, 6, 4].map(n => `<div class="card skel">${Array.from({ length: n }, () => '<i style="margin:10px 0"></i>').join('')}</div>`).join('');
}
let lastFetch = 0;
async function loadLive() {
  lastFetch = Date.now();
  try {
    let res = await fetch('/api/live').catch(() => null);
    if (!res?.ok || !(res.headers.get('content-type') || '').includes('json')) res = await fetch(WS_DIRECT);
    ws = await res.json();
    renderLive();
  } catch {
    if (!ws) {
      $('#live').innerHTML = `<div class="live-title"><h2>Now in Warframe</h2></div><div class="card"><p style="margin:0">Couldn’t reach the live game data. The catalogue still works, and this panel retries every 5 minutes.</p></div>`;
      $('#ticker').innerHTML = '<span class="tick"><span class="dot off"></span>Live game data unavailable</span>';
    }
  }
  liveResolve();
}

function left(exp) {
  const ms = new Date(exp) - Date.now();
  if (!(ms > 0)) return 'ended';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  // seconds only matter in the last ten minutes; dropping them elsewhere keeps board rows short
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m >= 10 ? `${m}m` : `${m}m ${s % 60}s`;
}
// just ended: "updating…" while the next state loads; if the game data still hasn't moved on after 3 minutes, say so
const cdText = (exp, prefix) => {
  const t = left(exp);
  if (t !== 'ended') return prefix + t;
  return Date.now() - new Date(exp) < 180000 ? 'updating…' : 'waiting for game data';
};
// pixel digits stay in Silkscreen; unit letters and symbols (m, s, p, ≈) drop to small Rubik
const unitize = s => esc(s).replace(/([A-Za-z≈…]+)/g, '<span class="u">$1</span>');
const cd = (exp, prefix = '') => `<span class="cd" data-exp="${esc(exp)}" data-prefix="${esc(prefix)}">${unitize(cdText(exp, prefix))}</span>`;
const nameLink = name => { const it = findByName(name); return it ? link(it.id, name) : esc(name); };
// upstream sometimes sends raw internal names for new nodes ("TauNode156", "Convoy_defense")
const rawNode = s => /^[A-Za-z]*Node\d+$/.test(s || '');
const fisMission = f => esc((f.missionType || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()));
// a node with only an internal name is left out rather than shown as a placeholder
const fisWhere = f => [rawNode(f.node) ? '' : esc(f.node), f.enemy && !rawNode(f.enemy) ? esc(f.enemy) : ''].filter(Boolean).join(' · ');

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

function renderLive() {
  if (!ws) return;
  const now = Date.now();
  const baro = ws.voidTrader;
  const baroHere = baro && new Date(baro.activation) <= now && new Date(baro.expiry) > now;
  const cyc = [
    ['Cetus', ws.cetusCycle], ['Orb Vallis', ws.vallisCycle], ['Cambion Drift', ws.cambionCycle], ['Duviri', ws.duviriCycle],
  ].filter(c => c[1]);

  // the game data can lag behind (upstream or cache); past 10 minutes say how old it is instead of showing it as current
  const stale = wsStale();
  // a cycle whose end has passed by more than 3 minutes is out of date: the ticker leaves it out, the card greys it
  const over = c => now - new Date(c.expiry) > 180000;

  // ticker
  const t = [`<a class="tick tick-more" href="#/live">Now in Warframe ${icon('next')}</a>`];
  if (stale) t.push(`<span class="tick"><span class="dot off"></span>Game data from ${ago(wsAge())}</span>`);
  if (baro) t.push(`<span class="tick"><span class="dot ${baroHere ? '' : 'off'}"></span>${baroHere ? `<b>Baro Ki’Teer</b> at ${esc(baro.location)} · leaves in ${cd(baro.expiry)}` : `Baro arrives in ${cd(baro.activation)}`}</span>`);
  for (const [n, c] of cyc) if (!over(c)) t.push(`<span class="tick">${n} <b class="st-${esc(c.state)}">${esc(c.state)}</b> ${cd(c.expiry)}</span>`);
  if (ws.steelPath?.currentReward) t.push(`<span class="tick">Teshin’s honors <b>${esc(ws.steelPath.currentReward.name)}</b></span>`);
  if (ws.sortie?.boss) t.push(`<span class="tick">Sortie <b>${esc(ws.sortie.boss)}</b> ${cd(ws.sortie.expiry, 'ends in ')}</span>`);
  $('#ticker').innerHTML = t.join('');

  const cards = [`<a class="live-back" href="#/">${icon('back')} All items</a><div class="live-title"><h2>Now in Warframe</h2><span>PC · your local time</span></div>`];
  if (stale) cards.push(`<p class="stale-note">The game data was last updated ${ago(wsAge())}. Framedex keeps checking for newer data, and anything already over is greyed out.</p>`);

  // the signature board leads: open fissures, closing soonest first; always shown, so an empty board says why
  const fis = (ws.fissures || []).filter(f => !f.expired && new Date(f.expiry) - now >= 120000);
  const pick = f => fissMode === 'storm' ? f.isStorm : fissMode === 'hard' ? f.isHard && !f.isStorm : !f.isHard && !f.isStorm;
  const list = fis.filter(pick).sort((a, b) => new Date(a.expiry) - new Date(b.expiry));
  const none = stale ? `No open fissures in the latest game data, from ${ago(wsAge())}.` : fis.length ? 'None of this type open right now.' : 'No fissures open right now.';
  cards.push(`<div class="card"><h2>Void Fissures ${fis.length ? `<span class="seg" id="fiss-seg" role="group" aria-label="Fissure type">
    ${[['normal', 'Normal'], ['hard', 'Steel Path'], ['storm', 'Void Storm']].map(([k, l]) => `<button type="button" data-mode="${k}" aria-pressed="${fissMode === k}">${l}</button>`).join('')}</span>` : ''}</h2>
    ${list.length ? hiscore(list.map(fisRow)) : `<p class="muted" style="margin:0">${none}</p>`}
    <p class="note"><a href="#/farm" style="display:inline-flex;align-items:center;gap:4px">${fis.length ? 'Which relics to open' : 'Best relics to open'} ${icon('next')}</a></p></div>`);

  if (cyc.length) cards.push(`<div class="card"><h2>Open worlds</h2><div class="cycles">${cyc.map(([n, c]) => `<div class="cycle${over(c) ? ' old' : ''}"><div class="where">${n}</div><div class="state st-${esc(c.state)}">${esc(c.state)}</div><div class="left">${cd(c.expiry, 'changes in ')}</div></div>`).join('')}</div>
    ${ws.duviriCycle?.choices?.length ? `<div class="label">Circuit picks this week</div>${ws.duviriCycle.choices.map(ch => `<div class="pills" style="margin-bottom:6px">${ch.choices.map(c => { const it = findByName(c); return it ? `<a class="pill" href="#/i/${esc(it.id)}">${esc(c)}</a>` : `<span class="pill">${esc(c)}</span>`; }).join('')}</div>`).join('')}` : ''}</div>`);

  if (baro) cards.push(`<div class="card"><h2>Baro Ki’Teer <small>${baroHere ? `${esc(baro.location)} · leaves in ${cd(baro.expiry)}` : `arrives in ${cd(baro.activation)} · ${esc(baro.location)}`}</small></h2>
    ${baroHere && baro.inventory?.length ? baroStock(baro.inventory) : '<p class="muted" style="margin:0">His stock shows up here when he arrives.</p>'}</div>`);

  if (ws.sortie?.variants?.length) cards.push(`<div class="card"><h2>Sortie <small>${esc(ws.sortie.boss)} · ${cd(ws.sortie.expiry, 'ends in ')}</small></h2><ul class="list">
    ${ws.sortie.variants.map(v => `<li>${esc(v.missionType)} <span class="node">${esc(v.node)}</span><div class="sub">${esc(v.modifier)}</div></li>`).join('')}</ul></div>`);

  if (ws.archonHunt?.missions?.length) cards.push(`<div class="card"><h2>Archon Hunt <small>${ws.archonHunt.boss ? `${esc(ws.archonHunt.boss)} · ` : ''}${cd(ws.archonHunt.expiry, 'ends in ')}</small></h2><ul class="list">
    ${ws.archonHunt.missions.map(m => `<li>${esc(m.type)} <span class="node">${esc(m.node)}</span></li>`).join('')}</ul></div>`);

  if (ws.steelPath?.currentReward) cards.push(`<div class="card"><h2>Steel Path honors <small>rotates in ${cd(ws.steelPath.expiry)}</small></h2>
    <p style="margin:0">Teshin has <b>${nameLink(ws.steelPath.currentReward.name)}</b> for ${ws.steelPath.currentReward.cost} Steel Essence.</p></div>`);

  const inv = uniqueInvasions(ws.invasions);
  if (inv.length) cards.push(`<div class="card"><h2>Invasions</h2><ul class="list">${inv.map(i => {
    const rw = side => (side?.reward?.countedItems || []).map(c => `${c.count > 1 ? c.count + '× ' : ''}${nameLink(c.type)}`).join(', ');
    const a = rw(i.attacker), d = rw(i.defender);
    return `<li>${esc(i.desc)} <span class="node">${esc(i.node)}</span><div class="sub">${[a, d].filter(Boolean).join(' <span class="muted">or</span> ') || '<span class="muted">Credits only</span>'}</div></li>`;
  }).join('')}</ul></div>`);

  // unfinished game strings arrive as "[PH] …"; a challenge without a real title is left out, a placeholder description is dropped
  const ph = s => /^\s*\[PH\]/i.test(s || '');
  const nw = (ws.nightwave?.activeChallenges || []).filter(c => !ph(c.title));
  if (nw.length) cards.push(`<div class="card"><h2>Nightwave <small>season ${esc(ws.nightwave.season)}</small></h2><ul class="list">
    ${nw.sort((a, b) => (a.isDaily ? 0 : 1) - (b.isDaily ? 0 : 1) || b.reputation - a.reputation).map(c => `<li>${esc(c.title)} <span class="node">${fmt(c.reputation)} standing${c.isDaily ? ' · daily' : c.isElite ? ' · elite' : ''}</span>${c.desc && !ph(c.desc) ? `<div class="sub">${esc(c.desc)}</div>` : ''}</li>`).join('')}</ul></div>`);

  $('#live').innerHTML = cards.join('');
  $('#fiss-seg')?.addEventListener('click', e => { const m = e.target.closest('button')?.dataset.mode; if (m) { fissMode = m; renderLive(); } });
}

function tickCountdowns() {
  let ended = false;
  document.querySelectorAll('.cd[data-exp]').forEach(el => {
    if (left(el.dataset.exp) === 'ended') ended = true;
    el.innerHTML = unitize(cdText(el.dataset.exp, el.dataset.prefix));
    // board rows turn pink in their last ten minutes, as the clock runs
    const sc = el.closest('.hs-score');
    if (sc) sc.classList.toggle('soon', new Date(el.dataset.exp) - Date.now() < 10 * 60 * 1000);
  });
  // a cycle or mission just rolled over: fetch the next state instead of showing "ended" for minutes
  if (ended && Date.now() - lastFetch > 60_000) loadLive();
}

// ---------- events ----------
function bind() {
  // plain toggle buttons (aria-pressed): they filter one list, so they're not tabs with panels
  $('#cats').innerHTML = CATS.map(([k, l]) => `<button class="chip" type="button" data-cat="${k}" aria-pressed="${k === state.cat}" style="--hue:${HUE[k]}">${l}</button>`).join('');
  $('#cats').addEventListener('click', e => {
    const k = e.target.closest('.chip')?.dataset.cat; if (!k) return;
    state.cat = k;
    document.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c.dataset.cat === k));
    applyFilters();
  });
  let timer;
  const flush = () => {
    clearTimeout(timer);
    if (state.q === $('#q').value.trim()) return;
    state.q = $('#q').value.trim();
    applyFilters();
    // phones show one view at a time: typing on a page switches to the results, or nothing visible would change
    if (state.current && state.q && phone()) location.hash = `#/?q=${encodeURIComponent(state.q)}`;
    else syncSearchURL();
  };
  const clearSearch = () => { $('#q').value = ''; flush(); };
  $('#list-q').addEventListener('click', e => { if (e.target.closest('button')) { clearSearch(); $('#q').focus(); } });
  $('.brand').addEventListener('click', clearSearch);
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
      if (e.target.value) { e.target.value = ''; flush(); } else if (state.current) location.hash = '#/';
    }
  });
  document.addEventListener('keydown', e => {
    const typing = /input|select|textarea/i.test(document.activeElement.tagName);
    if (e.key === '/' && !typing) { e.preventDefault(); $('#q').focus(); $('#q').select(); }
    if (e.key === 'Escape' && state.current && !typing) location.hash = '#/';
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
      wish.delete(id); saveWish(); renderClan(state.view);
      toast(`Removed ${state.byId.get(id)?.n || 'item'} from your wishlist.`, 'Undo', () => { wish.add(id); saveWish(); renderClan(state.view); });
      return;
    }
    const b = e.target.closest('.more'); if (!b) return;
    const rest = JSON.parse(b.dataset.more);
    const ul = b.closest('ul');
    b.parentElement.remove();
    ul.insertAdjacentHTML('beforeend', dropsHTML(rest, rest.length));
  });
  new IntersectionObserver(es => { if (es[0].isIntersecting) renderMore(); }, { rootMargin: '600px' }).observe($('#sentinel'));
  addEventListener('hashchange', route);
}

bind();
skeletonRows();
liveSkeleton();
loadLive().then(() => { if (state.items.length && state.current && !state.current.startsWith('loc:')) route(); });
setInterval(tickCountdowns, 1000);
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
