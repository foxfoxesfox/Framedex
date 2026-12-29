// /setup: creates the channels and roles named in config.js and posts the bot's standing messages.
// Safe to run again: it only adds what's missing and updates its own messages and roles. The only thing it deletes
// is its own older messages in the channels where those stand.
import { CHANNELS, CONTRIBUTIONS, GUEST_ROLE, LFG, LFG_COLOR, MEMBER_ROLE, OFFICER_ROLES, PING_COLOR, PING_ROLES, RANKS, RANK_ASK_DAYS, RULES, SITE, START_RANK, TOPICS } from '../config.js';
import { norm } from './framedex.js';
import { EPHEMERAL, fit, getApp, getSetup, isAdmin, rest as send } from './discord.js';
import { PICKS, reactionPath } from './picks.js';
import { span } from './ranks.js';

const MAX = 45; // the free plan allows 50 requests per run
const VIEW = 1 << 10, SEND = 1 << 11, EMBED = 1 << 14, MANAGE_CHANNELS = 1n << 4n;
const say = content => ({ content, flags: EPHEMERAL });
const button = (custom_id, label, style = 2) => ({ type: 2, custom_id, label, style });
// Discord allows five buttons in a row
const rows = list => Array.from({ length: Math.ceil(list.length / 5) }, (_, n) => ({ type: 1, components: list.slice(n * 5, n * 5 + 5) }));

const lfgPanel = () => ({
  embeds: [{ title: 'Find a squad', color: LFG_COLOR, description: `React with what you like to run. You’re pinged in #${CHANNELS.lfg} when someone needs people for it. Click it again to turn it off.\n\n${LFG.map(k => `${k.emoji} **${k.name}** · ${k.what}`).join('\n')}\n\nYour own picks stay highlighted. A change takes a few seconds.\n\n**Need people?** Tag the role in #${CHANNELS.lfg}, like \`LF3 Archon Hunt @LFG Weeklies\`, or use \`/lfg\`.` }],
  components: [], // older versions had buttons
});
const alertsPanel = () => ({
  embeds: [{ title: 'Alert pings', color: PING_COLOR, description: `Everyone can read the alert channels, and they stay silent. React to an alert to be pinged for it, and click it again to stop. Each one posts in the channel with its name.\n\n${Object.entries(PING_ROLES).map(([name, { emoji, what }]) => `${emoji} **${name}** · ${what}`).join('\n')}\n\nYour own picks stay highlighted. A change takes a few seconds.` }],
  components: [],
});
// lowest rank first, the way people climb them
const howTo = r => (r.name === GUEST_ROLE ? 'where everyone starts, until their application is approved' : r.name === START_RANK ? 'as soon as you’re approved'
  : r.months ? `${span(r.months)} in this server, plus contributions` : r === RANKS[0] ? 'the clan’s founder' : `chosen by the ${RANKS[0].name}`);
export const ranksPanel = () => ({
  embeds: [{ title: 'How to rank up', color: RANKS[0].color, description: `Ranks come from your time here and what you do for the clan. They’re the same in Discord and in Warframe.\n\n${RANKS.toReversed().map(r => `**${r.name}** · ${howTo(r)}`).join('\n')}\n\n**What counts as contributing**\n${CONTRIBUTIONS.map(c => `- ${c}`).join('\n')}\n\n**How it works**\nYou don’t have to ask. When you’ve been here long enough, the officers get a reminder and look at what you’ve contributed. If it’s not yet, they look again about ${RANK_ASK_DAYS} days later. Leaving the server starts your time over.` }],
});
export const joinPanel = () => ({
  embeds: [{ title: 'Welcome to Planarcadia', color: 0xff3d8b, description: `Insert coin, Tenno.\n\n**Rules**\n${RULES.map((r, n) => `${n + 1}. ${r}`).join('\n')}\n\n**Framedex**\nOur fan-made Warframe wiki and helper: ${SITE}\n\n**Joining**\nPress the button and tell us your Warframe name. An officer looks at every application, and I’ll message you when it’s decided. Once you’re approved the clan channels open, and \`/help\` shows you around.` }],
  components: rows([button('join:apply', 'Apply to join', 3)]),
});

export async function buildServer(i, env) {
  if (!isAdmin(i.member)) return say('Only server admins can run this.');
  if (i.app_permissions && !(BigInt(i.app_permissions) & (MANAGE_CHANNELS | 8n))) {
    return say('I need one more permission to create channels. In Server Settings → Roles, open my role, turn on **Manage Channels** and save. Then run `/setup` again. You can turn it off afterwards.');
  }
  // counts what this run sends. It starts at 15 for the two look-ups of the server and the four standing messages
  let used = 15;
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

  // alerts: the old shared channel becomes #sortie, and the other two join it in the same category, with its permissions
  const shared = !channel(CHANNELS.sortie) && channel('sortie-archon');
  if (shared) {
    await step('#sortie-archon', async () => {
      Object.assign(shared, await rest(env, 'PATCH', `/channels/${shared.id}`, { name: CHANNELS.sortie }));
      made.push(`#${CHANNELS.sortie} (renamed from #sortie-archon)`);
    });
  }
  const parent_id = (channel(CHANNELS.sortie) || channel(CHANNELS.baro) || channel(CHANNELS.fissures))?.parent_id;
  if (parent_id) {
    for (const name of ['alertsSetup', 'sortie', 'archon', 'arbitration', 'weekly', 'missions', 'worlds'].map(k => CHANNELS[k])) {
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

  // the rank guide sits with #welcome: everyone reads it, only the bot writes
  if (!channel(CHANNELS.ranks)) {
    try {
      const c = await rest(env, 'POST', `/guilds/${guild}/channels`, { name: CHANNELS.ranks, type: 0, parent_id: channel(CHANNELS.welcome)?.parent_id || undefined, permission_overwrites: [everyone(SEND), me] });
      channels.push(c);
      made.push(`#${CHANNELS.ranks}`);
    } catch (err) {
      // 403: a category where the bot may not write, like the one #welcome is in
      problems.push(err.status !== 403 ? `#${CHANNELS.ranks}: ${err.message}` : `I’m not allowed to add #${CHANNELS.ranks} next to #${CHANNELS.welcome}. Right-click #${CHANNELS.welcome} → **Duplicate Channel**, name it ${CHANNELS.ranks}, and run \`/setup\` again.`);
    }
  }

  // applications: officers only. The Staff category is hidden from the bot, so this may land outside it
  await create(CHANNELS.applications, { parent_id: channel('Staff', true)?.id, permission_overwrites: [everyone(VIEW), ...officers(VIEW | SEND), me] });
  if (!channel(CHANNELS.welcome)) problems.push(`I can’t see #${CHANNELS.welcome}, so I didn’t post the application button.`);

  const setup = await getSetup(env, true, true), panels = (await env.KV.get('panels', 'json')) || {};
  const reactions = {};
  for (const [key, id, message] of [['join', setup.channels.welcome, joinPanel()], ['lfg', setup.channels.lfgRoles, lfgPanel()], ['alerts', setup.channels.alertsSetup, alertsPanel()], ['ranks', setup.channels.ranks, ranksPanel()]]) {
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

    // topics, for channels that have none. In a category where the bot may not manage channels it leaves them as they are
    let topics = 0;
    const bare = Object.entries(TOPICS).map(([key, topic]) => [channel(CHANNELS[key]), topic]).filter(([c]) => c && !c.topic);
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

// one standing message per panel: changed in place, or posted again if someone deleted it. Also returns its reactions
async function post(env, channel, old, message) {
  if (old?.channel === channel) {
    try { return [old, (await send(env, 'PATCH', `/channels/${channel}/messages/${old.id}`, message)).reactions || []]; } catch (err) { if (err.status !== 404) throw err; }
  }
  return [{ channel, id: (await send(env, 'POST', `/channels/${channel}/messages`, { ...message, allowed_mentions: { parse: [] } })).id }, []];
}
