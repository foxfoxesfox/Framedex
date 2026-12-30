// Ranks: newcomers start as Guest, and when a member has been in the server long enough for the next rank,
// the officers are asked whether to promote them. The bot never decides that by itself, and never moves anyone down.
import { GUEST_ROLE, MEMBER_ROLE, OFFICER_ROLES, RANKS, RANK_ASK_DAYS, START_RANK } from '../config.js';
import { EPHEMERAL, getSetup, isOfficer, rest, ts } from './discord.js';

const DAY = 86_400_000, GREEN = 0x8be04e, GREY = 0x57506e;
const button = (custom_id, label, style) => ({ type: 2, custom_id, label, style });
const buttons = (user, rank, refused) => [{ type: 1, components: [button(`rank:yes:${user}:${rank}`, refused ? 'Promote after all' : 'Promote', 3), ...(refused ? [] : [button(`rank:no:${user}:${rank}`, 'Not yet', 2)])] }];

export const span = months => (months % 12 ? `${months} months` : months === 12 ? '1 year' : `${months / 12} years`);
function since(joined, months) {
  const d = new Date(joined);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d;
}
// RANKS runs from high to low, so the first match is someone's highest rank (-1: none)
const rankOf = (has, roles) => RANKS.findIndex(r => roles[r.name] && has.includes(roles[r.name]));

export async function checkRanks(env, state, { guild, roles }, post) {
  // until those exist by their new names, the bot can't tell an officer from a newcomer
  const unknown = OFFICER_ROLES.find(n => !roles[n]);
  if (unknown) throw new Error(`waiting for a role named ${unknown}`);
  const people = await rest(env, 'GET', `/guilds/${guild}/members?limit=1000`).catch(err => {
    throw err.status === 403 ? new Error('I can’t see who is in the server. In the Discord Developer Portal, open Bot and turn on Server Members Intent.') : err;
  });

  const start = [], due = [];
  for (const { user, roles: has, joined_at } of people) {
    if (user.bot || !joined_at) continue;
    const now = rankOf(has, roles), member = has.includes(roles[MEMBER_ROLE]);
    if (now === -1) start.push([user.id, roles[member ? START_RANK : GUEST_ROLE]]);
    else if (member && !has.includes(roles[GUEST_ROLE])) {
      const next = RANKS.slice(0, now).findLast(r => r.months); // one step at a time
      if (next && roles[next.name] && since(joined_at, next.months) <= Date.now()) due.push({ id: user.id, joined_at, from: RANKS[now].name, next });
    }
  }

  // a few at a time: the free plan allows 50 requests per run, and the rest follow 5 minutes later
  let failed = null;
  for (const [id, role] of start.slice(0, 10)) {
    if (role) await rest(env, 'PUT', `/guilds/${guild}/members/${id}/roles/${role}`).catch(err => { if (err.status !== 404) failed = err; }); // 404: they just left
  }
  // asked once per rank, and again after a while if nothing came of it
  const asked = Object.fromEntries(due.flatMap(({ id, next }) => (state.asked[id]?.rank === next.name && Date.now() - state.asked[id].at < RANK_ASK_DAYS * DAY ? [[id, state.asked[id]]] : [])));
  state.asked = asked;
  // it pings the officers by name, once for all of them: their roles can't be tagged by everyone, so not by the bot either
  const officers = people.filter(p => !p.user.bot && OFFICER_ROLES.some(n => p.roles.includes(roles[n]))).map(p => p.user.id).slice(0, 20);
  for (const [n, { id, joined_at, from, next }] of due.filter(d => !asked[d.id]).slice(0, 5).entries()) {
    await post('applications', {
      users: n ? [] : officers,
      embeds: [{ title: `Ready for ${next.name}?`, color: next.color, description: `<@${id}> (${from}) has been here for ${span(next.months)}, since ${ts(joined_at, 'D')}` }],
      components: buttons(id, next.name),
    });
    asked[id] = { rank: next.name, at: Date.now() };
  }
  if (failed) throw failed;
}

// an officer's answer. It replaces the question, so everyone in the channel sees who decided what
export async function rankClick(yes, user, name, i, env) {
  const { roles, guild } = await getSetup(env), rank = RANKS.find(r => r.name === name && r.months);
  const say = content => ({ now: { type: 4, data: { content, flags: EPHEMERAL } } });
  if (!isOfficer(i.member, roles)) return say(`Only ${OFFICER_ROLES.join(' or ')} can decide this.`);
  if (!rank || !roles[name]) return say(`I can’t find the ${rank ? name : 'right'} role anymore.`);
  const by = `by <@${i.member.user.id}> ${ts(Date.now())}`;
  const answer = (title, color, description, components = []) => ({ content: '', embeds: [{ title, color, description }], components });
  return { update: true, later: async () => {
    if (!yes) return answer(`Not yet: ${name}`, GREY, `<@${user}> keeps their rank, decided ${by}\nNext check in about ${RANK_ASK_DAYS} days`, buttons(user, name, true));
    try {
      const { roles: has } = await rest(env, 'GET', `/guilds/${guild}/members/${user}`), now = rankOf(has, roles);
      if (now !== -1 && now <= RANKS.indexOf(rank)) return answer(`Already ${RANKS[now].name}`, GREY, `<@${user}> already has that rank or higher`);
      const others = has.filter(id => !RANKS.some(r => roles[r.name] === id));
      await rest(env, 'PATCH', `/guilds/${guild}/members/${user}`, { roles: [...others, roles[name]] });
    } catch (err) {
      if (err.status === 404) return answer('They left the server', GREY, 'Nothing to decide');
      if (err.status === 403) return { content: `I’m not allowed to give out ${name}. Drag my role above it in Server Settings → Roles, then click again.` };
      throw err;
    }
    return answer(`Promoted to ${name}`, GREEN, `<@${user}> promoted ${by}\nChange their rank in Warframe too`);
  } };
}
