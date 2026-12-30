// A stand-in Discord, a stand-in KV and a clock the tests control.
import { mock } from 'node:test';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync, sign } from 'node:crypto';
import { LFG, PING_ROLES, RANKS } from '../config.js';

export const sample = () => JSON.parse(readFileSync(new URL('world-state.json', import.meta.url), 'utf8'));
// ten minutes after the sample was taken; it stays the "current" game data as the clock moves
export const NOW = Date.parse(sample().timestamp) + 60_000;
mock.timers.enable({ apis: ['Date'], now: NOW });
export const setTime = t => mock.timers.setTime(+new Date(t));

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const rawKey = publicKey.export({ type: 'spki', format: 'der' }).subarray(-32).toString('hex');

export class KV {
  data = new Map(); writes = 0; lists = 0;
  async get(k, type) { const v = this.data.get(k) ?? null; return v && type === 'json' ? JSON.parse(v) : v; }
  async put(k, v) { this.writes++; this.data.set(k, v); }
  async delete(k) { this.data.delete(k); }
  async list({ prefix }) { this.lists++; return { keys: [...this.data.keys()].filter(k => k.startsWith(prefix)).map(name => ({ name })), list_complete: true }; }
}

export const ID = { guild: '900000000000000001', app: '900000000000000002', officer: '900000000000000101', user: '900000000000000201', other: '900000000000000202', third: '900000000000000203' };
const ids = (start, names) => Object.fromEntries(names.map((n, k) => [n, String(BigInt(start) + BigInt(k + 1))]));
export const CH = ids('910000000000000000', ['baro', 'fissures', 'sortie', 'archon-hunt', 'arbitration', 'welcome', 'applications', 'ranks', 'alerts-setup', 'lfg-roles', 'lfg', 'weeklies', 'mission-alerts', 'open-worlds', 'dailies', 'info']);
export const ROLE = { ...ids('920000000000000000', [...Object.keys(PING_ROLES), 'Member', ...RANKS.map(r => r.name), ...LFG.map(k => k.role)]), Emanator: ID.officer };

// what Discord would hold: messages by id, plus a log of every call
export function world() {
  const w = { ws: sample(), wsDown: false, invited: true, channels: { ...CH }, parent: null, extra: [], roles: Object.entries(ROLE).map(([name, id]) => ({ id, name, position: 1 })), messages: new Map(), members: [], calls: [], replies: [], reacted: {}, topics: {}, perms: {}, fail: null, next: 1 };
  globalThis.fetch = async (url, init = {}) => {
    const method = init.method || 'GET', body = init.body ? JSON.parse(init.body) : undefined;
    const ok = (data, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status });
    if (String(url).startsWith('https://api.warframestat.us/')) return w.wsDown ? new Response('down', { status: 503 }) : ok(w.ws);
    const path = String(url).replace('https://discord.com/api/v10', '');
    w.calls.push({ method, path, body });
    const failed = w.fail?.(method, path);
    if (failed) return ok({ message: 'nope' }, failed);
    if (path.startsWith('/webhooks/')) { checkMessage(body); w.replies.push(body); return ok({}); }
    if (init.headers?.authorization !== 'Bot test.token') throw new Error('no bot token on ' + path);
    if (path === '/applications/@me') return ok({ id: ID.app, verify_key: rawKey });
    if (path === '/users/@me/guilds') return ok(w.invited ? [{ id: ID.guild, name: 'Planarcadia' }] : []);
    if (path === `/guilds/${ID.guild}`) return ok({ id: ID.guild, default_message_notifications: w.notify ?? 1 });
    if (path === `/guilds/${ID.guild}/channels`) {
      if (method === 'GET') return ok([...Object.entries(w.channels).map(([name, id]) => ({ id, name, type: 0, parent_id: w.parent, topic: w.topics[id], permission_overwrites: w.perms[id] })), ...w.extra.map(c => ({ ...c, topic: w.topics[c.id] }))]);
      // without permissions of its own, a new channel copies its category's
      const c = { id: String(940000000000000000n + BigInt(w.next++)), ...body, permission_overwrites: body.permission_overwrites ?? w.extra.find(x => x.id === body.parent_id)?.permission_overwrites ?? [] };
      w.extra.push(c);
      return ok(c);
    }
    if (path === `/guilds/${ID.guild}/roles`) {
      if (method === 'GET') return ok(w.roles);
      const r = { id: String(950000000000000000n + BigInt(w.next++)), position: 1, ...body };
      w.roles.push(r);
      return ok(r);
    }
    if (path === '/users/@me/channels') return ok({ id: `99${body.recipient_id}` }); // a private chat
    const role = method === 'PATCH' && path.match(/^\/guilds\/\d+\/roles\/(\d+)$/);
    if (role) return ok(Object.assign(w.roles.find(x => x.id === role[1]), body));
    const perm = path.match(/^\/channels\/(\d+)\/permissions\/(\d+)$/);
    if (perm) {
      const c = w.extra.find(x => x.id === perm[1]), list = (c ? c.permission_overwrites : w.perms[perm[1]] || []).filter(o => o.id !== perm[2]).concat({ id: perm[2], ...body });
      if (c) c.permission_overwrites = list; else w.perms[perm[1]] = list;
      return ok(null, 204);
    }
    const renamed = method === 'PATCH' && path.match(/^\/channels\/(\d+)$/);
    if (renamed && body.topic) w.topics[renamed[1]] = body.topic;
    if (renamed && !body.name) return ok({ id: renamed[1] });
    if (renamed) {
      delete w.channels[Object.keys(w.channels).find(n => w.channels[n] === renamed[1])];
      w.channels[body.name] = renamed[1];
      return ok({ id: renamed[1], name: body.name });
    }
    if (path === `/applications/${ID.app}/guilds/${ID.guild}/commands`) { w.commands = body; return ok(body); }
    if (path === `/guilds/${ID.guild}/members?limit=1000`) return ok(w.members);
    const who = path.match(/\/members\/(\d+)(?:\/roles\/(\d+))?$/), m1 = who && w.members.find(m => m.user.id === who[1]);
    if (who?.[2]) { if (m1) m1.roles = [...m1.roles.filter(r => r !== who[2]), ...(method === 'PUT' ? [who[2]] : [])]; return ok(null, 204); }
    if (who) { if (!m1) return ok({ message: 'Unknown Member' }, 404); if (method === 'PATCH') Object.assign(m1, body); return ok(m1); }
    // who reacted, per message and emoji; the bot's own id counts as "me"
    const r = path.match(/^\/channels\/\d+\/messages\/(\d+)\/reactions\/([^/?]+)(?:\/(@me)|\?limit=100(?:&after=(\d+))?)$/);
    if (r) {
      const list = (w.reacted[r[1]] ??= {})[decodeURIComponent(r[2])] ??= new Set();
      if (r[3]) { list[method === 'PUT' ? 'add' : 'delete'](ID.app); return ok(null, 204); }
      return ok([...list].sort().filter(id => !r[4] || id > r[4]).slice(0, 100).map(id => ({ id })));
    }
    const reactions = id => Object.entries(w.reacted[id] || {}).filter(([, s]) => s.size).map(([name, s]) => ({ emoji: { id: null, name }, count: s.size, me: s.has(ID.app) }));
    const inside = path.match(/^\/channels\/(\d+)\/messages\?limit=50$/);
    if (inside) return ok([...w.messages.values()].filter(m => m.channel === inside[1]).map(m => ({ author: { id: ID.app }, ...m })));
    const m = path.match(/^\/channels\/(\d+)\/messages(?:\/(\d+))?$/);
    if (!m) throw new Error('unexpected call ' + method + ' ' + path);
    if (method === 'POST') { checkMessage(body); const id = String(930000000000000000n + BigInt(w.next++)); w.messages.set(id, { id, channel: m[1], ...body }); return ok({ id }); }
    if (!w.messages.has(m[2])) return ok({ message: 'Unknown Message' }, 404);
    if (method === 'GET') return ok({ ...w.messages.get(m[2]), reactions: reactions(m[2]) });
    if (method === 'DELETE') { w.messages.delete(m[2]); return ok(null, 204); }
    checkMessage(body); Object.assign(w.messages.get(m[2]), body); return ok({ id: m[2], reactions: reactions(m[2]) });
  };
  w.posts = name => [...w.messages.values()].filter(m => m.channel === (w.channels[name] || w.extra.find(c => c.name === name)?.id || CH[name]));
  return w;
}

// Discord's own limits, so a reply it would refuse fails here first
export function checkMessage(m) {
  const over = (v, max, what) => { if (v !== undefined && (typeof v !== 'string' || !v.length || v.length > max)) throw new Error(`${what} is ${v?.length} long (1–${max})`); };
  if (!m.content && !m.embeds?.length) throw new Error('empty message');
  if (m.content) over(m.content, 2000, 'content');
  if ((m.embeds?.length || 0) > 10) throw new Error('too many embeds');
  let total = 0;
  for (const e of m.embeds || []) {
    over(e.title, 256, 'title'); over(e.description, 4096, 'description'); over(e.footer?.text, 2048, 'footer');
    if ((e.fields?.length || 0) > 25) throw new Error('too many fields');
    for (const f of e.fields || []) { over(f.name, 256, 'field name'); over(f.value, 1024, `field ${f.name}`); total += f.name.length + f.value.length; }
    total += (e.title?.length || 0) + (e.description?.length || 0) + (e.footer?.text.length || 0);
  }
  if (total > 6000) throw new Error(`embeds hold ${total} characters (max 6000)`);
  if (/undefined|NaN|\[object|(?<![-\/\w])null\b/.test(JSON.stringify(m))) throw new Error('broken text: ' + JSON.stringify(m).match(/.{0,60}(undefined|NaN|\[object|(?<![-\/\w])null\b).{0,40}/)?.[0]);
}

export const env = kv => ({ DISCORD_TOKEN: 'test.token', KV: kv, WAIT: 0 });
export function request(payload, { at = Math.floor(Date.now() / 1000), key = privateKey, tamper = '' } = {}) {
  const body = JSON.stringify(payload);
  return new Request('https://bot.test/', { method: 'POST', body: body + tamper, headers: { 'x-signature-timestamp': String(at), 'x-signature-ed25519': sign(null, Buffer.from(at + body), key).toString('hex') } });
}
export const otherKey = () => generateKeyPairSync('ed25519').privateKey;

export const member = (id = ID.user, roles = []) => ({ user: { id }, roles, permissions: '0' });
const base = who => ({ id: '1', application_id: ID.app, token: 'tok', guild_id: ID.guild, member: who || member() });
export const command = (name, options = [], who) => ({ ...base(who), type: 2, data: { name, options } });
export const click = (custom_id, who, message) => ({ ...base(who), type: 3, data: { custom_id, component_type: 2 }, message });
export const form = (fields, who) => ({ ...base(who), type: 5, data: { custom_id: 'join:form', components: [{ type: 10, id: 3 }, ...Object.entries(fields).map(([custom_id, v]) => ({ type: 18, component: { custom_id, ...(Array.isArray(v) ? { values: v } : { value: v }) } }))] } });
export const typing = (name, options, who) => ({ ...base(who), type: 4, data: { name, options } });

// sends an interaction the way Discord does and returns what the person ends up seeing
export async function send(worker, w, e, payload) {
  const waits = [];
  const before = w.replies.length;
  const res = await worker.fetch(request(payload), e, { waitUntil: p => waits.push(p) });
  const first = await res.json();
  await Promise.all(waits);
  if (first.type === 6) return { type: 6, ...w.replies[before] };
  if (first.type !== 5) { if (first.data?.content || first.data?.embeds) checkMessage(first.data); return { type: first.type, private: first.data?.flags === 64, ...first.data }; }
  return { type: 5, private: first.data.flags === 64, ...w.replies[before] };
}
