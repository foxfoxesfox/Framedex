// Picks: people react to the messages in #lfg-roles and #alerts-setup, and get the role that goes with each emoji.
// Discord tells only a bot that stays connected about reactions, which a Worker can't, so this looks every few seconds.
// Nothing is remembered: the reactions are compared with who has the role, so anything missed is put right on the next look.
import { LFG, MEMBER_ROLE, OFFICER_ROLES, PING_ROLES } from '../config.js';
import { getSetup, rest } from './discord.js';

export const PICKS = {
  lfg: LFG.map(k => ({ emoji: k.emoji, role: k.role })),
  alerts: Object.entries(PING_ROLES).map(([role, { emoji }]) => ({ emoji, role })),
};
export const reactionPath = (panel, emoji) => `/channels/${panel.channel}/messages/${panel.id}/reactions/${encodeURIComponent(emoji)}`;

const LOOKS = 9, EVERY = 6000; // a new run starts every minute
const MAX = 45; // the free plan allows 50 requests per run; what's left over is done in the next one

export async function syncPicks(env) {
  const setup = await getSetup(env), panels = await env.KV.get('panels', 'json');
  if (!setup.guild || !panels) return;
  let calls = 0;
  const api = (...args) => {
    if (++calls > MAX) throw Object.assign(new Error('enough for this run'), { later: true });
    return rest(env, ...args);
  };
  const counts = new Map();
  try {
    for (let look = 0; look < LOOKS; look++) {
      if (look) await new Promise(r => setTimeout(r, env.WAIT ?? EVERY)); // waiting costs no CPU time
      const changed = [];
      for (const [key, picks] of Object.entries(PICKS)) {
        const panel = panels[key];
        const message = panel && await api('GET', `/channels/${panel.channel}/messages/${panel.id}`).catch(err => { if (err.status !== 404) throw err; });
        for (const pick of picks) {
          // without the bot's own reaction the emoji was cleared or never added, which says nothing about what people want
          const seen = message?.reactions?.find(r => r.emoji.name === pick.emoji && r.me), role = setup.roles[pick.role];
          if (seen && role && counts.get(role) !== seen.count) changed.push({ panel, emoji: pick.emoji, role, count: seen.count });
        }
      }
      if (changed.length) await apply(changed, setup, api);
      for (const c of changed) counts.set(c.role, c.count);
    }
  } catch (err) { if (!err.later) throw err; }
}

async function apply(changed, { guild, roles }, api) {
  const members = await api('GET', `/guilds/${guild}/members?limit=1000`);
  // someone who left and came back, or was rejected, may still have old reactions; those don't let them in
  const inside = [MEMBER_ROLE, ...OFFICER_ROLES].map(n => roles[n]).filter(Boolean);
  for (const { panel, emoji, role, count } of changed) {
    const wants = new Set();
    for (let after = ''; count > 1;) { // 1 is only the bot's own
      const page = await api('GET', `${reactionPath(panel, emoji)}?limit=100${after}`);
      for (const u of page) wants.add(u.id);
      if (page.length < 100) break;
      after = `&after=${page.at(-1).id}`;
    }
    for (const { user, roles: has } of members) {
      if (user.bot) continue;
      const want = wants.has(user.id) && has.some(r => inside.includes(r));
      if (want === has.includes(role)) continue;
      await api(want ? 'PUT' : 'DELETE', `/guilds/${guild}/members/${user.id}/roles/${role}`).catch(err => { if (err.status !== 404) throw err; }); // 404: they just left
    }
  }
}
