// What's on in the game, written the way the alert channels, /now and /item show it.
// Facts only: what, where, when and the reward. How things work is a link away, on the site or the official wiki.
// Cycle lengths and rotations are the ones the site's live pages use (public/app.js).
import { SITE } from '../config.js';
import { fit, ts } from './discord.js';
import { arbitrations, baroHere, findByName, fmt, link, norm, sortieRewards, wsStale } from './framedex.js';

const MIN = 60_000, HOUR = 60 * MIN;
export const VIOLET = 0xb78cff, YELLOW = 0xffd23f, PINK = 0xff3d8b, CYAN = 0x2de2e6;
const GREEN = 0x8be04e;
export const running = x => !!x && new Date(x.activation) <= Date.now() && new Date(x.expiry) > Date.now();
const named = n => { const it = findByName(n); return it ? link(it.id, n) : n; };
const wiki = page => `https://wiki.warframe.com/w/${page}`;
const cap = s => s[0].toUpperCase() + s.slice(1);

// ---------- Sortie ----------
const LEVELS = ['50–60', '65–80', '80–100'];
// the official odds of the likeliest rewards, with the Rivens added up
export function sortieOdds() {
  const sums = new Map();
  for (const [name, ch] of sortieRewards) {
    const n = /Riven Mod$/.test(name) ? 'Riven Mod' : name.replace(/^(\d+)X? /, (_, k) => `${fmt(Number(k))} `);
    sums.set(n, (sums.get(n) || 0) + ch);
  }
  return [...sums].filter(([, ch]) => ch >= 10).sort((a, b) => b[1] - a[1]).map(([n, ch]) => `${n} ${Math.round(ch * 10) / 10}%`);
}
export const sortieEmbed = s => ({
  title: `Sortie: ${s.boss}`, url: `${SITE}/#/live/sortie`, color: YELLOW,
  description: [...s.variants.map((v, i) => `${i + 1}. **${v.missionType}** · ${v.node}${LEVELS[i] ? ` · level ${LEVELS[i]}` : ''}\n${v.modifier}`), '', `Ends ${ts(s.expiry)}`].join('\n'),
  fields: [{ name: 'Rewards', value: [...sortieOdds(), `[${sortieRewards.length ? 'more' : 'See the wiki'}](${wiki('Sortie')})`].join(', ') }],
});

// ---------- Archon Hunt ----------
const SHARDS = { 'Archon Boreal': 'Azure', 'Archon Amar': 'Crimson', 'Archon Nira': 'Amber' };
export const shardOf = a => SHARDS[a?.boss];
export const archonEmbed = a => ({
  title: `Archon Hunt${a.boss ? `: ${a.boss}` : ''}`, url: `${SITE}/#/live/archon`, color: PINK,
  description: [...a.missions.map((m, i) => `${i + 1}. **${m.type}** · ${m.node}`), '', shardOf(a) && `[${shardOf(a)} Archon Shard](${wiki('Archon_Shard')}), 20% Tauforged`, `Ends ${ts(a.expiry)}`].filter(x => x != null).join('\n'),
});

// ---------- Arbitration ----------
export function arbitrationNow() {
  const at = Math.floor(Date.now() / HOUR) * 3600, now = arbitrations[at];
  return now ? { at, node: now[0], type: now[1], enemy: now[2], ends: (at + 3600) * 1000 } : null;
}

// ---------- Baro, before he lands ----------
export const baroNextEmbed = b => ({
  title: 'Baro Ki’Teer', url: `${SITE}/#/live/baro`, color: YELLOW,
  description: `${b.location}\nArrives ${ts(b.activation)} (${ts(b.activation, 'f')})\nLeaves ${ts(b.expiry, 'f')}`,
});

// ---------- limited-time missions ----------
// new content shows up under internal names at first, which would only confuse people
const internal = n => !n || /\b[A-Z] [A-Z]\b|\bResource (Common|Uncommon|Rare)$/.test(n);
const place = n => (/^[A-Za-z]*Node\d+$/.test(n || '') ? 'Unnamed new node' : n);
const faction = f => (/^FC_/.test(f || '') ? cap(f.slice(3).toLowerCase().replace(/_/g, ' ')) : f);
export function rewardText(r) {
  const all = [...(r?.countedItems || []).map(c => [c.type, c.count]), ...(r?.items || []).map(n => [n, 1])], odd = all.filter(([n]) => internal(n)).length;
  return [
    ...all.filter(([n]) => !internal(n)).map(([n, k]) => `${k > 1 ? `${fmt(k)}× ` : ''}${named(n)}`),
    odd && `${odd} unnamed new ${odd === 1 ? 'item' : 'items'}`,
    r?.credits && `${fmt(r.credits)} credits`,
  ].filter(Boolean).join(', ');
}
// most invasions give clan research materials all day long; only the others are worth a post
const COMMON = /^(Fieldron|Detonite Injector|Mutagen Mass|Mutalist Alad V Nav Coordinate)$/i;
const sides = i => [i.attacker, i.defender].filter(s => s?.reward && rewardText(s.reward));
const rare = i => sides(i).some(s => [...(s.reward.countedItems || []).map(c => c.type), ...(s.reward.items || [])].some(n => !COMMON.test(n)));
// every alert and rare invasion that's on: a key that stays the same while it lasts, one line for /now, and its post
export function missions(ws) {
  const alerts = (ws?.alerts || []).filter(a => !a.expired && new Date(a.expiry) > Date.now() && a.mission).map(({ expiry, mission: m }) => {
    const gives = rewardText(m.reward), where = place(m.node);
    const facts = [m.nightmare && '**Nightmare**', faction(m.faction), m.minEnemyLevel != null && `level ${m.minEnemyLevel}–${m.maxEnemyLevel}`, m.archwingRequired && 'Archwing'].filter(Boolean).join(' · ');
    return {
      key: `a|${expiry}|${m.node}`, end: +new Date(expiry), line: `**${m.type}** · ${where} · ends ${ts(expiry)}${gives ? `\n${gives}` : ''}`,
      embed: { title: `Alert: ${m.type}`, url: `${SITE}/#/live/alerts`, color: GREEN, description: [[where, facts].filter(Boolean).join(' · '), gives && fit([gives], 2000), `Ends ${ts(expiry)}`].filter(Boolean).join('\n') },
    };
  });
  const seen = new Set();
  const invasions = (ws?.invasions || []).filter(i => !i.completed && rare(i) && !seen.has(i.node) && seen.add(i.node)).map(i => {
    const pay = sides(i).map(s => `${s.faction}: ${rewardText(s.reward)}`);
    return {
      key: `i|${i.activation || ''}|${i.node}`, line: `**Invasion** · ${place(i.node)}\n${pay.join('\n')}`,
      embed: { title: `Invasion: ${place(i.node)}`, url: `${SITE}/#/live`, color: PINK, description: fit(pay, 2000) },
    };
  });
  return [...alerts, ...invasions];
}

// ---------- open worlds ----------
const WORLDS = [
  { feed: 'cetusCycle', name: 'Plains of Eidolon', order: { day: 100, night: 50 } },
  { feed: 'vallisCycle', name: 'Orb Vallis', order: { warm: 20 / 3, cold: 20 } },
  { feed: 'cambionCycle', name: 'Cambion Drift', order: { fass: 100, vome: 50 } },
  { feed: 'duviriCycle', name: 'Duviri', order: { joy: 120, anger: 120, envy: 120, sorrow: 120, fear: 120 } },
  // its faction is picked again each time, so what comes next isn't known
  { feed: 'zarimanCycle', name: 'Zariman', order: { corpus: 150, grineer: 150 }, random: true },
];
// the state a world is in and the ones after it, counted on from the last game data, so an outage doesn't stop the clock
export function timeline(ws, w, n = 2) {
  const c = ws?.[w.feed], states = Object.keys(w.order);
  let i = states.indexOf(c?.state), end = +new Date(c?.expiry);
  if (i < 0 || !end || (w.random && end <= Date.now())) return [];
  const step = () => { i = (i + 1) % states.length; end += w.order[states[i]] * MIN; };
  while (end <= Date.now()) step();
  const out = [{ state: states[i], start: end - w.order[states[i]] * MIN, end }];
  for (let k = 1; k < n; k++) { const start = end; step(); out.push({ state: states[i], start, end }); }
  return out;
}
const minute = at => Math.round(at / MIN) * MIN; // the data's seconds wobble, which would edit the message for nothing
// one line per world for /now; `long` adds what comes next and until when
export const worldRows = (ws, long) => WORLDS.flatMap(w => {
  const [now, next] = timeline(ws, w);
  if (!now) return [];
  const end = minute(now.end);
  if (!long) return [`**${w.name}** · ${cap(now.state)}, ${w.random ? 'changes' : next.state} ${ts(end)}`];
  return [[`**${w.name}**`, `${cap(now.state)} until ${ts(end, 't')} (${ts(end)})`, !w.random && `${cap(next.state)} until ${ts(minute(next.end), 't')}`].filter(Boolean).join('\n')];
});
export const worldsMessage = ws => ({ embeds: [{ title: 'Open worlds', url: `${SITE}/#/live`, color: CYAN, description: worldRows(ws, true).join('\n\n') || 'No game data right now' }] });
// the night that's on or up next on the Plains
export const nextNight = ws => timeline(ws, WORLDS[0], 3).find(x => x.state === 'night' && x.end - Date.now() > 20 * MIN);

// ---------- the day and the week ----------
const circuitOf = ws => Object.fromEntries((ws?.duviriCycle?.choices || []).map(c => [c.category, c.choices || []]));
function teshin(s) {
  const now = running(s) && s.currentReward, rot = s?.rotation || [], k = now ? rot.findIndex(r => r.name === now.name) : -1, next = k < 0 ? null : rot[(k + 1) % rot.length];
  return now ? { now: `${named(now.name)}, ${now.cost} Steel Essence`, next: next && `Next: ${named(next.name)}, ${next.cost}` } : null;
}
// Varzia's stock comes with store names: "Prime Ballistica" → "Ballistica Prime"
const varzia = s => s.replace(/ (Sentinel Power Suit|Sidearm Weapon|Sentinel Weapon)$/, '').replace(/^Prime (.+)$/, '$1 Prime');
function resurgence(v) {
  if (!running(v)) return null;
  const primes = [...new Set((v.inventory || []).map(x => findByName(varzia(x.item || ''))).filter(it => it?.prime && it.cat !== 'relic'))];
  return primes.length ? `${primes.map(it => link(it.id, it.n)).join(', ')}, until ${ts(v.expiry, 'D')}` : null;
}
function darvo(ws) {
  const deal = (ws?.dailyDeals || []).find(running);
  return deal && `${named(deal.item)}, ${deal.salePrice}p instead of ${deal.originalPrice}p, ends ${ts(deal.expiry)}`;
}
const acts = (ws, daily) => (ws.nightwave?.activeChallenges || []).filter(x => !!x.isDaily === daily && new Date(x.expiry) > Date.now()).map(x => `- ${x.desc.replace(/\.$/, '')}`);
const ARCHIMEDEA = [[/L A B/, 'Deep Archimedea'], [/H E X/, 'Temporal Archimedea']];
const collect = fields => (name, ...lines) => { const value = fit(lines.filter(Boolean)); if (value) fields.push({ name, value }); };

// the day starts over at midnight UTC. `at` turns a channel's key from config.js into " · #channel", or nothing when it isn't there
export const today = () => { const from = Math.floor(Date.now() / (24 * HOUR)) * 24 * HOUR; return { activation: new Date(from).toISOString(), expiry: new Date(from + 24 * HOUR).toISOString() }; };
export function dailyEmbed(ws, at) {
  const fields = [], add = collect(fields), s = ws.sortie;
  if (running(s)) add('Sortie', `${s.boss}, ends ${ts(s.expiry)}${at('sortie')}`);
  add('Nightwave', ...acts(ws, true));
  add('Darvo', darvo(ws));
  add('Also reset', 'Steel Path Incursions, syndicate standing, Focus, trades');
  return { title: 'Dailies', url: `${SITE}/#/live`, color: YELLOW, description: `Reset ${ts(today().expiry)}`, fields };
}
export function weeklyEmbed(ws, at) {
  const fields = [], add = collect(fields), a = ws.archonHunt, t = teshin(ws.steelPath), c = circuitOf(ws);
  if (shardOf(a)) add('Archon Hunt', `${shardOf(a)} Archon Shard${at('archon')}`);
  if (t) add('Teshin', t.now, t.next);
  add('Circuit', c.normal?.map(named).join(', '));
  add('Steel Path Circuit', c.hard?.map(named).join(', '));
  for (const x of ws.archimedeas || []) {
    const n = ARCHIMEDEA.find(([re]) => re.test(x.type))?.[1];
    if (n && new Date(x.expiry) > Date.now()) add(n, x.missions?.join(', '));
  }
  add('Nightwave', ...acts(ws, false));
  add('Prime Resurgence', resurgence(ws.vaultTrader));
  add('Also reset', 'Netracells, Break Narmer, Maroo’s Ayatan hunt, Descendia');
  return { title: 'Weeklies', url: `${SITE}/#/live`, color: VIOLET, description: `Reset ${ts(a.expiry)}`, fields };
}

// ---------- /now ----------
export function nowEmbed(ws, at) {
  const fields = [], add = collect(fields), b = ws?.voidTrader, s = ws?.sortie, a = ws?.archonHunt, arb = arbitrationNow(), t = teshin(ws?.steelPath), c = running(a) ? circuitOf(ws) : {}, deal = darvo(ws), primes = resurgence(ws?.vaultTrader);
  add('Alerts', ...missions(ws).map(m => m.line));
  add('Today',
    running(s) && `**Sortie** · ${s.boss}, ends ${ts(s.expiry)}${at('sortie')}`,
    arb && `**Arbitration** · ${arb.type}, ${arb.node}, ends ${ts(arb.ends)}${at('arbitration')}`,
    b && new Date(b.expiry) > Date.now() && `**Baro** · ${b.location}, ${baroHere(b) ? `leaves ${ts(b.expiry)}` : `arrives ${ts(b.activation)}`}${at('baro')}`,
    deal && `**Darvo** · ${deal}`);
  add('This week',
    running(a) && shardOf(a) && `**Archon Hunt** · ${shardOf(a)} shard, ends ${ts(a.expiry)}${at('archon')}`,
    t && `**Teshin** · ${t.now}`,
    c.normal?.length && `**Circuit** · ${c.normal.map(named).join(', ')}`,
    c.hard?.length && `**Steel Path Circuit** · ${c.hard.map(named).join(', ')}`,
    primes && `**Prime Resurgence** · ${primes}`);
  add('Open worlds', ...worldRows(ws));
  const old = !ws ? 'Game data didn’t load. Try again in a few minutes.' : wsStale(ws) ? `Game data from ${ts(ws.timestamp)}` : undefined;
  return { title: 'On right now', url: `${SITE}/#/live`, color: VIOLET, description: old, fields };
}

// ---------- things people ask about that aren't in the site's item list ----------
const EXTRAS = [
  { n: 'Forma', aka: ['Forma Blueprint'], page: 'Forma', get: 'Void Relics, Sorties, some alerts, or the Market' },
  ...['Orokin Reactor', 'Orokin Catalyst'].map(n => ({ n, aka: ['potato', `${n} Blueprint`], page: n.replace(' ', '_'), get: 'Sorties, some alerts and invasions, or the Market' })),
  { n: 'Exilus Warframe Adapter', aka: ['Exilus Adapter'], page: 'Exilus_Warframe_Adapter', get: 'Sorties or the Market' },
  { n: 'Archon Shard', aka: ['Crimson Archon Shard', 'Amber Archon Shard', 'Azure Archon Shard', 'Tauforged Archon Shard'], page: 'Archon_Shard', get: 'Archon Hunt, a different colour each week. This week’s is in `/now`' },
  { n: 'Riven Mod', aka: ['Rivens', 'Rifle Riven Mod', 'Pistol Riven Mod', 'Shotgun Riven Mod', 'Melee Riven Mod', 'Kitgun Riven Mod', 'Zaw Riven Mod'], page: 'Riven_Mods', get: 'Sorties, trading, or Teshin on some weeks' },
  { n: 'Endo', aka: [], page: 'Endo', get: 'Sorties, Arbitrations, spare mods, or Ayatan Sculptures traded to Maroo' },
  { n: 'Ducats', aka: ['Orokin Ducats'], page: 'Orokin_Ducats', get: 'Prime parts, traded at the ducat kiosk in any relay. `/farm value: Ducats` ranks the relics' },
  { n: 'Platinum', aka: ['Plat'], page: 'Platinum', get: 'Trading with players, or the Market. `/price` shows what Prime parts sell for' },
];
export const findExtra = q => { const k = norm(q || ''); return (!findByName(q || '') && EXTRAS.find(x => [x.n, ...x.aka].some(n => norm(n) === k))) || null; };
export const searchExtras = q => { const k = norm(q); return EXTRAS.filter(x => !findByName(x.n) && [x.n, ...x.aka].some(n => norm(n).includes(k))).map(x => x.n); };
export const extraEmbed = x => ({ embeds: [{ title: x.n, url: wiki(x.page), color: VIOLET, description: x.get }] });
