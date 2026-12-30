// Staff applications: a form in #ranks that an admin opens and closes with /staff. Only the Aeon decides,
// and the bot never gives out a staff role: that's done by hand.
import { GUEST_ROLE, MEMBER_ROLE, RANKS, RANK_ASK_DAYS, STAFF_NOTES, STAFF_QUESTIONS } from '../config.js';
import { EPHEMERAL, dm, escMd, getSetup, rest, ts } from './discord.js';
import { rankOf, since, stay } from './ranks.js';

const DAY = 86_400, GREEN = 0x8be04e, GREY = 0x57506e, LEADER = RANKS[0].name;
const say = content => ({ content, flags: EPHEMERAL });
const button = (custom_id, label, style) => ({ type: 2, custom_id, label, style });
const buttons = (user, rank, refused) => [{ type: 1, components: [button(`staff:yes:${user}:${rank}`, refused ? 'Accept after all' : 'Accept', 3), ...(refused ? [] : [button(`staff:no:${user}:${rank}`, 'Decline', 4)])] }];

export const staffOpen = async env => (await env.KV.get('staff-open')) === 'yes';

// the staff ranks someone can apply for now, or why there are none
async function choices(i, env, { roles }) {
  if (!(await staffOpen(env))) return { no: STAFF_NOTES.closed };
  const { roles: has, joined_at, user } = i.member, now = rankOf(has, roles);
  if (!has.includes(roles[MEMBER_ROLE]) || has.includes(roles[GUEST_ROLE])) return { no: 'Only members can apply for staff.' };
  const above = RANKS.slice(0, now === -1 ? RANKS.length : now).filter(r => r.staff?.months !== undefined).toReversed(); // lowest first
  if (!above.length) return { no: `You’re **${RANKS[now].name}**. There’s nothing to apply for.` };
  const ready = above.filter(r => since(joined_at, r.staff.months) <= Date.now()), at = since(joined_at, above[0].staff.months);
  if (!ready.length) return { no: `You can apply for **${above[0].name}** ${ts(at)} (${ts(at, 'D')}).` };
  const note = await env.KV.get(`staff:${user.id}`);
  if (note) return { no: note === 'waiting' ? `Your application is in. The ${LEADER} still has to look at it.` : `You can apply again ${ts(Number(note))}.` };
  return { ready };
}

export async function staffApply(i, env) {
  const { no, ready } = await choices(i, env, await getSetup(env));
  if (no) return { type: 4, data: say(no) };
  const label = (label, component, description) => ({ type: 18, label, description, component });
  return { type: 9, data: { custom_id: 'staff:form', title: 'Apply for staff', components: [
    label('Role', { type: 3, custom_id: 'rank', options: ready.map(r => ({ label: r.name, value: r.name, description: r.staff.what })) }),
    ...STAFF_QUESTIONS.map((q, n) => label(q.ask, { type: 4, custom_id: `q${n}`, style: q.short ? 1 : 2, min_length: 2, max_length: q.short ? 100 : 500 }, q.hint)),
  ] } };
}

export async function staffSent(i, env) {
  const setup = await getSetup(env), { roles, guild, channels } = setup, { user, roles: has, joined_at } = i.member;
  const { no, ready } = await choices(i, env, setup);
  if (no) return say(no);
  const answer = Object.fromEntries((i.data.components || []).map(c => [c.component?.custom_id, c.component?.value ?? c.component?.values?.[0]]));
  const rank = ready.find(r => r.name === answer.rank), text = STAFF_QUESTIONS.map((q, n) => String(answer[`q${n}`] || '').trim());
  if (!rank || text.includes('')) return say('Choose a role and answer every question, then try again.');
  if (!channels.applications) return say('Applications aren’t set up yet. Please message an officer.');
  // the ping is a bonus: without the member list the application still goes through
  const people = await rest(env, 'GET', `/guilds/${guild}/members?limit=1000`).catch(() => []);
  const leaders = people.filter(p => p.roles.includes(roles[LEADER])).map(p => p.user.id).slice(0, 5);
  await rest(env, 'POST', `/channels/${channels.applications}/messages`, {
    content: leaders.map(id => `<@${id}>`).join(' ') || undefined, allowed_mentions: { parse: [], users: leaders }, components: buttons(user.id, rank.name),
    embeds: [{
      title: `Staff application: ${rank.name}`, color: rank.color, description: `<@${user.id}> (${RANKS[rankOf(has, roles)]?.name || MEMBER_ROLE})\n${stay(joined_at)}`,
      fields: STAFF_QUESTIONS.map((q, n) => ({ name: q.ask, value: escMd(text[n]) })),
    }],
  });
  await env.KV.put(`staff:${user.id}`, 'waiting', { expirationTtl: RANK_ASK_DAYS * DAY });
  return say(`Applied for **${rank.name}**. You’ll get a DM once the ${LEADER} decides.`);
}

export async function staffClick(yes, user, name, i, env) {
  const { roles } = await getSetup(env), no = content => ({ now: { type: 4, data: say(content) } });
  if (!i.member.roles.includes(roles[LEADER])) return no(`Only the ${LEADER} can decide this.`);
  if (!RANKS.some(r => r.name === name && r.staff?.months !== undefined)) return no('That button no longer works.');
  return { update: true, later: async () => {
    const again = Date.now() + RANK_ASK_DAYS * DAY * 1000;
    if (yes) await env.KV.delete(`staff:${user}`);
    else await env.KV.put(`staff:${user}`, String(again), { expirationTtl: RANK_ASK_DAYS * DAY });
    // the decision counts even if the message about it doesn't arrive
    const missed = await dm(env, user, { content: yes ? `You’ve been accepted as **${name}** in Planarcadia. The ${LEADER} will give you the role.` : `You weren’t accepted as ${name} in Planarcadia this time.` })
      .then(() => '', err => { console.error('Message about staff', err); return '\nTheir DMs are closed, so tell them yourself'; });
    const by = `by <@${i.member.user.id}> ${ts(Date.now())}`, fields = (i.message.embeds[0].fields || []).map(({ name, value }) => ({ name, value }));
    return {
      content: '', components: yes ? [] : buttons(user, name, true),
      embeds: [{ title: `${yes ? 'Accepted' : 'Declined'}: ${name}`, color: yes ? GREEN : GREY, fields, description: `<@${user}> ${yes ? `accepted ${by}\nGive them the ${name} role here and in Warframe` : `declined ${by}\nThey can apply again ${ts(again)}`}${missed}` }],
    };
  } };
}
