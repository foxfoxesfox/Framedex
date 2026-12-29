// Joining: a newcomer presses Apply in #welcome and fills in a form, and an officer approves or rejects it with one click.
import { CHANNELS, GUEST_ROLE, MEMBER_ROLE, OFFICER_ROLES, REAPPLY_HOURS, START_RANK } from '../config.js';
import { EPHEMERAL, escMd, getSetup, isOfficer, rest, ts } from './discord.js';

const say = content => ({ content, flags: EPHEMERAL });
const DAY = 86400, GREEN = 0x8be04e, GREY = 0x57506e, YELLOW = 0xffd23f;
const button = (custom_id, label, style) => ({ type: 2, custom_id, label, style });
const buttons = (user, rejected) => [{ type: 1, components: [button(`join:yes:${user}`, rejected ? 'Approve after all' : 'Approve', 3), ...(rejected ? [] : [button(`join:no:${user}`, 'Reject', 4)])] }];

// why this person can't apply right now, if they can't. Storage keeps one short-lived note per applicant
async function blocked(i, env) {
  const { roles } = await getSetup(env);
  if (i.member.roles.includes(roles[MEMBER_ROLE])) return 'You’re already a member.';
  const note = await env.KV.get(`apply:${i.member.user.id}`);
  if (note === 'waiting') return 'Your application is in. An officer will look at it soon.';
  if (note === 'rejected') return `Your last application wasn’t approved. You can apply again ${REAPPLY_HOURS} hours after it was turned down.`;
  return null;
}

export async function applyClick(i, env) {
  const no = await blocked(i, env);
  if (no) return { type: 4, data: say(no) };
  const label = (label, component, description) => ({ type: 18, label, description, component });
  return { type: 9, data: { custom_id: 'join:form', title: 'Join Planarcadia', components: [
    label('Your Warframe name', { type: 4, custom_id: 'name', style: 1, min_length: 2, max_length: 40, placeholder: 'Exactly as it shows in the game' }),
    label('Anything we should know?', { type: 4, custom_id: 'note', style: 2, max_length: 300, required: false }, 'For example who invited you, or your platform. You can leave this empty.'),
    label('The rules', { type: 22, custom_id: 'rules', options: [{ value: 'yes', label: 'I’ve read the rules and I’ll follow them' }] }),
  ] } };
}

export async function formSent(i, env) {
  const no = await blocked(i, env);
  if (no) return say(no);
  const { channels } = await getSetup(env), user = i.member.user;
  if (!channels.applications) return say('Applications aren’t set up yet. Please message an officer.');
  const answer = Object.fromEntries((i.data.components || []).map(c => [c.component?.custom_id, c.component?.value ?? c.component?.values]));
  const name = String(answer.name || '').trim(), note = String(answer.note || '').trim();
  if (!name || !answer.rules?.includes('yes')) return say('Fill in your Warframe name and agree to the rules, then try again.');
  const created = Number((BigInt(user.id) >> 22n) + 1420070400000n); // Discord ids hold the time the account was made
  await rest(env, 'POST', `/channels/${channels.applications}/messages`, {
    allowed_mentions: { parse: [] }, components: buttons(user.id),
    embeds: [{ title: 'New application', color: YELLOW, fields: [
      { name: 'Warframe name', value: escMd(name), inline: true },
      { name: 'Discord', value: `<@${user.id}> (${escMd(user.username || 'unknown')})`, inline: true },
      { name: 'Discord account made', value: ts(created), inline: true },
      ...(note ? [{ name: 'Note', value: escMd(note) }] : []),
    ] }],
  });
  await env.KV.put(`apply:${user.id}`, 'waiting', { expirationTtl: 7 * DAY });
  return say('Sent. An officer will look at it, and I’ll message you when it’s decided. The clan channels show up once you’re approved.');
}

// tells the applicant what was decided and what to do next. Not everyone allows messages from server members
async function tell(env, user, { channels }, yes) {
  const at = key => (channels[key] ? `<#${channels[key]}>` : `#${CHANNELS[key]}`);
  const content = yes ? `You’re in! Welcome to Planarcadia, Tenno.\n\n1. Pick which game alerts ping you in ${at('alertsSetup')}.\n2. Pick what you like to play in ${at('lfgRoles')}, and find people in ${at('lfg')}.\n3. Type \`/help\` in the server to see what every channel and command is for.`
    : `Your application to Planarcadia wasn’t approved this time. You can apply again in ${at('welcome')} after ${REAPPLY_HOURS} hours.`;
  try {
    const dm = await rest(env, 'POST', '/users/@me/channels', { recipient_id: user });
    await rest(env, 'POST', `/channels/${dm.id}/messages`, { content, allowed_mentions: { parse: [] } });
    return true;
  } catch (err) { console.error('Message to applicant', err); return false; }
}

// an officer's click. The answer replaces the application message, so everyone in the channel sees who decided what
export async function decide(yes, user, i, env) {
  const setup = await getSetup(env), { roles, guild } = setup;
  if (!isOfficer(i.member, roles)) return { now: { type: 4, data: say(`Only ${OFFICER_ROLES.join(' or ')} can decide this.`) } };
  return { update: true, later: async () => {
    const give = yes ? MEMBER_ROLE : GUEST_ROLE, take = yes ? GUEST_ROLE : MEMBER_ROLE;
    if (!roles[give]) return { content: `I can’t find the ${give} role. An admin can run \`/setup\`.` };
    let result = `${yes ? 'Approved' : 'Rejected'} by <@${i.member.user.id}> ${ts(Date.now())}`, left = false;
    try {
      await rest(env, 'PUT', `/guilds/${guild}/members/${user}/roles/${roles[give]}`);
      if (yes && roles[START_RANK]) await rest(env, 'PUT', `/guilds/${guild}/members/${user}/roles/${roles[START_RANK]}`);
      if (roles[take]) await rest(env, 'DELETE', `/guilds/${guild}/members/${user}/roles/${roles[take]}`);
    } catch (err) {
      if (err.status === 403) return { content: `I’m not allowed to change the ${MEMBER_ROLE}, ${START_RANK} or ${GUEST_ROLE} role. Drag my role above them in Server Settings → Roles, then click again.` };
      if (err.status !== 404) throw err;
      left = true;
      result = 'They left the server before this was decided.';
    }
    if (yes || left) await env.KV.delete(`apply:${user}`);
    else await env.KV.put(`apply:${user}`, 'rejected', { expirationTtl: REAPPLY_HOURS * 3600 });
    if (!left && !(await tell(env, user, setup, yes))) result += '\nThey don’t accept messages from me, so tell them yourself.';
    const fields = (i.message.embeds[0].fields || []).filter(f => f.name !== 'Decision').map(({ name, value, inline }) => ({ name, value, inline }));
    return {
      content: '', components: yes || left ? [] : buttons(user, true),
      embeds: [{ title: left ? 'Application closed' : yes ? 'Application approved' : 'Application rejected', color: yes && !left ? GREEN : GREY, fields: [...fields, { name: 'Decision', value: result }] }],
    };
  } };
}
