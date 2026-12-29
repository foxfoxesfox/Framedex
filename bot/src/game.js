// What's on in the game, written the way the alert channels, /now and /item show it.
// Cycle lengths, unlocks and what each thing gives are the same facts the site's live pages use (public/app.js).
import { SITE } from '../config.js';
import { fit, ts } from './discord.js';
import { arbitrations, baroHere, findByName, fmt, link, norm, rankedRelics, sortieRewards, wsStale } from './framedex.js';

const MIN = 60_000, HOUR = 60 * MIN;
export const VIOLET = 0xb78cff, YELLOW = 0xffd23f, PINK = 0xff3d8b, CYAN = 0x2de2e6;
const GREEN = 0x8be04e;
export const running = x => !!x && new Date(x.activation) <= Date.now() && new Date(x.expiry) > Date.now();
const named = n => { const it = findByName(n); return it ? link(it.id, n) : n; };
const list = (xs, word = 'and') => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${word} ${xs.at(-1)}`);
const cap = s => s[0].toUpperCase() + s.slice(1);

// ---------- Sortie ----------
const LEVELS = ['50–60', '65–80', '80–100'];
// the official odds, with the Rivens and the boosters added up, and equal chances on one line
export function sortieOdds() {
  const sums = new Map(), add = (n, ch) => sums.set(n, (sums.get(n) || 0) + ch);
  for (const [n, ch] of sortieRewards) add(/Riven Mod$/.test(n) ? 'Riven Mod' : /Booster$/.test(n) ? 'A booster (Affinity, Resource Drop Chance or Mod Drop Chance)' : n.replace(/^(\d+)X? /, (_, k) => `${fmt(Number(k))} `), ch);
  const by = new Map();
  for (const [n, ch] of sums) { const k = Math.round(ch * 10) / 10; by.set(k, [...(by.get(k) || []), n]); }
  return [...by].sort((a, b) => b[0] - a[0]).map(([ch, ns]) => `${list(ns, 'or')} · ${ch}%${ns.length > 1 ? ' each' : ''}`);
}
export const sortieEmbed = s => ({
  title: `Sortie: ${s.boss}`, url: `${SITE}/#/live/sortie`, color: YELLOW,
  description: [...s.variants.map((v, i) => `${i + 1}. **${v.missionType}** · ${v.node}${LEVELS[i] ? ` · level ${LEVELS[i]}` : ''}\n${v.modifier}`), '', `Ends ${ts(s.expiry)}`].join('\n'),
  // without the table (its download failed at build time) it still says what kind of thing to expect
  fields: [{ name: 'Finish all three for one of these', value: fit(sortieRewards.length ? sortieOdds() : ['A Riven Mod, Endo, Kuva, an Ayatan Sculpture and more']) }],
  footer: { text: 'Once a day. Unlocked by The War Within, at Mastery Rank 5. Needs a rank 30 Warframe.' },
});

// ---------- Archon Hunt ----------
const SHARDS = { 'Archon Boreal': 'Azure', 'Archon Amar': 'Crimson', 'Archon Nira': 'Amber' }, ARCHONS = Object.keys(SHARDS); // in the order they take turns
const nextArchon = boss => (SHARDS[boss] ? ARCHONS[(ARCHONS.indexOf(boss) + 1) % ARCHONS.length] : null);
export const shardOf = a => SHARDS[a?.boss];
export function archonEmbed(a) {
  const shard = shardOf(a), next = nextArchon(a.boss);
  return {
    title: `Archon Hunt${a.boss ? `: ${a.boss}` : ''}`, url: `${SITE}/#/live/archon`, color: PINK,
    description: [...a.missions.map((m, i) => `${i + 1}. **${m.type}** · ${m.node}`), '', `Levels 130 to 150. Ends ${ts(a.expiry)}`].join('\n'),
    fields: shard ? [
      { name: 'Reward', value: `**${shard} Archon Shard**, guaranteed from the Archon in the last mission. It has a 20% chance to be Tauforged, a stronger one. Each normal ${shard} shard adds 20% to your next.` },
      { name: 'What it’s for', value: 'Put shards in a Warframe, at the Helminth in your Orbiter, for a lasting bonus.' },
      { name: 'Next week', value: `${next}, ${SHARDS[next]} shard` },
    ] : [],
    footer: { text: 'Once a week. Unlocked by Veilbreaker. Needs a rank 30 Warframe.' },
  };
}

// ---------- Arbitration ----------
export function arbitrationNow() {
  const at = Math.floor(Date.now() / HOUR) * 3600, now = arbitrations[at];
  return now ? { at, node: now[0], type: now[1], enemy: now[2], ends: (at + 3600) * 1000 } : null;
}
export const arbitrationEmbed = () => ({
  color: CYAN, description: `Each rotation gives Endo, an Ayatan Sculpture, an Arcane, a mod or ${named('Vitus Essence')}, which you spend at the Arbiters of Hexis in any relay. [Every reward and its chance](${SITE}/#/loc/arbitrations)`,
  footer: { text: 'One endless mission, changing every hour. Unlocked in the Eris Junction on Pluto. Needs a rank 30 Warframe.' },
});

// ---------- Baro, before he lands ----------
export const baroNextEmbed = b => ({
  title: 'Baro Ki’Teer’s next visit', url: `${SITE}/#/live/baro`, color: YELLOW,
  description: `He lands ${ts(b.activation)}, on ${ts(b.activation, 'f')}, at **${b.location}**, and stays until ${ts(b.expiry, 'f')}. His stock is posted here when he arrives.`,
  fields: [{ name: 'Get ready', value: 'He takes ducats and credits. You get ducats by trading in Prime parts at the ducat kiosk in any relay. `/farm` with **value: Ducats** shows the best relics for that.' }],
});

// ---------- limited-time missions ----------
// new content shows up under internal names at first, which would only confuse people
const internal = n => !n || /\b[A-Z] [A-Z]\b|\bResource (Common|Uncommon|Rare)$/.test(n);
const place = n => (/^[A-Za-z]*Node\d+$/.test(n || '') ? 'a new node, not named in the game data yet' : n);
const faction = f => (/^FC_/.test(f || '') ? cap(f.slice(3).toLowerCase().replace(/_/g, ' ')) : f);
export function rewardText(r) {
  const all = [...(r?.countedItems || []).map(c => [c.type, c.count]), ...(r?.items || []).map(n => [n, 1])], odd = all.filter(([n]) => internal(n)).length;
  return list([
    ...all.filter(([n]) => !internal(n)).map(([n, k]) => `${k > 1 ? `${fmt(k)}× ` : ''}${named(n)}`),
    odd && `${odd} new ${odd === 1 ? 'item' : 'items'} the game data has no name for yet`,
    r?.credits && `${fmt(r.credits)} credits`,
  ].filter(Boolean));
}
// most invasions give clan research materials all day long; only the others are worth a post
const COMMON = /^(Fieldron|Detonite Injector|Mutagen Mass|Mutalist Alad V Nav Coordinate)$/i;
const sides = i => [i.attacker, i.defender].filter(s => s?.reward && rewardText(s.reward));
const rare = i => sides(i).some(s => [...(s.reward.countedItems || []).map(c => c.type), ...(s.reward.items || [])].some(n => !COMMON.test(n)));
// every alert and rare invasion that's on: a key that stays the same while it lasts, one line for /now, and its post
export function missions(ws) {
  const alerts = (ws?.alerts || []).filter(a => !a.expired && new Date(a.expiry) > Date.now() && a.mission).map(({ expiry, mission: m }) => {
    const gives = rewardText(m.reward), where = place(m.node);
    const facts = [m.nightmare && '**Nightmare mission**', faction(m.faction), m.minEnemyLevel != null && `level ${m.minEnemyLevel}–${m.maxEnemyLevel}`, m.archwingRequired && 'needs an Archwing'].filter(Boolean).join(' · ');
    return {
      key: `a|${expiry}|${m.node}`, end: +new Date(expiry), line: `**${m.type}** · ${where} · ends ${ts(expiry)}${gives ? `\n${gives}` : ''}`,
      embed: { title: `Alert: ${m.type}`, url: `${SITE}/#/live/alerts`, color: GREEN, description: [where, facts, `Ends ${ts(expiry)} (${ts(expiry, 'f')})`].filter(Boolean).join('\n'), fields: gives ? [{ name: 'Rewards', value: fit([gives]) }] : [], footer: { text: 'You can do each alert once.' } },
    };
  });
  const seen = new Set();
  const invasions = (ws?.invasions || []).filter(i => !i.completed && rare(i) && !seen.has(i.node) && seen.add(i.node)).map(i => {
    const pay = sides(i).map(s => `${rewardText(s.reward)}, by helping the ${s.faction}`);
    return {
      key: `i|${i.activation || ''}|${i.node}`, line: `**Invasion** · ${place(i.node)}\n${pay.join('\n')}`,
      embed: { title: `Invasion: ${place(i.node)}`, url: `${SITE}/#/live`, color: PINK, description: 'Pick a side and finish 3 missions for it to earn its reward.', fields: [{ name: 'Rewards', value: fit(pay) }], footer: { text: 'It has no fixed end: it’s over when one side wins.' } },
    };
  });
  return [...alerts, ...invasions];
}

// ---------- open worlds ----------
const WORLDS = [
  { feed: 'cetusCycle', name: 'Plains of Eidolon', place: 'Cetus, Earth', order: { day: 100, night: 50 }, does: { day: 'No Eidolons until night.', night: '**The Eidolons are out**: Teralyst, Gantulyst and Hydrolyst.' } },
  { feed: 'vallisCycle', name: 'Orb Vallis', place: 'Fortuna, Venus', order: { warm: 20 / 3, cold: 20 }, does: { warm: 'Short window for warm-weather fish and animals.', cold: 'Cold-weather fish and animals.' } },
  { feed: 'cambionCycle', name: 'Cambion Drift', place: 'Necralisk, Deimos', order: { fass: 100, vome: 50 }, does: { fass: 'More Infested about.', vome: 'Fewer Infested about.' } },
  { feed: 'duviriCycle', name: 'Duviri', place: 'the mood of the Duviri Paradox', order: { joy: 120, anger: 120, envy: 120, sorrow: 120, fear: 120 }, does: { joy: 'No Kullervo.', anger: 'Kullervo is there.', envy: 'No Kullervo.', sorrow: 'Kullervo is there.', fear: 'Kullervo is there.' } },
  // its faction is picked again each time, so what comes next isn't known
  { feed: 'zarimanCycle', name: 'Zariman', place: 'the faction in its missions', order: { corpus: 150, grineer: 150 }, random: true, does: {} },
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
export const worldRows = ws => WORLDS.flatMap(w => {
  const [now, next] = timeline(ws, w);
  if (!now) return [];
  const until = minute(now.end), after = w.random ? '' : `, then ${next.state} until ${ts(minute(next.end), 't')}`;
  return [{ w, short: `**${w.name}** · ${cap(now.state)}, ends ${ts(until)}`, long: `**${w.name}** (${w.place})\n${cap(now.state)} until ${ts(until, 't')} (${ts(until)})${after}${w.does[now.state] ? `\n${w.does[now.state]}` : ''}` }];
});
export const worldsMessage = ws => ({ embeds: [{
  title: 'Open worlds right now', url: `${SITE}/#/live`, color: CYAN, description: worldRows(ws).map(r => r.long).join('\n\n') || 'The game data doesn’t have these times right now.',
  footer: { text: 'Times are in your own time zone. This message updates itself.' },
}] });
// the night that's on or up next on the Plains
export const nextNight = ws => timeline(ws, WORLDS[0], 3).find(x => x.state === 'night' && x.end - Date.now() > 20 * MIN);

// ---------- the week ----------
const circuitOf = ws => Object.fromEntries((ws.duviriCycle?.choices || []).map(c => [c.category, c.choices || []]));
function teshin(s) {
  const now = running(s) && s.currentReward, rot = s?.rotation || [], k = now ? rot.findIndex(r => r.name === now.name) : -1, next = k < 0 ? null : rot[(k + 1) % rot.length];
  return now ? { now: `**${named(now.name)}** for ${now.cost} Steel Essence`, next: next ? `Next week: ${named(next.name)} for ${next.cost}.` : '' } : null;
}
// Varzia's stock comes with store names: "Prime Ballistica" → "Ballistica Prime"
const varzia = s => s.replace(/ (Sentinel Power Suit|Sidearm Weapon|Sentinel Weapon)$/, '').replace(/^Prime (.+)$/, '$1 Prime');
function resurgence(v) {
  if (!running(v)) return null;
  const primes = [...new Set((v.inventory || []).map(x => findByName(varzia(x.item || ''))).filter(it => it?.prime && it.cat !== 'relic'))];
  return primes.length ? { primes: list(primes.map(it => link(it.id, it.n))), v } : null;
}
const ARCHIMEDEA = [[/L A B/, 'Deep Archimedea'], [/H E X/, 'Temporal Archimedea']];

// `at` turns a channel's key from config.js into " · #channel", or nothing when it isn't there
export function weeklyEmbed(ws, at) {
  const a = ws.archonHunt, t = teshin(ws.steelPath), c = circuitOf(ws), v = resurgence(ws.vaultTrader), fields = [];
  const add = (name, ...lines) => { const value = fit(lines.filter(Boolean)); if (value) fields.push({ name, value }); };
  if (shardOf(a)) add('Archon Hunt', `${a.boss}, for ${/^[AE]/.test(shardOf(a)) ? 'an' : 'a'} **${shardOf(a)}** Archon Shard${at('archon')}`);
  if (t) add('Steel Path: Teshin’s offer', `${t.now}, in any relay`, t.next);
  if (c.hard?.length) add('The Circuit on the Steel Path', `Pick two Incarnon Genesis adapters: ${list(c.hard.map(named), 'or')}`);
  if (c.normal?.length) add('The Circuit', `Pick one Warframe to earn its parts: ${list(c.normal.map(named), 'or')}`);
  const arch = (ws.archimedeas || []).filter(x => new Date(x.expiry) > Date.now()).flatMap(x => { const n = ARCHIMEDEA.find(([re]) => re.test(x.type))?.[1]; return n && x.missions?.length ? [`**${n}** · ${x.missions.join(', ')}`] : []; });
  if (arch.length) add('Archimedeas', ...arch, 'Hard endgame missions. They can give Archon Shards and Arcanes.');
  const acts = (ws.nightwave?.activeChallenges || []).filter(x => !x.isDaily && new Date(x.expiry) > Date.now());
  add('Nightwave’s weekly acts', ...acts.map(x => `- ${x.desc}${x.isElite ? ' (elite)' : ''}`));
  if (v) add('Prime Resurgence', `Varzia has ${v.primes} at ${v.v.location}, until ${ts(v.v.expiry, 'D')}`);
  return {
    title: 'This week in Warframe', url: `${SITE}/#/live`, color: VIOLET,
    description: `What’s on until the next reset, ${ts(a.expiry)} (${ts(a.expiry, 'f')}).`, fields,
  };
}

// ---------- /now ----------
export function nowEmbed(ws, at) {
  const fields = [], add = (name, lines) => { const value = fit(lines.filter(Boolean)); if (value) fields.push({ name, value }); };
  const b = ws?.voidTrader, s = ws?.sortie, a = ws?.archonHunt, arb = arbitrationNow(), t = teshin(ws?.steelPath), c = ws ? circuitOf(ws) : {}, deal = (ws?.dailyDeals || []).find(running), v = resurgence(ws?.vaultTrader);
  add('Limited-time missions', missions(ws).map(m => m.line));
  add('Today', [
    running(s) && `**Sortie** · ${s.boss}, ends ${ts(s.expiry)}${at('sortie')}`,
    arb && `**Arbitration** · ${arb.type} at ${arb.node}, ends ${ts(arb.ends)}${at('arbitration')}`,
    b && new Date(b.expiry) > Date.now() && `**Baro Ki’Teer** · ${baroHere(b) ? `at ${b.location}, leaves ${ts(b.expiry)}` : `lands ${ts(b.activation)} at ${b.location}`}${at('baro')}`,
    deal && `**Darvo’s deal** · ${named(deal.item)} for ${deal.salePrice} platinum instead of ${deal.originalPrice}, ends ${ts(deal.expiry)}`,
  ]);
  add('This week', [
    running(a) && shardOf(a) && `**Archon Hunt** · ${shardOf(a)} shard from ${a.boss}, ends ${ts(a.expiry)}${at('archon')}`,
    t && `**Teshin** · ${t.now}`,
    running(a) && c.hard?.length && `**Circuit Incarnons** · ${list(c.hard.map(named))}`,
    running(a) && c.normal?.length && `**Circuit Warframes** · ${list(c.normal.map(named))}`,
    v && `**Prime Resurgence** · ${v.primes}, until ${ts(v.v.expiry, 'D')}`,
  ]);
  add('Open worlds', worldRows(ws).map(r => r.short));
  add('Void Fissures', [`\`/farm\` picks the best relics to open right now${at('fissures')}`]);
  const old = !ws ? 'Live game data didn’t load, so most of it is missing. Try again in a few minutes.' : wsStale(ws) ? `Game data is from ${ts(ws.timestamp)}, so something new may be missing.` : undefined;
  return { title: 'On right now in Warframe', url: `${SITE}/#/live`, color: VIOLET, description: old, fields };
}

// ---------- things people ask about that aren't in the site's item list ----------
const wiki = page => `https://wiki.warframe.com/w/${page}`;
const potato = (n, what) => ({ n, aka: ['potato', `${n} Blueprint`], page: n, what: `Doubles the mod capacity of ${what}. Players call it a potato.`, get: () => 'Its blueprint comes from Sorties (2.5%) and from some alerts and invasions. The in-game Market sells it ready-made for platinum.' });
const EXTRAS = [
  { n: 'Forma', aka: ['Forma Blueprint'], page: 'Forma', what: 'Adds or changes a polarity on a Warframe, weapon or companion, so matching mods cost half as much. The item goes back to rank 0.',
    get: () => { const n = rankedRelics().filter(({ r }) => r.rewards.some(x => /^(\d+X )?Forma Blueprint$/i.test(x.n))).length; return `Open Void Relics: ${n ? `${n} of the ones you can farm now hold` : 'many hold'} its blueprint. Sorties and some alerts give it too, and the in-game Market sells it for platinum.`; } },
  potato('Orokin Reactor', 'a Warframe or companion'),
  potato('Orokin Catalyst', 'a weapon'),
  { n: 'Exilus Warframe Adapter', aka: ['Exilus Adapter'], page: 'Exilus_Warframe_Adapter', what: 'Unlocks a Warframe’s Exilus slot, an extra slot for utility mods such as movement ones.', get: () => 'Sorties give it (2.5%), and the in-game Market sells it for platinum.' },
  { n: 'Archon Shard', aka: ['Crimson Archon Shard', 'Amber Archon Shard', 'Azure Archon Shard', 'Tauforged Archon Shard'], page: 'Archon_Shard', what: 'Goes into a Warframe, at the Helminth in your Orbiter, for a lasting bonus. Tauforged ones are stronger.', get: () => 'The weekly Archon Hunt always gives one: Azure from Archon Boreal, Crimson from Archon Amar, Amber from Archon Nira. `/now` shows whose week it is.' },
  { n: 'Riven Mod', aka: ['Rivens', 'Rifle Riven Mod', 'Pistol Riven Mod', 'Shotgun Riven Mod', 'Melee Riven Mod', 'Kitgun Riven Mod', 'Zaw Riven Mod'], page: 'Riven_Mods', what: 'A mod with random stats for one weapon. It starts out veiled: finish its challenge to see which weapon it’s for.', get: () => 'Sorties are the main source. Teshin sells one in some weeks for Steel Essence, and players trade them.' },
  { n: 'Endo', aka: [], page: 'Endo', what: 'Used to rank up mods.', get: () => 'Sorties and Arbitrations give a lot of it. You also get it by dissolving spare mods and trading Ayatan Sculptures to Maroo.' },
  { n: 'Ducats', aka: ['Orokin Ducats'], page: 'Orokin_Ducats', what: 'What Baro Ki’Teer takes, along with credits.', get: () => 'Trade in Prime parts at the ducat kiosk in any relay. `/farm` with **value: Ducats** shows the best relics for it.' },
  { n: 'Platinum', aka: ['Plat'], page: 'Platinum', what: 'The currency players trade with.', get: () => 'You don’t have to buy it: sell Prime parts, mods or Arcanes to other players. `/price` shows what Prime parts go for.' },
];
export const findExtra = q => { const k = norm(q || ''); return (!findByName(q || '') && EXTRAS.find(x => [x.n, ...x.aka].some(n => norm(n) === k))) || null; };
export const searchExtras = q => { const k = norm(q); return EXTRAS.filter(x => !findByName(x.n) && [x.n, ...x.aka].some(n => norm(n).includes(k))).map(x => x.n); };
export const extraEmbed = x => ({ embeds: [{ title: x.n, url: wiki(x.page), color: VIOLET, description: x.what, fields: [{ name: 'How to get it', value: x.get() }] }] });
