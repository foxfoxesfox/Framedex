// Ranking up: once a day, members who have been in the server long enough get the next rank (the days are in config.js).
// It only ever moves people up, and leaves Guests and hand-picked ranks alone.
import { GUEST_ROLE, MEMBER_ROLE, RANKS } from '../config.js';
import { rest } from './discord.js';

const DAY = 86_400_000;
const AT_ONCE = 5; // the free plan allows 50 requests per run; anyone left over follows 5 minutes later

export async function rankUp(env, state, { guild, roles }, post) {
  const today = new Date().toISOString().slice(0, 10), timed = RANKS.filter(r => r.days != null && roles[r.name]);
  if (state.ranks === today || !timed.length) return;
  const people = await rest(env, 'GET', `/guilds/${guild}/members?limit=1000`).catch(err => {
    throw err.status === 403 ? new Error('I can’t see who is in the server. In the Discord Developer Portal, open Bot and turn on Server Members Intent.') : err;
  });

  const due = people.flatMap(({ user, roles: has, joined_at }) => {
    if (user.bot || !joined_at || !has.includes(roles[MEMBER_ROLE]) || has.includes(roles[GUEST_ROLE])) return [];
    const days = Math.floor((Date.now() - new Date(joined_at)) / DAY);
    // both lists run from high to low, so the first match is the highest
    const to = timed.find(r => days >= r.days), now = RANKS.findIndex(r => has.includes(roles[r.name]));
    return to && (now === -1 || RANKS.indexOf(to) < now) ? [{ id: user.id, has, days, to }] : [];
  });

  const done = [], failed = [];
  for (const { id, has, days, to } of due.slice(0, AT_ONCE)) {
    try {
      const others = has.filter(r => !timed.some(t => roles[t.name] === r));
      await rest(env, 'PATCH', `/guilds/${guild}/members/${id}`, { roles: [...others, roles[to.name]] });
      done.push(`<@${id}> is now **${to.name}** (${days} ${days === 1 ? 'day' : 'days'} in the server)`);
    } catch (err) { if (err.status !== 404) failed.push(err); } // 404: they just left
  }
  if (done.length) await post('applications', { content: `${done.join('\n')}\nGive them the same rank in Warframe too.` });
  if (failed.length) throw failed[0];
  if (due.length <= AT_ONCE) state.ranks = today;
}
