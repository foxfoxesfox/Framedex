// Reactions become roles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CH, ID, KV, ROLE, env, world } from './helpers.mjs';
import worker from '../src/index.js';
import { PICKS } from '../src/picks.js';

const LFG_MSG = '930000000000000901', ALERT_MSG = '930000000000000902';
async function start(members) {
  const w = world(), kv = new KV(), e = env(kv);
  w.messages.set(LFG_MSG, { id: LFG_MSG, channel: CH['lfg-roles'], content: 'x' });
  w.messages.set(ALERT_MSG, { id: ALERT_MSG, channel: CH['alerts-setup'], content: 'x' });
  await kv.put('panels', JSON.stringify({ lfg: { channel: CH['lfg-roles'], id: LFG_MSG }, alerts: { channel: CH['alerts-setup'], id: ALERT_MSG } }));
  for (const [id, picks] of [[LFG_MSG, PICKS.lfg], [ALERT_MSG, PICKS.alerts]]) w.reacted[id] = Object.fromEntries(picks.map(p => [p.emoji, new Set([ID.app])]));
  w.members = Object.entries(members).map(([id, names]) => ({ user: { id }, roles: names.map(n => ROLE[n]) }));
  const run = async () => { const waits = [], from = w.calls.length; await worker.scheduled({ cron: '* * * * *' }, e, { waitUntil: p => waits.push(p) }); await Promise.all(waits); return w.calls.slice(from); };
  const emoji = role => [...PICKS.lfg, ...PICKS.alerts].find(p => p.role === role).emoji;
  const who = role => w.reacted[PICKS.lfg.some(p => p.role === role) ? LFG_MSG : ALERT_MSG][emoji(role)];
  const names = id => w.members.find(m => m.user.id === id).roles.map(r => Object.keys(ROLE).find(n => ROLE[n] === r)).sort().join();
  await run();
  return { w, kv, e, run, who, names };
}

test('every pick has its own emoji and role', () => {
  for (const picks of Object.values(PICKS)) assert.equal(new Set(picks.map(p => p.emoji)).size, picks.length);
  for (const { emoji, role } of [...PICKS.lfg, ...PICKS.alerts]) assert.ok(ROLE[role] && !emoji.includes('\ufe0f'), `${emoji}: Discord may return it without its variation mark`);
});

test('a reaction gives the role, taking it back removes it, and nothing is posted', async () => {
  const { w, kv, run, who, names } = await start({ 11: ['Member', 'Ranger'], 12: ['Aeon'], 13: ['Member'] });
  who('LFG Relics').add('11'); who('Steel Path').add('11'); who('LFG Relics').add('12');
  const messages = w.messages.size, writes = kv.writes;
  await run();
  assert.equal(names('11'), 'LFG Relics,Member,Ranger,Steel Path', 'the Steel Path alert, not the squad with the same emoji');
  assert.equal(names('12'), 'Aeon,LFG Relics', 'officers don’t need Member');
  assert.equal(names('13'), 'Member');
  who('LFG Relics').delete('11');
  await run();
  assert.equal(names('11'), 'Member,Ranger,Steel Path');
  assert.equal(names('12'), 'Aeon,LFG Relics');
  assert.equal(w.messages.size, messages);
  assert.equal(kv.writes, writes, 'nothing stored');
  assert.ok(!(await run()).some(c => c.method !== 'GET'), 'no change, nothing to do');
});

test('a click during the minute is picked up without waiting for the next run', async () => {
  const { w, run, who, names } = await start({ 11: ['Member'] });
  let looks = 0;
  w.fail = (method, path) => { if (path.endsWith(LFG_MSG) && ++looks === 4) who('LFG Bosses').add('11'); return 0; };
  const calls = await run();
  assert.equal(names('11'), 'LFG Bosses,Member');
  assert.ok(calls.length < 30, String(calls.length));
});

test('only members get in, and lost reactions take nothing away', async () => {
  const { w, run, who, names } = await start({ 11: ['Guest'], 12: ['Member'], 13: ['Guest', 'LFG Help'] });
  for (const id of ['11', '12', '13']) who('LFG Help').add(id);
  await run();
  assert.deepEqual(['11', '12', '13'].map(names), ['Guest', 'LFG Help,Member', 'Guest']);
  w.reacted[LFG_MSG] = {}; // someone cleared all reactions
  await run();
  assert.equal(names('12'), 'LFG Help,Member');
  w.messages.delete(LFG_MSG);
  who('Baro').add('12');
  await run();
  assert.equal(names('12'), 'Baro,LFG Help,Member', 'a deleted message doesn’t stop the other one');
});

test('a big clan stays inside the free plan and is finished over a few runs', async () => {
  const people = Object.fromEntries(Array.from({ length: 150 }, (_, n) => [String(1000 + n), ['Member']]));
  const { w, run, who } = await start(people);
  for (const id of Object.keys(people)) { who('LFG Relics').add(id); who('Baro').add(id); }
  let runs = 0;
  while (w.members.some(m => m.roles.length < 3)) { const calls = await run(); assert.ok(calls.length <= 45, String(calls.length)); assert.ok(++runs < 12, 'finishes'); }
  const all = [...PICKS.lfg, ...PICKS.alerts];
  for (const p of all) who(p.role).add('1000');
  const quiet = await run(), again = await run();
  assert.ok(quiet.length <= 45 && again.length <= 45);
  assert.equal(new Set(w.members[0].roles).size, 1 + all.length);
});
