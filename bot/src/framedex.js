// The site's lookup logic, without the page around it. These functions mirror the ones of the same name in
// public/app.js; test/parity.test.mjs runs both on every item and fails if they stop agreeing.
import data from '../generated/data.js';
import { SITE } from '../config.js';
import { onRequest as siteLive } from '../../functions/api/live.js';

export const { items, priceDay, arbitrations, sortieRewards } = data;
export const TIERS = ['Lith', 'Meso', 'Neo', 'Axi', 'Requiem', 'Omnia'];
const coll = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
export const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const slugify = s => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const locSlug = l => slugify(String(l).replace(/,\s*Rotation [A-Z]$/, ''));
const partBase = s => norm(s).replace(/ blueprint$/, '');
const andList = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
export const fmt = n => (typeof n === 'number' ? n.toLocaleString('en-US') : n);
export const plat = n => (n == null ? '–' : `${Math.round(n * 10) / 10}p`);

export const byId = new Map(), byName = new Map();
const locSet = new Set(data.locs);
export const prices = new Map(Object.entries(data.prices).map(([slug, [p, v, d]]) => [slug, { p, v, d }]));
for (const it of items) {
  byId.set(it.id, it);
  it._name = norm(it.n);
  if (!byName.has(it._name)) byName.set(it._name, it);
  if (it.prime && /^Primed /.test(it.n) && (it.cat === 'mod' || it.cat === 'arcane')) it.prime = false;
  it._subs = [...(it.parts || []), ...(it.rewards || [])].map(p => [norm(p.n), p.n]);
  it._extra = norm([it.t, it.mod?.compat, it.incarnon ? 'incarnon genesis' : ''].filter(Boolean).join(' '));
}
export const findByName = name => (name && byName.get(norm(name.replace(/ Blueprint$/i, '')))) || byName.get(norm(name || ''));

// links back to the site, as Discord markdown
export const itemURL = id => `${SITE}/#/i/${id}`;
export const link = (id, text) => (id ? `[${text}](${itemURL(id)})` : text);
const locLink = l => (locSet.has(locSlug(l)) ? `[${l}](${SITE}/#/loc/${locSlug(l)})` : l);

// ---------- live world state ----------
let memo = null;
// the same trimmed world state the site's /api/live serves; kept for a minute while the Worker stays awake
export async function loadWorld(fresh = false) {
  if (!fresh && memo && Date.now() - memo.at < 60_000) return memo.ws;
  // give up after 8 seconds, so a hung server can't leave a reply on "thinking…"
  const late = new Promise((_, no) => setTimeout(() => no(new Error('world state: no answer in 8 seconds')), 8000));
  const res = await Promise.race([siteLive({ request: new Request(`${SITE}/api/live`) }), late]);
  if (!res.ok) throw new Error(`world state: ${(await res.json()).error}`);
  memo = { at: Date.now(), ws: await res.json() };
  return memo.ws;
}
export const wsStale = ws => !!ws?.timestamp && Date.now() - new Date(ws.timestamp) > 10 * 60 * 1000;
export const isOpen = f => !f.expired && new Date(f.expiry) - Date.now() >= 120000;
export function openFissures(ws) {
  const byTier = new Map();
  for (const f of ws?.fissures || []) {
    if (!isOpen(f)) continue;
    const t = byTier.get(f.tier) || { normal: [], hard: [], storm: [] };
    (f.isStorm ? t.storm : f.isHard ? t.hard : t.normal).push(f);
    byTier.set(f.tier, t);
  }
  return byTier;
}
export function openFor(tiers, tier) {
  const own = tiers.get(tier), omnia = tier !== 'Omnia' && tiers.get('Omnia');
  return { own: own ? [...own.normal, ...own.hard] : [], omnia: omnia ? [...omnia.normal, ...omnia.hard] : [] };
}
export const openCount = (tiers, tier) => { const o = openFor(tiers, tier); return o.own.length + o.omnia.length; };
export const relicTier = name => (name.match(/^(Lith|Meso|Neo|Axi|Requiem)/) || [])[1];
export const baroHere = b => !!b && new Date(b.activation) <= Date.now() && new Date(b.expiry) > Date.now();

export function liveSources(ws) {
  const out = new Map();
  const add = (name, label) => { if (name) out.set(norm(name.replace(/ Blueprint$/i, '')), label); };
  if (baroHere(ws?.voidTrader)) for (const i of ws.voidTrader.inventory || []) add(i.item, 'Baro Ki’Teer has it');
  for (const inv of ws?.invasions || []) if (!inv.completed) for (const side of [inv.attacker, inv.defender]) for (const c of side?.reward?.countedItems || []) add(c.type, 'Invasion reward now');
  for (const ch of ws?.duviriCycle?.choices || []) for (const c of ch.choices || []) add(c, 'In the Circuit this week');
  return out;
}

const rawNode = s => /^[A-Za-z]*Node\d+$/.test(s || '');
export const fisMission = f => (f.missionType || '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
export const fisWhere = f => [rawNode(f.node) ? 'Unnamed new node' : f.node, f.enemy && !rawNode(f.enemy) ? f.enemy : ''].filter(Boolean).join(' · ');

// ---------- search ----------
function viaMatch(it, tokens) {
  const rest = tokens.filter(t => !it._name.includes(t));
  if (!rest.length) return null;
  const hits = it._subs.filter(([s]) => rest.every(t => s.includes(t)));
  if (hits.length < 2) return hits[0] || null;
  const isRes = s => byName.get(s)?.cat === 'resource';
  return hits.sort((a, b) => isRes(a[0]) - isRes(b[0]) || tokens.filter(t => b[0].includes(t)).length - tokens.filter(t => a[0].includes(t)).length || a[0].length - b[0].length)[0];
}

export function score(it, tokens, q) {
  if (!tokens.length) return 1;
  if (tokens.every(t => it._name.includes(t))) return it._name === q ? 100 : it._name.startsWith(q) ? 80 : 60;
  const via = viaMatch(it, tokens);
  if (via) {
    if (it.parts?.some(p => norm(p.n) === via[0])) {
      if (q.startsWith(it._name + ' ')) return 90;
      return 40 + Math.round(10 * tokens.filter(t => it._name.includes(t)).length / tokens.length);
    }
    return 25;
  }
  if (it._extra && tokens.every(t => it._name.includes(t) || it._extra.includes(t))) return 15;
  return 0;
}

export function near(a, b, max) {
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

// the site's list order: best match first, what you can still get before vaulted, then by name
export function search(query, { cat, limit = 25 } = {}) {
  const q = norm(query), tokens = q ? q.split(' ') : [];
  const pool = cat ? items.filter(i => i.cat === cat) : items;
  const out = [];
  for (const it of pool) { const s = score(it, tokens, q); if (s) out.push([s, it]); }
  if (!out.length && q.length >= 4) {
    for (const it of pool) {
      const words = it._name.split(' ');
      if (tokens.every(t => fuzzyHit(t, words))) out.push([30 - words.length, it]);
    }
  }
  return out.sort((a, b) => b[0] - a[0] || !!a[1].vaulted - !!b[1].vaulted || coll.compare(a[1].n, b[1].n)).slice(0, limit).map(x => x[1]);
}

// ---------- drops, relic value, farm score ----------
export function sortDrops(drops, tiers) {
  const rank = d => (d.id && d.vaulted ? 2 : d.id && openCount(tiers, relicTier(d.l)) ? 0 : 1);
  return [...drops].sort((a, b) => rank(a) - rank(b) || (b.ch ?? 0) - (a.ch ?? 0) || coll.compare(a.l, b.l));
}
export const REFINES = ['Intact', 'Exceptional', 'Flawless', 'Radiant'];
const REFINE_CH = { Common: [25.33, 23.33, 20, 16.67], Uncommon: [11, 13, 17, 20], Rare: [2, 4, 6, 10] };
export const rewardRarity = r => (r.ch >= 20 ? 'Common' : r.ch >= 5 ? 'Uncommon' : 'Rare');
const chanceAt = (r, k) => (k === 0 ? r.ch : k === 3 && r.chR != null ? r.chR : REFINE_CH[rewardRarity(r)][k]);
export const rewardPlat = x => prices.get(x.m)?.p ?? 0;
export const rewardDucats = x => (x.id && byId.get(x.id)?.parts?.find(p => partBase(p.n) === partBase(x.n))?.ducats) || 0;
// average value of one opening; in a squad, of the best of `squad` rewards (public/app.js explains the formula)
export function relicValue(rewards, valueOf = rewardPlat, refine = 0, squad = 1) {
  const rows = rewards.map(r => ({ p: chanceAt(r, refine) / 100, v: valueOf(r) })).sort((a, b) => b.v - a.v);
  if (squad <= 1) return rows.reduce((t, x) => t + x.p * x.v, 0);
  let better = 0, total = 0;
  for (const x of rows) {
    total += x.v * ((1 - better) ** squad - Math.max(0, 1 - better - x.p) ** squad);
    better += x.p;
  }
  return total;
}
export const topReward = (r, valueOf = rewardPlat) => [...r.rewards].sort((a, b) => valueOf(b) - valueOf(a))[0];
export const rankedRelics = (valueOf, refine, squad) => items.filter(i => i.cat === 'relic' && !i.vaulted && i.rewards?.length)
  .map(r => ({ r, v: relicValue(r.rewards, valueOf, refine, squad) })).sort((a, b) => b.v - a.v);

// the site's Farm now page: every open tier with its best relics, and the three best relics to open right now
export function farm(ws, { valueOf, refine, squad } = {}) {
  const tiers = openFissures(ws), ranked = rankedRelics(valueOf, refine, squad);
  const latest = list => [...list].sort((a, b) => new Date(b.expiry) - new Date(a.expiry))[0];
  const rows = TIERS.map(tier => {
    const t = tiers.get(tier);
    if (!t) return null;
    return { tier, count: t.normal.length + t.hard.length + t.storm.length, best: ranked.filter(({ r }) => tier === 'Omnia' || r.tier === tier), runIn: latest(t.normal) || latest(t.hard) };
  }).filter(Boolean);
  const seen = new Set();
  const lead = rows.filter(x => x.runIn).flatMap(x => x.best.slice(0, 3).map(b => ({ ...b, x })))
    .sort((a, b) => b.v - a.v || (a.x.tier === 'Omnia') - (b.x.tier === 'Omnia'))
    .filter(({ r }) => !seen.has(r.id) && seen.add(r.id)).slice(0, 3);
  return { rows, lead, ranked };
}

// ---------- how to get it ----------
const FOUNDERS = new Set(['Excalibur Prime', 'Lato Prime', 'Skana Prime']);
export const isFounders = it => FOUNDERS.has(it.n);
const isPrimed = it => (it.cat === 'mod' || it.cat === 'arcane') && /^Primed /.test(it.n);
export const isOwnBlueprint = (it, p) => norm(p.n) === norm(it.n + ' Blueprint');
export function status(it) {
  if (isFounders(it)) return 'Founders';
  if (isPrimed(it)) return '';
  if (it.vaulted) return 'Vaulted';
  return it.cat === 'relic' || it.prime ? 'Unvaulted' : '';
}

// vendors: [vendor, cost, currency, 1 when it's the blueprint that's sold, rank needed]
const priceOf = ([, cost, cur]) => `${cost != null ? `${fmt(cost)} ` : ''}${cur}`;
function vendorLine(sold, lead) {
  const shown = sold.slice(0, 2).map(s => (s[1] != null
    ? `${s[0]}${s[4] ? ` (${s[4]})` : ''} for ${priceOf(s)}`
    : `${s[0]} (${[s[4], s[2]].filter(Boolean).join(', ')})`));
  const more = sold.length > 2 ? `, plus ${sold.length - 2} more` : '';
  return `${lead || (sold[0][3] ? 'The blueprint is sold by' : 'Sold by')} ${shown.join(' or ')}${more}.`;
}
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
const noSource = it => `No source in our data${it.tradable ? ', but you can trade for it' : ''}. The wiki may know more.`;

// a farmable resource: which planets have it, and who sells it
const orList = xs => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} or ${xs[xs.length - 1]}`);
function wherePlaces(planets) {
  const inside = planets.filter(p => /^(Void|Kuva Fortress)$/.test(p)).map(p => `the ${p}`);
  const on = planets.filter(p => !/^(Void|Kuva Fortress)$/.test(p));
  return [on.length && `on ${orList(on)}`, inside.length && `in ${orList(inside)}`].filter(Boolean).join(', or ');
}
export function farmRoute(it, f) {
  const lines = [];
  if (f.planets?.length) {
    const rar = f.rarity ? ` It’s ${/^[aeiou]/i.test(f.rarity) ? 'an' : 'a'} ${f.rarity.toLowerCase()} drop${f.amt ? `, ${f.amt[0]}–${f.amt[1]} at a time` : ''}.` : '';
    const order = p => { const k = (f.spots || []).findIndex(sp => sp.planet === p); return k < 0 ? 99 : k; };
    lines.push(`Any enemy ${wherePlaces([...f.planets].sort((a, b) => order(a) - order(b)))} can drop it.${rar}`);
  } else if (f.enemies?.length) {
    lines.push('Only the sources below drop it.');
  }
  if (it.sold?.length) lines.push(vendorLine(it.sold, 'You can also buy it from'));
  if (it.tradable) lines.push('You can also trade for it.');
  return lines;
}

export function howToGet(it, ws) {
  const lines = [];
  const family = familyLine(it);
  // the family's source, then any vendor; a Tenet weapon a vendor sells is Ergo Glast's, not a Sister's
  const famOrVendor = () => {
    if (!it.sold?.length) return family;
    if (/^Tenet /.test(it.n)) return vendorLine(it.sold);
    return [family, vendorLine(it.sold)].filter(Boolean).join(' ');
  };
  const parts = (it.parts || []).filter(p => p.drops?.length || p.ducats || isOwnBlueprint(it, p));
  const tiers = openFissures(ws);
  if (isFounders(it)) {
    lines.push('A 2012–2013 Founders reward. It can’t be traded or obtained now.');
  } else if (isPrimed(it)) {
    const here = liveSources(ws).get(it._name)?.startsWith('Baro');
    lines.push(here ? 'Baro Ki’Teer has it this visit. You can also trade for it.' : 'Baro Ki’Teer sells it on some visits. You can also trade for it.');
  } else if (it.parts?.length && it.prime) {
    if (it.vaulted) {
      lines.push('Vaulted, so trade for it.');
    } else {
      const relicParts = parts.filter(p => p.drops?.some(d => d.id && !d.vaulted));
      const n = relicParts.length, k = relicParts.filter(p => p.drops.some(d => d.id && !d.vaulted && openCount(tiers, relicTier(d.l)))).length;
      lines.push(!ws || wsStale(ws) || !n ? 'Farm the relics below.'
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
    const tied = it.drops.filter(d => d.ch === best.ch).length;
    const where = best.id ? link(best.id, best.l) : locLink(best.l);
    const odds = !best.ch ? `Best odds: ${where}.` : tied > 1 ? `Best odds: ${best.ch}%, at ${where} and ${tied - 1} more.` : `Best odds: ${where} at ${best.ch}%.`;
    lines.push(`It drops in ${it.drops.length >= 12 ? 'many places' : `${it.drops.length} ${it.drops.length === 1 ? 'place' : 'places'}`}. ${odds}${it.tradable ? ' You can also trade for it.' : ''}`);
    if (it.sold?.length) lines.push(vendorLine(it.sold, 'Or buy it from'));
  } else if (it.cat === 'relic') {
    if (it.vaulted) lines.push('Vaulted. Trade for one or wait for Prime Resurgence.');
    if (it.sold?.length) lines.push(vendorLine(it.sold));
  } else if (it.cat !== 'resource' || it.sold?.length) {
    const src = famOrVendor();
    lines.push(src ? `${src}${it.tradable && !/trade/.test(src) ? ' You can also trade for it.' : ''}` : noSource(it));
  }
  if ((it.prime || isPrimed(it)) && it.sold?.length && !isFounders(it)) lines.push(vendorLine(it.sold, 'Also sold by'));
  return lines;
}

// ---------- prices ----------
// a prime set against its parts, both as daily averages; null when a price is missing
export function setVsParts(it) {
  const parts = (it.parts || []).filter(p => p.m), set = prices.get(it.m);
  if (!it.prime || !set || !parts.length || !parts.every(p => prices.has(p.m))) return null;
  const sum = parts.reduce((t, p) => t + prices.get(p.m).p * (p.qty || 1), 0), diff = Math.round(set.p - sum);
  const verdict = Math.abs(diff) < 3 ? '**Usually about the same** either way.'
    : diff < 0 ? `**The set is usually cheaper**, by about ${plat(-diff)}.` : `**The parts are usually cheaper**, by about ${plat(diff)}.`;
  return { set: set.p, sum, trades: parts.length, verdict };
}

// everything with a daily price: prime sets, and the parts and relic rewards they're made of
export const priced = [];
const seenSlug = new Set();
const addPrice = (slug, name, it, set) => {
  if (!slug || !prices.has(slug) || seenSlug.has(slug)) return;
  seenSlug.add(slug);
  priced.push({ slug, name, it, set, _name: norm(name) });
};
for (const it of items) if (it.cat !== 'relic') addPrice(it.m, it.parts?.length ? `${it.n} Set` : it.n, it, true);
for (const it of items) for (const p of it.parts || []) addPrice(p.m, p.n, it, false);
for (const it of items) for (const r of it.rewards || []) addPrice(r.m, r.n, byId.get(r.id), false);
export const pricedBySlug = new Map(priced.map(x => [x.slug, x]));

export function searchPriced(query, limit = 25) {
  const q = norm(query), tokens = q.split(' ');
  const rank = x => (x._name === q || x._name === `${q} set` ? 3 : x._name.startsWith(q) ? 2 : 1) + (x.set ? 0.5 : 0);
  let hits = priced.filter(x => tokens.every(t => x._name.includes(t)));
  if (!hits.length && q.length >= 4) hits = priced.filter(x => tokens.every(t => fuzzyHit(t, x._name.split(' '))));
  return hits.sort((a, b) => rank(b) - rank(a) || coll.compare(a.name, b.name)).slice(0, limit);
}
export const partOf = (it, slug) => it?.parts?.find(p => p.m === slug);
export { partBase };
