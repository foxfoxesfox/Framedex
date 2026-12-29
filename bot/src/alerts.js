// The scheduled job: every 5 minutes it compares the game with what was already posted, and posts what's new.
import { ARBITRATION_MISSIONS, BARO_LEAVING_HOURS, CHANNELS, NIGHT_MINUTES, SITE, STEEL_PATH_HOURS, STEEL_PATH_TIERS, WISH_HOURS } from '../config.js';
import { TIERS, baroHere, byId, fisMission, fisWhere, isOpen, link, loadWorld, wsStale } from './framedex.js';
import { COMMANDS, TIER_COLOR, baroEmbed } from './commands.js';
import { channelRef, fit, getApp, getSetup, rest, ts } from './discord.js';
import { CYAN, PINK, VIOLET, arbitrationNow, archonEmbed, baroNextEmbed, dailyEmbed, missions, nextNight, running, sortieEmbed, today, weeklyEmbed, worldsMessage } from './game.js';
import { checkRanks } from './ranks.js';

const MIN = 60_000, HOUR = 60 * MIN;
const SILENT = 1 << 12; // Discord's flag for a badge without a push notification
const hashOf = x => JSON.stringify(x).split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);

export async function runAlerts(env) {
  const saved = await env.KV.get('state');
  const state = { board: null, worlds: null, night: 0, baro: null, baroNext: null, leaving: null, sortie: null, archon: null, daily: null, weekly: null, missions: {}, arbitration: null, commands: null, fissures: null, asked: {}, steelAt: 0, wishAt: {}, temp: [], problems: [], ...JSON.parse(saved || '{}') };
  const problems = [];
  // each job on its own, so one missing channel or a failed post doesn't hold up the others; it's tried again next time
  const job = async (name, fn) => { try { await fn(); } catch (err) { console.error(name, err); problems.push(`${name}: ${err.message}`); } };

  let setup = null, ws = null;
  await job('Setup', async () => { setup = await getSetup(env, true); });
  if (setup?.guild) {
    await job('Commands', () => registerCommands(env, setup, state));
    await job('Game data', async () => { ws = await loadWorld(true); });
    const post = async (channel, { ping, users = [], until, ...body }) => {
      const id = setup.channels[channel], role = ping && setup.roles[ping];
      if (!id) throw new Error(`#${CHANNELS[channel]} not found`);
      const mentions = [role && `<@&${role}>`, ...users.map(u => `<@${u}>`)].filter(Boolean).join(' ');
      const content = [mentions, body.content].filter(Boolean).join(' ') || undefined;
      // a mention reaches only people who asked for it, so those make a sound; the silent flag would mute it for them too
      const msg = await rest(env, 'POST', `/channels/${id}/messages`, { ...body, content, flags: mentions ? undefined : SILENT, allowed_mentions: { parse: [], roles: role ? [role] : [], users } });
      // short-lived messages (a fissure, an Arbitration) are deleted once they're over, so channels stay readable
      if (until) state.temp.push({ channel: id, id: msg.id, until: +new Date(until) });
      return msg;
    };
    if (ws) {
      const show = (name, more) => showCurrent(env, state, setup, post, name, more), s = ws.sortie, a = ws.archonHunt;
      await job('Mission alerts', () => missionPosts(env, ws, state, setup, post));
      await job('Baro', () => baro(ws, state, show, post));
      await job('Sortie', () => running(s) && s.variants?.length && show('sortie', { ping: 'Sortie', of: s, embed: sortieEmbed(s) }));
      await job('Archon Hunt', () => running(a) && a.missions?.length && show('archon', { ping: 'Archon Hunt', of: a, embed: archonEmbed(a) }));
      await job('Dailies', () => show('daily', { ping: 'Dailies', of: today(), embed: dailyEmbed(ws, channelRef(setup)) }));
      // the Archon Hunt starts over with everything else on Monday, so its times are the week's
      await job('Weeklies', () => running(a) && show('weekly', { ping: 'Weeklies', of: a, embed: weeklyEmbed(ws, channelRef(setup)) }));
      await job('Fissure board', () => board(env, state, setup, post, 'board', 'fissures', boardMessage(ws)));
      await job('Open worlds', () => board(env, state, setup, post, 'worlds', 'worlds', worldsMessage(ws)));
      await job('Eidolon night', () => night(ws, state, post));
      await job('Fissure pings', () => fissurePings(env, ws, state, post));
    }
    await job('Arbitration', () => arbitration(state, setup, post));
    await job('Ranks', () => checkRanks(env, state, setup, post));
    await job('Cleanup', () => cleanup(env, state));
  }
  state.problems = problems;
  // written once, and only when something changed: 288 runs a day, against the free plan's 1,000 writes
  const next = JSON.stringify(state);
  if (next !== saved) await env.KV.put('state', next);
  return state;
}

// slash commands are registered by the bot itself, whenever they change and once a day (in case the bot was re-invited)
async function registerCommands(env, setup, state) {
  const stamp = JSON.stringify([setup.guild, new Date().toISOString().slice(0, 10), COMMANDS]);
  const digest = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stamp)))].slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
  if (state.commands === digest) return;
  await rest(env, 'PUT', `/applications/${(await getApp(env)).id}/guilds/${setup.guild}/commands`, COMMANDS);
  state.commands = digest;
}

// one message for as long as something lasts (a Sortie, a week): posted once, in a new channel too, and changed in place
// when the game data does. Right after a reset some of that data can still be last week's
async function showCurrent(env, state, setup, post, name, { ping, of, embed, where = name }) {
  const at = of.activation, channel = setup.channels[where], hash = hashOf(embed);
  // the first versions remembered only the time, not the message: find it, so nobody is pinged twice for the same thing
  const legacy = typeof state[name] === 'string' && state[name].startsWith(at) && channel;
  if (legacy) {
    const list = await rest(env, 'GET', `/channels/${channel}/messages?limit=50`).catch(() => []), { id: me } = await getApp(env);
    const mine = list.find(m => m.author.id === me && m.embeds?.[0]?.title?.startsWith(embed.title));
    state[name] = mine ? { at, channel, id: mine.id } : null;
    if (mine) state.temp.push({ channel, id: mine.id, until: +new Date(of.expiry) });
  }
  const had = state[name];
  if (had?.at === at && had.channel === channel) {
    if (had.hash === hash) return;
    try { await rest(env, 'PATCH', `/channels/${channel}/messages/${had.id}`, { embeds: [embed] }); } catch (err) { if (err.status !== 404) throw err; } // 404: someone deleted it, so leave it
    had.hash = hash;
    return;
  }
  const { id } = await post(where, { ping: legacy ? undefined : ping, embeds: [embed], until: of.expiry });
  state[name] = { at, channel, id, hash };
}

async function baro(ws, state, show, post) {
  const b = ws.voidTrader;
  // between visits the channel says when he's back
  if (b && new Date(b.activation) > Date.now()) await show('baroNext', { where: 'baro', of: { activation: b.activation, expiry: b.activation }, embed: baroNextEmbed(b) });
  // he has arrived once the game data also lists his stock
  if (!baroHere(b) || !b.inventory?.length) return;
  if (state.baro !== b.activation) {
    await post('baro', { ping: 'Baro', embeds: [baroEmbed(b)], until: b.expiry });
    state.baro = b.activation;
  }
  if (state.leaving !== b.activation && new Date(b.expiry) - Date.now() < BARO_LEAVING_HOURS * HOUR) {
    await post('baro', { content: `Baro leaves ${ts(b.expiry)}`, until: b.expiry });
    state.leaving = b.activation;
  }
}

// alerts and rare invasions: one post each, gone when it's over
async function missionPosts(env, ws, state, setup, post) {
  const list = missions(ws), open = new Set(list.map(m => m.key));
  // an invasion has no end time: it's over once it's off the list, unless the whole list is missing
  const over = Object.entries(state.missions).filter(([key, m]) => (m.end ? m.end <= Date.now() : ws.invasions?.length && !open.has(key)));
  for (const [key, m] of over.slice(0, 5)) {
    await remove(env, m);
    delete state.missions[key];
  }
  // what's already posted changes with the game data, a few at a time
  let edits = 0;
  for (const m of list) {
    const had = state.missions[m.key], hash = hashOf(m.embed);
    if (!had || had.hash === hash || ++edits > 5) continue;
    try { await rest(env, 'PATCH', `/channels/${had.channel}/messages/${had.id}`, { embeds: [m.embed] }); } catch (err) { if (err.status !== 404) throw err; }
    had.hash = hash;
  }
  // several at once make one sound
  for (const [n, m] of list.filter(m => !state.missions[m.key]).slice(0, 4).entries()) {
    const { id } = await post('missions', { ping: n ? undefined : 'Mission Alerts', embeds: [m.embed] });
    state.missions[m.key] = { channel: setup.channels.missions, id, end: m.end, hash: hashOf(m.embed) };
  }
}

// nights are 150 minutes apart, so a start within the hour is the same one with its seconds rounded differently
async function night(ws, state, post) {
  const n = nextNight(ws);
  if (!n || n.start - Date.now() > NIGHT_MINUTES * MIN || Math.abs(n.start - state.night) < HOUR) return;
  state.night = n.start;
  await post('worlds', { ping: 'Open Worlds', content: `Night on the Plains, ${ts(n.start, 't')} to ${ts(n.end, 't')}`, until: n.end });
}

// the Arbitration comes from the schedule packed in at build time (see build.mjs)
async function arbitration(state, setup, post) {
  const now = arbitrationNow(), key = `${now?.at}|${setup.channels.arbitration}`; // with its channel, so after a move it posts in the new one straight away
  if (!now || state.arbitration === key) return;
  const { node, type, enemy, ends } = now;
  if (!ARBITRATION_MISSIONS || ARBITRATION_MISSIONS.includes(type)) {
    await post('arbitration', { ping: 'Arbitration', content: `**${type}** · ${node} · ${enemy}, ends ${ts(ends)} · [Rewards](<${SITE}/#/loc/arbitrations>)`, until: ends });
  }
  state.arbitration = key;
}

// ---------- fissures ----------
const line = f => `**${f.tier}** ${fisMission(f)} · ${fisWhere(f)} · ends ${ts(f.expiry)}`;
export function boardMessage(ws) {
  const open = (ws.fissures || []).filter(isOpen).sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || new Date(a.expiry) - new Date(b.expiry));
  const group = (title, list, color) => ({ title: `${title} (${list.length})`, color, description: fit(list.map(line), 1900) || 'None' });
  const embeds = [
    { ...group('Void Fissures', open.filter(f => !f.isHard && !f.isStorm), VIOLET), url: `${SITE}/#/farm` },
    group('Steel Path', open.filter(f => f.isHard && !f.isStorm), PINK),
    group('Void Storms', open.filter(f => f.isStorm), CYAN),
  ];
  // the game data can lag; say how old it is instead of showing it as current
  const old = wsStale(ws) ? `Game data from ${ts(ws.timestamp)} · ` : '';
  return { content: `${old}[Best relics to open](<${SITE}/#/farm>)`, embeds };
}

// a message that's always there and always current: edited in place
async function board(env, state, setup, post, key, name, message) {
  const hash = hashOf(message), channel = setup.channels[name], had = state[key];
  if (had && had.channel === channel) {
    if (had.hash === hash) return;
    try {
      await rest(env, 'PATCH', `/channels/${channel}/messages/${had.id}`, message);
      had.hash = hash;
      return;
    } catch (err) {
      if (err.status !== 404) throw err; // 404: someone deleted the board, so post a new one
    }
  }
  const { id } = await post(name, message);
  state[key] = { channel, id, hash };
}

async function fissurePings(env, ws, state, post) {
  const now = Date.now(), first = !state.fissures;
  const key = f => `${f.tier}|${f.node}|${f.isHard ? 1 : 0}`;
  const seen = Object.fromEntries(Object.entries(state.fissures || {}).filter(([, end]) => end > now));
  const relics = (ws.fissures || []).filter(f => isOpen(f) && !f.isStorm); // Void Storms need a Railjack, so they don't ping
  const fresh = relics.filter(f => !seen[key(f)]);
  // remembered before posting: a failed ping is skipped, never repeated
  state.fissures = { ...seen, ...Object.fromEntries(relics.map(f => [key(f), +new Date(f.expiry)])) };
  if (first || !fresh.length) return; // the first run only learns what's open

  const last = list => Math.max(...list.map(f => +new Date(f.expiry)));
  const steel = fresh.filter(f => f.isHard && STEEL_PATH_TIERS.includes(f.tier));
  if (steel.length && now - state.steelAt >= STEEL_PATH_HOURS * HOUR) {
    state.steelAt = now;
    await post('fissures', { ping: 'Fissures', content: 'New on the Steel Path', embeds: [{ color: TIER_COLOR[steel[0].tier], description: fit(steel.map(line), 4000) }], until: last(steel) });
  }

  // wishlists: people whose relic fits one of the new fissures (Omnia ones take any relic)
  const tiers = new Set(fresh.map(f => f.tier)), wants = new Map();
  state.wishAt = Object.fromEntries(Object.entries(state.wishAt).filter(([, at]) => now - at < WISH_HOURS * HOUR));
  let cursor;
  do {
    const page = await env.KV.list({ prefix: 'wish:', cursor });
    for (const { name } of page.keys) {
      const [, user, id] = name.split(':'), r = byId.get(id);
      if (r && !state.wishAt[user] && (tiers.has(r.tier) || tiers.has('Omnia'))) wants.set(user, [...(wants.get(user) || []), r]);
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  if (!wants.size) return;
  const users = [...wants.keys()].slice(0, 50); // Discord caps message length; anyone past 50 waits for the next fissure
  const useful = fresh.filter(f => f.tier === 'Omnia' || users.some(u => wants.get(u).some(r => r.tier === f.tier)));
  for (const u of users) state.wishAt[u] = now;
  await post('fissures', {
    users, content: 'new fissure for your relic', until: last(useful),
    embeds: [{ color: VIOLET, description: `${fit(useful.map(line), 1800)}\n\n${fit(users.map(u => `<@${u}> ${fit(wants.get(u).map(r => link(r.id, r.n.replace(/ Relic$/, ''))), 300, ', ')}`), 2000)}` }],
  });
}

async function remove(env, { channel, id }) {
  try { await rest(env, 'DELETE', `/channels/${channel}/messages/${id}`); } catch (err) { if (err.status !== 404 && err.status !== 403) throw err; }
}
async function cleanup(env, state) {
  // a few at a time: the free plan allows 50 outgoing requests per run
  const over = state.temp.filter(t => t.until <= Date.now()).slice(0, 10);
  for (const t of over) {
    await remove(env, t);
    state.temp = state.temp.filter(x => x !== t);
  }
}
