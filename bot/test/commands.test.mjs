import test from 'node:test';
import assert from 'node:assert/strict';
import { CH, ID, KV, NOW, ROLE, checkMessage, click, command, env, form, member, otherKey, request, sample, send, setTime, typing, world } from './helpers.mjs';
import worker from '../src/index.js';
import { baroEmbed, item, relic, price } from '../src/commands.js';
import { items, priced } from '../src/framedex.js';
import { LFG, RANKS } from '../config.js';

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
  assert.match(all(await ask(command('farm', [{ name: 'refinement', type: 4, value: 3 }, { name: 'squad', type: 4, value: 4 }, { name: 'value', type: 3, value: 'ducats' }]))), /Average ducats per Radiant opening, taking the best of a squad of 4/);
  assert.match(all(await ask(command('item', opt('name', 'orokin cell')))), /Any enemy on .* can drop it.*Best places to farm.*Warframe Wiki/);
  const p = await ask(command('price', opt('name', 'rhino prime')));
  assert.equal(p.embeds[0].title, 'Rhino Prime Set');
  assert.match(all(p), /usually/i);
  assert.match(all(await ask(command('price', opt('name', 'rhino prime chassis')))), /ducats/);
  assert.match((await ask(command('price', opt('name', 'primed flow')))).content, /no daily average/);
  assert.match(all(await ask(command('baro'))), /Arrives <t:\d+:R>/);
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
  assert.match(all(await ask(command('farm'))), /by value only/);
  assert.match((await ask(command('baro'))).content, /doesn’t show Baro/);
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
  assert.ok(r.private && r.content.includes(CH['lfg-bosses']));
  const [post] = w.posts('lfg-bosses');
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

const roleCalls = () => w.calls.filter(c => c.path.includes('/roles/'));
const last = () => { const c = roleCalls().at(-1); return `${c.method} ${c.path.split('/').at(-1)}`; };

test('/roles is for officers and posts the alert buttons', async () => {
  assert.match((await ask(command('roles'))).content, /Only Aeon or Emanator/);
  const panel = await ask(command('roles', [], member(ID.user, [ID.officer])));
  assert.deepEqual(panel.components.flatMap(x => x.components).map(b => b.label), ['Baro', 'Sortie', 'Archon Hunt', 'Arbitration', 'Steel Path', 'My picks']);
  assert.ok((await ask(command('roles', [], { ...member(), permissions: '8' }))).embeds, 'server admins too');
});

test('one click turns a squad or an alert on or off, and posts nothing', async () => {
  const quiet = async (id, has, call, why) => {
    const said = w.replies.length + w.told.length;
    assert.equal((await ask(click(id, member(ID.user, has)))).type, 6, 'the panel stays as it is');
    assert.equal(w.replies.length + w.told.length, said, 'no message');
    assert.equal(last(), call, why);
  };
  await quiet('role:LFG Relics', [ROLE['LFG Bosses'], ROLE.Baro], `PUT ${ROLE['LFG Relics']}`);
  await quiet('role:LFG Relics', [ROLE['LFG Relics']], `DELETE ${ROLE['LFG Relics']}`);
  await quiet('role:Steel Path', [ROLE.Baro, ROLE['LFG Steel Path']], `PUT ${ROLE['Steel Path']}`, 'the alert, not the squad of the same name');
  await quiet('role:Baro', [ROLE.Baro], `DELETE ${ROLE.Baro}`);

  const before = roleCalls().length;
  for (const bad of ['role:Emanator', 'role:Aeon', 'role:Trailblazer', 'role:Member', 'role:Guest', 'role:LFG', 'role:constructor']) await ask(click(bad));
  assert.equal(roleCalls().length, before, 'no other role can be given out');
});

test('a click that didn’t work says so privately, without touching the panel', async () => {
  for (const [status, says] of [[403, /drag my role above/], [500, /didn’t work/]]) {
    w.fail = (method, path) => (path.includes('/members/') ? status : 0);
    const replies = w.replies.length;
    await ask(click('role:Baro'));
    assert.match(w.told.at(-1).content, says);
    assert.equal(w.told.at(-1).flags, 64);
    assert.equal(w.replies.length, replies);
  }
  w.fail = null;
});

test('My picks shows what’s on, privately, and removes itself', async () => {
  const removed = () => w.calls.filter(c => c.method === 'DELETE' && c.path.endsWith('/messages/@original')).length, start = removed();
  const who = member(ID.user, [ROLE['LFG Relics'], ROLE.Baro, ROLE['Steel Path']]);
  const squads = await ask(click('mine:lfg', who)), alerts = await ask(click('mine:alerts', who));
  assert.ok(squads.private && alerts.private);
  assert.match(squads.content, /✅ Relics/);
  assert.equal(squads.content.match(/✅/g).length, 1);
  assert.match(alerts.content, /✅ Baro\n⬜ Sortie[\s\S]*✅ Steel Path$/);
  assert.equal(removed(), start + 2);
  await ask(command('item', opt('name', 'rhino-prime')));
  assert.equal(removed(), start + 2, 'other replies stay');
});

test('joining: a form, then Approve or Reject by an officer', async () => {
  const who = { ...member(ID.third), user: { id: ID.third, username: 'new_*tenno*' } }, officer = member(ID.user, [ID.officer]);
  const roleCalls = () => w.calls.filter(c => c.path.includes('/roles/')).map(c => `${c.method} ${c.path.split('/').at(-1)}`);
  const modal = await ask(click('join:apply', who));
  assert.equal(modal.type, 9);
  assert.deepEqual(modal.components.map(c => c.component.type), [4, 4, 22]);
  assert.ok(modal.title.length <= 45 && modal.components.every(c => c.label.length <= 45 && (c.description || '').length <= 100));
  assert.match((await ask(form({ name: 'Tenno', note: '', rules: [] }, who))).content, /agree to the rules/);
  assert.equal(w.posts('applications').length, 0);

  assert.match((await ask(form({ name: 'Excal @everyone', note: 'x'.repeat(300), rules: ['yes'] }, who))).content, /^Sent/);
  assert.match((await ask(form({ name: 'Again', note: '', rules: ['yes'] }, who))).content, /application is in/, 'one at a time');
  const [post] = w.posts('applications');
  assert.deepEqual(post.allowed_mentions, { parse: [] });
  assert.equal(post.embeds[0].fields[0].value, 'Excal \\@everyone');
  const press = (m, label, by) => ask(click(m.components[0].components.find(b => b.label.startsWith(label)).custom_id, by, m));

  const before = roleCalls().length, denied = await press(post, 'Approve', member(ID.other));
  assert.ok(denied.private && /Only Aeon or Emanator/.test(denied.content));
  assert.equal(roleCalls().length, before, 'nobody else can let people in');

  const rejected = await press(post, 'Reject', officer);
  assert.equal(rejected.type, 6);
  assert.deepEqual(roleCalls().slice(-2), [`PUT ${ROLE.Guest}`, `DELETE ${ROLE.Member}`]);
  assert.match(all(rejected), /Rejected by/);
  assert.match((await ask(click('join:apply', who))).content, /wasn’t approved/);

  const approved = await press({ ...post, ...rejected }, 'Approve after all', officer);
  assert.deepEqual(roleCalls().slice(-3), [`PUT ${ROLE.Member}`, `PUT ${ROLE.Trailblazer}`, `DELETE ${ROLE.Guest}`]);
  assert.deepEqual(approved.components, []);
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
  w.channels = { welcome: '970000000000000001', baro: '970000000000000002', fissures: '970000000000000003', 'sortie-archon': old };
  w.roles = [mine, { id: ID.officer, name: 'Emanator', position: 9 }, { id: ROLE.Member, name: 'Member', position: 5 }, ...['Baro', 'Steel Path', 'Arbitration', 'LFG'].map((name, k) => ({ id: `98000000000000000${k}`, name, position: 1 }))];

  assert.match((await run({}, member(ID.user, [ID.officer]))).content, /Only server admins/);
  assert.match((await run({ app_permissions: '1024' })).content, /Manage Channels/);
  assert.ok(!w.calls.some(c => c.method !== 'GET' && !c.path.startsWith('/webhooks/')), 'nothing touched yet');

  w.notify = 0; // the server default is "All Messages"
  const start = w.calls.length, r = await run();
  assert.match(r.content, /Only @mentions/);
  w.notify = 1;
  assert.ok(w.calls.length - start < 45, `${w.calls.length - start} requests; the free plan allows 50`);
  assert.ok(r.private && /renamed from #sortie-archon/.test(r.content), r.content);
  assert.match(r.content, /can’t give out Member[^.]* yet/);
  assert.match(r.content, /There’s no Aeon role/);
  assert.ok(!w.roles.some(x => x.name === 'Aeon'), 'a rank with power is never created');
  assert.match(r.content, /once more to add the ranks/);
  assert.equal(w.channels.sortie, old);
  const get = name => w.extra.find(c => c.name === name);
  const can = (c, id) => { const o = c.permission_overwrites.find(x => x.id === id); return { view: !!(o?.allow & 1024), hidden: !!(o?.deny & 1024), send: !!(o?.allow & 2048) }; };
  for (const name of ['alerts-setup', 'archon-hunt', 'arbitration']) assert.deepEqual(get(name).permission_overwrites, alerts, 'same access as the other alerts');
  for (const k of LFG) {
    const c = get(k.channel), role = w.roles.find(x => x.name === k.role);
    assert.equal(role.permissions, '0');
    assert.ok(can(c, ID.guild).hidden && can(c, role.id).view && can(c, role.id).send && can(c, ID.app).send, k.channel);
    assert.equal(c.permission_overwrites.length, 3, 'nobody else gets in');
  }
  assert.ok(can(get('lfg-roles'), ROLE.Member).view && !can(get('lfg-roles'), ROLE.Member).send);
  assert.ok(can(get('applications'), ID.guild).hidden && can(get('applications'), ID.officer).view && !can(get('applications'), ROLE.Member).view);
  assert.deepEqual(w.posts('lfg-roles')[0].components.map(x => x.components.length), [5, 4]);
  assert.deepEqual(w.posts('alerts-setup')[0].components.map(x => x.components.length), [5, 1]);
  assert.equal(get('alerts-setup').parent_id, w.parent);
  const guide = w.posts('ranks')[0].embeds[0].description;
  assert.match(guide, /\*\*Guest\*\* · where everyone starts[\s\S]*\*\*Ranger\*\* · 6 months[\s\S]*\*\*Memokeeper\*\* · 1 year [\s\S]*\*\*Navigator\*\* · 2 years[\s\S]*\*\*Pathstrider\*\* · 3 years[\s\S]*\*\*Emanator\*\* · chosen by the Aeon\n\*\*Aeon\*\* · the clan’s founder/);
  assert.deepEqual(get('ranks').permission_overwrites.map(o => [o.id, o.allow, o.deny]), [[ID.guild, '0', '2048'], [ID.app, '19456', '0']], 'everyone reads, only the bot writes');
  assert.match(all(w.posts('welcome')[0]), /Apply to join/);

  // the second run adds the ranks: titles only, in order, right under the bot's own role
  Object.assign(mine, { position: 60 });
  w.roles.find(x => x.name === 'Emanator').position = 90;
  assert.match((await run()).content, /@Arbiter.*@Guest/);
  const by = name => w.roles.find(x => x.name === name), titles = RANKS.slice(2);
  for (const { name, color } of titles) assert.deepEqual([by(name).permissions, by(name).color, by(name).hoist, by(name).mentionable], ['0', color, true, false]);
  const sorted = w.roles.filter(x => x.position < 60).sort((a, b) => b.position - a.position).map(x => x.name);
  assert.deepEqual(sorted.slice(0, titles.length), titles.map(t => t.name));
  assert.equal(sorted[titles.length], 'Member');
  assert.ok(!w.calls.some(c => c.method === 'PATCH' && c.path.endsWith('/roles') && c.body.some(x => x.id === mine.id || x.id === ID.officer)), 'roles above the bot are left alone');

  // #welcome is read-only until someone lets the bot post there
  w.fail = (method, path) => (path.startsWith(`/channels/${w.channels.welcome}/messages`) ? 403 : 0);
  assert.match((await run()).content, new RegExp(`can’t post in <#${w.channels.welcome}>[^\\n]*Send Messages`));
  w.fail = null;

  w.roles.push({ id: ROLE.Aeon, name: 'Aeon', position: 95 });
  const counts = () => [w.extra.length, w.roles.length, w.posts('welcome').length, w.posts('lfg-roles').length, w.posts('alerts-setup').length], was = counts(), again = await run();
  assert.match(again.content, /already there[\s\S]*Nothing left to do/);
  assert.deepEqual(counts(), was);

  // its own older messages go; other people's, and its messages in other channels, stay
  const add = (id, channel, author) => w.messages.set(id, { id, channel, content: 'old', author: { id: author } }), room = get('lfg-roles').id;
  for (let n = 0; n < 12; n++) add(`77${n}`, room, ID.app);
  add('780', room, ID.user); add('781', get('lfg-relics').id, ID.app); add('782', w.channels.welcome, ID.user);
  const from = w.calls.length;
  assert.match((await run()).content, /clean-up of 10 old messages[\s\S]*Run `\/setup` again/);
  assert.ok(w.calls.length - from < 45);
  assert.match((await run()).content, /clean-up of 2 old messages/);
  assert.deepEqual(['780', '781', '782'].map(id => w.messages.has(id)), [true, true, true]);
  assert.equal(w.posts('lfg-roles').length, 2, 'the panel and the other person’s message');
  assert.equal(w.posts('welcome').length, 2);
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
