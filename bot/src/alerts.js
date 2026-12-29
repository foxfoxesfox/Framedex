// The scheduled job: every 5 minutes it compares the game with what was already posted, and posts what's new.
import { ARBITRATION_MISSIONS, BARO_LEAVING_HOURS, CHANNELS, SITE, STEEL_PATH_HOURS, STEEL_PATH_TIERS, WISH_HOURS } from '../config.js';
import { TIERS, arbitrations, baroHere, byId, fisMission, fisWhere, isOpen, link, loadWorld, wsStale } from './framedex.js';
import { COMMANDS, TIER_COLOR, VIOLET, YELLOW, baroEmbed } from './commands.js';
import { fit, getApp, getSetup, rest, ts } from './discord.js';
import { checkRanks } from './ranks.js';

const HOUR = 3600_000;
const SILENT = 1 << 12; // Discord's flag for a badge without a push notification
const running = x => !!x && new Date(x.activation) <= Date.now() && new Date(x.expiry) > Date.now();

export async function runAlerts(env) {
  const saved = await env.KV.get('state');
  const state = { board: null, baro: null, leaving: null, sortie: null, archon: null, arbitration: null, commands: null, fissures: null, asked: {}, steelAt: 0, wishAt: {}, temp: [], problems: [], ...JSON.parse(saved || '{}') };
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
      await job('Baro', () => baro(ws, state, post));
      await job('Sortie', () => sortie(ws, state, post));
      await job('Archon Hunt', () => archon(ws, state, setup, post));
      await job('Fissure board', () => board(env, ws, state, setup, post));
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

async function baro(ws, state, post) {
  const b = ws.voidTrader;
  // he has arrived once the game data also lists his stock
  if (!baroHere(b) || !b.inventory?.length) return;
  if (state.baro !== b.activation) {
    await post('baro', { ping: 'Baro', content: 'Baro Ki’Teer is here.', embeds: [baroEmbed(b)] });
    state.baro = b.activation;
  }
  if (state.leaving !== b.activation && new Date(b.expiry) - Date.now() < BARO_LEAVING_HOURS * HOUR) {
    await post('baro', { content: `Last call: Baro leaves ${b.location} ${ts(b.expiry)}.`, until: b.expiry });
    state.leaving = b.activation;
  }
}

async function sortie(ws, state, post) {
  const s = ws.sortie;
  if (!running(s) || !s.variants?.length || state.sortie === s.activation) return;
  await post('sortie', { ping: 'Sortie', embeds: [{
    title: `Sortie: ${s.boss}`, url: `${SITE}/#/live`, color: YELLOW,
    description: [...s.variants.map((v, i) => `${i + 1}. **${v.missionType}** · ${v.node}\n${v.modifier}`), `Ends ${ts(s.expiry)}`].join('\n'),
  }] });
  state.sortie = s.activation;
}

// this one and the Arbitration remember their channel too, so after moving to a new channel they post there straight away
async function archon(ws, state, setup, post) {
  const a = ws.archonHunt, key = `${a?.activation}|${setup.channels.archon}`;
  if (!running(a) || !a.missions?.length || state.archon === key) return;
  await post('archon', { ping: 'Archon Hunt', embeds: [{
    title: `Archon Hunt${a.boss ? `: ${a.boss}` : ''}`, url: `${SITE}/#/live`, color: 0xff3d8b,
    description: [...a.missions.map((m, i) => `${i + 1}. **${m.type}** · ${m.node}`), `Ends ${ts(a.expiry)}`].join('\n'),
  }] });
  state.archon = key;
}

// the Arbitration comes from the schedule packed in at build time (see build.mjs)
async function arbitration(state, setup, post) {
  const at = Math.floor(Date.now() / HOUR) * 3600, now = arbitrations[at], key = `${at}|${setup.channels.arbitration}`;
  if (!now || state.arbitration === key) return;
  const [node, type, enemy] = now, ends = (at + 3600) * 1000;
  if (!ARBITRATION_MISSIONS || ARBITRATION_MISSIONS.includes(type)) {
    await post('arbitration', { ping: 'Arbitration', content: `**${type}** · ${node} · ${enemy}, ends ${ts(ends)}`, until: ends });
  }
  state.arbitration = key;
}

// ---------- fissures ----------
const line = f => `**${f.tier}** ${fisMission(f)} · ${fisWhere(f)} · ${ts(f.expiry)}`;
export function boardMessage(ws) {
  const open = (ws.fissures || []).filter(isOpen).sort((a, b) => TIERS.indexOf(a.tier) - TIERS.indexOf(b.tier) || new Date(a.expiry) - new Date(b.expiry));
  const group = (title, list, color) => ({ title: `${title} (${list.length})`, color, description: fit(list.map(line), 1900) || 'None open right now.' });
  const embeds = [
    { ...group('Void Fissures', open.filter(f => !f.isHard && !f.isStorm), VIOLET), url: `${SITE}/#/farm` },
    group('Steel Path', open.filter(f => f.isHard && !f.isStorm), 0xff3d8b),
    group('Void Storms', open.filter(f => f.isStorm), 0x2de2e6),
  ];
  // the game data can lag; say how old it is instead of showing it as current
  const old = wsStale(ws) ? `Game data is from ${ts(ws.timestamp)}, so newer fissures may be missing. ` : '';
  return { content: `${old}Times show when each fissure closes. [Best relics to open](<${SITE}/#/farm>)`, embeds };
}

async function board(env, ws, state, setup, post) {
  const message = boardMessage(ws), hash = JSON.stringify(message).split('').reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
  const channel = setup.channels.fissures;
  if (state.board && state.board.channel === channel && state.board.hash === hash) return;
  if (state.board && state.board.channel === channel) {
    try {
      await rest(env, 'PATCH', `/channels/${channel}/messages/${state.board.id}`, message);
      state.board.hash = hash;
      return;
    } catch (err) {
      if (err.status !== 404) throw err; // 404: someone deleted the board, so post a new one
    }
  }
  const { id } = await post('fissures', message);
  state.board = { channel, id, hash };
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
    await post('fissures', { ping: 'Steel Path', content: 'New Steel Path fissures', embeds: [{ color: TIER_COLOR[steel[0].tier], description: fit(steel.map(line), 4000) }], until: last(steel) });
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
    users, content: 'a fissure opened for a relic on your list', until: last(useful),
    embeds: [{ color: VIOLET, description: `${fit(useful.map(line), 1800)}\n\n${fit(users.map(u => `<@${u}> ${fit(wants.get(u).map(r => link(r.id, r.n.replace(/ Relic$/, ''))), 300, ', ')}`), 2000)}` }],
  });
}

async function cleanup(env, state) {
  // a few at a time: the free plan allows 50 outgoing requests per run
  const over = state.temp.filter(t => t.until <= Date.now()).slice(0, 10);
  for (const t of over) {
    try { await rest(env, 'DELETE', `/channels/${t.channel}/messages/${t.id}`); } catch (err) { if (err.status !== 404 && err.status !== 403) throw err; }
    state.temp = state.temp.filter(x => x !== t);
  }
}
