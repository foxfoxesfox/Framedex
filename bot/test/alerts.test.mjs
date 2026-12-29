// The scheduled job against the saved world state, with the clock moved forward by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CH, ID, KV, NOW, ROLE, env, setTime, world } from './helpers.mjs';
import worker from '../src/index.js';
import { COMMANDS } from '../src/commands.js';
import { arbitrations } from '../src/framedex.js';

const MIN = 60_000, HOUR = 60 * MIN;
// fixed Arbitrations, so the tests don't depend on what the build downloaded
for (const k of Object.keys(arbitrations)) delete arbitrations[k];
const hour = Math.floor(NOW / HOUR) * 3600;
arbitrations[hour] = ['Casta (Ceres)', 'Defense', 'Grineer'];
arbitrations[hour + 3600] = ['Gabii (Ceres)', 'Survival', 'Infested'];

let clock = NOW;
async function run(e, at = (clock += 5 * MIN)) {
  setTime(clock = at);
  const waits = [];
  await worker.scheduled({}, e, { waitUntil: p => waits.push(p) });
  await Promise.all(waits);
  return JSON.parse(await e.KV.get('state'));
}
function start() { clock = NOW - 5 * MIN; const w = world(), kv = new KV(); return { w, kv, e: env(kv) }; }
const posted = (w, name) => w.calls.filter(c => c.method === 'POST' && c.path === `/channels/${CH[name]}/messages`);
const fissure = (at, more) => ({ node: 'Ani (Void)', missionType: 'Survival', enemy: 'Corrupted', tier: 'Axi', expired: false, isStorm: false, isHard: false, expiry: new Date(at + HOUR).toISOString(), ...more });

test('the first run posts what’s current, registers the commands, and running again changes nothing', async () => {
  const { w, kv, e } = start();
  const s = await run(e);
  assert.deepEqual(s.problems, []);
  assert.equal(w.commands.length, COMMANDS.length);
  assert.equal(posted(w, 'fissures').length, 1, 'just the board, no pings for fissures that were already open');
  const only = name => { const list = w.posts(name); assert.equal(list.length, 1, `one post in #${name}`); return list[0].embeds?.[0].title || list[0].content; };
  assert.equal(only('sortie'), 'Sortie: General Sargas Ruk');
  assert.equal(only('archon-hunt'), 'Archon Hunt: Archon Nira');
  assert.match(only('arbitration'), /<@&\d+> \*\*Defense\*\* · Casta/);
  assert.equal(w.posts('sortie')[0].content, `<@&${ROLE.Sortie}>`);
  assert.equal(w.posts('archon-hunt')[0].content, `<@&${ROLE['Archon Hunt']}>`);
  assert.ok([...w.messages.values()].every(m => (m.flags === 4096) !== /<@/.test(m.content)), 'silent, except for the people a message mentions');
  assert.equal(w.posts('fissures')[0].flags, 4096);
  assert.equal(posted(w, 'baro').length, 0, 'Baro isn’t here');
  const calls = w.calls.length, writes = kv.writes;
  await run(e, clock + 1000);
  assert.deepEqual(w.calls.slice(calls), []);
  assert.equal(kv.writes, writes, 'nothing to remember, nothing written');
});

test('the fissure board is one message, edited in place, and comes back if deleted', async () => {
  const { w, e } = start();
  await run(e);
  const [board] = w.posts('fissures');
  assert.match(board.embeds[0].title, /Void Fissures \(\d+\)/);
  assert.doesNotMatch(board.content, /Game data is from/);
  w.ws.fissures = w.ws.fissures.slice(0, 20);
  await run(e);
  assert.equal(posted(w, 'fissures').length, 1);
  assert.ok(w.calls.some(c => c.method === 'PATCH' && c.path.endsWith(board.id)));
  await run(e, clock + 12 * MIN);
  assert.match(w.messages.get(board.id).content, /Game data is from <t:/, 'old game data is called old');
  w.messages.delete(board.id);
  w.ws.fissures = w.ws.fissures.slice(0, 15);
  await run(e);
  assert.equal(w.posts('fissures').length, 1);
});

test('Baro: arrival with stock and a ping, one reminder, no repeats', async () => {
  const { w, e } = start();
  const b = w.ws.voidTrader, arrive = Date.parse(b.activation), leave = Date.parse(b.expiry);
  await run(e, arrive - 5 * MIN);
  await run(e, arrive + MIN);
  assert.equal(posted(w, 'baro').length, 0, 'waits until his stock is known');
  b.inventory = [{ item: 'Primed Flow', ducats: 350, credits: 110000 }, { item: 'Some Kiteer Sugatra', ducats: 100, credits: 1000 }];
  for (let i = 0; i < 5; i++) await run(e);
  assert.equal(posted(w, 'baro').length, 1);
  const [msg] = w.posts('baro');
  assert.ok(msg.content.startsWith(`<@&${ROLE.Baro}>`));
  assert.deepEqual(msg.allowed_mentions.roles, [ROLE.Baro]);
  assert.match(msg.embeds[0].description, /Primed Flow.*350 ducats/);
  for (const t of [leave - 5 * HOUR, leave - 3 * HOUR, leave - 2 * HOUR]) await run(e, t);
  assert.equal(posted(w, 'baro').length, 2);
  assert.match(w.posts('baro')[1].content, /Last call/);
  await run(e, leave + MIN);
  assert.equal(w.posts('baro').length, 1, 'the reminder is cleared once he’s gone');
});

test('sortie and archon post again only after they reset', async () => {
  const { w, e } = start();
  await run(e);
  const count = () => posted(w, 'sortie').length + posted(w, 'archon-hunt').length;
  assert.equal(count(), 2);
  const old = Date.parse(w.ws.sortie.expiry);
  await run(e, old + MIN);
  assert.equal(count(), 2, 'yesterday’s sortie isn’t posted as today’s');
  Object.assign(w.ws.sortie, { activation: new Date(old).toISOString(), expiry: new Date(old + 24 * HOUR).toISOString(), boss: 'Kela De Thaym' });
  await run(e); await run(e);
  assert.equal(count(), 3);
});

test('Arbitration pings once an hour and clears the last one', async () => {
  const { w, e } = start();
  await run(e); await run(e, clock + 1000);
  const arb = () => w.posts('arbitration').filter(m => m.content?.includes(ROLE.Arbitration));
  assert.equal(arb().length, 1);
  await run(e, (hour + 3600) * 1000 + MIN);
  assert.equal(arb().length, 1);
  assert.match(arb()[0].content, /Survival\*\* · Gabii/);
  await run(e, (hour + 7200) * 1000 + MIN);
  assert.equal(arb().length, 0, 'nothing in the schedule, nothing posted');
});

test('new Steel Path fissures ping at most every few hours, wishlists once per person', async () => {
  const { w, kv, e } = start();
  await kv.put(`wish:${ID.user}:axi-a21-relic`, '1');
  await kv.put(`wish:${ID.other}:lith-g1-relic`, '1');
  await run(e);
  const pings = role => posted(w, 'fissures').filter(c => c.body.content?.includes(role));
  w.ws.fissures.push(fissure(clock, { node: 'A (Void)' }), fissure(clock, { node: 'B (Void)', isStorm: true, tier: 'Lith' }));
  await run(e); await run(e);
  assert.equal(pings(ID.user).length, 1);
  assert.match(pings(ID.user)[0].body.embeds[0].description, /Axi A21/);
  assert.equal(pings(ID.user)[0].body.flags, undefined, 'people asked for this one, so it makes a sound');
  assert.equal(pings(ID.other).length, 0, 'an Axi fissure is no use for a Lith relic, nor is a Void Storm');
  assert.deepEqual(pings(ID.user)[0].body.allowed_mentions, { parse: [], roles: [], users: [ID.user] });

  w.ws.fissures.push(fissure(clock, { node: 'C (Void)', tier: 'Omnia', isHard: true }));
  await run(e);
  assert.equal(pings(ROLE['Steel Path']).length, 1);
  assert.equal(pings(ID.other).length, 1, 'an Omnia fissure takes any relic');
  assert.equal(pings(ID.user).length, 1, 'already pinged in the last hours');
  w.ws.fissures.push(fissure(clock, { node: 'D (Void)', tier: 'Omnia', isHard: true }));
  await run(e);
  assert.equal(pings(ROLE['Steel Path']).length, 1);
  await run(e, clock + 2 * HOUR);
  assert.equal(w.posts('fissures').length, 1, 'only the board is left once those fissures close');
});

test('a missing channel or a down service is reported, and the rest still works', async () => {
  const { w, kv, e } = start();
  delete w.channels.sortie;
  let s = await run(e);
  assert.ok(s.problems.some(p => p.includes('#sortie not found')));
  assert.equal(w.posts('fissures').length, 1);
  assert.match(await (await worker.fetch(new Request('https://bot.test/'), e, {})).text(), /Not found by name: #sortie\n/);
  w.channels = { ...CH };
  s = await run(e);
  assert.deepEqual(s.problems, []);
  assert.equal(w.posts('sortie').length, 1);
  // moved to another channel: posted there straight away, once
  w.channels['archon-hunt'] = '919999999999999999';
  await kv.delete('setup');
  await run(e); await run(e);
  assert.equal(w.posts('archon-hunt').length, 1);
  w.wsDown = true;
  s = await run(e);
  assert.match(s.problems.join(), /Game data/);
  assert.ok(kv.data.has('state'));
});

test('channels the bot can’t see yet are named, and it posts once it can', async () => {
  const { w, e } = start();
  w.channels = {}; // Discord leaves out channels the bot has no View Channel permission for
  let s = await run(e);
  assert.equal(w.messages.size, 0);
  assert.ok(s.problems.includes('Fissure board: #fissures not found'), s.problems.join('\n'));
  assert.match(await (await worker.fetch(new Request('https://bot.test/'), e, {})).text(), /allow View Channel/);
  w.channels = { ...CH };
  s = await run(e);
  assert.deepEqual(s.problems, []);
  assert.equal(w.posts('fissures').length, 1);
});

test('before the bot is invited it waits, then sets itself up', async () => {
  const { w, kv, e } = start();
  assert.match(await (await worker.fetch(new Request('https://bot.test/'), { KV: kv }, {})).text(), /Bot token: missing/);
  w.invited = false;
  await run(e); await run(e);
  assert.equal(w.messages.size, 0);
  assert.match(await (await worker.fetch(new Request('https://bot.test/'), e, {})).text(), /Invite the bot[\s\S]*client_id=900000000000000002&scope=bot\+applications\.commands&permissions=268454912/);
  w.invited = true;
  await run(e);
  assert.ok(w.commands && w.posts('fissures').length === 1);
  assert.match(await (await worker.fetch(new Request('https://bot.test/'), e, {})).text(), /Last check: no problems/);
});

test('a busy day stays inside Cloudflare’s free plan', async () => {
  const { w, kv, e } = start();
  for (let u = 0; u < 60; u++) for (const r of ['axi-a21-relic', 'lith-g1-relic']) await kv.put(`wish:${10n ** 17n + BigInt(u)}:${r}`, '1');
  await run(e);
  kv.writes = kv.lists = 0;
  let most = 0;
  for (let i = 0; i < 288; i++) {
    // worst case: every fissure changes on every run
    w.ws.timestamp = new Date(clock).toISOString();
    w.ws.fissures = Array.from({ length: 40 }, (_, n) => fissure(clock, { node: `N${i}-${n} (Void)`, isHard: n % 2 === 0, tier: ['Lith', 'Meso', 'Neo', 'Axi', 'Omnia'][n % 5] }));
    const before = w.calls.length;
    await run(e);
    most = Math.max(most, w.calls.length - before + 1);
  }
  console.log(`288 runs: ${kv.writes} KV writes, ${kv.lists} lists, at most ${most} outgoing requests in one run`);
  assert.ok(kv.writes < 500 && kv.lists < 500, 'limits are 1,000 of each a day');
  assert.ok(most < 50, 'limit is 50 per run');
});
