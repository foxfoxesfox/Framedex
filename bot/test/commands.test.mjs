import test from 'node:test';
import assert from 'node:assert/strict';
import { CH, ID, KV, NOW, ROLE, checkMessage, click, command, env, member, otherKey, request, sample, send, setTime, typing, world } from './helpers.mjs';
import worker from '../src/index.js';
import { baroEmbed, item, relic, price } from '../src/commands.js';
import { items, priced } from '../src/framedex.js';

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
  const r = await ask(command('lfg', [...opt('mission', 'Eidolons *3x3* <@&1>'), { name: 'slots', type: 4, value: 2 }]));
  assert.ok(r.private && r.content.includes(CH.lfg));
  const [post] = w.posts('lfg');
  assert.equal(post.content, `<@&${ROLE.LFG}>`);
  assert.deepEqual(post.allowed_mentions, { parse: [], roles: [ROLE.LFG] });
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

test('/roles is for Officers, and its buttons toggle only the ping roles', async () => {
  assert.match((await ask(command('roles'))).content, /Only Officers/);
  const panel = await ask(command('roles', [], member(ID.user, [ID.officer])));
  assert.deepEqual(panel.components[0].components.map(b => b.label), ['Baro', 'Steel Path', 'Arbitration', 'LFG']);
  assert.ok((await ask(command('roles', [], { ...member(), permissions: '8' }))).embeds, 'server admins too');
  const last = () => w.calls.filter(c => c.path.includes('/roles/')).at(-1);
  assert.match((await ask(click('role:Steel Path'))).content, /are on/);
  assert.deepEqual([last().method, last().path.endsWith(`/members/${ID.user}/roles/${ROLE['Steel Path']}`)], ['PUT', true]);
  assert.match((await ask(click('role:Baro', member(ID.user, [ROLE.Baro])))).content, /are off/);
  assert.equal(last().method, 'DELETE');
  const before = w.calls.filter(c => c.path.includes('/roles/')).length;
  for (const bad of ['role:Officer', 'role:Warlord', 'role:constructor']) await ask(click(bad));
  assert.equal(w.calls.filter(c => c.path.includes('/roles/')).length, before, 'no other role can be given out');
  w.fail = (method, path) => (path.includes('/members/') ? 403 : 0);
  assert.match((await ask(click('role:Baro'))).content, /drag my role above/);
  w.fail = null;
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
  assert.match((await ask(command('lfg', opt('mission', 'x')))).content, /didn’t work/);
  w.fail = null;
  assert.match((await ask(click('gone:1'))).content, /no longer works/);
  assert.match((await ask({ ...command('farm'), member: undefined, user: { id: ID.user } })).content, /clan server/);
});
