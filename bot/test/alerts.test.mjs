// The scheduled job against the saved world state, with the clock moved forward by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CH, ID, KV, NOW, ROLE, click, command, env, member, send, setTime, world } from './helpers.mjs';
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
  const day = { activation: new Date(NOW - HOUR).toISOString(), expiry: new Date(NOW + 9 * HOUR).toISOString() };
  w.ws.nightwave = { activeChallenges: [{ isDaily: true, desc: 'Kill 150 Enemies with Cold Damage.', ...day }, { isDaily: false, desc: 'Kill 30 Eximus', ...day }] };
  w.ws.dailyDeals = [{ item: 'Galatine', originalPrice: 175, salePrice: 140, ...day }];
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
  assert.equal(only('baro'), 'Baro Ki’Teer');
  assert.equal(only('weeklies'), 'Weeklies');
  assert.equal(only('dailies'), 'Dailies');
  assert.equal(w.posts('dailies')[0].content, `<@&${ROLE.Dailies}>`);
  assert.equal(only('open-worlds'), 'Open worlds');
  assert.equal(only('mission-alerts'), 'Invasion: Pallas (Ceres)', 'the everyday invasions are left out');
  const says = name => JSON.stringify(w.posts(name)[0].embeds);
  assert.match(says('sortie'), /level 80–100[\s\S]*Riven Mod \d+%/);
  assert.match(says('archon-hunt'), /3\. [\s\S]*\[Amber Archon Shard\]\(https:\/\/wiki\.warframe\.com\/w\/Archon_Shard\), 20% Tauforged/);
  assert.match(says('dailies'), /General Sargas Ruk[\s\S]*Nightwave","value":"- Kill 150 Enemies with Cold Damage"[\s\S]*Galatine[\s\S]*140p instead of 175p[\s\S]*Incursions/);
  assert.match(says('weeklies'), /Shotgun Riven Mod[\s\S]*Next: Umbra Forma Blueprint, 150[\s\S]*Nekros[\s\S]*Vectis[\s\S]*- Kill 30 Eximus/);
  const calls = w.calls.length, writes = kv.writes;
  await run(e, clock + 1000);
  assert.deepEqual(w.calls.slice(calls).filter(c => !c.path.includes('/members?')), []);
  assert.equal(kv.writes, writes, 'nothing to remember, nothing written');
});

test('the fissure board is one message, edited in place, and comes back if deleted', async () => {
  const { w, e } = start();
  await run(e);
  const [board] = w.posts('fissures');
  assert.match(board.embeds[0].title, /Void Fissures \(\d+\)/);
  assert.doesNotMatch(board.content, /Game data from/);
  w.ws.fissures = w.ws.fissures.slice(0, 20);
  await run(e);
  assert.equal(posted(w, 'fissures').length, 1);
  assert.ok(w.calls.some(c => c.method === 'PATCH' && c.path.endsWith(board.id)));
  await run(e, clock + 12 * MIN);
  assert.match(w.messages.get(board.id).content, /Game data from <t:/, 'old game data is called old');
  w.messages.delete(board.id);
  w.ws.fissures = w.ws.fissures.slice(0, 15);
  await run(e);
  assert.equal(w.posts('fissures').length, 1);
});

test('the game’s alerts and rare invasions: one post each, gone when they’re over', async () => {
  const { w, e } = start(), at = NOW + HOUR, list = () => w.posts('mission-alerts');
  const pays = (faction, type) => ({ faction, reward: { items: [], countedItems: type ? [{ type, count: 1 }] : [], credits: 0 } });
  w.ws.alerts = [
    { expiry: new Date(at).toISOString(), expired: false, mission: { type: 'Defense', node: 'Outer Terminus (Pluto)', faction: 'Corpus', minEnemyLevel: 10, maxEnemyLevel: 20, nightmare: true, reward: { countedItems: [], items: ['Forma', 'Orokin Reactor'], credits: 10000 } } },
    { expiry: new Date(at + HOUR).toISOString(), expired: false, mission: { type: 'Extermination', node: 'TauNode151', faction: 'FC_DAZANNAH', minEnemyLevel: 70, maxEnemyLevel: 75, reward: { countedItems: [{ type: 'H M Syndicate Medallion F', count: 2 }], items: [], credits: 0 } } },
  ];
  w.ws.invasions = w.ws.invasions.filter(i => i.node !== 'Pallas (Ceres)'); // the sample's own rare one
  w.ws.invasions.push({ node: 'Cinxia (Ceres)', activation: new Date(NOW).toISOString(), completed: false, attacker: pays('Infested'), defender: pays('Corpus', 'Dera Vandal Barrel') });
  await run(e); await run(e);
  assert.equal(posted(w, 'mission-alerts').length, 3);
  assert.deepEqual(list().map(m => m.content), [`<@&${ROLE['Mission Alerts']}>`, undefined, undefined], 'one sound for all of them');
  assert.match(JSON.stringify(list()[0].embeds), /Nightmare\*\* · Corpus · level 10–20[\s\S]*Forma, Orokin Reactor, 10,000 credits/);
  assert.match(JSON.stringify(list()[1].embeds), /Unnamed new node[\s\S]*Dazannah[\s\S]*1 unnamed new item/);
  assert.match(JSON.stringify(list()[2].embeds), /Corpus: Dera Vandal Barrel/);
  assert.doesNotMatch(JSON.stringify(list()[2].embeds), /Infested/);
  // a reward that gets its name later is filled in, without another post
  w.ws.alerts[1].mission.reward = { countedItems: [], items: ['Forma'], credits: 0 };
  await run(e);
  assert.match(JSON.stringify(list()[1].embeds), /Forma/);
  assert.equal(posted(w, 'mission-alerts').length, 3);
  const all = w.ws.invasions;
  w.ws.invasions = [];
  await run(e);
  assert.equal(list().length, 3, 'an empty list is a hiccup');
  w.ws.invasions = all.slice(0, -1);
  await run(e);
  assert.equal(list().length, 2, 'that invasion is over');
  await run(e, at + MIN);
  assert.equal(list().length, 1);
  await run(e, at + HOUR + MIN);
  assert.equal(list().length, 0);
});

test('open worlds: one board that keeps time by itself, and a ping before each night', async () => {
  const { w, e } = start(), dusk = Date.parse(w.ws.cetusCycle.expiry), nights = () => posted(w, 'open-worlds').filter(c => c.body.content);
  await run(e);
  assert.match(w.posts('open-worlds')[0].embeds[0].description, /Plains of Eidolon\*\*\nDay until <t:\d+:t> \(<t:\d+:R>\)\nNight until <t:\d+:t>\n\n[\s\S]*Duviri\*\*\n\w+ until .*\n\w+ until <t:\d+:t>/);
  await run(e, dusk - 10 * MIN);
  assert.equal(nights().length, 0);
  for (let i = 0; i < 4; i++) await run(e, dusk + (i * 5 - 4) * MIN);
  assert.equal(nights().length, 1);
  assert.ok(nights()[0].body.content.startsWith(`<@&${ROLE['Open Worlds']}>`));
  await run(e, dusk + 51 * MIN);
  assert.equal(w.posts('open-worlds').length, 1, 'just the board during the day');
  // the game data hasn't moved since: the next night is still counted right
  await run(e, dusk + 151 * MIN);
  assert.equal(nights().length, 2);
  assert.match(w.posts('open-worlds')[0].embeds[0].description, /Plains of Eidolon\*\*\nNight until .*\nDay until/);
});

test('the week’s list is corrected in place when the game data catches up', async () => {
  const { w, e } = start();
  await run(e);
  w.ws.duviriCycle.choices[0].choices = ['Hydroid', 'Mirage', 'Limbo'];
  await run(e);
  assert.equal(posted(w, 'weeklies').length, 1);
  assert.match(JSON.stringify(w.posts('weeklies')[0].embeds), /Hydroid/);
  // deleted by hand: it stays gone until next week
  w.messages.delete(w.posts('weeklies')[0].id);
  w.ws.duviriCycle.choices[0].choices = ['Gara', 'Khora', 'Revenant'];
  await run(e); await run(e);
  assert.equal(w.posts('weeklies').length, 0);
  const reset = Date.parse(w.ws.archonHunt.expiry);
  Object.assign(w.ws.archonHunt, { activation: new Date(reset).toISOString(), expiry: new Date(reset + 7 * 24 * HOUR).toISOString(), boss: 'Archon Boreal' });
  await run(e, reset + MIN);
  assert.match(JSON.stringify(w.posts('weeklies')[0].embeds), /Azure Archon Shard/);
  assert.equal(w.posts('archon-hunt').length, 1, 'only the current one stays');
});

test('posts from before the rewards were added get them in place, without a second ping', async () => {
  const { w, kv, e } = start(), a = w.ws.archonHunt, s = w.ws.sortie;
  await kv.put('state', JSON.stringify({ sortie: s.activation, archon: `${a.activation}|${CH['archon-hunt']}`, baroNext: `${w.ws.voidTrader.activation}|${CH.baro}` }));
  w.messages.set('932', { id: '932', channel: CH.baro, embeds: [{ title: 'Baro Ki’Teer’s next visit', description: 'old' }] });
  w.messages.set('931', { id: '931', channel: CH['archon-hunt'], embeds: [{ title: 'Archon Hunt: Archon Nira', description: 'old' }] });
  await run(e); await run(e);
  assert.equal(posted(w, 'archon-hunt').length, 0);
  assert.match(JSON.stringify(w.messages.get('931').embeds), /Amber Archon Shard/);
  assert.equal(posted(w, 'baro').length, 0, 'the same for Baro’s next visit');
  assert.match(JSON.stringify(w.messages.get('932').embeds), /Arrives/);
  assert.equal(w.posts('sortie').length, 1);
  assert.equal(w.posts('sortie')[0].content, undefined, 'its old post is gone, so there’s a new one, silently');
  await run(e, Date.parse(a.expiry) + MIN);
  assert.ok(!w.messages.has('931'));
});

test('Baro: arrival with stock and a ping, one reminder, no repeats', async () => {
  const { w, e } = start();
  const b = w.ws.voidTrader, arrive = Date.parse(b.activation), leave = Date.parse(b.expiry);
  const sales = () => posted(w, 'baro').filter(c => c.body.content);
  await run(e, arrive - 5 * MIN);
  assert.match(w.posts('baro')[0].embeds[0].description, /Arrives/);
  await run(e, arrive + MIN);
  assert.equal(w.posts('baro').length, 0, 'waits until his stock is known');
  b.inventory = [{ item: 'Primed Flow', ducats: 350, credits: 110000 }, { item: 'Some Kiteer Sugatra', ducats: 100, credits: 1000 }];
  for (let i = 0; i < 5; i++) await run(e);
  assert.equal(sales().length, 1);
  const [msg] = w.posts('baro');
  assert.ok(msg.content.startsWith(`<@&${ROLE.Baro}>`));
  assert.deepEqual(msg.allowed_mentions.roles, [ROLE.Baro]);
  assert.match(msg.embeds[0].description, /Primed Flow.*350 ducats/);
  for (const t of [leave - 5 * HOUR, leave - 3 * HOUR, leave - 2 * HOUR]) await run(e, t);
  assert.equal(sales().length, 2);
  assert.match(w.posts('baro')[1].content, /Baro leaves <t:/);
  await run(e, leave + MIN);
  assert.equal(w.posts('baro').length, 0, 'cleared once he’s gone');
  Object.assign(b, { activation: new Date(arrive + 336 * HOUR).toISOString(), expiry: new Date(leave + 336 * HOUR).toISOString(), inventory: [] });
  await run(e); await run(e);
  assert.match(w.posts('baro').map(m => m.embeds[0].title).join(), /^Baro Ki’Teer$/);
});

test('the day’s list starts over at midnight UTC, whatever the Sortie does', async () => {
  const { w, e } = start(), midnight = Math.ceil(NOW / (24 * HOUR)) * 24 * HOUR;
  await run(e, midnight - 10 * MIN);
  await run(e, midnight - 5 * MIN);
  assert.equal(posted(w, 'dailies').length, 1);
  await run(e, midnight + 1000);
  assert.equal(posted(w, 'dailies').length, 2);
  assert.equal(w.posts('dailies').length, 1, 'yesterday’s is gone');
  assert.ok(w.posts('dailies')[0].embeds[0].description.includes(String(midnight / 1000 + 24 * 3600)));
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
  assert.equal(pings(ROLE.Fissures).length, 1);
  assert.equal(pings(ID.other).length, 1, 'an Omnia fissure takes any relic');
  assert.equal(pings(ID.user).length, 1, 'already pinged in the last hours');
  w.ws.fissures.push(fissure(clock, { node: 'D (Void)', tier: 'Omnia', isHard: true }));
  await run(e);
  assert.equal(pings(ROLE.Fissures).length, 1);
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
  assert.ok(s.problems.includes('Fissure board: #fissures not found') && s.problems.includes('Open worlds: #open-worlds not found'), s.problems.join('\n'));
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
  assert.match(await (await worker.fetch(new Request('https://bot.test/'), e, {})).text(), /Invite the bot[\s\S]*client_id=900000000000000002&scope=bot\+applications\.commands&permissions=268520512/);
  w.invited = true;
  await run(e);
  assert.ok(w.commands && w.posts('fissures').length === 1);
  assert.match(await (await worker.fetch(new Request('https://bot.test/'), e, {})).text(), /Last check: no problems/);
});

const joined = (id, date, names, more) => ({ user: { id }, joined_at: `${date}T00:00:00.000000+00:00`, roles: names.map(n => ROLE[n]), ...more });
const rolesOf = (w, id) => w.members.find(m => m.user.id === id).roles.map(r => Object.keys(ROLE).find(n => ROLE[n] === r)).join();
const ago = months => { const d = new Date(NOW); d.setUTCMonth(d.getUTCMonth() - months); d.setUTCDate(d.getUTCDate() - 2); return d.toISOString().slice(0, 10); };

test('newcomers start as Guest, and members get their first rank', async () => {
  const { w, e } = start();
  w.members = [joined('901', ago(0), []), joined('902', ago(0), ['Member', 'Baro']), joined('903', ago(0), ['Emanator']), joined('904', ago(0), [], { user: { id: '904', bot: true } }), joined('905', ago(0), ['Aeon'])];
  const s = await run(e, NOW);
  assert.deepEqual(s.problems, []);
  assert.deepEqual(w.members.map(m => rolesOf(w, m.user.id)), ['Guest', 'Member,Baro,Trailblazer', 'Emanator', '', 'Aeon']);
  // before the officer roles have their names, nobody is touched
  w.roles = w.roles.filter(r => r.name !== 'Aeon');
  w.members[0].roles = [];
  await e.KV.delete('setup');
  assert.match((await run(e)).problems.join(), /waiting for a role named Aeon/);
  assert.equal(rolesOf(w, '901'), '');
});

// private chats have ids starting with 99 in the stand-in Discord
const chats = (w, id = '') => [...w.messages.values()].filter(m => m.channel.startsWith(`99${id}`));
const noChats = (method, path) => (/^\/channels\/99\d+\/messages/.test(path) ? 403 : 0);

test('members are told once when their time comes, apply, and hear back', async () => {
  const { w, kv, e } = start();
  w.members = [
    joined('911', ago(6), ['Member', 'Trailblazer', 'Baro']), joined('913', ago(4), ['Member', 'Trailblazer']), joined('915', ago(40), ['Guest']),
    joined('918', ago(40), ['Member', 'Arbiter']), joined('919', ago(36), ['Member', 'Navigator']), joined('920', ago(1), ['Emanator']), joined('921', ago(1), ['Aeon']),
  ];
  const find = id => w.members.find(m => m.user.id === id), apps = () => w.posts('applications');
  const inChat = (id, payload) => { const { member, guild_id, ...rest } = payload; return send(worker, w, e, { ...rest, user: { id } }); };
  const inServer = (id, payload) => send(worker, w, e, { ...payload, member: { ...find(id), permissions: '0' } });

  assert.deepEqual((await run(e, NOW)).problems, []);
  assert.deepEqual(chats(w).map(m => [m.channel, m.content, m.components[0].components[0].label]), [
    ['99911', 'You’re **Trailblazer** and you’ve been in Planarcadia for 6 months. You can apply for **Ranger**, a new title and name colour.', 'Apply for Ranger'],
    ['99919', 'You’re **Navigator** and you’ve been in Planarcadia for 3 years. You can apply for **Pathstrider**, a new title and name colour.', 'Apply for Pathstrider'],
  ]);
  assert.equal(apps().length, 0, 'the officers hear about it once someone applies');
  await run(e, clock + 40 * 24 * HOUR);
  assert.equal(chats(w).length, 2, 'told once, not every month');
  setTime(clock = NOW);

  // one click in the private chat
  const apply = id => chats(w, id)[0].components[0].components[0].custom_id;
  const calls = w.calls.length, r = await inChat('911', click(apply('911')));
  assert.ok(w.calls.length - calls <= 5, 'a handful of requests');
  assert.ok(r.private);
  assert.match(r.content, /^You’re \*\*Trailblazer\*\* and applied for \*\*Ranger\*\*\. You’ll get a DM/);
  assert.equal(apps()[0].content, '<@920> <@921>');
  assert.deepEqual(apps()[0].allowed_mentions, { parse: [], users: ['920', '921'] });
  assert.equal(apps()[0].embeds[0].title, 'Application for Ranger');
  assert.match(apps()[0].embeds[0].description, /^<@911> \(Trailblazer\), here since <t:\d+:D>$/);
  assert.match((await inChat('911', click(apply('911')))).content, /still has to look/);
  assert.equal(apps().length, 1, 'clicking twice sends one');

  // in #ranks too, for whichever rank is next
  assert.match((await inServer('919', click('rank:apply'))).content, /applied for \*\*Pathstrider\*\*/);
  assert.match((await inServer('919', click('rank:apply'))).content, /still has to look/);

  // "My rank" tells, and never applies
  const mine = async id => { const r = await inServer(id, click('rank:me')); assert.ok(r.private); return r.content; };
  assert.match(await mine('915'), /^You’re \*\*Guest\*\*/);
  assert.match(await mine('913'), /^You’re \*\*Trailblazer\*\*\. You can apply for \*\*Ranger\*\*.*<t:\d+:R>/);
  assert.match(await mine('911'), /^You’re \*\*Trailblazer\*\*\. Your application is in/);
  assert.match(await mine('921'), /^You’re \*\*Aeon\*\*/);
  w.members.push(joined('922', ago(13), ['Member', 'Ranger']), joined('923', ago(40), ['Member', 'Pathstrider']), joined('924', ago(0), []));
  assert.match(await mine('922'), /^You’re \*\*Ranger\*\*\. You can apply for \*\*Memokeeper\*\* now, a new title and name colour\.\nDays in the server: \*\*39\d\*\*, since <t:\d+:D>$/);
  assert.match(await mine('923'), /^You’re \*\*Pathstrider\*\*\. The ranks above are staff\.\nDays in the server: \*\*12\d\d\*\*/);
  assert.match(await mine('924'), /^You’re \*\*Guest\*\*/, 'before the role is there too');
  assert.equal(apps().length, 2);
  w.members.splice(-3);

  // the button in #ranks says who can't apply, and why
  assert.match((await inServer('913', click('rank:apply'))).content, /^You’re \*\*Trailblazer\*\*\. You can apply for \*\*Ranger\*\*, a new title and name colour, <t:\d+:R> \(<t:\d+:D>\)\.$/);
  assert.match((await inServer('915', click('rank:apply'))).content, /^You’re \*\*Guest\*\*\. Apply to join in <#\d+> to open the clan channels/);
  assert.match((await inServer('918', click('rank:apply'))).content, /^You’re \*\*Arbiter\*\*\. There’s nothing/);
  assert.match((await inServer('920', click('rank:apply'))).content, /^You’re \*\*Emanator\*\*\. There’s nothing/);
  assert.match((await inChat('913', click('rank:apply:Ranger'))).content, /You can apply for \*\*Ranger/, 'a private chat can’t skip the wait');
  assert.match((await inChat('999', click('rank:apply:Ranger'))).content, /not in the server/);
  assert.match((await inChat('911', click('rank:yes:911:Ranger'))).content, /in the clan server/, 'nobody decides in a private chat');
  assert.equal(apps().length, 2);

  // the decision reaches them
  const officer = member(ID.user, [ROLE.Emanator]);
  const press = (m, label) => send(worker, w, e, click(m.components[0].components.find(b => b.label === label).custom_id, officer, m));
  assert.match((await press(apps()[0], 'Promote')).embeds[0].title, /Promoted to Ranger/);
  assert.equal(rolesOf(w, '911'), 'Member,Baro,Ranger');
  assert.equal(chats(w, '911').at(-1).content, 'You’re now **Ranger** in Planarcadia.');
  assert.equal(kv.data.get('rank:911'), undefined);
  const no = await press(apps()[1], 'Not yet');
  assert.match(no.embeds[0].description, /They can apply again <t:\d+:R>$/);
  assert.match(chats(w, '919').at(-1).content, /^Not Pathstrider yet\. You can apply again <t:\d+:R> in <#\d+>\.$/);
  assert.match((await inServer('919', click('rank:apply'))).content, /^You’re \*\*Navigator\*\*\. You can apply again <t:\d+:R>\.$/);
  await kv.delete('rank:919'); // it runs out after 30 days
  assert.match((await inServer('919', click('rank:apply'))).content, /applied for \*\*Pathstrider\*\*/);

  // Discord having trouble isn't the same as closed messages: it's tried again
  find('913').joined_at = '2020-01-01T00:00:00.000000+00:00';
  w.fail = (method, path) => (path === '/users/@me/channels' ? 500 : 0);
  assert.match((await run(e)).problems.join(), /Ranks: .*500/);
  w.fail = null;
  assert.deepEqual((await run(e)).problems, []);
  assert.equal(chats(w, '913').length, 1);
  assert.equal(apps().length, 3);
});

test('staff applications: opened and closed by an admin, decided by the Aeon', async () => {
  const { w, kv, e } = start();
  w.members = [
    joined('931', ago(13), ['Member', 'Memokeeper']), joined('932', ago(30), ['Member', 'Arbiter']), joined('933', ago(3), ['Member', 'Trailblazer']), joined('934', ago(30), ['Guest']),
    joined('935', ago(30), ['Member', 'Navigator']), joined('936', ago(30), ['Emanator', 'Member']), joined('937', ago(30), ['Aeon']),
  ];
  await run(e, NOW);
  const as = (id, payload, more) => send(worker, w, e, { ...payload, member: { ...w.members.find(m => m.user.id === id), permissions: '0', ...more } });
  const turn = (to, permissions = '8') => as('937', command('staff', [{ name: 'applications', type: 3, value: to }]), { permissions });
  const sent = (rank, ...answers) => ({ ...click('x'), type: 5, data: { custom_id: 'staff:form', components: [{ type: 18, component: { type: 3, custom_id: 'rank', values: [rank] } }, ...answers.map((value, n) => ({ type: 18, component: { type: 4, custom_id: `q${n}`, value } }))] } });
  const all = x => JSON.stringify(x), apps = () => w.posts('applications'), good = ['Help out', 'No', 'Evenings, UTC+8'];

  // closed: no button, and an old one or an old form doesn't get in
  assert.match((await as('931', click('staff:apply'))).content, /not looking for new staff/);
  assert.match((await as('931', sent('Arbiter', ...good))).content, /not looking for new staff/);
  assert.match((await turn('open', '0')).content, /Only server admins/);
  assert.match((await as('931', click('staff:apply'))).content, /not looking for new staff/);

  // open: #ranks changes in place, and changes back
  assert.match((await turn('open')).content, /are open\. <#\d+> has the button/);
  assert.equal(w.posts('ranks').length, 1);
  assert.match(all(w.posts('ranks')), /looking for new staff\. Apply below.*Apply for staff/);
  const board = w.posts('ranks')[0].id;

  // who can choose what
  const options = async id => { const r = await as(id, click('staff:apply')); return r.type === 9 ? r.components[0].component.options.map(o => o.label) : r.content; };
  assert.deepEqual(await options('931'), ['Arbiter']);
  assert.deepEqual(await options('932'), ['Emanator'], 'an Arbiter can only go up');
  assert.deepEqual(await options('935'), ['Arbiter', 'Emanator']);
  assert.match(await options('933'), /^You can apply for \*\*Arbiter\*\* <t:\d+:R>/);
  assert.match(await options('934'), /Only members/);
  assert.match(await options('936'), /nothing to apply for/);
  const modal = await as('931', click('staff:apply'));
  assert.ok(modal.components.length <= 5 && modal.components.every(c => c.type === 18 && c.label.length <= 45 && (c.description || '').length <= 100));

  // sending it
  assert.match((await as('931', sent('Emanator', ...good))).content, /Choose a role/, 'not a role they’re too early for');
  assert.match((await as('931', sent('Arbiter', 'Help out', ' ', 'x'))).content, /answer every question/);
  assert.equal(apps().length, 0);
  assert.match((await as('931', sent('Arbiter', '*'.repeat(500), 'No', 'Evenings'))).content, /^Applied for \*\*Arbiter\*\*/);
  assert.match((await as('931', sent('Arbiter', ...good))).content, /still has to look/);
  assert.match((await as('935', sent('Emanator', ...good))).content, /^Applied/);
  assert.equal(apps().length, 2);
  assert.equal(apps()[0].content, '<@937>');
  assert.match(apps()[0].embeds[0].description, /^<@931> \(Memokeeper\)\nDays in the server/);
  assert.equal(apps()[0].embeds[0].fields.length, 3);

  // only the Aeon decides, and no role is given
  const press = (m, label, by) => as(by, click(m.components[0].components.find(b => b.label === label).custom_id, undefined, m));
  assert.match((await press(apps()[0], 'Accept', '936')).content, /Only the Aeon/);
  const before = w.calls.filter(c => c.path.includes('/members/')).length, yes = await press(apps()[0], 'Accept', '937');
  assert.match(yes.embeds[0].title, /Accepted: Arbiter/);
  assert.match(yes.embeds[0].description, /Give them the Arbiter role/);
  assert.equal(yes.embeds[0].fields.length, 3, 'the answers stay');
  assert.equal(w.calls.filter(c => c.path.includes('/members/')).length, before, 'the bot doesn’t touch their roles');
  assert.match(chats(w, '931').at(-1).content, /accepted as \*\*Arbiter\*\*/);
  w.fail = noChats;
  const no = await press(apps()[1], 'Decline', '937');
  w.fail = null;
  assert.match(no.embeds[0].description, /apply again <t:\d+:R>\nTheir DMs are closed/);
  assert.match(await options('935'), /^You can apply again <t:\d+:R>/);
  assert.match((await press({ ...apps()[1], ...no }, 'Accept after all', '937')).embeds[0].title, /Accepted: Emanator/);

  assert.match((await turn('closed')).content, /are closed/);
  assert.deepEqual(w.posts('ranks').map(m => m.id), [board]);
  assert.doesNotMatch(all(w.posts('ranks')), /Apply for staff/);
  assert.match(await options('932'), /not looking for new staff/);
});

test('officers are asked directly about someone with closed messages', async () => {
  const { w, e } = start();
  w.fail = noChats;
  w.members = [
    joined('911', ago(6), ['Member', 'Trailblazer', 'Baro']), joined('912', ago(40), ['Member', 'Trailblazer']), joined('913', ago(5), ['Member', 'Trailblazer']), joined('914', ago(23), ['Member', 'Memokeeper']),
    joined('915', ago(40), ['Member', 'Trailblazer', 'Guest']), joined('916', ago(40), ['Guest']), joined('917', ago(40), ['Member', 'Pathstrider']), joined('918', ago(40), ['Member', 'Arbiter']), joined('919', ago(36), ['Member', 'Navigator']),
    joined('920', ago(1), ['Emanator']), joined('921', ago(1), ['Aeon']),
  ];
  await run(e, NOW);
  const asks = () => w.posts('applications'), titles = () => asks().map(m => `${m.embeds[0].description.match(/\d+/)[0]} ${m.embeds[0].title}`);
  assert.deepEqual(titles(), ['911 Ready for Ranger?', '912 Ready for Ranger?', '919 Ready for Pathstrider?'], 'one step at a time, and Guests wait');
  assert.match(asks()[0].embeds[0].description, /for 6 months, since <t:\d+:D>/);
  assert.match(asks()[2].embeds[0].description, /for 3 years/);
  assert.deepEqual(asks().map(m => [m.content, m.flags]), [['<@920> <@921>', undefined], [undefined, 4096], [undefined, 4096]], 'one ping for the officers');
  assert.deepEqual(asks()[0].allowed_mentions, { parse: [], roles: [], users: ['920', '921'] });
  assert.equal(rolesOf(w, '911'), 'Member,Trailblazer,Baro', 'nothing changes by itself');
  await run(e);
  assert.equal(asks().length, 3, 'asked once');

  const officer = member(ID.user, [ROLE.Emanator]);
  const press = (m, label, by = officer) => send(worker, w, e, click(m.components[0].components.find(b => b.label.startsWith(label)).custom_id, by, m));
  assert.match((await press(asks()[0], 'Promote', member(ID.other, [ROLE.Member]))).content, /Only Aeon or Emanator/);
  const yes = await press(asks()[0], 'Promote');
  assert.equal(yes.type, 6);
  assert.match(yes.embeds[0].title, /Promoted to Ranger/);
  assert.match(yes.embeds[0].description, /DMs are closed, so tell them yourself/);
  assert.deepEqual(yes.components, []);
  assert.equal(rolesOf(w, '911'), 'Member,Baro,Ranger', 'the old rank goes, other roles stay');
  const no = await press(asks()[1], 'Not yet');
  assert.match(no.embeds[0].title, /Not yet/);
  assert.equal(rolesOf(w, '912'), 'Member,Trailblazer');
  assert.match((await press({ ...asks()[1], ...no }, 'Promote after all')).embeds[0].title, /Promoted to Ranger/);
  assert.match((await press(asks()[0], 'Promote')).embeds[0].title, /Already Ranger/, 'an old button can’t undo anything');
  w.members = w.members.filter(m => m.user.id !== '919');
  assert.match((await press(asks()[2], 'Promote')).embeds[0].title, /left the server/);
  assert.match((await send(worker, w, e, click('rank:yes:911:Aeon', officer, asks()[0]))).content, /can’t find/, 'only the timed ranks can be given out');

  await run(e);
  assert.equal(titles().at(-1), '912 Ready for Memokeeper?', 'then the next step');
  const count = asks().length;
  await run(e, clock + 29 * 24 * HOUR);
  assert.equal(titles().filter(t => t.startsWith('912')).length, 2);
  await run(e, clock + 2 * 24 * HOUR);
  assert.equal(titles().filter(t => t === '912 Ready for Memokeeper?').length, 2, 'asked again after a month');
  assert.ok(asks().length > count);
});

test('many at once are spread out, and a missing permission is explained', async () => {
  const { w, e } = start();
  w.members = Array.from({ length: 24 }, (_, n) => joined(String(8000 + n), ago(7), n < 12 ? ['Member', 'Trailblazer'] : []));
  w.fail = (method, path) => (path.includes('/members?') ? 403 : 0);
  let s = await run(e, NOW);
  assert.match(s.problems.join(), /Server Members Intent/);
  assert.equal(w.posts('sortie').length, 1, 'alerts go on');
  w.fail = null;
  for (const [asked, guests] of [[5, 10], [10, 12], [12, 12], [12, 12]]) {
    const calls = w.calls.length;
    s = await run(e);
    assert.ok(w.calls.length - calls < 45, `${w.calls.length - calls} requests in one run`);
    assert.deepEqual([chats(w).length, w.members.filter(m => m.roles.includes(ROLE.Guest)).length], [asked, guests]);
  }
  assert.deepEqual(s.problems, []);
  // someone it isn't allowed to change doesn't hold up the others
  w.members.push(joined('8100', ago(0), []), joined('8101', ago(0), []));
  w.fail = (method, path) => (path.includes('/members/8100/') ? 403 : 0);
  s = await run(e);
  assert.match(s.problems.join(), /Ranks: .*403/);
  assert.equal(rolesOf(w, '8101'), 'Guest');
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
    w.ws.alerts = Array.from({ length: 6 }, (_, n) => ({ expiry: new Date(clock + HOUR).toISOString(), mission: { type: 'Spy', node: `A${i}-${n} (Mars)`, reward: { items: ['Forma'] } } }));
    w.ws.fissures = Array.from({ length: 40 }, (_, n) => fissure(clock, { node: `N${i}-${n} (Void)`, isHard: n % 2 === 0, tier: ['Lith', 'Meso', 'Neo', 'Axi', 'Omnia'][n % 5] }));
    const before = w.calls.length;
    await run(e);
    most = Math.max(most, w.calls.length - before + 1);
  }
  console.log(`288 runs: ${kv.writes} KV writes, ${kv.lists} lists, at most ${most} outgoing requests in one run`);
  assert.ok(kv.writes < 500 && kv.lists < 500, 'limits are 1,000 of each a day');
  assert.ok(most < 50, 'limit is 50 per run');
});
