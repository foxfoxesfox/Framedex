// Builds public/data/items.json from the WFCD warframe-items dataset.
// Usage: node scripts/build-data.mjs            (downloads fresh data)
//        WF_CACHE=path node scripts/build-data.mjs  (reads/writes a local cache of the raw JSON)
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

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

const raw = Object.fromEntries(await Promise.all(FILES.map(async f => [f, await load(f)])));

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
  ...sourceOf('resource', [...raw.Resources, ...raw.Misc.filter(m => m.type === 'Resource')]),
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
    return clean({ n: rw.item?.name, u: rw.item?.uniqueName, r: rw.rarity, ch: round(rw.chance), chR: round(rad?.chance) });
  }).sort((a, b) => (b.ch || 0) - (a.ch || 0));
  const e = clean({
    id, n: `${base} Relic`, cat: 'relic', t: `${g.tier} Relic`, img: any.imageName,
    desc: 'Opened in Void Fissure missions. Refining with Void Traces raises the odds of the rarer rewards.',
    vaulted: any.vaulted, tradable: true, market: any.marketInfo?.urlName,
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
  const rest = other.sort((a, b) => (b.chance || 0) - (a.chance || 0)).slice(0, DROP_CAP)
    .map(d => clean({ l: d.location, ch: round(d.chance), r: d.rarity }));
  return [...relics, ...rest];
}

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
    wiki: x.wikiaUrl,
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
    e.build = clean({ credits: x.buildPrice, time: x.buildTime, qty: x.buildQuantity > 1 ? x.buildQuantity : undefined, plat: x.marketCost });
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
        ducats: comp?.primeSellingPrice, tradable: comp?.tradable,
        drops: comp ? collapseDrops(comp.drops) : undefined,
      });
    });
  }

  if (cat !== 'relic' && !e.parts && x.drops?.length) e.drops = collapseDrops(x.drops);
  if (x.drops?.length && e.parts) e.bpDrops = collapseDrops(x.drops);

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
  const parent = partParent.get(rw.u) || partParent.get(rw.u?.replace(/Blueprint$/, 'Component'));
  if (parent) rw.id = parent.id;
  delete rw.u;
}
for (const e of items) {
  for (const p of e.parts || []) delete p.u;
  if (e.usedIn) { e.usedCount = e.usedIn.length; e.usedIn = [...new Set(e.usedIn)].slice(0, 80); }
}

// sort: category order then name
const ORDER = ['warframe', 'primary', 'secondary', 'melee', 'archwing', 'companion', 'mod', 'arcane', 'relic', 'resource'];
items.sort((a, b) => ORDER.indexOf(a.cat) - ORDER.indexOf(b.cat) || a.n.localeCompare(b.n));

const out = { built: new Date().toISOString(), source: 'WFCD/warframe-items', count: items.length, items };
await mkdir(dirname(OUT), { recursive: true });
await writeFile(OUT, JSON.stringify(out));
const counts = {};
for (const e of items) counts[e.cat] = (counts[e.cat] || 0) + 1;
console.log(`Wrote ${items.length} items (${(JSON.stringify(out).length / 1e6).toFixed(2)} MB)`, counts);
