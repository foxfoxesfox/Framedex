// /setup: creates the channels and roles named in config.js and posts the bot's standing messages.
// Safe to run again: it only adds what's missing and updates its own messages and roles. The only thing it deletes
// is its own older messages in the channels where those stand.
import { CHANNELS, CONTRIBUTIONS, GUEST_ROLE, LFG, LFG_COLOR, MEMBER_ROLE, OFFICER_ROLES, PING_COLOR, PING_ROLES, RANKS, READ_ONLY, RULES, SITE, STAFF_NOTES, START_RANK, TOPICS } from '../config.js';
import { norm } from './framedex.js';
import { EPHEMERAL, fit, getApp, getSetup, isAdmin, rest as send } from './discord.js';
import { PICKS, reactionPath } from './picks.js';
import { span } from './ranks.js';
import { staffOpen } from './staff.js';

const MAX = 45; // the free plan allows 50 requests per run
const VIEW = 1 << 10, SEND = 1 << 11, EMBED = 1 << 14, MANAGE_CHANNELS = 1n << 4n;
const WRITE = 1n << 11n | 1n << 35n | 1n << 36n | 1n << 38n; // messages, new threads, and messages in threads
const say = content => ({ content, flags: EPHEMERAL });
const button = (custom_id, label, style = 2) => ({ type: 2, custom_id, label, style });
// Discord allows five buttons in a row
const rows = list => Array.from({ length: Math.ceil(list.length / 5) }, (_, n) => ({ type: 1, components: list.slice(n * 5, n * 5 + 5) }));

const pickList = list => list.map(({ emoji, name, what }) => `${emoji} **${name}** · ${what}`).join('\n');
const lfgPanel = () => ({
  embeds: [{ title: 'Find a squad', color: LFG_COLOR, description: `React to get pinged in #${CHANNELS.lfg}. Click again to stop.\n\n${pickList(LFG)}\n\nNeed people? \`LF3 Archon Hunt @LFG Weeklies\` in #${CHANNELS.lfg}, or \`/lfg\`` }],
  components: [], // older versions had buttons
});
const alertsPanel = () => ({
  embeds: [{ title: 'Pings', color: PING_COLOR, description: `React to get pinged. Click again to stop.\n\n${pickList(Object.entries(PING_ROLES).map(([name, p]) => ({ name, ...p })))}` }],
  components: [],
});
// lowest rank first, the way people climb them
const howTo = r => (r.staff ? r.staff.what + (r.staff.months ? `, ${span(r.staff.months)} or more` : '') : r.name === GUEST_ROLE ? 'not approved yet' : r.name === START_RANK ? 'approved, opens the clan channels' : span(r.months));
const rankList = staff => RANKS.filter(r => !!r.staff === staff).toReversed().map(r => `**${r.name}** · ${howTo(r)}`).join('\n');
export const ranksPanel = open => ({
  embeds: [{ title: 'Ranks', color: RANKS[0].color, description: [
    rankList(false), '\nAll ranks besides staff are purely cosmetic.',
    `\n**Staff**\n${rankList(true)}\n${open ? STAFF_NOTES.open : STAFF_NOTES.closed}`,
    `\n**Contributions count too**\n${CONTRIBUTIONS.map(c => `- ${c}`).join('\n')}`,
    '\nTime counts from the day you joined this Discord server. Leaving resets it.\nYou’ll get a DM when you can apply. An officer decides.',
  ].join('\n') }],
  components: rows([button('rank:me', 'My rank and days', 1), button('rank:apply', 'Apply for promotion', 3), ...(open ? [button('staff:apply', 'Apply for staff')] : [])]),
});
export const joinPanel = () => ({
  embeds: [{ title: 'Planarcadia', color: 0xff3d8b, description: `**Rules**\n${RULES.map((r, n) => `${n + 1}. ${r}`).join('\n')}\n\nYou start as ${GUEST_ROLE}. Apply with your Warframe name to become ${START_RANK}, which opens the clan channels. You’ll get a DM once an officer decides.\n\n[Framedex](${SITE}), our Warframe wiki` }],
  components: rows([button('join:apply', 'Apply to join', 3)]),
});

export const infoPanel = () => ({
  embeds: [{ title: 'Framedex', url: SITE, color: 0xb78cff, description: [
    'Our Warframe website',
    '',
    `**[Items](${SITE}/#/)** · how to get them, drops, prices`,
    `**[Live now](${SITE}/#/live)** · what’s on in the game`,
    `**[Farm now](${SITE}/#/farm)** · best relics to open`,
    `**[Wishlist](${SITE}/#/wishlist)** · keep track of what you want`,
    '',
    '**Other links**',
    '[Warframe Wiki](https://wiki.warframe.com) · official wiki',
    '[warframe.market](https://warframe.market) · player trading',
  ].join('\n') }],
  components: rows([{ type: 2, style: 5, label: 'Open Framedex', url: SITE }]),
});

// topics that earlier versions wrote, which may be replaced. Any other topic was written by a person and stays
const OLD_TOPICS = new Set(['Choose which alerts ping you', 'Limited-time alerts, and invasions with rare rewards', 'What Baro Ki’Teer sells, and when he’s back', 'Today’s Sortie and what it can give', 'This week’s Archon Hunt and its shard',
  'What you can do once a week: Teshin, the Circuit, Archimedeas and Nightwave', 'Day and night on the Plains of Eidolon, and the other open worlds', 'Every open Void Fissure, always up to date', 'Choose which squads you’re pinged for', 'Find people to play with', 'How to rank up in the clan']);

export async function buildServer(i, env) {
  if (!isAdmin(i.member)) return say('Only server admins can run this.');
  if (i.app_permissions && !(BigInt(i.app_permissions) & (MANAGE_CHANNELS | 8n))) {
    return say('I need one more permission to create channels. In Server Settings → Roles, open my role, turn on **Manage Channels** and save. Then run `/setup` again. You can turn it off afterwards.');
  }
  // counts what this run sends. It starts at 17 for the two look-ups of the server and the five standing messages
  let used = 17;
  const rest = (...args) => { used++; return send(...args); };
  const { guild } = await getSetup(env, true, true), app = await getApp(env);
  const [channels, roles] = await Promise.all([rest(env, 'GET', `/guilds/${guild}/channels`), rest(env, 'GET', `/guilds/${guild}/roles`)]);
  const made = [], problems = [];
  const step = async (what, fn) => { try { return await fn(); } catch (err) { console.error(what, err); problems.push(`${what}: ${err.message}`); return null; } };
  const role = name => roles.find(r => norm(r.name) === norm(name));
  const channel = (name, category = false) => channels.find(c => (category ? c.type === 4 : c.type === 0 || c.type === 5) && norm(c.name) === norm(name));

  // ranks that are only a title. The ones with power are never created here, because a new role of that name would get it
  const titles = RANKS.filter(r => !OFFICER_ROLES.includes(r.name)), newTitles = titles.filter(r => !role(r.name));
  const picks = [...Object.entries(PING_ROLES).map(([name, { was }]) => ({ name, was, color: PING_COLOR })), ...LFG.map(k => ({ name: k.role, color: LFG_COLOR }))];
  // roles from older versions get their new name and a colour. A colour someone chose by hand stays
  let coloured = 0;
  for (const { name, was, color } of picks) {
    const r = role(name) || (was && role(was)), change = r && { ...(norm(r.name) !== norm(name) && { name }), ...(!r.color && { color }) };
    if (!r || !Object.keys(change).length) continue;
    await step(`@${r.name}`, async () => {
      await rest(env, 'PATCH', `/guilds/${guild}/roles/${r.id}`, change);
      if (change.name) made.push(`@${name} (renamed from @${r.name})`);
      if (change.color) coloured++;
      Object.assign(r, change);
    });
  }
  if (coloured) made.push(`a colour for ${coloured} ${coloured === 1 ? 'role' : 'roles'}`);
  const missing = picks.filter(r => !role(r.name)).map(({ name, color }) => ({ name, color, mentionable: true }));
  // a brand-new server needs so much that the ranks wait for a second run: the free plan allows 50 requests at a time
  const later = newTitles.length && missing.length > 6;
  if (later) problems.push('That was a lot to create at once. Run `/setup` once more to add the ranks.');
  else missing.push(...newTitles.map(r => ({ ...r, hoist: true, mentionable: false })));
  for (const more of missing) {
    await step(`@${more.name}`, async () => { roles.push(await rest(env, 'POST', `/guilds/${guild}/roles`, { ...more, permissions: '0' })); made.push(`@${more.name}`); });
  }
  for (const name of OFFICER_ROLES) if (!role(name)) problems.push(`There’s no ${name} role. Rename the one your officers have in Server Settings → Roles, so I know who can approve people.`);
  // new roles start at the bottom, and Discord doesn't let the bot move them all up. A name takes the colour of its highest role
  if (newTitles.length && !later) problems.push(`So names show their rank’s colour, open Server Settings → Roles and drag the ranks to just above ${MEMBER_ROLE}, in this order: ${titles.map(r => r.name).join(', ')}.`);

  const allow = (id, type, yes, no = 0) => ({ id, type, allow: String(yes), deny: String(no) });
  const me = allow(app.id, 1, VIEW | SEND | EMBED);
  const everyone = no => allow(guild, 0, 0, no);
  const officers = yes => OFFICER_ROLES.map(role).filter(Boolean).map(r => allow(r.id, 0, yes));
  const create = async (name, more, type = 0) => channel(name, type === 4) || step(type === 4 ? `${name} category` : `#${name}`, async () => {
    const c = await rest(env, 'POST', `/guilds/${guild}/channels`, { name, type, ...more });
    channels.push(c);
    made.push(type === 4 ? `the ${name} category` : `#${name}`);
    return c;
  });

  // channels from older versions get their new name. The others join #sortie in its category, with its permissions
  // (with its topic in the same edit, because Discord allows only two per channel in 10 minutes)
  for (const [key, was] of [['sortie', 'sortie-archon'], ['weekly', 'weekly-reset']]) {
    const name = CHANNELS[key], old = !channel(name) && channel(was);
    if (old) await step(`#${was}`, async () => {
      const change = { name, ...((!old.topic || OLD_TOPICS.has(old.topic)) && { topic: TOPICS[key] }) };
      Object.assign(old, change, await rest(env, 'PATCH', `/channels/${old.id}`, change));
      made.push(`#${name} (renamed from #${was})`);
    });
  }
  const parent_id = (channel(CHANNELS.sortie) || channel(CHANNELS.baro) || channel(CHANNELS.fissures))?.parent_id;
  if (parent_id) {
    for (const name of ['alertsSetup', 'sortie', 'archon', 'arbitration', 'daily', 'weekly', 'missions', 'worlds'].map(k => CHANNELS[k])) {
      const had = channel(name), c = await create(name, { parent_id, ...(name === CHANNELS.alertsSetup && { position: 0 }) }); // choosing comes first in the list
      if (!had && c && !c.permission_overwrites?.length) problems.push(`#${name} didn’t take over its category’s permissions. Open its settings → Permissions → Sync Now.`);
    }
  } else problems.push('I can’t see the Alerts category, so I didn’t add alert channels. Give my role View Channel there.');

  // squads: members read #lfg-roles and pick there. #lfg itself is made by hand, since the bot can’t tell a missing channel from a hidden one
  const member = role(MEMBER_ROLE);
  if (!member) problems.push(`There’s no ${MEMBER_ROLE} role, so I left out #${CHANNELS.lfgRoles}.`);
  else {
    const category = await create('LFG', { permission_overwrites: [everyone(VIEW | SEND), me] }, 4);
    if (category) {
      await create(CHANNELS.lfgRoles, { parent_id: category.id, permission_overwrites: [everyone(VIEW | SEND), allow(member.id, 0, VIEW), ...officers(VIEW), me] });
    }
  }

  if (!channel(CHANNELS.lfg)) problems.push(`I can’t see #${CHANNELS.lfg}. Open its settings → Permissions, add my role, and allow **View Channel**, **Send Messages** and **Embed Links**. If it doesn’t exist yet, create it first. Then run \`/setup\` again.`);

  // the links and the rank guide sit with #welcome: everyone reads them, only the bot writes
  for (const name of [CHANNELS.info, CHANNELS.ranks].filter(n => !channel(n))) {
    try {
      const c = await rest(env, 'POST', `/guilds/${guild}/channels`, { name, type: 0, parent_id: channel(CHANNELS.welcome)?.parent_id || undefined, permission_overwrites: [everyone(SEND), me] });
      channels.push(c);
      made.push(`#${name}`);
    } catch (err) {
      // 403: a category where the bot may not write, like the one #welcome is in
      problems.push(err.status !== 403 ? `#${name}: ${err.message}` : `I’m not allowed to add #${name} next to #${CHANNELS.welcome}. Right-click #${CHANNELS.welcome} → **Duplicate Channel**, name it ${name}, and run \`/setup\` again.`);
    }
  }

  // applications: officers only. The Staff category is hidden from the bot, so this may land outside it
  await create(CHANNELS.applications, { parent_id: channel('Staff', true)?.id, permission_overwrites: [everyone(VIEW), ...officers(VIEW | SEND), me] });
  if (!channel(CHANNELS.welcome)) problems.push(`I can’t see #${CHANNELS.welcome}, so I didn’t post the application button.`);

  const setup = await getSetup(env, true, true), panels = (await env.KV.get('panels', 'json')) || {};
  const reactions = {};
  for (const [key, id, message] of [['join', setup.channels.welcome, joinPanel()], ['lfg', setup.channels.lfgRoles, lfgPanel()], ['alerts', setup.channels.alertsSetup, alertsPanel()], ['ranks', setup.channels.ranks, ranksPanel(await staffOpen(env))], ['info', setup.channels.info, infoPanel()]]) {
    if (id) await step(`Message in <#${id}>`, async () => {
      try { [panels[key], reactions[key]] = await post(env, id, panels[key], message); } catch (err) {
        if (err.status !== 403) throw err; // a read-only channel, like #welcome: an admin has to let the bot in
        problems.push(`I can’t post in <#${id}>. Open its settings → Permissions, add my role, allow **Send Messages**, and run \`/setup\` again.`);
      }
    });
  }
  await env.KV.put('panels', JSON.stringify(panels));
  // on a run that creates a lot, the emoji and the clean-up wait for the next one, because of the 50 requests
  if (made.length >= 12) { if (!later) problems.push('That was a lot to create at once. Run `/setup` once more to add the emoji.'); } else {
    // the emoji people click. Discord allows about four new ones a second
    for (const [key, picks] of Object.entries(PICKS)) {
      const mine = (reactions[key] || []).filter(r => r.me).map(r => r.emoji.name), missing = reactions[key] ? picks.filter(p => !mine.includes(p.emoji)) : [];
      const dropped = mine.filter(emoji => !picks.some(p => p.emoji === emoji)); // from before an emoji was changed
      try {
        for (const emoji of dropped) await rest(env, 'DELETE', `${reactionPath(panels[key], emoji)}/@me`);
        for (const { emoji } of missing) {
          await rest(env, 'PUT', `${reactionPath(panels[key], emoji)}/@me`);
          await new Promise(r => setTimeout(r, env.WAIT ?? 300));
        }
      } catch (err) {
        problems.push(err.status === 403 ? `I can’t add the emoji in <#${panels[key].channel}>. Open its settings → Permissions, add my role, allow **Add Reactions** and **Read Message History**, and run \`/setup\` again.` : `Emoji in <#${panels[key].channel}>: ${err.message}`);
      }
    }
    // older copies of those messages
    const old = [];
    for (const { channel, id } of Object.values(panels)) {
      const list = await step(`Old messages in <#${channel}>`, () => rest(env, 'GET', `/channels/${channel}/messages?limit=50`));
      old.push(...(list || []).filter(m => m.author.id === app.id && m.id !== id).map(m => `/channels/${channel}/messages/${m.id}`));
    }
    let gone = 0;
    for (const path of old.slice(0, 10)) await step('Old message', async () => { await rest(env, 'DELETE', path); gone++; });
    if (gone) made.push(`a clean-up of ${gone} old ${gone === 1 ? 'message' : 'messages'}`);
    if (old.length > 10) problems.push('There are more old messages of mine. Run `/setup` again to remove them.');

    // reading only: what a newcomer or a member could still write there is closed for everyone. Roles that are allowed to write there still can
    const mask = r => BigInt(r?.permissions || 0) | BigInt(roles.find(x => x.id === guild)?.permissions || 0);
    const myRole = roles.find(r => r.tags?.bot_id === app.id)?.id;
    let locked = 0;
    for (const [name, c] of READ_ONLY.map(n => [n, channel(n)]).filter(([, c]) => c)) {
      const on = id => c.permission_overwrites?.find(o => o.id === id), all = on(guild), theirs = on(member?.id);
      const after = (can, o) => (can & ~BigInt(o?.deny || 0)) | BigInt(o?.allow || 0);
      const open = (after(mask(), all) | after(after(mask(member), all), theirs)) & WRITE;
      if (!open) continue;
      if (used >= MAX - 3) { problems.push('Run `/setup` once more to close the rest of the read-only channels.'); break; }
      // closing it for everyone must not shut the bot out of a channel it posts in
      const mine = [on(app.id), on(myRole)].some(o => BigInt(o?.allow || 0) & BigInt(SEND));
      if (open & BigInt(SEND) && !mine && Object.values(CHANNELS).includes(name)) { problems.push(`Members can write in <#${c.id}>. Open its settings → Permissions, allow **Send Messages** for my role and turn it off for @everyone.`); continue; }
      try {
        await rest(env, 'PUT', `/channels/${c.id}/permissions/${guild}`, { type: 0, allow: String(BigInt(all?.allow || 0) & ~WRITE), deny: String(BigInt(all?.deny || 0) | open) });
        if (BigInt(theirs?.allow || 0) & WRITE) await rest(env, 'PUT', `/channels/${c.id}/permissions/${member.id}`, { type: 0, allow: String(BigInt(theirs.allow) & ~WRITE), deny: String(theirs.deny || 0) });
        locked++;
      } catch (err) { problems.push(err.status === 403 ? `Members can still write in <#${c.id}>, and I’m not allowed to change that. Open its settings → Permissions → @everyone and turn off **Send Messages** and the thread permissions.` : `Permissions of <#${c.id}>: ${err.message}`); }
    }
    if (locked) made.push(`${locked} ${locked === 1 ? 'channel' : 'channels'} set to reading only`);

    // topics, for channels without one of their own. In a category where the bot may not manage channels it leaves them as they are
    let topics = 0;
    const bare = Object.entries(TOPICS).map(([key, topic]) => [channel(CHANNELS[key]), topic]).filter(([c]) => c && (!c.topic || OLD_TOPICS.has(c.topic)));
    for (const [c, topic] of bare) {
      if (used >= MAX - 2) { problems.push('Run `/setup` once more to add the rest of the channel topics.'); break; }
      try { await rest(env, 'PATCH', `/channels/${c.id}`, { topic }); topics++; } catch (err) { if (err.status !== 403) problems.push(`Topic of <#${c.id}>: ${err.message}`); }
    }
    if (topics) made.push(`a topic for ${topics} ${topics === 1 ? 'channel' : 'channels'}`);
  }

  // with "All Messages" as the server's default, an alert with sound would notify everyone instead of the people who chose it
  const server = await step('Notification settings', () => rest(env, 'GET', `/guilds/${guild}`));
  if (server?.default_message_notifications === 0) problems.push('Alert sounds would reach everyone. In Server Settings → Engagement, set Default Notification Settings to **Only @mentions**.');

  // Discord only lets a bot give out roles below its own
  const mine = roles.find(r => r.tags?.bot_id === app.id);
  const above = [MEMBER_ROLE, ...titles.map(r => r.name), ...Object.keys(PING_ROLES), ...LFG.map(k => k.role)].filter(n => mine && role(n)?.position > mine.position);
  if (above.length) problems.push(`I can’t give out ${above.join(', ')} yet. In Server Settings → Roles, drag my role above ${above.length === 1 ? 'it' : 'them'}, but keep it below ${OFFICER_ROLES.at(-1)}.`);

  return say(fit([
    made.length ? `**Done:** ${made.join(', ')}` : 'Everything was already there.',
    ...(problems.length ? ['', '**Still to do**', ...problems.map(p => `- ${p}`)] : ['Nothing left to do.']),
  ], 1900));
}

// /staff: opens or closes the staff applications, and changes #ranks to match
export async function staffSwitch(open, i, env) {
  if (!isAdmin(i.member)) return say('Only server admins can do this.');
  const { channels } = await getSetup(env), panels = (await env.KV.get('panels', 'json')) || {};
  if (!channels.ranks) return say(`I can’t see #${CHANNELS.ranks}. Run \`/setup\` first.`);
  [panels.ranks] = await post(env, channels.ranks, panels.ranks, ranksPanel(open));
  await env.KV.put('panels', JSON.stringify(panels));
  await env.KV.put('staff-open', open ? 'yes' : 'no');
  return say(open ? `Staff applications are open. <#${channels.ranks}> has the button now.` : 'Staff applications are closed. The ones already sent stay where they are.');
}

// one standing message per panel: changed in place, or posted again if someone deleted it. Also returns its reactions
async function post(env, channel, old, message) {
  if (old?.channel === channel) {
    try { return [old, (await send(env, 'PATCH', `/channels/${channel}/messages/${old.id}`, message)).reactions || []]; } catch (err) { if (err.status !== 404) throw err; }
  }
  return [{ channel, id: (await send(env, 'POST', `/channels/${channel}/messages`, { ...message, allowed_mentions: { parse: [] } })).id }, []];
}
