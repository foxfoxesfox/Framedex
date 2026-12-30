// Builds public/data/items.json from the WFCD warframe-items dataset.
// Usage: node scripts/build-data.mjs            (downloads fresh data)
//        WF_CACHE=path node scripts/build-data.mjs  (reads/writes a local cache of the raw JSON)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseLuaTable } from './lua-table.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'data', 'items.json');
const SRC = 'https://raw.githubusercontent.com/WFCD/warframe-items/master/data/json/';
const CACHE = process.env.WF_CACHE;

const FILES = [
  'Warframes', 'Archwing', 'Primary', 'Secondary', 'Melee', 'Arch-Gun', 'Arch-Melee',
  'Sentinels', 'SentinelWeapons', 'Pets', 'Mods', 'Arcanes', 'Relics', 'Resources', 'Misc', 'Components',
];

async function load(name) {
  const cached = CACHE && join(CACHE, name + '.json');
  if (cached && existsSync(cached)) return JSON.parse(await readFile(cached, 'utf8'));
  const res = await fetch(SRC + name + '.json');
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const text = await res.text();
  if (cached) { await mkdir(CACHE, { recursive: true }); await writeFile(cached, text); }
  return JSON.parse(text);
}

// If WFCD can't be reached (e.g. during a Cloudflare build), keep the committed data instead of failing the deploy.
let raw;
try {
  raw = Object.fromEntries(await Promise.all(FILES.map(async f => [f, await load(f)])));
} catch (err) {
  if (existsSync(OUT) && existsSync(join(ROOT, 'public', 'data', 'locations.json'))) {
    console.warn(`Could not download item data (${err.message}). Keeping the existing public/data files.`);
    process.exit(0);
  }
  throw err;
}

// warframe.market refuses requests from Cloudflare (403), including the Pages build. So the market data is
// fetched elsewhere (the daily GitHub Action in .github/workflows/prices.yml, or a build on your own PC) and
// committed: data/market.json (item list, not served) and public/data/prices.json (daily prices).
// A build that can't reach warframe.market reuses the committed copies.
const WFM_HEADERS = { accept: 'application/json', language: 'en', platform: 'pc', 'user-agent': 'Framedex/1.0 (Warframe item catalogue fan site)' };
const MARKET_SAVED = join(ROOT, 'data', 'market.json');
const PRICES_OUT = join(ROOT, 'public', 'data', 'prices.json');

// item list: maps the game's uniqueName (gameRef) to the market slug and id
async function loadMarket() {
  const cached = CACHE && join(CACHE, 'wfm-items.json');
  try {
    let text;
    if (cached && existsSync(cached)) text = await readFile(cached, 'utf8');
    else {
      const res = await fetch('https://api.warframe.market/v2/items', { headers: WFM_HEADERS });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      text = await res.text();
      if (cached) { await mkdir(CACHE, { recursive: true }); await writeFile(cached, text); }
    }
    const list = (JSON.parse(text).data || []).filter(m => m.gameRef).map(m => ({ gameRef: m.gameRef, slug: m.slug, id: m.id, prime: !!m.tags?.includes('prime') }));
    if (!list.length) throw new Error('empty item list');
    // only rewrite the saved list when warframe.market's items changed, so the daily price job doesn't commit it for nothing
    const rows = list.map(m => [m.gameRef, m.slug, m.id, m.prime ? 1 : 0]);
    const prev = existsSync(MARKET_SAVED) ? JSON.parse(await readFile(MARKET_SAVED, 'utf8')) : null;
    if (JSON.stringify(prev?.items) !== JSON.stringify(rows)) {
      await mkdir(dirname(MARKET_SAVED), { recursive: true });
      await writeFile(MARKET_SAVED, JSON.stringify({ at: new Date().toISOString(), items: rows }));
    }
    return list;
  } catch (err) {
    if (existsSync(MARKET_SAVED)) {
      const saved = JSON.parse(await readFile(MARKET_SAVED, 'utf8'));
      console.warn(`warframe.market item list unavailable (${err.message}). Using the saved copy from ${saved.at}.`);
      return saved.items.map(([gameRef, slug, id, prime]) => ({ gameRef, slug, id, prime: !!prime }));
    }
    console.warn('warframe.market item list unavailable and no saved copy, building without prices:', err.message);
    return [];
  }
}

// daily price data for every prime part and set (warframe.market's ducat tool, previous day):
// market id -> [median plat, volume, ducats]. Daily summary figures, so the site labels them "≈".
// `day` is the UTC day the figures cover (warframe.market publishes it after that day ends); `at` is when we fetched them.
async function loadPrices() {
  try {
    const res = await fetch('https://api.warframe.market/v1/tools/ducats', { headers: WFM_HEADERS });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const { payload } = await res.json();
    const rows = payload?.previous_day || [];
    const prices = {};
    for (const row of rows) prices[row.item] = [row.median ?? row.wa_price, row.volume, row.ducats];
    if (!Object.keys(prices).length) throw new Error('no price rows');
    const day = rows.map(r => String(r.datetime || '').slice(0, 10)).filter(Boolean).sort().at(-1);
    if (!/^\d{4}-\d\d-\d\d$/.test(day || '')) throw new Error('price rows have no date');
    // same day as the saved file: keep it, so a second run that day doesn't commit anything
    const saved = existsSync(PRICES_OUT) ? JSON.parse(await readFile(PRICES_OUT, 'utf8')) : null;
    if (saved?.day === day) { console.log(`Prices for ${day} are already saved.`); return Object.keys(prices).length; }
    await mkdir(dirname(PRICES_OUT), { recursive: true });
    await writeFile(PRICES_OUT, JSON.stringify({ day, at: new Date().toISOString(), prices }));
    return Object.keys(prices).length;
  } catch (err) {
    console.warn(`warframe.market prices unavailable (${err.message}). ${existsSync(PRICES_OUT) ? 'Keeping the committed public/data/prices.json.' : 'The site will show no daily prices.'}`);
    return 0;
  }
}
const marketList = await loadMarket();
const priceCount = await loadPrices();
const wfm = new Map(marketList.filter(m => m.gameRef).map(m => [m.gameRef, m]));
const wfmSlug = (...refs) => { for (const r of refs) { const m = r && wfm.get(r); if (m) return m.slug; } };
// prime parts and sets: id -> slug, so the client can read the bulk 48h price feed (keyed by market id)
const wfmPrimeIds = Object.fromEntries(marketList.filter(m => m.prime).map(m => [m.id, m.slug]));

// ---------- where to farm resources ----------
// WFCD has no drop data for most resources (Orokin Cell, Neurodes...): normal enemies drop them from each planet's
// resource table, which DE doesn't publish. The Warframe wiki keeps those tables as data, with every node's planet,
// mission type, enemy, level and Dark Sector resource bonus (wiki content, CC BY-SA 4.0, credited on the site).
// Per-kill odds for enemies and containers come from the wiki's copy of DE's official drop tables.
// Saved to data/farm-sources.json, so a build that can't reach them (e.g. on Cloudflare) reuses the last copy.
const FARM_SAVED = join(ROOT, 'data', 'farm-sources.json');
const UA = { 'user-agent': 'Framedex/1.0 (Warframe fan site; https://wf.foxesvx.dev)' };
async function loadFarmSources() {
  try {
    const get = async (url, as = 'text') => {
      const res = await fetch(url, { headers: UA });
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      return res[as]();
    };
    const wiki = title => get(`https://wiki.warframe.com/index.php?title=${encodeURIComponent(title)}&action=raw`);
    const [misSrc, resSrc, venSrc, dropSrc, modSrc, decoSrc] = await Promise.all([
      wiki('Module:Missions/data'), wiki('Module:Resources/data'), wiki('Module:Vendors/data'), wiki('Module:DropTables/data'),
      wiki('Module:Weapons/data/modular'), wiki('Module:Decorations/data'),
    ]);
    // for the trackers: modular parts that give mastery (Kitgun chambers count once as a primary and once as a
    // secondary; Amp prisms do, scaffolds and braces don't), and the Dojo decorations the clan builds
    const MOD = parseLuaTable(modSrc, modSrc.indexOf('return'));
    const modular = Object.entries(MOD).filter(([n, v]) => v && (/\((Primary|Secondary)\)$/.test(n) || (v.Class === 'Amp' && /Prism$|^Mote Amp$|^Sirocco$/.test(n))))
      .map(([n, v]) => [n, v.Class === 'Amp' ? 'amp' : 'kitgun', v.Image || null]);
    const DEC = parseLuaTable(decoSrc, decoSrc.indexOf('return'));
    const dojoDecos = [];
    for (const [cat, list] of Object.entries(DEC)) if (list && typeof list === 'object') for (const v of Object.values(list)) if (v?.Name) dojoDecos.push([v.Name, cat, v.Image || null]);
    const M = parseLuaTable(misSrc, misSrc.indexOf('local MissionData'));
    const R = parseLuaTable(resSrc, resSrc.indexOf('local ResourceData'));
    // vendors: item name -> [[vendor, cost, currency]]. An offering is { name, type, cost, quantity, Prereq = rank }.
    const V = parseLuaTable(venSrc, venSrc.indexOf('return')).Vendors || {};
    const vendors = {}, vendorCur = {};
    for (const [vk, v] of Object.entries(V)) if (typeof v?.Currency === 'string') vendorCur[v.Name || vk] = v.Currency;
    for (const [vk, v] of Object.entries(V)) for (const o of v?.Offerings || []) {
      const at = k => (Array.isArray(o) ? o[k - 1] : o?.[k]);
      const name = at(1), cost = at(3), cur = (!Array.isArray(o) && typeof o?.Currency === 'string' && o.Currency) || v.Currency;
      if (typeof name !== 'string' || typeof cur !== 'string') continue;
      const list = (vendors[name] ||= []);
      if (!list.some(x => x[0] === (v.Name || vk))) list.push([v.Name || vk, typeof cost === 'number' ? cost : null, cur]);
    }
    const enemyOf = e => (typeof e === 'string' ? e : Array.isArray(e) ? e.join(' or ') : '');
    // node: [name, planet, mission type, enemy, min level, max level, Dark Sector resource bonus or null]
    const nodes = (M.MissionDetails || []).filter(n => n?.Name && n.Planet && !n.IsHidden)
      .map(n => [n.Name, n.Planet, n.Type, enemyOf(n.Enemy), n.MinLevel ?? null, n.MaxLevel ?? null, n.IsDarkSector ? n.DSResourceBonus || 0 : null]);
    // resource: [rarity, [min, max] per pickup, Resource Booster works, Resource Drop Chance Booster works]
    const resources = {};
    for (const v of Object.values(R)) if (v?.Name) resources[v.Name] = [v.Rarity || '', v.Amount || null, v.ResourceBoostAble ?? null, v.ResourceDropChanceBoostAble ?? null];
    // enemies and containers that drop a named resource, with the chance per kill (or per container):
    // the chance it drops a resource at all × the chance that resource is this one, as the wiki works it out.
    // Ordinary enemies drop a "Region Resource" (the planet's, picked with no published odds), so they're not here.
    const DT = parseLuaTable(dropSrc, dropSrc.indexOf('local DropData'));
    const bosses = {};
    for (const sec of ['Enemies', 'Containers']) for (const [key, e] of Object.entries(DT[sec] || {})) {
      if (!e || typeof e.ResourceChance !== 'number') continue;
      const perItem = {};
      for (const r of e.Resources || []) if (Array.isArray(r) && typeof r[0] === 'string' && typeof r[2] === 'number') perItem[r[0]] = (perItem[r[0]] || 0) + r[2];
      // the wiki numbers variants of one source ("Raptor (2)"): they merge into one row, the best odds kept
      const name = String(e.Name || key).replace(/\s*\(\d+\)$/, '');
      for (const [item, ch] of Object.entries(perItem)) {
        const list = (bosses[item] ||= []), odds = e.ResourceChance * ch / 100 || null, prev = list.find(b => b[0] === name);
        if (!prev) list.push([name, odds]); else if ((odds ?? -1) > (prev[1] ?? -1)) prev[1] = odds;
      }
    }
    if (!nodes.length || !Object.keys(M.RegionResources || {}).length) throw new Error('wiki data came back empty');
    const data = { regions: M.RegionResources, nodes, resources, bosses, vendors, vendorCur, modular, dojoDecos };
    const prev = existsSync(FARM_SAVED) ? JSON.parse(await readFile(FARM_SAVED, 'utf8')) : null;
    if (JSON.stringify({ ...prev, at: undefined }) !== JSON.stringify({ ...data, at: undefined })) {
      await mkdir(dirname(FARM_SAVED), { recursive: true });
      await writeFile(FARM_SAVED, JSON.stringify({ at: new Date().toISOString(), ...data }));
    }
    return data;
  } catch (err) {
    if (existsSync(FARM_SAVED)) {
      const saved = JSON.parse(await readFile(FARM_SAVED, 'utf8'));
      console.warn(`Farming data unavailable (${err.message}). Using the saved copy from ${saved.at}.`);
      return saved;
    }
    console.warn('Farming data unavailable and no saved copy, building without it:', err.message);
    return null;
  }
}
const farmSrc = await loadFarmSources();
const farmPlanetRes = new Set(Object.values(farmSrc?.regions || {}).flat());

// The best nodes to farm a resource, ranked openly so the site can say why: a Dark Sector's resource bonus first,
// then endless mission types (more enemies, more drops), then lower level. Two nodes per planet at most.
const FARM_TYPES = { Survival: 4, Disruption: 3, Excavation: 3, Defense: 2, Interception: 1 };
function farmFor(name) {
  if (!farmSrc) return;
  const planets = Object.entries(farmSrc.regions).filter(([, list]) => list.includes(name)).map(([p]) => p);
  const res = farmSrc.resources[name];
  // some sources come with no chance in the drop tables (null): they're kept, unnumbered, after the ones with odds
  const bosses = (farmSrc.bosses[name] || []).sort((a, b) => (b[1] ?? -1) - (a[1] ?? -1) || a[0].localeCompare(b[0]));
  if (!planets.length && !bosses.length) return;
  const perPlanet = {};
  const spots = farmSrc.nodes
    .filter(n => planets.includes(n[1]) && FARM_TYPES[n[2]])
    .sort((a, b) => (b[6] || 0) - (a[6] || 0) || FARM_TYPES[b[2]] - FARM_TYPES[a[2]] || (a[4] ?? 99) - (b[4] ?? 99))
    .filter(n => (perPlanet[n[1]] = (perPlanet[n[1]] || 0) + 1) <= 2)
    .slice(0, 5)
    // ds: the Dark Sector resource bonus in % (0 is a Dark Sector without one)
    .map(([n, planet, type, enemy, lo, hi, ds]) => clean({ n, planet, type, enemy, lo, hi, ds: ds != null ? round(ds * 100, 0) : undefined }));
  const flag = v => (v == null ? undefined : v ? 1 : 0); // clean() drops false, so 1/0
  return clean({
    planets, spots,
    rarity: res?.[0], amt: res?.[1] && (res[1][0] > 1 || res[1][1] > 1) ? res[1] : undefined,
    boost: flag(res?.[2]), chance: flag(res?.[3]),
    // enemies worth naming (5%+, or the best three when none are); the long tail of 2.58% boss drops becomes a count
    ...(() => {
      const shown = (bosses.some(b => b[1] >= 5) ? bosses.filter(b => b[1] >= 5) : bosses.slice(0, 3)).slice(0, 6);
      const rest = bosses.slice(shown.length);
      return { enemies: shown.map(([n, ch]) => [n, ch == null ? null : round(ch)]), moreEnemies: rest.length || undefined, moreMax: rest[0]?.[1] != null ? round(rest[0][1]) : undefined };
    })(),
  });
}

// "Kahl's Garrison (Chipper), Fort" -> ["Kahl's Garrison", "Fort"]: a Syndicate offering and the rank it needs
const SYNDICATES = ['Steel Meridian', 'Arbiters of Hexis', 'Cephalon Suda', 'The Perrin Sequence', 'Red Veil', 'New Loka', 'Conclave',
  'Cephalon Simaris', 'Ostron', 'The Quills', 'Solaris United', 'Vox Solaris', 'Ventkids', 'Entrati', 'NecraLoid', 'The Holdfasts',
  "Kahl's Garrison", 'Operational Supply', 'The Hex', 'Cavia'];
function syndicateOf(loc = '') {
  const s = SYNDICATES.find(n => loc === n || loc.startsWith(n + ',') || loc.startsWith(n + ' ('));
  if (!s) return null;
  return [s, loc.slice(s.length).replace(/^\s*\([^)]*\)/, '').replace(/^,\s*/, '').trim()];
}

// drop-location index: location slug -> entries [itemId, label, chance, rarity, rotation]
const locIndex = new Map();
function addLoc(location, itemId, label, chance, rarity) {
  if (!location || !itemId || /(?:Lith|Meso|Neo|Axi|Requiem|Vanguard) \S+ Relic/.test(location)) return;
  const m = location.match(/^(.*?),\s*Rotation ([A-Z])$/);
  const base = (m ? m[1] : location).trim();
  const key = slugify(base);
  if (!key) return;
  if (!locIndex.has(key)) locIndex.set(key, { n: base, e: new Map() });
  const k = `${itemId}|${label}|${m ? m[2] : ''}`;
  const prev = locIndex.get(key).e.get(k);
  if (!prev || prev[2] < chance) locIndex.get(key).e.set(k, [itemId, label, round(chance), rarity || '', m ? m[2] : '']);
}

// ---------- helpers ----------
const slugify = s => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const round = (n, p = 2) => (typeof n === 'number' ? Math.round(n * 10 ** p) / 10 ** p : undefined);
const pct = n => (typeof n === 'number' ? round(n * 100, 1) : undefined);
const clean = o => {
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && !v.length)) delete o[k];
  }
  return o;
};
const stripTags = s => (s || '').replace(/<[^>]+>/g, '').replace(/\\n/g, '\n').replace(/\r/g, '').trim();
const statLines = list => [...new Set((list || []).flatMap(s => stripTags(s).split('\n')).map(s => s.trim()).filter(Boolean))];
const titleCase = s => s.replace(/\b\w/g, c => c.toUpperCase());
const DROP_CAP = 12;

const used = new Set();
function uniqueSlug(name, hint) {
  let s = slugify(name) || 'item';
  if (used.has(s) && hint) s = slugify(name + ' ' + hint);
  let n = 2, base = s;
  while (used.has(s)) s = `${base}-${n++}`;
  used.add(s);
  return s;
}

// ---------- categories ----------
const items = [];            // final output entries
const byUnique = new Map();  // uniqueName -> entry (for linking)

function sourceOf(cat, list, filter = () => true) {
  return list.filter(x => x.name && filter(x)).map(x => ({ cat, x }));
}
const isCodexJunk = x => /^\/Lotus\/Types\/Game\/|Placeholder/i.test(x.uniqueName || '') && !x.description;

const sources = [
  ...sourceOf('warframe', raw.Warframes),
  ...sourceOf('primary', raw.Primary),
  ...sourceOf('secondary', raw.Secondary),
  ...sourceOf('melee', raw.Melee, x => x.type !== 'Zaw Component'),
  ...sourceOf('archwing', [...raw.Archwing, ...raw['Arch-Gun'], ...raw['Arch-Melee']]),
  ...sourceOf('companion', [...raw.Sentinels, ...raw.SentinelWeapons, ...raw.Pets.filter(p => p.type === 'Pets')]),
  ...sourceOf('arcane', raw.Arcanes, x => !isCodexJunk(x)),
  // WFCD files a few planet resources (Ferrite, Neurodes) as "Misc"; the wiki's planet tables say they're resources
  ...sourceOf('resource', [...raw.Resources, ...raw.Misc.filter(m => m.type === 'Resource' || farmPlanetRes.has(m.name))]),
];

// ---------- mods: collapse duplicate names (Flawed / Beginner variants) ----------
{
  const groups = new Map();
  for (const m of raw.Mods) {
    if (!m.name || m.type === 'Focus Way' || /Riven Mod$/.test(m.name) && !m.levelStats) continue;
    const k = m.name + '|' + (m.compatName || m.type);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(m);
  }
  for (const g of groups.values()) {
    const score = m => (m.fusionLimit || 0) * 10 + (/Beginner|Expert|Flawed|Intermediate/i.test(m.uniqueName) ? 0 : 5) + (m.levelStats ? 3 : 0);
    g.sort((a, b) => score(b) - score(a));
    const main = { ...g[0], drops: g.flatMap(m => m.drops || []), _aliases: g.map(m => m.uniqueName) };
    sources.push({ cat: 'mod', x: main });
  }
}

// ---------- relics: collapse refinements into one entry ----------
const relicGroups = new Map();
for (const r of raw.Relics) {
  const m = r.name.match(/^(Lith|Meso|Neo|Axi|Requiem|Vanguard)\s+(\S+)\s+(Intact|Exceptional|Flawless|Radiant)$/);
  if (!m) continue;
  const base = `${m[1]} ${m[2]}`;
  if (!relicGroups.has(base)) relicGroups.set(base, { tier: m[1], code: m[2], ref: {} });
  relicGroups.get(base).ref[m[3]] = r;
}
const relicSlug = new Map(); // "Lith E1" -> slug
for (const [base, g] of relicGroups) {
  const any = g.ref.Intact || Object.values(g.ref)[0];
  const id = uniqueSlug(base + ' relic');
  relicSlug.set(base, id);
  const locs = new Map();
  for (const r of Object.values(g.ref)) for (const l of r.locations || []) {
    const prev = locs.get(l.location);
    if (!prev || prev.chance < l.chance) locs.set(l.location, l);
  }
  const intact = g.ref.Intact?.rewards || [];
  const radiant = g.ref.Radiant?.rewards || [];
  const rewards = intact.map(rw => {
    const rad = radiant.find(x => x.item?.uniqueName === rw.item?.uniqueName);
    return clean({ n: rw.item?.name, u: rw.item?.uniqueName, m: wfmSlug(rw.item?.uniqueName), r: rw.rarity, ch: round(rw.chance), chR: round(rad?.chance) });
  }).sort((a, b) => (b.ch || 0) - (a.ch || 0));
  for (const l of locs.values()) addLoc(l.location, id, `${base} Relic`, l.chance, l.rarity);
  // shops that sell the relic (Palladino sells Requiem relics for Riven Sliver): [vendor, cost, currency, 0]
  const relicSold = (farmSrc?.vendors?.[`${base} Relic`] || []).map(s => [...s, 0]).slice(0, 3);
  const e = clean({
    id, n: `${base} Relic`, cat: 'relic', t: `${g.tier} Relic`, tier: g.tier, img: any.imageName,
    desc: 'Opened in Void Fissure missions. Refining with Void Traces raises the odds of the rarer rewards.',
    // WFCD marks Requiem relics vaulted, but they aren't part of the Prime Vault: they stay obtainable
    vaulted: g.tier === 'Requiem' ? undefined : any.vaulted, tradable: true, sold: relicSold.length ? relicSold : undefined,
    m: wfmSlug(...Object.values(g.ref).map(r => r.uniqueName)) || any.marketInfo?.urlName,
    rewards,
    drops: [...locs.values()].sort((a, b) => b.chance - a.chance).slice(0, DROP_CAP)
      .map(l => clean({ l: l.location, ch: round(l.chance), r: l.rarity })),
  });
  items.push(e);
  for (const r of Object.values(g.ref)) byUnique.set(r.uniqueName, e);
}

// ---------- lookups ----------
const relicById = new Map(items.map(i => [i.id, i]));
const compMap = new Map(raw.Components.map(c => [c.uniqueName, c]));
const anyMap = new Map();
for (const f of FILES) for (const x of raw[f]) if (x.uniqueName && !anyMap.has(x.uniqueName)) anyMap.set(x.uniqueName, x);

// relic drops on a component -> collapse refinements, link to relic page
function collapseDrops(drops = []) {
  const relic = new Map(), other = [];
  for (const d of drops) {
    const m = d.location?.match(/^((?:Lith|Meso|Neo|Axi|Requiem|Vanguard) \S+) Relic(?: \((\w+)\))?$/);
    if (m) {
      const cur = relic.get(m[1]) || { relic: m[1], r: d.rarity };
      if (!m[2] || m[2] === 'Intact') cur.ch = round(d.chance);
      if (m[2] === 'Radiant') cur.chR = round(d.chance);
      relic.set(m[1], cur);
    } else other.push(d);
  }
  const relics = [...relic.values()].map(r => {
    const id = relicSlug.get(r.relic);
    const rel = id && relicById.get(id);
    return clean({ l: r.relic + ' Relic', id, ch: r.ch, chR: r.chR, r: r.r, vaulted: rel?.vaulted });
  }).sort((a, b) => (a.vaulted ? 1 : 0) - (b.vaulted ? 1 : 0) || (b.ch || 0) - (a.ch || 0));
  // mods merged from variants (Flawed, Beginner) repeat sources: keep one row per place, the best chance
  const seen = new Set();
  const rest = other.sort((a, b) => (b.chance || 0) - (a.chance || 0)).filter(d => !seen.has(d.location) && seen.add(d.location)).slice(0, DROP_CAP)
    .map(d => clean({ l: d.location, ch: round(d.chance), r: d.rarity }));
  return [...relics, ...rest];
}

// WFCD names some Requiem relic drops "Requiem undefined Relic" (Kuva, Riven Sliver, Lohk, Xata): our own relic
// data says which Requiem relics hold the reward, so the drop is listed once for each of them
function fixRequiem(drops = [], itemName) {
  return drops.flatMap(d => {
    if (d.location !== 'Requiem undefined Relic') return [d];
    const names = new Set([d.type, itemName].filter(Boolean));
    return [...relicGroups].filter(([, g]) => g.tier === 'Requiem' && (g.ref.Intact?.rewards || []).some(rw => names.has(rw.item?.name)))
      .map(([base]) => ({ ...d, location: `${base} Relic` }));
  });
}

// "Braton Incarnon Genesis" in WFCD's Misc list -> "Braton" has an Incarnon form
const incarnonBases = new Set(raw.Misc.map(m => m.name?.match(/^(.+) Incarnon Genesis$/)?.[1]).filter(Boolean));

// ---------- build entries ----------
const WEAPON_CATS = new Set(['primary', 'secondary', 'melee', 'archwing', 'companion']);
const DMG_KEYS = ['impact', 'puncture', 'slash', 'heat', 'cold', 'electricity', 'toxin', 'blast', 'radiation', 'gas', 'magnetic', 'viral', 'corrosive', 'void', 'tau', 'true'];

for (const { cat, x } of sources) {
  const id = uniqueSlug(x.name, x.type);
  const e = {
    id, n: x.name, cat, t: x.type, img: x.imageName,
    desc: stripTags(x.description),
    mr: x.masteryReq || undefined,
    prime: x.isPrime, vaulted: x.vaulted, tradable: x.tradable,
    added: x.releaseDate || x.introduced?.date,
    vaultDate: x.vaulted ? x.vaultDate : undefined,
    wiki: x.wikiaUrl,
    m: x.tradable || x.isPrime ? wfmSlug(x.uniqueName, ...(x._aliases || [])) : undefined,
  };

  if (cat === 'warframe' || (cat === 'archwing' && x.type === 'Archwing') || (cat === 'companion' && x.health && !x.damage)) {
    e.stats = clean({ Health: x.health, Shield: x.shield, Armor: x.armor, Energy: x.power, 'Sprint speed': x.sprintSpeed });
    e.aura = x.aura; e.pol = x.polarities; e.exilus = x.exilusPolarity;
    e.passive = stripTags(x.passiveDescription);
    e.abilities = (x.abilities || []).map(a => clean({ n: a.name, d: stripTags(a.description) }));
  } else if (WEAPON_CATS.has(cat) && x.damage) {
    const dmg = {};
    for (const k of DMG_KEYS) if (x.damage[k]) dmg[k] = round(x.damage[k], 1);
    e.dmg = dmg;
    e.stats = clean({
      'Total damage': round(x.totalDamage, 1),
      'Crit chance': x.criticalChance != null ? pct(x.criticalChance) + '%' : undefined,
      'Crit multiplier': x.criticalMultiplier != null ? round(x.criticalMultiplier, 1) + 'x' : undefined,
      'Status chance': x.procChance != null ? pct(x.procChance) + '%' : undefined,
      [cat === 'melee' ? 'Attack speed' : 'Fire rate']: round(x.fireRate, 2),
      Multishot: x.multishot > 1 ? x.multishot : undefined,
      Magazine: x.magazineSize, Reload: x.reloadTime ? round(x.reloadTime, 2) + 's' : undefined,
      Range: x.range ? round(x.range, 1) + 'm' : undefined,
      Trigger: x.trigger,
    });
    e.pol = x.polarities;
    e.dispo = x.disposition;
  } else if (cat === 'mod') {
    const last = x.levelStats?.at(-1)?.stats;
    e.mod = clean({
      pol: x.polarity, rarity: x.rarity, drain: x.baseDrain, rank: x.fusionLimit,
      compat: x.compatName, augment: x.isAugment, exilus: x.isExilus, set: x.modSet ? titleCase(x.modSet.split('/').pop().replace(/SetMod$|Set$/, '').replace(/([a-z])([A-Z])/g, '$1 $2')) : undefined,
      max: statLines(last),
    });
  } else if (cat === 'arcane') {
    e.mod = clean({ rarity: x.rarity, rank: x.levelStats ? x.levelStats.length - 1 : undefined, max: statLines(x.levelStats?.at(-1)?.stats) });
  }

  if (x.components?.length) {
    e.build = clean({ credits: x.buildPrice, time: x.buildTime, qty: x.buildQuantity > 1 ? x.buildQuantity : undefined, plat: x.marketCost, bp: x.bpCost });
    const merged = new Map();
    for (const c of x.components) {
      const m = merged.get(c.uniqueName);
      if (m) m.itemCount = (m.itemCount || 1) + (c.itemCount || 1);
      else merged.set(c.uniqueName, { ...c });
    }
    e.parts = [...merged.values()].map(c => {
      const comp = compMap.get(c.uniqueName);
      const ref = anyMap.get(c.uniqueName);
      let name = comp?.name || ref?.name || c.name || c.uniqueName.split('/').pop().replace(/([a-z])([A-Z])/g, '$1 $2');
      if (comp && !name.startsWith(x.name) && !ref?.category?.match(/Resources|Misc/)) name = `${x.name} ${name}`;
      if (comp && /Blueprint$/.test(c.uniqueName) && !/Blueprint$/.test(name)) name += ' Blueprint';
      return clean({
        u: c.uniqueName, n: name, qty: c.itemCount, img: comp?.imageName || ref?.imageName,
        m: comp ? wfmSlug(c.uniqueName, c.uniqueName.replace(/Component$/, 'Blueprint')) : undefined,
        ducats: comp?.primeSellingPrice, tradable: comp?.tradable,
        drops: comp ? collapseDrops(comp.drops) : undefined,
      });
    });
  }

  if (cat === 'resource') e.farm = farmFor(x.name);
  // weapons with an Incarnon Genesis adapter (from the Circuit), so a search for "incarnon" finds them
  if (WEAPON_CATS.has(cat) && !x.isPrime && incarnonBases.has(x.name)) e.incarnon = 1;
  // WFCD lists Syndicate offerings as 100% drops ("Red Veil, Exalted"): they become sales, with the rank needed
  const offers = [], realDrops = [];
  for (const d of fixRequiem(x.drops, x.name)) {
    const s = d.chance >= 100 ? syndicateOf(d.location) : null;
    if (s) { if (!offers.some(o => o[0] === s[0])) offers.push(s); } else realDrops.push(d);
  }
  // vendors that sell the item or its blueprint (wiki data), plus those Syndicate offerings:
  // [vendor, cost, currency, 1 for a blueprint sale or 0, rank], at most three
  const sold = [
    ...(farmSrc?.vendors?.[x.name] || []).map(s => [...s, 0]),
    ...(farmSrc?.vendors?.[`${x.name} Blueprint`] || []).map(s => [...s, 1]),
  ].filter((s, k, all) => all.findIndex(t => t[0] === s[0]) === k);
  for (const [syn, rank] of offers) {
    const v = sold.find(s => s[0].toLowerCase() === syn.toLowerCase());
    // the Syndicate's own currency when the wiki knows it (Kahl's Garrison pays in Stock), Standing otherwise
    const cur = Object.entries(farmSrc?.vendorCur || {}).find(([n]) => n.toLowerCase() === syn.toLowerCase())?.[1];
    if (v) v[4] = rank; else sold.push([syn, null, (cur || 'Standing').replace(/\s*\(.*\)$/, ''), 0, rank]);
  }
  if (sold.length) e.sold = sold.slice(0, 3);
  // WFCD mixes enemy drops into a resource's sources. The farming card lists enemies with per-kill odds, so a
  // resource keeps only missions, caches and bounties here: their locations name a planet ("Ceres/Gabii") or a cache
  const isMissionLoc = l => /\/|Cache|Bounty|Rotation|Relic|Duviri|Arbitration|Sortie|Nightmare|Sanctuary|Conclave/.test(l || '');
  const ownDrops = cat === 'resource' && farmSrc?.bosses?.[x.name]?.length ? realDrops.filter(d => isMissionLoc(d.location)) : realDrops;
  if (cat !== 'relic' && !e.parts && ownDrops.length) e.drops = collapseDrops(ownDrops);
  if (realDrops.length && e.parts) e.bpDrops = collapseDrops(realDrops);

  for (const d of x.drops || []) addLoc(d.location, id, d.type && d.type !== x.name ? d.type : x.name, d.chance, d.rarity);
  items.push(clean(e));
  byUnique.set(x.uniqueName, e);
  for (const a of x._aliases || []) byUnique.set(a, e);
}

// ---------- links: parts -> items, relic rewards -> parent item, used-in ----------
const partParent = new Map(); // component uniqueName -> parent entry
for (const e of items) for (const p of e.parts || []) {
  if (!partParent.has(p.u)) partParent.set(p.u, e);
  const target = byUnique.get(p.u);
  if (target && target !== e) {
    p.id = target.id;
    (target.usedIn ||= []).push(e.id);
  }
}
for (const e of items) for (const rw of e.rewards || []) {
  // a reward that's an item itself (Kuva, a mod) links to its own page; a prime part links to the item it builds.
  // Looking Kuva up as a part would find Excalibur Umbra, which uses it as an ingredient.
  const own = byUnique.get(rw.u);
  const parent = partParent.get(rw.u) || partParent.get(rw.u?.replace(/Blueprint$/, 'Component'));
  if (own && own.cat !== 'relic') rw.id = own.id;
  else if (parent) rw.id = parent.id;
  delete rw.u;
}
// part drops (e.g. "Rhino Chassis Blueprint" from Venus/Fossa) feed the location index under the parent item
for (const c of raw.Components) {
  const parent = partParent.get(c.uniqueName);
  if (!parent) continue;
  for (const d of c.drops || []) addLoc(d.location, parent.id, d.type || `${parent.n} ${c.name}`, d.chance, d.rarity);
}
for (const e of items) {
  for (const p of e.parts || []) delete p.u;
  if (e.usedIn) { e.usedCount = e.usedIn.length; e.usedIn = [...new Set(e.usedIn)].slice(0, 80); }
}

// sort: category order then name
const ORDER = ['warframe', 'primary', 'secondary', 'melee', 'archwing', 'companion', 'mod', 'arcane', 'relic', 'resource'];
items.sort((a, b) => ORDER.indexOf(a.cat) - ORDER.indexOf(b.cat) || a.n.localeCompare(b.n));

// light list of locations for search: [slug, name, number of drops]
const locList = [...locIndex].map(([k, v]) => [k, v.n, v.e.size]).sort((a, b) => a[1].localeCompare(b[1]));
const out = { built: new Date().toISOString(), source: 'WFCD/warframe-items', count: items.length, wfm: wfmPrimeIds, locs: locList, items };
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out));

const locations = {};
for (const [key, { n, e }] of [...locIndex].sort((a, b) => a[1].n.localeCompare(b[1].n))) {
  locations[key] = { n, e: [...e.values()].sort((a, b) => (a[4] || '').localeCompare(b[4] || '') || b[2] - a[2]) };
}
const LOC_OUT = join(ROOT, 'public', 'data', 'locations.json');
await writeFile(LOC_OUT, JSON.stringify(locations));

// ---------- trackers: what gives mastery, and the decorations a clan can collect ----------
// public/data/trackers.json is loaded only by the Trackers page.
// Mastery: WFCD's masterable items, with Kitgun chambers and Amps from the wiki's modular data (WFCD has
// four chambers and no Amps). Points are 100 per rank for weapons and Amps, 200 for Warframes, companions,
// Archwings, Necramechs and K-Drives; rank 40 items (Kuva, Tenet, Coda, Necramechs) give a third more.
const TRACK_OUT = join(ROOT, 'public', 'data', 'trackers.json');
{
  const GROUPS = [
    ['warframe', 'Warframes'], ['primary', 'Primary'], ['secondary', 'Secondary'], ['melee', 'Melee'],
    ['kitgun', 'Kitguns'], ['zaw', 'Zaws'], ['amp', 'Amps'], ['companion', 'Companions'], ['compweapon', 'Companion weapons'],
    ['archwing', 'Archwings'], ['archgun', 'Arch-guns'], ['archmelee', 'Arch-melee'], ['necramech', 'Necramechs'], ['kdrive', 'K-Drives'],
    ['railjack', 'Railjack'], ['intrinsic', 'Intrinsics'],
  ];
  const BIG = new Set(['warframe', 'companion', 'archwing', 'necramech', 'kdrive', 'railjack']);
  const byName = new Map(items.map(i => [i.n, i]));
  const mastery = [], seen = new Set();
  // the game's internal names for an item, so a player profile's XP list (which uses them) can be matched exactly
  const uniques = new Map();
  for (const file of ['Warframes', 'Primary', 'Secondary', 'Melee', 'Sentinels', 'Pets', 'SentinelWeapons', 'Archwing', 'Arch-Gun', 'Arch-Melee', 'Misc']) {
    for (const x of raw[file] || []) if (x.name && x.uniqueName) {
      const n = x.name.replace(/^<Archwing>\s*/, '').trim();
      (uniques.get(n) || uniques.set(n, new Set()).get(n)).add(x.uniqueName);
    }
  }
  const add = (name, group, cap, img) => {
    const n = String(name).replace(/^<Archwing>\s*/, '').trim();
    if (!n || seen.has(n)) return;
    seen.add(n);
    const it = byName.get(n) || byName.get(n.replace(/\s*\((Primary|Secondary)\)$/, ''));
    mastery.push([slugify(n), n, group, (BIG.has(group) ? 200 : 100) * (cap || 30), img || it?.img || null, it?.id || null, [...(uniques.get(n) || [])]]);
  };
  const groupOf = (file, x) => {
    if (x.name === 'Sirocco') return 'amp'; // the Drifter's gun, which the wiki lists with the Amps
    if (file === 'Warframes') return x.type === 'Necramech' ? 'necramech' : 'warframe';
    if (file === 'Melee') return x.type === 'Zaw Component' ? 'zaw' : 'melee';
    if (file === 'Misc') return x.type === 'K-Drive Component' ? 'kdrive' : null; // Kitgun chambers come from the wiki
    return { Primary: 'primary', Secondary: 'secondary', Sentinels: 'companion', Pets: 'companion', SentinelWeapons: 'compweapon',
      Archwing: 'archwing', 'Arch-Gun': 'archgun', 'Arch-Melee': 'archmelee' }[file];
  };
  for (const file of ['Warframes', 'Primary', 'Secondary', 'Melee', 'Sentinels', 'Pets', 'SentinelWeapons', 'Archwing', 'Arch-Gun', 'Arch-Melee', 'Misc']) {
    for (const x of raw[file] || []) {
      if (!x.masterable || !x.name) continue;
      const g = groupOf(file, x);
      // Necramechs go to rank 40, which WFCD doesn't say
      if (g && !(file === 'Archwing' && x.type !== 'Archwing')) add(x.name, g, g === 'necramech' ? 40 : x.maxLevelCap, x.imageName);
    }
  }
  const miscImg = new Map((raw.Misc || []).map(m => [m.name, m.imageName]));
  // a Kitgun chamber counts once, whether it's built as a primary or a secondary (the wiki's checklist lists six)
  for (const [n, g] of farmSrc?.modular || []) { const base = n.replace(/\s*\((Primary|Secondary)\)$/, ''); add(base, g, 30, miscImg.get(base)); }
  // what WFCD doesn't mark as masterable but the wiki's Mastery Rank Checklist counts (checked December 2026)
  for (const [n, g] of [['Laika', 'companion'], ['Venari', 'companion'], ['Venari Prime', 'companion'], ['Plexus', 'railjack']]) add(n, g, 30);
  // intrinsics give mastery too: 1,500 per rank, 50 Railjack ranks and 40 Drifter ranks
  for (const [n, pts] of [['Railjack Intrinsics', 75000], ['Drifter Intrinsics', 60000]]) {
    if (!seen.has(n)) { seen.add(n); mastery.push([slugify(n), n, 'intrinsic', pts, null, null, []]); }
  }
  mastery.sort((a, b) => GROUPS.findIndex(g => g[0] === a[2]) - GROUPS.findIndex(g => g[0] === b[2]) || a[1].localeCompare(b[1]));

  // decorations: the Orbiter ones (Noggles, plushies, trophies…) from WFCD, and the Dojo ones the clan builds, from the wiki.
  // [name, category, image, "o" for Orbiter (WFCD image) or "d" for Dojo (wiki image)]
  let skins = [];
  try { skins = await load('Skins'); } catch (err) { console.warn('Decorations unavailable:', err.message); }
  const ORBITER_CATS = { Plushies: 'Plushies', Plants: 'Plants', MasteryTrophies: 'Trophies', PlanetTrophies: 'Trophies', Props: 'Props', TarotCard: 'Cards', BoybandPosters: 'Posters' };
  const decos = [], dseen = new Set();
  for (const x of skins) {
    const path = (x.uniqueName || '').split('/ShipDecos/')[1];
    if (!path || !x.name || dseen.has('o' + x.name)) continue;
    dseen.add('o' + x.name);
    const cat = /^Noggle Statue/.test(x.name) || /BobbleHead/.test(path) ? 'Noggles' : /Poster/.test(x.name) ? 'Posters' : ORBITER_CATS[path.split('/')[0]] || 'Other';
    decos.push([x.name, cat, x.imageName || null, 'o']);
  }
  const dojoCat = c => ({ NineteenNinetyNine: '1999' }[c] || c);
  for (const [n, cat, img] of farmSrc?.dojoDecos || []) if (!dseen.has('d' + n)) { dseen.add('d' + n); decos.push([n, `Dojo · ${dojoCat(cat)}`, img, 'd']); }
  decos.sort((a, b) => a[0].localeCompare(b[0]));

  if (skins.length || !existsSync(TRACK_OUT)) {
    await writeFile(TRACK_OUT, JSON.stringify({ mastery: { groups: GROUPS, items: mastery }, decos }));
    console.log(`Wrote trackers: ${mastery.length} mastery items, ${decos.length} decorations`);
  } else console.warn('Kept the existing trackers.json: decorations could not be downloaded.');
}

const counts = {};
for (const e of items) counts[e.cat] = (counts[e.cat] || 0) + 1;
console.log(`Wrote ${items.length} items (${(JSON.stringify(out).length / 1e6).toFixed(2)} MB)`, counts);
console.log(`Wrote ${Object.keys(locations).length} locations (${(JSON.stringify(locations).length / 1e6).toFixed(2)} MB), ${marketList.length} market items mapped, ${priceCount ? `${priceCount} daily prices written` : 'daily prices kept from the last build'}`);
