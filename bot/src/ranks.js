// Ranks: newcomers start as Guest, and when a member has been in the server long enough for the next rank,
// the bot tells them they can apply for it. An officer decides: the bot never does that by itself, and never moves anyone down.
import { CHANNELS, CONTRIBUTIONS, GUEST_ROLE, MEMBER_ROLE, OFFICER_ROLES, RANKS, RANK_ASK_DAYS, START_RANK } from '../config.js';
import { EPHEMERAL, dm, escMd, getSetup, isOfficer, rest, ts } from './discord.js';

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
const nextAfter = now => RANKS.slice(0, now).findLast(r => r.months); // one step at a time
// their roles can't be tagged by everyone, so not by the bot either: it pings the officers by name
const officersIn = (people, roles) => people.filter(p => !p.user.bot && OFFICER_ROLES.some(n => p.roles.includes(roles[n]))).map(p => p.user.id).slice(0, 20);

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
      const next = nextAfter(now);
      if (next && roles[next.name] && since(joined_at, next.months) <= Date.now()) due.push({ id: user.id, joined_at, from: RANKS[now].name, next });
    }
  }

  // a few at a time: the free plan allows 50 requests per run, and the rest follow 5 minutes later
  let failed = null;
  for (const [id, role] of start.slice(0, 10)) {
    if (role) await rest(env, 'PUT', `/guilds/${guild}/members/${id}/roles/${role}`).catch(err => { if (err.status !== 404) failed = err; }); // 404: they just left
  }
  // told once per rank. Someone who can't be told is asked about in #applications instead, and again after a while
  const kept = ({ id, next }) => { const had = state.asked[id]; return had?.rank === next.name && (!had.closed || Date.now() - had.at < RANK_ASK_DAYS * DAY); };
  const asked = Object.fromEntries(due.filter(kept).map(({ id }) => [id, state.asked[id]]));
  state.asked = asked;
  let officers = officersIn(people, roles);
  for (const { id, joined_at, from, next } of due.filter(d => !asked[d.id]).slice(0, 5)) {
    let closed = false;
    try {
      await dm(env, id, { content: `You’ve been in Planarcadia for ${span(next.months)}. You can apply for **${next.name}**.`, components: [{ type: 1, components: [button(`rank:apply:${next.name}`, `Apply for ${next.name}`, 3)] }] });
    } catch (err) {
      if (err.status !== 403) { failed = err; continue; } // tried again next time
      closed = true;
      await post('applications', {
        users: officers,
        embeds: [{ title: `Ready for ${next.name}?`, color: next.color, description: `<@${id}> (${from}) has been here for ${span(next.months)}, since ${ts(joined_at, 'D')}\nTheir DMs are closed, so I couldn’t tell them to apply` }],
        components: buttons(id, next.name),
      });
      officers = []; // several at once make one sound
    }
    asked[id] = { rank: next.name, at: Date.now(), ...(closed && { closed }) };
  }
  if (failed) throw failed;
}

const say = content => ({ content, flags: EPHEMERAL });
// which rank someone can apply for now, or why they can't
function standing({ roles: has, joined_at }, { roles, channels }) {
  const now = rankOf(has, roles), next = nextAfter(now === -1 ? RANKS.length : now);
  if (now !== -1 && !next) return { no: `There’s no rank to apply for above ${RANKS[now].name}.` };
  if (!has.includes(roles[MEMBER_ROLE]) || has.includes(roles[GUEST_ROLE])) return { no: `Apply to join in ${channels.welcome ? `<#${channels.welcome}>` : `#${CHANNELS.welcome}`} first.` };
  if (now === -1) return { no: 'You don’t have a rank yet. Try again in a few minutes.' };
  const at = since(joined_at, next.months);
  if (at > Date.now()) return { no: `You can apply for ${next.name} ${ts(at)}, on ${ts(at, 'D')}.` };
  return { now: RANKS[now].name, next };
}
// one short-lived note per person: an application that's waiting, or when they may try again
async function blocked(env, user) {
  const note = await env.KV.get(`rank:${user}`);
  if (note === 'waiting') return 'Your application is in. An officer still has to look at it.';
  return note ? `You can apply again ${ts(Number(note))}.` : null;
}

// the button in #ranks, or in the bot's private message, which only says who clicked: there it's all checked once it's sent
export async function rankApply(i, env, name) {
  const no = content => ({ now: { type: 4, data: say(content) } });
  const at = i.member && standing(i.member, await getSetup(env));
  if (at?.no) return no(at.no);
  const rank = at?.next || RANKS.find(r => r.name === name && r.months);
  if (!rank) return no('That button no longer works.');
  if (!rank.contributions) return { later: () => sendRank(i, env), ephemeral: true };
  const wait = await blocked(env, (i.member?.user || i.user).id);
  if (wait) return no(wait);
  return { now: { type: 9, data: { custom_id: 'rank:form', title: `Apply for ${rank.name}`, components: [
    { type: 18, label: 'What have you done for the clan?', description: CONTRIBUTIONS.join(', ').slice(0, 100), component: { type: 4, custom_id: 'note', style: 2, min_length: 2, max_length: 500 } },
  ] } } };
}

export async function sendRank(i, env) {
  const setup = await getSetup(env), { roles, guild, channels } = setup, user = (i.member?.user || i.user).id;
  const member = i.member || (await rest(env, 'GET', `/guilds/${guild}/members/${user}`).catch(err => { if (err.status === 404) return null; throw err; }));
  if (!member) return say('You’re not in the server anymore.');
  const at = standing(member, setup), wait = at.no || (await blocked(env, user));
  if (wait) return say(wait);
  const note = String(i.data.components?.find(c => c.component?.custom_id === 'note')?.component.value || '').trim();
  // an old button for a lower rank doesn't ask, so it can't be used for this one
  if (at.next.contributions && !note) return say(`Use the button in ${channels.ranks ? `<#${channels.ranks}>` : `#${CHANNELS.ranks}`} to apply for ${at.next.name}.`);
  if (!channels.applications) return say('Applications aren’t set up yet. Please message an officer.');
  // the ping is a bonus: without the member list the application still goes through
  const officers = officersIn(await rest(env, 'GET', `/guilds/${guild}/members?limit=1000`).catch(() => []), roles);
  await rest(env, 'POST', `/channels/${channels.applications}/messages`, {
    content: officers.map(id => `<@${id}>`).join(' ') || undefined, allowed_mentions: { parse: [], users: officers }, components: buttons(user, at.next.name),
    embeds: [{ title: `Application for ${at.next.name}`, color: at.next.color, description: `<@${user}> (${at.now}), here since ${ts(member.joined_at, 'D')}`, fields: note ? [{ name: 'Contributions', value: escMd(note) }] : [] }],
  });
  await env.KV.put(`rank:${user}`, 'waiting', { expirationTtl: 7 * DAY / 1000 });
  return say('Sent. You’ll get a DM once an officer decides.');
}

// an officer's answer. It replaces the question, so everyone in the channel sees who decided what
export async function rankClick(yes, user, name, i, env) {
  const { roles, guild, channels } = await getSetup(env), rank = RANKS.find(r => r.name === name && r.months);
  const no = content => ({ now: { type: 4, data: say(content) } });
  if (!isOfficer(i.member, roles)) return no(`Only ${OFFICER_ROLES.join(' or ')} can decide this.`);
  if (!rank || !roles[name]) return no(`I can’t find the ${rank ? name : 'right'} role anymore.`);
  const by = `by <@${i.member.user.id}> ${ts(Date.now())}`;
  const fields = (i.message.embeds[0].fields || []).map(({ name, value }) => ({ name, value })); // what they wrote stays readable
  const answer = (title, color, description, components = []) => ({ content: '', embeds: [{ title, color, description, fields }], components });
  // the decision counts even if the message about it doesn't arrive
  const tell = content => dm(env, user, { content }).then(() => '', err => { console.error('Message about a rank', err); return '\nTheir DMs are closed, so tell them yourself'; });
  return { update: true, later: async () => {
    if (!yes) {
      const again = Date.now() + RANK_ASK_DAYS * DAY;
      await env.KV.put(`rank:${user}`, String(again), { expirationTtl: RANK_ASK_DAYS * DAY / 1000 });
      const missed = await tell(`Not ${name} yet. You can apply again ${ts(again)}${channels.ranks ? ` in <#${channels.ranks}>` : ''}.`);
      return answer(`Not yet: ${name}`, GREY, `<@${user}> keeps their rank, decided ${by}\nThey can apply again ${ts(again)}${missed}`, buttons(user, name, true));
    }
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
    await env.KV.delete(`rank:${user}`);
    const missed = await tell(`You’re now **${name}** in Planarcadia.`);
    return answer(`Promoted to ${name}`, GREEN, `<@${user}> promoted ${by}\nChange their rank in Warframe too${missed}`);
  } };
}
