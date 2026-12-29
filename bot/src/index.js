// The Worker's two entrances: Discord calls fetch() for every command and button, and Cloudflare calls scheduled() every 5 minutes.
import { autocomplete, route } from './commands.js';
import { runAlerts } from './alerts.js';
import { getApp, verify } from './discord.js';

// View Channels, Send Messages, Embed Links, Manage Roles: nothing more
const PERMISSIONS = (1 << 10) | (1 << 11) | (1 << 14) | (1 << 28);
const json = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });

export default {
  async fetch(request, env, ctx) {
    if (request.method === 'GET') return statusPage(env);
    if (request.method !== 'POST' || !env.DISCORD_TOKEN) return new Response('Not available', { status: 503 });
    const body = await request.text();
    const signature = request.headers.get('x-signature-ed25519'), timestamp = request.headers.get('x-signature-timestamp');
    if (!signature || !(await verify((await getApp(env)).publicKey, signature, timestamp, body))) return new Response('Bad signature', { status: 401 });

    const i = JSON.parse(body);
    if (i.type === 1) return json({ type: 1 }); // Discord checking the endpoint
    if (!i.member) return json({ type: 4, data: { content: 'Use me in the clan server.', flags: 64 } });
    if (i.type === 4) return json({ type: 8, data: { choices: await autocomplete(i, env) } });
    if (![2, 3, 5].includes(i.type)) return new Response('Unknown request', { status: 400 }); // command, button, form

    const { now, later, ephemeral, update, quiet } = await route(i, env);
    if (now) return json(await now);
    if (quiet) { ctx.waitUntil(quietly(i, later)); return json({ type: 6 }); }
    ctx.waitUntil(answer(i, later));
    if (update) return json({ type: 6 }); // the answer changes the message the button is on
    return json({ type: 5, data: ephemeral ? { flags: 64 } : {} });
  },

  async scheduled(event, env, ctx) {
    if (!env.DISCORD_TOKEN) return console.log('No DISCORD_TOKEN secret yet.');
    ctx.waitUntil(runAlerts(env));
  },
};

// nothing to see when it worked. A problem goes to that person only, and leaves the message they clicked alone
async function quietly(i, later) {
  const problem = await later().catch(err => { console.error(err); return { content: 'That didn’t save. Try again in a minute.' }; });
  if (!problem) return;
  const res = await fetch(`https://discord.com/api/v10/webhooks/${i.application_id}/${i.token}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ allowed_mentions: { parse: [] }, ...problem, flags: 64 }),
  });
  if (!res.ok) console.error('Reply failed', res.status, await res.text());
}

// fills in the reply that shows as "thinking…"
async function answer(i, later) {
  let data;
  try { data = await later(); } catch (err) {
    console.error(err);
    data = { content: 'That didn’t work. Try again in a minute.' };
  }
  const { flags, ...message } = data; // whether a reply is private was settled when it started
  const res = await fetch(`https://discord.com/api/v10/webhooks/${i.application_id}/${i.token}/messages/@original`, {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ allowed_mentions: { parse: [] }, ...message }),
  });
  if (!res.ok) console.error('Reply failed', res.status, await res.text());
}

// opening the Worker's address in a browser shows how the setup is going (nothing secret)
async function statusPage(env) {
  const lines = ['Framedex bot', ''];
  if (!env.DISCORD_TOKEN) lines.push('Bot token: missing. Add a secret named DISCORD_TOKEN in this Worker’s settings.');
  else {
    const setup = await env.KV.get('setup', 'json'), state = await env.KV.get('state', 'json');
    lines.push('Bot token: added');
    if (!state) lines.push('First check: waiting. It runs every 5 minutes, so reload this page soon.');
    else {
      lines.push(`Server: ${setup?.guild ? 'found' : 'not found yet. Invite the bot with the link below, then wait up to 5 minutes.'}`);
      if (!setup?.guild) lines.push(await getApp(env).then(a => `https://discord.com/oauth2/authorize?client_id=${a.id}&scope=bot+applications.commands&permissions=${PERMISSIONS}`, () => ''));
      lines.push(`Commands: ${state.commands ? 'registered' : 'not registered yet'}`);
      if (setup?.guild && setup.missing.length) lines.push(`Not found by name: ${setup.missing.join(', ')}`, 'If one of those channels exists, the bot can’t see it: allow View Channel, Send Messages and Embed Links for the bot’s role there. If it doesn’t exist yet, an admin can run /setup in the server.');
      lines.push(...(state.problems.length ? ['', 'Problems in the last check:', ...state.problems.map(p => `- ${p}`)] : ['Last check: no problems']));
    }
  }
  return new Response(lines.join('\n'), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}
