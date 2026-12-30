import test from 'node:test';
import assert from 'node:assert/strict';
import { CH, ID, KV, NOW, ROLE, checkMessage, click, command, env, form, member, otherKey, request, sample, send, setTime, typing, world } from './helpers.mjs';
import worker from '../src/index.js';
import { COMMANDS, baroEmbed, item, relic, price } from '../src/commands.js';
import { items, priced } from '../src/framedex.js';
import { CHANNELS, LFG, LFG_COLOR, PING_COLOR, PING_ROLES, RANKS, RULES, TOPICS } from '../config.js';

const w = world(), kv = new KV(), e = env(kv), ctx = { waitUntil() {} };
const ask = payload => send(worker, w, e, payload);
const opt = (name, value) => [{ name, type: 3, value }];
const typed = (name, value) => [{ name, type: 3, value, focused: true }];
const all = r => JSON.stringify(r);

test('only requests signed by Discord get in', async () => {
  const status = async r => (await worker.fetch(r, e, ctx)).status;
  assert.equal(await status(request({ type: 1 })), 200);
  assert.deepEqual(await (await worker.fetch(request({ type: 1 }), e, ctx)).json(), { type: 1 });
  assert.equal(await status(request({ type: 1 }, { key: otherKey() })), 401, 'wrong key');
  assert.equal(await status(request({ type: 1 }, { tamper: ' ' })), 401, 'changed body');
  assert.equal(await status(request({ type: 1 }, { at: Math.floor(NOW / 1000) - 3600 })), 401, 'old request');
  assert.equal(await status(new Request('https://bot.test/', { method: 'POST', body: '{"type":1}' })), 401, 'unsigned');
  assert.equal(await status(new Request('https://bot.test/', { method: 'POST', body: '{"type":1}', headers: { 'x-signature-ed25519': 'zz', 'x-signature-timestamp': 'x' } })), 401, 'garbage');
});

test('/item answers with the route, sources and price', async () => {
  const r = await ask(command('item', opt('name', 'rhino-prime')));
  assert.equal(r.type, 5);
  assert.equal(r.embeds[0].title, 'Rhino Prime');
  assert.equal(r.embeds[0].url, 'https://wf.foxesvx.dev/#/i/rhino-prime');
  assert.match(all(r), /Vaulted, so trade for it/);
  assert.match(all(r), /Set ≈/);
  // typed without picking from the list, with a typo
  assert.equal((await ask(command('item', opt('name', 'brton prme')))).embeds[0].title, 'Braton Prime');
  assert.match(all(await ask(command('item', opt('name', 'rhino')))), /Venus\/Fossa/);
  const none = await ask(command('item', opt('name', 'xqzwv @everyone')));
  assert.ok(none.private && /Nothing matches/.test(none.content));
});

test('/relic, /farm, /price and /baro answer', async () => {
  const r = await ask(command('relic', opt('name', 'axi a21')));
  assert.equal(r.embeds[0].title, 'Axi A21 Relic');
  assert.match(all(r), /Average value per opening/);
  assert.match(all(r), /Open it now/);
  assert.match(all(await ask(command('farm'))), /Best relics right now/);
  assert.match(all(await ask(command('farm', [{ name: 'refinement', type: 4, value: 3 }, { name: 'squad', type: 4, value: 4 }, { name: 'value', type: 3, value: 'ducats' }]))), /Average ducats per Radiant opening, best of a squad of 4/);
  assert.match(all(await ask(command('item', opt('name', 'orokin cell')))), /Any enemy on .* can drop it.*Best places to farm.*Warframe Wiki/);
  const p = await ask(command('price', opt('name', 'rhino prime')));
  assert.equal(p.embeds[0].title, 'Rhino Prime Set');
  assert.match(all(p), /usually/i);
  assert.match(all(await ask(command('price', opt('name', 'rhino prime chassis')))), /ducats/);
  assert.match((await ask(command('price', opt('name', 'primed flow')))).content, /No daily average for .*Primed Flow/);
  assert.match(all(await ask(command('baro'))), /Arrives <t:\d+:R>/);
});

test('things that aren’t in the item list still get a right answer', async () => {
  const forma = await ask(command('item', opt('name', 'forma')));
  assert.equal(forma.embeds[0].title, 'Forma');
  assert.match(all(forma), /wiki\.warframe\.com\/w\/Forma.*Void Relics, Sorties/);
  assert.equal((await ask(command('item', opt('name', 'amber archon shard')))).embeds[0].title, 'Archon Shard');
  assert.equal((await ask(command('item', opt('name', 'valence formation')))).embeds[0].title, 'Valence Formation');
  assert.equal((await ask(command('item', opt('name', 'rhino')))).embeds[0].title, 'Rhino', 'real items come first');
  assert.match((await ask(command('price', opt('name', 'forma')))).content, /^No daily average for Forma\. Try `\/item`/);
  const names = (await ask(typing('item', typed('name', 'form')))).choices.map(c => c.name);
  assert.equal(names[0], 'Forma');
  assert.ok(names.length <= 25);
});

test('/help and /now, only for the person who asked', async () => {
  const help = await ask(command('help'));
  assert.ok(help.private);
  for (const key of Object.keys(TOPICS)) assert.ok(all(help).includes(`<#${CH[CHANNELS[key]]}>`), key);
  for (const c of COMMANDS) assert.equal(all(help).includes(`\`/${c.name}\` · `), !['help', 'setup', 'staff'].includes(c.name), c.name);
  const now = await ask(command('now'));
  assert.ok(now.private);
  assert.match(all(now), /Sortie\*\* · General Sargas Ruk[\s\S]*Baro\*\* · .*arrives[\s\S]*Amber shard, ends[\s\S]*Plains of Eidolon\*\* · Day/);
  setTime(NOW + 180_000);
  w.wsDown = true;
  assert.match(all(await ask(command('now'))), /didn’t load/);
  w.wsDown = false;
  setTime(NOW);
});

test('every item, relic and price fits Discord’s limits', async () => {
  for (const it of items) checkMessage(await item(it.id));
  for (const it of items.filter(i => i.cat === 'relic')) checkMessage(await relic(it.id));
  for (const x of priced) checkMessage(price(x.slug));
  // Baro with far more stock than usual
  const b = { ...sample().voidTrader, activation: new Date(NOW - 1e6).toISOString(), inventory: items.slice(0, 300).map(i => ({ item: i.n, ducats: 100, credits: 1000 })) };
  checkMessage({ embeds: [baroEmbed(b)] });
});

test('lookups still answer when the game data is down', async () => {
  setTime(NOW + 120_000); // past the one-minute memory
  w.wsDown = true;
  assert.equal((await ask(command('item', opt('name', 'rhino-prime')))).embeds[0].title, 'Rhino Prime');
  assert.match(all(await ask(command('farm'))), /open fissures aren’t known/);
  assert.match((await ask(command('baro'))).content, /isn’t in the game data/);
  w.wsDown = false;
  setTime(NOW);
});

test('autocomplete suggests names within Discord’s limits', async () => {
  for (const [name, q, first] of [['item', 'rhino', 'Rhino'], ['relic', 'axi a21', 'Axi A21 Relic'], ['price', 'rhino prime', 'Rhino Prime Set']]) {
    const { choices, type } = await ask(typing(name, typed('name', q)));
    assert.equal(type, 8);
    assert.equal(choices[0].name, first);
    assert.ok(choices.length <= 25 && choices.every(c => c.name.length <= 100 && c.value.length <= 100));
  }
  assert.equal((await ask(typing('relic', typed('name', '')))).choices.length, 25);
  assert.deepEqual((await ask(typing('item', typed('name', '')))).choices, []);
});

test('/lfg posts a squad that people can join, leave and close', async () => {
  const r = await ask(command('lfg', [...opt('type', 'Bosses'), ...opt('mission', 'Eidolons *3x3* <@&1>'), { name: 'slots', type: 4, value: 2 }]));
  assert.ok(r.private && r.content.includes(CH.lfg));
  const [post] = w.posts('lfg');
  assert.equal(post.content, `<@&${ROLE['LFG Bosses']}>`);
  assert.deepEqual(post.allowed_mentions, { parse: [], roles: [ROLE['LFG Bosses']] });
  const id = (m, action) => m.components[0].components.find(b => b.custom_id.startsWith(`lfg:${action}`)).custom_id;
  const press = (m, action, who) => ask(click(id(m, action), member(who), m));

  let m = await press(post, 'join', ID.other);
  assert.equal(m.type, 7);
  assert.match(m.embeds[0].description, new RegExp(`1\\. <@${ID.user}> \\(host\\)\\n2\\. <@${ID.other}>`));
  assert.match((await press(m, 'join', ID.other)).content, /already/);
  m = await press(m, 'join', ID.third);
  assert.equal(m.embeds[0].footer.text, 'Squad full');
  assert.ok(m.components[0].components[0].disabled);
  m = await press(m, 'leave', ID.other);
  assert.ok(!m.embeds[0].description.includes(ID.other));
  assert.match((await press(m, 'leave', ID.other)).content, /not in this squad/);
  assert.match((await press(m, 'close', ID.other)).content, /Only the host/);
  assert.deepEqual((await press(m, 'leave', ID.user)).components, []);
});

test('joining: a form, then Approve or Reject by an officer', async () => {
  const who = { ...member(ID.third), joined_at: '2026-12-01T10:00:00.000000+00:00', user: { id: ID.third, username: 'new_*tenno*' } }, officer = member(ID.user, [ID.officer]);
  const roleCalls = () => w.calls.filter(c => c.path.includes('/roles/')).map(c => `${c.method} ${c.path.split('/').at(-1)}`);
  const modal = await ask(click('join:apply', who));
  assert.equal(modal.type, 9);
  assert.deepEqual(modal.components.map(c => c.component?.type ?? c.type), [4, 4, 10, 22]);
  for (const rule of RULES) assert.ok(modal.components[2].content.includes(rule), 'the form shows the rules it asks about');
  assert.ok(modal.title.length <= 45 && modal.components.filter(c => c.type === 18).every(c => c.label.length <= 45 && (c.description || '').length <= 100));
  assert.match((await ask(form({ name: 'Tenno', note: '', rules: [] }, who))).content, /agree to the rules/);
  assert.equal(w.posts('applications').length, 0);

  assert.match((await ask(form({ name: 'Excal @everyone', note: 'x'.repeat(300), rules: ['yes'] }, who))).content, /^Sent/);
  assert.match((await ask(form({ name: 'Again', note: '', rules: ['yes'] }, who))).content, /application is in/, 'one at a time');
  const [post] = w.posts('applications');
  assert.deepEqual(post.allowed_mentions, { parse: [] });
  assert.equal(post.embeds[0].fields[0].value, 'Excal \\@everyone');
  assert.deepEqual(post.embeds[0].fields[2], { name: 'Joined the server', value: `<t:${Date.parse('2026-12-01T10:00:00Z') / 1000}:R>`, inline: true });
  const press = (m, label, by) => ask(click(m.components[0].components.find(b => b.label.startsWith(label)).custom_id, by, m));

  const before = roleCalls().length, denied = await press(post, 'Approve', member(ID.other));
  assert.ok(denied.private && /Only Aeon or Emanator/.test(denied.content));
  assert.equal(roleCalls().length, before, 'nobody else can let people in');

  const told = () => w.calls.filter(c => c.path === `/channels/99${ID.third}/messages`).map(c => c.body.content);
  const rejected = await press(post, 'Reject', officer);
  assert.match(told()[0], /application wasn’t approved/);
  assert.equal(rejected.type, 6);
  assert.deepEqual(roleCalls().slice(-2), [`PUT ${ROLE.Guest}`, `DELETE ${ROLE.Member}`]);
  assert.match(all(rejected), /Rejected by/);
  assert.match((await ask(click('join:apply', who))).content, /wasn’t approved/);

  const approved = await press({ ...post, ...rejected }, 'Approve after all', officer);
  assert.deepEqual(roleCalls().slice(-3), [`PUT ${ROLE.Member}`, `PUT ${ROLE.Trailblazer}`, `DELETE ${ROLE.Guest}`]);
  assert.deepEqual(approved.components, []);
  assert.match(told()[1], /You’re in, Tenno\. Your rank is \*\*Trailblazer\*\*, see <#\d+>\.[\s\S]*\/help/);
  assert.ok(told()[1].includes(`<#${CH['alerts-setup']}>`));
  assert.doesNotMatch(all(approved), /tell them yourself/);
  w.fail = (method, path) => (path.startsWith('/channels/99') ? 403 : 0);
  assert.match(all(await press(post, 'Approve', officer)), /Approved by[\s\S]*tell them yourself/, 'private messages turned off');
  w.fail = null;
  assert.equal(approved.embeds[0].fields.filter(f => f.name === 'Decision').length, 1);
  assert.match((await ask(click('join:apply', member(ID.third, [ROLE.Member])))).content, /already a member/);

  w.fail = (method, path) => (path.includes('/members/') ? 403 : 0);
  assert.match((await press(post, 'Approve', officer)).content, /Drag my role above/);
  w.fail = (method, path) => (path.includes('/members/') ? 404 : 0);
  assert.match(all(await press(post, 'Approve', officer)), /left the server/);
  w.fail = null;
});

test('/setup builds what’s missing from the server as it is today, and running it again changes nothing', async t => {
  const shared = globalThis.fetch;
  t.after(() => { globalThis.fetch = shared; }); // the other tests go on with their own Discord
  const w = world(), e = env(new KV()), admin = { ...member(), permissions: '8' };
  const run = (more = {}, who = admin) => send(worker, w, e, { ...command('setup', [], who), app_permissions: String(1n << 4n), ...more });
  const mine = { id: '960000000000000001', name: 'Framedex Assistant', position: 1, tags: { bot_id: ID.app } };
  const alerts = [{ id: ID.guild, type: 0, allow: '0', deny: '1024' }], old = '970000000000000004';
  w.extra = [{ id: '970000000000000000', name: 'Alerts', type: 4, permission_overwrites: alerts }];
  w.parent = '970000000000000000';
  w.channels = { welcome: '970000000000000001', baro: '970000000000000002', fissures: '970000000000000003', 'sortie-archon': old, 'weekly-reset': '970000000000000006' };
  w.topics['970000000000000006'] = 'What you can do once a week: Teshin, the Circuit, Archimedeas and Nightwave';
  w.roles = [mine, { id: ID.officer, name: 'Emanator', position: 9 }, { id: ROLE.Member, name: 'Member', position: 5 }, ...['Baro', 'Steel Path', 'Arbitration', 'LFG', 'Weekly Reset'].map((name, k) => ({ id: `98000000000000000${k}`, name, position: 1, color: name === 'Baro' ? 0x123456 : 0 }))];

  assert.match((await run({}, member(ID.user, [ID.officer]))).content, /Only server admins/);
  assert.match((await run({ app_permissions: '1024' })).content, /Manage Channels/);
  assert.ok(!w.calls.some(c => c.method !== 'GET' && !c.path.startsWith('/webhooks/')), 'nothing touched yet');

  w.notify = 0; // the server default is "All Messages"
  const start = w.calls.length, r = await run();
  assert.match(r.content, /Only @mentions/);
  w.notify = 1;
  assert.ok(w.calls.length - start < 48, `${w.calls.length - start} requests; the free plan allows 50`);
  assert.ok(r.private && /renamed from #sortie-archon/.test(r.content) && /#weeklies \(renamed from #weekly-reset\)/.test(r.content), r.content);
  assert.equal(w.channels.weeklies, '970000000000000006');
  assert.equal(w.topics['970000000000000006'], TOPICS.weekly, 'the bot’s own old topic goes with it');
  assert.equal(w.calls.filter(c => c.method === 'PATCH' && c.path === '/channels/970000000000000006').length, 1, 'in one edit');
  assert.match(r.content, /can’t give out Member[^.]* yet/);
  assert.match(r.content, /There’s no Aeon role/);
  assert.ok(!w.roles.some(x => x.name === 'Aeon'), 'a rank with power is never created');
  assert.match(r.content, /once more to add the ranks/);
  assert.equal(w.channels.sortie, old);
  const get = name => w.extra.find(c => c.name === name);
  const can = (c, id) => { const o = c.permission_overwrites.find(x => x.id === id); return { view: !!(o?.allow & 1024), hidden: !!(o?.deny & 1024), send: !!(o?.allow & 2048) }; };
  for (const name of ['alerts-setup', 'archon-hunt', 'arbitration', 'dailies', 'mission-alerts', 'open-worlds']) assert.deepEqual(get(name).permission_overwrites, alerts, 'same access as the other alerts');
  for (const k of LFG) { const r = w.roles.find(x => x.name === k.role); assert.deepEqual([r.permissions, r.mentionable], ['0', true]); }
  const pings = Object.keys(PING_ROLES).map(name => w.roles.find(x => x.name === name));
  assert.deepEqual(pings.map(x => x.color), [0x123456, ...Array(8).fill(PING_COLOR)], 'a colour chosen by hand stays');
  assert.equal(pings.find(x => x.name === 'Fissures').id, '980000000000000001', 'the old Steel Path role under its new name');
  assert.ok(!w.roles.some(x => x.name === 'Steel Path') && LFG.every(k => w.roles.find(x => x.name === k.role).color === LFG_COLOR));
  assert.match(r.content, /@Fissures \(renamed from @Steel Path\), @Weeklies \(renamed from @Weekly Reset\), a colour for 3 roles/);
  assert.match(r.content, /can’t see #lfg\. .*create it first/);
  assert.ok(!w.extra.some(c => /^lfg(?!-roles$)/.test(c.name)), 'it doesn’t make a second #lfg');
  w.channels.lfg = '970000000000000005';
  assert.ok(can(get('lfg-roles'), ROLE.Member).view && !can(get('lfg-roles'), ROLE.Member).send);
  assert.ok(can(get('applications'), ID.guild).hidden && can(get('applications'), ID.officer).view && !can(get('applications'), ROLE.Member).view);
  assert.deepEqual(w.posts('lfg-roles')[0].components, [], 'no buttons');
  assert.equal(get('alerts-setup').parent_id, w.parent);
  const guide = w.posts('ranks')[0].embeds[0].description;
  assert.match(guide, /\*\*Guest\*\* · not approved yet[\s\S]*\*\*Ranger\*\* · 6 months[\s\S]*\*\*Memokeeper\*\* · 1 year\n[\s\S]*\*\*Navigator\*\* · 2 years[\s\S]*\*\*Pathstrider\*\* · 3 years\n[\s\S]*All ranks besides staff are purely cosmetic\.[\s\S]*\*\*Staff\*\*\n\*\*Arbiter\*\* · moderator, 1 year or more\n\*\*Emanator\*\* · admin, 2 years or more\n\*\*Aeon\*\* · leader\nWe’re not looking for new staff/);
  assert.match(all(w.posts('ranks')[0].components), /rank:me.*My rank and days.*rank:apply.*Apply for promotion/);
  assert.doesNotMatch(all(w.posts('ranks')[0].components), /staff/, 'staff applications start out closed');
  assert.match(guide, /Time counts from the day you joined this Discord server/);
  assert.deepEqual(get('ranks').permission_overwrites.map(o => [o.id, o.allow, o.deny]), [[ID.guild, '0', '2048'], [ID.app, '19456', '0']], 'everyone reads, only the bot writes');
  assert.match(all(w.posts('welcome')[0]), /\*\*Rules\*\*[\s\S]*You start as Guest[\s\S]*Apply to join/);

  // the second run adds the ranks, as titles only, and says where to put them
  Object.assign(mine, { position: 60 });
  w.roles.find(x => x.name === 'Emanator').position = 90;
  assert.match((await run()).content, /@Arbiter.*@Guest[\s\S]*above Member, in this order: Arbiter, Pathstrider, .*Trailblazer, Guest\./);
  const emoji = name => Object.keys(w.reacted[w.posts(name)[0].id] || {});
  assert.deepEqual(emoji('lfg-roles'), LFG.map(k => k.emoji), 'the emoji to click, in order');
  assert.equal(emoji('alerts-setup').length, 9);
  for (const k of LFG) assert.ok(w.posts('lfg-roles')[0].embeds[0].description.includes(`${k.emoji} **${k.name}**`));
  const by = name => w.roles.find(x => x.name === name), titles = RANKS.slice(2);
  for (const { name, color } of titles) assert.deepEqual([by(name).permissions, by(name).color, by(name).hoist, by(name).mentionable], ['0', color, true, false]);

  // a category the bot may not write in
  w.extra = w.extra.filter(c => c.name !== 'ranks');
  w.fail = (method, path) => (method === 'POST' && path.endsWith('/channels') ? 403 : 0);
  assert.match((await run()).content, /not allowed to add #ranks[\s\S]*Duplicate Channel/);
  w.fail = null;
  assert.match((await run()).content, /#ranks/);

  // an emoji that was changed in config.js: the bot takes its own back
  w.reacted[w.posts('alerts-setup')[0].id]['💀'] = new Set([ID.app]);
  await run();
  assert.equal(w.reacted[w.posts('alerts-setup')[0].id]['💀'].size, 0);

  // where the bot may not react
  w.reacted = {};
  w.fail = (method, path) => (path.includes('/reactions/') ? 403 : 0);
  assert.match((await run()).content, /can’t add the emoji[\s\S]*Add Reactions/);
  w.fail = null;
  await run();

  // #welcome is read-only until someone lets the bot post there
  w.fail = (method, path) => (path.startsWith(`/channels/${w.channels.welcome}/messages`) ? 403 : 0);
  assert.match((await run()).content, new RegExp(`can’t post in <#${w.channels.welcome}>[^\\n]*Send Messages`));
  w.fail = null;

  w.roles.push({ id: ROLE.Aeon, name: 'Aeon', position: 95 });
  const counts = () => [w.extra.length, w.roles.length, w.posts('welcome').length, w.posts('lfg-roles').length, w.posts('alerts-setup').length], was = counts(), again = await run();
  assert.match(again.content, /already there[\s\S]*Nothing left to do/);
  assert.deepEqual(counts(), was);
  const id = name => w.channels[name] || w.extra.find(c => c.name === name).id;
  for (const [key, topic] of Object.entries(TOPICS)) assert.equal(w.topics[id(CHANNELS[key])], topic, 'every channel says what it’s for');
  w.topics[id('baro')] = 'Written by hand';
  assert.match((await run()).content, /already there/);
  assert.equal(w.topics[id('baro')], 'Written by hand');
  assert.equal(w.calls.filter(c => c.path.endsWith('/@me') && c.method === 'PUT').length, 18 * 2 + 2, 'emoji are only added when missing');

  // its own older messages go; other people's, and its messages in other channels, stay
  const add = (id, channel, author) => w.messages.set(id, { id, channel, content: 'old', author: { id: author } }), room = get('lfg-roles').id;
  for (let n = 0; n < 12; n++) add(`77${n}`, room, ID.app);
  add('780', room, ID.user); add('781', w.channels.lfg, ID.app); add('782', w.channels.welcome, ID.user);
  const from = w.calls.length;
  assert.match((await run()).content, /clean-up of 10 old messages[\s\S]*Run `\/setup` again/);
  assert.ok(w.calls.length - from < 45);
  assert.match((await run()).content, /clean-up of 2 old messages/);
  assert.deepEqual(['780', '781', '782'].map(id => w.messages.has(id)), [true, true, true]);
  assert.equal(w.posts('lfg-roles').length, 2, 'the panel and the other person’s message');
  assert.equal(w.posts('welcome').length, 2);
});

test('/setup leaves members reading only where the bot posts', async t => {
  const shared = globalThis.fetch;
  t.after(() => { globalThis.fetch = shared; });
  const w = world(), e = env(new KV()), VIEW = 1n << 10n, SEND = 1n << 11n, THREADS = 1n << 35n | 1n << 36n | 1n << 38n, bot = '960000000000000001';
  const run = () => send(worker, w, e, { ...command('setup', [], { ...member(), permissions: '8' }), app_permissions: '16' });
  w.roles.push({ id: ID.guild, name: '@everyone', position: 0, permissions: String(VIEW | SEND | THREADS) }, { id: bot, name: 'Framedex Assistant', position: 60, tags: { bot_id: ID.app } });
  for (const r of w.roles) r.color = 1;
  w.channels.announcements = '970000000000000009';
  const allow = (id, yes, no = 0n) => ({ id, type: 0, allow: String(yes), deny: String(no) });
  for (const id of Object.values(w.channels)) w.perms[id] = [allow(ID.guild, 0n, VIEW), allow(ROLE.Member, VIEW), allow(bot, VIEW | SEND)];
  w.perms[CH.sortie] = [allow(ID.guild, 0n, SEND), allow(ROLE.Member, VIEW | SEND), allow(ID.officer, VIEW | SEND), allow(bot, SEND)];
  w.perms[CH.baro] = []; // the bot writes there only because everyone may
  const can = (id, ...names) => {
    const on = who => w.perms[id].find(o => o.id === who), at = (p, os) => (p & ~os.reduce((n, o) => n | BigInt(o.deny), 0n)) | os.reduce((n, o) => n | BigInt(o.allow), 0n);
    return at(at(VIEW | SEND | THREADS, [on(ID.guild)].filter(Boolean)), names.map(n => on(ROLE[n] || n)).filter(Boolean));
  };
  w.fail = (method, path) => (path.startsWith(`/channels/${CH.ranks}/permissions`) ? 403 : 0);
  const from = w.calls.length;
  let r = await run();
  assert.ok(w.calls.length - from < 50, `${w.calls.length - from} requests`);
  for (let n = 0; n < 3 && /once more/.test(r.content); n++) r = await run();
  assert.match(r.content, new RegExp(`Members can write in <#${CH.baro}>[^\\n]*for my role`), 'it doesn’t lock itself out');
  assert.match(r.content, new RegExp(`still write in <#${CH.ranks}>`));
  for (const name of ['info', 'welcome', 'announcements', 'sortie', 'dailies', 'alerts-setup', 'lfg-roles', 'fissures']) {
    const id = w.channels[name];
    assert.equal(can(id, 'Member') & (SEND | THREADS), 0n, `#${name}: members only read`);
    assert.equal(can(id) & (SEND | THREADS), 0n, `#${name}: so do newcomers`);
    assert.ok(can(id, 'Member') & VIEW, `#${name}: and they still see it`);
    if (name !== 'announcements') assert.ok(can(id, bot) & SEND, `#${name}: the bot can post`);
  }
  assert.ok(can(CH.sortie, 'Member', ID.officer) & SEND, 'a role allowed by hand keeps writing');
  assert.ok(can(CH.lfg, 'Member') & SEND, 'people talk in #lfg');
  w.fail = null;
  w.perms[CH.baro] = [allow(bot, VIEW | SEND)];
  await run();
  const writes = w.calls.filter(c => c.path.includes('/permissions/')).length;
  r = await run();
  assert.match(r.content, /already there/);
  assert.doesNotMatch(r.content, /write in/);
  assert.equal(w.calls.filter(c => c.path.includes('/permissions/')).length, writes, 'nothing left to change');
  assert.match(all(w.posts('info')[0]), /wf\.foxesvx\.dev\/#\/live[\s\S]*Open Framedex/);
});

test('/wish keeps a list per person', async () => {
  const wish = (sub, value, who) => ask(command('wish', [{ type: 1, name: sub, options: value ? opt('relic', value) : [] }], member(who)));
  assert.match((await wish('list')).content, /empty/);
  assert.match((await wish('add', 'axi-a21-relic')).content, /Added Axi A21/);
  assert.match((await wish('add', 'axi a21')).content, /already/);
  await wish('add', 'lith g1');
  const list = await wish('list');
  assert.ok(list.private && /Axi A21/.test(list.content) && /Lith G1/.test(list.content));
  assert.match((await wish('list', null, ID.other)).content, /empty/);
  assert.equal((await ask(typing('wish', [{ type: 1, name: 'remove', options: typed('relic', '') }]))).choices.length, 2);
  assert.match((await wish('remove', 'axi-a21-relic')).content, /Removed/);
  assert.doesNotMatch((await wish('list')).content, /Axi A21/);
});

test('a failed command says so, and buttons from old versions don’t break', async () => {
  w.fail = (method, path) => (path.startsWith('/channels/') ? 500 : 0);
  assert.match((await ask(command('lfg', [...opt('type', 'Help'), ...opt('mission', 'x')]))).content, /didn’t work/);
  w.fail = null;
  assert.match((await ask(click('gone:1'))).content, /no longer works/);
  assert.match((await ask({ ...command('farm'), member: undefined, user: { id: ID.user } })).content, /clan server/);
});
