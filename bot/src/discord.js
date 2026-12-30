// Talking to Discord: checking that requests really come from it, calling its REST API,
// and finding the server, channels and roles by name.
import { CHANNELS, GUILD, LFG, MEMBER_ROLE, OFFICER_ROLES, PING_ROLES, RANKS } from '../config.js';
import { norm } from './framedex.js';

const API = 'https://discord.com/api/v10';

export async function rest(env, method, path, body) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(API + path, {
      method,
      headers: { authorization: `Bot ${env.DISCORD_TOKEN}`, 'user-agent': 'DiscordBot (https://wf.foxesvx.dev, 1.0)', ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    if (res.ok) return res.status === 204 ? null : res.json();
    const err = await res.json().catch(() => ({}));
    // asked to slow down: wait as long as Discord says and try once more
    if (res.status === 429 && attempt === 0 && err.retry_after <= 5) { await new Promise(r => setTimeout(r, err.retry_after * 1000)); continue; }
    throw Object.assign(new Error(`Discord ${method} ${path.replace(/\d{15,}/g, 'id')}: ${res.status} ${err.message || ''}`.trim()), { status: res.status });
  }
}

// a private message. Fails with status 403 when that person doesn't accept messages from server members
export async function dm(env, user, message) {
  const chat = await rest(env, 'POST', '/users/@me/channels', { recipient_id: user });
  return rest(env, 'POST', `/channels/${chat.id}/messages`, { ...message, allowed_mentions: { parse: [] } });
}

const hex = s => new Uint8Array((s.match(/../g) || []).map(b => parseInt(b, 16)));
// Discord signs every request (Ed25519 over timestamp + body); anything unsigned or older than 5 minutes is refused
export async function verify(publicKey, signature, timestamp, body) {
  if (!/^[0-9a-f]{128}$/i.test(signature || '') || !(Math.abs(Date.now() / 1000 - timestamp) < 300)) return false;
  const key = await crypto.subtle.importKey('raw', hex(publicKey), { name: 'Ed25519' }, false, ['verify']);
  return crypto.subtle.verify('Ed25519', key, hex(signature), new TextEncoder().encode(timestamp + body));
}

// the application's id and public key, which Discord tells the bot itself, so the token is the only secret to set up.
// Stored under the token's first section (the bot's own id, not secret), so a new application gets its own entry.
let app = null;
export async function getApp(env) {
  const key = `app:${env.DISCORD_TOKEN.split('.')[0]}`;
  if (app?.key === key) return app;
  let saved = await env.KV.get(key, 'json');
  if (!saved) {
    const a = await rest(env, 'GET', '/applications/@me');
    saved = { key, id: a.id, publicKey: a.verify_key };
    await env.KV.put(key, JSON.stringify(saved));
  }
  return (app = saved);
}

// ids of the server, channels and roles named in config.js. Looked up again every hour,
// on every scheduled run while something is still missing, or straight away with `force`
export async function getSetup(env, refresh = false, force = false) {
  const saved = await env.KV.get('setup', 'json');
  if (saved && !force && (!refresh || (!saved.missing.length && Date.now() - saved.at < 3600_000))) return saved;

  const guilds = await rest(env, 'GET', '/users/@me/guilds');
  const guild = guilds.find(g => norm(g.name) === norm(GUILD)) || (guilds.length === 1 ? guilds[0] : null);
  const setup = { at: Date.now(), guild: guild?.id || null, channels: {}, roles: {}, missing: [] };
  if (!guild) setup.missing.push(`the ${GUILD} server (invite the bot)`);
  else {
    const [channels, roles] = await Promise.all([rest(env, 'GET', `/guilds/${guild.id}/channels`), rest(env, 'GET', `/guilds/${guild.id}/roles`)]);
    for (const [k, name] of Object.entries(CHANNELS)) {
      const c = channels.find(c => (c.type === 0 || c.type === 5) && norm(c.name) === norm(name));
      if (c) setup.channels[k] = c.id; else setup.missing.push(`#${name}`);
    }
    for (const name of [MEMBER_ROLE, ...RANKS.map(r => r.name), ...Object.keys(PING_ROLES), ...LFG.map(k => k.role)]) {
      const r = roles.find(r => norm(r.name) === norm(name));
      if (r) setup.roles[name] = r.id; else setup.missing.push(`@${name}`);
    }
  }
  // nothing new to remember: skip the write (the free plan has 1,000 a day)
  const same = s => JSON.stringify({ ...s, at: 0 });
  if (!saved || same(saved) !== same(setup) || !setup.missing.length) await env.KV.put('setup', JSON.stringify(setup));
  return setup;
}

export const isAdmin = member => !!(BigInt(member.permissions || 0) & 8n);
export const isOfficer = (member, roles) => isAdmin(member) || OFFICER_ROLES.some(n => roles[n] && member.roles.includes(roles[n]));

export const EPHEMERAL = 64; // only the person who asked sees the reply
export const ts = (at, style = 'R') => `<t:${Math.floor(new Date(at) / 1000)}:${style}>`;
export const escMd = s => String(s).replace(/([\\*_~`|[\]()<>#@])/g, '\\$1');
// " · #channel" for a channel's key in config.js, or nothing when the bot doesn't know that channel
export const channelRef = setup => key => (setup?.channels[key] ? ` · <#${setup.channels[key]}>` : '');
// joins lines up to a Discord length limit, and says how many didn't fit instead of cutting one in half
export function fit(lines, max = 1024, sep = '\n') {
  let out = '';
  for (let i = 0; i < lines.length; i++) {
    const next = i ? out + sep + lines[i] : lines[i].slice(0, max - 16);
    if (next.length > max - (i < lines.length - 1 ? 16 : 0)) return `${out}${sep}+${lines.length - i} more`;
    out = next;
  }
  return out;
}
