// Slash commands, their autocomplete, and the buttons under the bot's messages.
import { LFG, PING_ROLES, SITE, WISH_HOURS, WISH_MAX } from '../config.js';
import {
  REFINES, baroHere, byId, farm, farmRoute, findByName, fisMission, fisWhere, fmt, howToGet, isFounders, isOwnBlueprint, itemURL, link, liveSources, loadWorld,
  norm, openCount, openFissures, openFor, partOf, plat, priceDay, pricedBySlug, prices, rankedRelics, relicTier, relicValue, rewardDucats, rewardPlat, rewardRarity, search, searchPriced, setVsParts,
  sortDrops, status, topReward, wsStale,
} from './framedex.js';
import { EPHEMERAL, escMd, fit, getSetup, isOfficer, rest, ts } from './discord.js';
import { applyClick, decide, formSent } from './members.js';
import { MY_ROLES, buildServer, rows } from './setup.js';

const IMG = 'https://cdn.warframestat.us/img/';
const COLOR = { warframe: 0xff3d8b, primary: 0xffd23f, secondary: 0xff9f43, melee: 0x2de2e6, archwing: 0xb78cff, companion: 0x8be04e, mod: 0x2de2e6, arcane: 0xb78cff, relic: 0xffd23f, resource: 0xc9c0ea };
export const TIER_COLOR = { Lith: 0x8be04e, Meso: 0x2de2e6, Neo: 0xff3d8b, Axi: 0xffd23f, Requiem: 0xb78cff, Omnia: 0xf4f0ff };
export const VIOLET = 0xb78cff, YELLOW = 0xffd23f;

const TEXT = 3, INT = 4, SUB = 1;
const text = (name, description, more) => ({ type: TEXT, name, description, required: true, ...more });
export const COMMANDS = [
  { name: 'item', description: 'How to get an item, its best sources and its price', options: [text('name', 'Warframe, weapon, mod, arcane, relic or resource', { autocomplete: true })] },
  { name: 'relic', description: 'What a relic holds, what it’s worth and where to open it', options: [text('name', 'For example: Axi A21', { autocomplete: true })] },
  { name: 'farm', description: 'The best relics to open right now', options: [
    { type: INT, name: 'refinement', description: 'How refined your relics are (Intact if left out)', choices: REFINES.map((name, value) => ({ name, value })) },
    { type: INT, name: 'squad', description: 'Solo, or four players opening the same relic (solo if left out)', choices: [{ name: 'Solo', value: 1 }, { name: 'Squad of 4', value: 4 }] },
    { type: TEXT, name: 'value', description: 'Rank by platinum or ducats (platinum if left out)', choices: [{ name: 'Platinum', value: 'platinum' }, { name: 'Ducats', value: 'ducats' }] },
  ] },
  { name: 'price', description: 'Daily average price of a Prime set or part', options: [text('name', 'For example: Rhino Prime Chassis', { autocomplete: true })] },
  { name: 'baro', description: 'When Baro Ki’Teer is here, and what he’s selling' },
  { name: 'lfg', description: 'Look for a squad', options: [
    text('type', 'What kind of run, so it pings the right people', { choices: LFG.map(k => ({ name: k.name, value: k.name })) }),
    text('mission', 'What you want to run', { max_length: 100 }),
    { type: INT, name: 'slots', description: 'How many people you need (3 if left out)', min_value: 1, max_value: 3 },
  ] },
  { name: 'wish', description: 'Get pinged when a fissure opens for a relic you want to open', options: [
    { type: SUB, name: 'add', description: 'Add a relic to your list', options: [text('relic', 'For example: Axi A21', { autocomplete: true })] },
    { type: SUB, name: 'remove', description: 'Take a relic off your list', options: [text('relic', 'A relic on your list', { autocomplete: true })] },
    { type: SUB, name: 'list', description: 'Show your list' },
  ] },
  { name: 'roles', description: 'Officers: post the buttons that turn alert sounds on and off' },
  { name: 'setup', description: 'Admins: create the bot’s channels and roles, and post its messages', default_member_permissions: '8' },
].map(c => ({ type: 1, ...c }));

// a private text reply; <> around its links stops Discord adding previews
const whisper = content => ({ content: content.replace(/\]\((https[^)\s]+)\)/g, '](<$1>)'), flags: EPHEMERAL });
const day = priceDay ? new Date(priceDay + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '';
const priceNote = { text: `≈ warframe.market daily averages${day ? `, ${day}` : ''}` };
// the wiki's licence asks for credit wherever its farming and vendor data shows
const wikiNote = 'Farming and vendor data: Warframe Wiki (CC BY-SA)';
const marketLink = it => (it.m ? `[warframe.market](https://warframe.market/items/${it.m})` : '');
// live data is a bonus for lookups: without it the answer still comes, just without what's open now
const world = () => loadWorld().catch(() => null);
const notFound = what => whisper(`Nothing matches “${escMd(what)}”. Check the spelling, or pick a name from the list as you type.`);
const findItem = (value, cat) => { const it = byId.get(value); return it && (!cat || it.cat === cat) ? it : search(value, { cat, limit: 1 })[0]; };

// ---------- lookups ----------
const odds = d => (d.chR != null ? `${d.ch}% → ${d.chR}%` : d.ch != null ? `${d.ch}%` : '');
function dropLine(d, tiers) {
  const open = d.id && !d.vaulted && openCount(tiers, relicTier(d.l)) > 0;
  return `${d.id ? link(d.id, d.l.replace(/ Relic$/, '')) : d.l}${odds(d) ? ` ${odds(d)}` : ''}${d.id && d.vaulted ? ' · vaulted' : open ? ' · **fissure open**' : ''}`;
}
// one part: its price and two best sources
function partLine(it, p, tiers) {
  const name = `**${p.n.startsWith(it.n + ' ') ? p.n.slice(it.n.length + 1) : p.n}**${p.qty > 1 ? ` ×${fmt(p.qty)}` : ''}`;
  const price = prices.has(p.m) ? ` · ≈${plat(prices.get(p.m).p)}` : '';
  const drops = p.drops?.length ? p.drops : isOwnBlueprint(it, p) ? it.bpDrops : null;
  if (!drops?.length) return price ? name + price : '';
  if (drops.every(d => d.id && d.vaulted)) return `${name}${price} · ${drops.length} ${drops.length === 1 ? 'relic' : 'relics'}, all vaulted`;
  const live = sortDrops(drops, tiers).filter(d => !(d.id && d.vaulted));
  return `${name}${price}\n${live.slice(0, 2).map(d => `– ${dropLine(d, tiers)}`).join('\n')}${live.length > 2 ? ` · +${live.length - 2} more` : ''}`;
}

function setField(it) {
  const c = setVsParts(it), p = prices.get(it.m);
  if (c) return { name: 'Price', value: `Set ≈${plat(c.set)} · parts ≈${plat(c.sum)} (${c.trades} ${c.trades === 1 ? 'trade' : 'trades'})\n${c.verdict}` };
  return p ? { name: 'Price', value: `≈${plat(p.p)}` } : null;
}

// where to farm a resource, best spots first (the site ranks them)
function farmField(f) {
  if (!f?.spots?.length) return null;
  const spots = f.spots.slice(0, 3).map(s => `**${s.n}**, ${s.planet} · ${s.ds != null ? 'Dark Sector ' : ''}${s.type}${s.enemy ? ` · ${s.enemy}` : ''}${s.lo != null ? ` · level ${s.lo}–${s.hi}` : ''}${s.ds ? ` · +${s.ds}% drop rate` : ''}`);
  return { name: 'Best places to farm', value: fit(spots) };
}

export async function item(value) {
  const it = findItem(value);
  if (!it) return notFound(value);
  if (it.cat === 'relic') return relic(it.id);
  const ws = await world(), tiers = openFissures(ws);
  const facts = [it.t, it.mr && `MR ${it.mr}`, status(it), it.tradable && 'Tradable', liveSources(ws).get(it._name)].filter(Boolean).join(' · ');
  const fields = [];
  if (it.mod?.max?.length) fields.push({ name: `At max rank${it.mod.rank != null ? ` (${it.mod.rank})` : ''}`, value: fit(it.mod.max) });
  const parts = (it.parts || []).map(p => partLine(it, p, tiers)).filter(Boolean);
  // "Farm the relics below" and the parts' best odds need the list itself
  if (parts.length) fields.push({ name: 'Best sources', value: fit(parts) });
  else if (it.drops?.length) fields.push({ name: 'Best sources', value: fit(sortDrops(it.drops, tiers).slice(0, 5).map(d => dropLine(d, tiers))) });
  const farm = farmField(it.farm);
  if (farm) fields.push(farm);
  if (it.farm?.enemies?.length) fields.push({ name: 'Dropped by (chance per kill or container)', value: fit(it.farm.enemies.slice(0, 4).map(([n, ch]) => `${n}${ch != null ? ` ${ch}%` : ''}`)) });
  // like the site: a farmable resource leads with its planets, and its recipe matters only when the blueprint has a known source
  const bpKnown = it.parts?.some(p => isOwnBlueprint(it, p) && p.drops?.length) || it.bpDrops?.length || it.build?.bp;
  const craft = it.parts?.length && !(it.farm?.planets?.length && !bpKnown);
  const route = [...(it.farm ? farmRoute(it, it.farm) : []), ...(!it.farm || craft ? howToGet(it, ws) : [])].join(' ');
  const price = isFounders(it) ? null : setField(it);
  if (price) fields.push(price);
  else if (it.tradable && it.m) fields.push({ name: 'Price', value: `Check ${marketLink(it)}. Daily averages cover Prime parts and sets.` });
  const hasPrice = [it, ...(it.parts || [])].some(x => prices.has(x.m));
  const foot = [hasPrice && priceNote.text, (it.farm || it.sold) && wikiNote].filter(Boolean).join(' · ');
  return { embeds: [{
    title: it.n, url: itemURL(it.id), color: COLOR[it.cat], thumbnail: it.img && { url: IMG + encodeURIComponent(it.img) },
    description: fit([facts, route].filter(Boolean), 2000) || undefined, fields, footer: foot ? { text: foot } : undefined,
  }] };
}

const fissureLine = f => `${fisMission(f)} · ${fisWhere(f)}${f.isHard ? ' · Steel Path' : ''} · closes ${ts(f.expiry)}`;
export async function relic(value) {
  const it = findItem(value, 'relic');
  if (!it) return notFound(value);
  const ws = await world(), tiers = openFissures(ws), { own, omnia } = openFor(tiers, it.tier);
  const rows = (it.rewards || []).map(r => `${rewardRarity(r)} · ${link(r.id, r.n)} ${odds(r)}${prices.has(r.m) ? ` · **≈${plat(prices.get(r.m).p)}**` : ''}`);
  const fields = [];
  if (rows.length) fields.push({ name: 'Rewards, Intact → Radiant', value: fit(rows) });
  if (it.rewards?.some(r => prices.has(r.m))) fields.push({ name: 'Average value per opening', value: [[1, 'Solo'], [4, 'Squad of 4']].map(([n, l]) => `${l}: Intact ≈${plat(relicValue(it.rewards, rewardPlat, 0, n))} · Radiant ≈${plat(relicValue(it.rewards, rewardPlat, 3, n))}`).join('\n') });
  const late = (a, b) => new Date(b.expiry) - new Date(a.expiry);
  const open = [...own.sort(late), ...omnia.sort(late).map(f => ({ ...f, om: true }))];
  if (ws) fields.push({ name: 'Open it now', value: open.length ? fit([...open.slice(0, 4).map(f => `${f.om ? 'Omnia: ' : ''}${fissureLine(f)}`), ...(open.length > 4 ? [`+${open.length - 4} more`] : [])]) : `No ${it.tier} or Omnia fissure is open.` });
  if (!it.vaulted && it.drops?.length) fields.push({ name: 'Where it drops', value: fit(sortDrops(it.drops, tiers).slice(0, 3).map(d => dropLine(d, tiers))) });
  return { embeds: [{
    title: it.n, url: itemURL(it.id), color: TIER_COLOR[it.tier] || COLOR.relic, thumbnail: it.img && { url: IMG + encodeURIComponent(it.img) },
    description: [!it.vaulted && 'Unvaulted.', ...howToGet(it, ws)].filter(Boolean).join(' '), fields, footer: { text: [priceNote.text, it.sold && wikiNote].filter(Boolean).join(' · ') },
  }] };
}

export async function farmNow({ refinement: refine = 0, squad = 1, value = 'platinum' } = {}) {
  const ducats = value === 'ducats', valueOf = ducats ? rewardDucats : rewardPlat, score = v => (ducats ? `≈${Math.round(v)} ducats` : `≈${plat(v)}`);
  const ws = await world(), { rows, lead, ranked } = farm(ws, { valueOf, refine, squad });
  const tierList = (tiers, name) => ({ name, value: fit(tiers) });
  const best = ({ r, v }) => `${link(r.id, r.n.replace(/ Relic$/, ''))} ${score(v)}, best: ${topReward(r, valueOf).n}`;
  const fields = [];
  if (lead.length) {
    fields.push({ name: 'Best relics right now', value: fit(lead.map(({ r, v, x }, i) => `${i + 1}. **${link(r.id, r.n)}** ${score(v)}\n${x.tier === 'Omnia' ? 'Omnia fissure: ' : ''}${fissureLine(x.runIn)}`)) });
    const open = rows.filter(x => x.best[0]?.v > 0).map(x => `**${x.tier}** (${x.count} open) ${best(x.best[0])}`);
    if (open.length) fields.push(tierList(open, 'Best of each open tier'));
  } else {
    fields.push(tierList(['Lith', 'Meso', 'Neo', 'Axi'].flatMap(tier => { const b = ranked.find(({ r }) => r.tier === tier); return b ? [`**${tier}** ${best(b)}`] : []; }), 'Best unvaulted relics by tier'));
  }
  const what = `Average ${ducats ? 'ducats' : 'platinum'} per ${REFINES[refine]} opening${squad === 4 ? ', taking the best of a squad of 4' : ''}.`;
  const why = !ws ? 'Live game data didn’t load, so this is by value only.' : lead.length ? what
    : wsStale(ws) ? `Game data is from ${ts(ws.timestamp)}, so open fissures aren’t known.` : 'No fissures are open right now.';
  return { embeds: [{ title: 'Farm now', url: `${SITE}/#/farm`, color: VIOLET, description: why, fields, footer: ducats ? undefined : priceNote }] };
}

export function price(value) {
  const hit = pricedBySlug.get(value) || searchPriced(value, 1)[0];
  if (!hit) {
    const it = findItem(value);
    if (!it) return notFound(value);
    if (it.cat === 'relic') return whisper(`${link(it.id, it.n)} has no daily average of its own. \`/relic\` shows what opening it is worth.`);
    return whisper(`${link(it.id, it.n)} has no daily average: those cover Prime parts and sets.${it.tradable && it.m ? ` See current listings on ${marketLink(it)}.` : ''}`);
  }
  const { slug, name, it, set } = hit, p = prices.get(slug), part = partOf(it, slug);
  const lines = [`**≈${plat(p.p)}** daily average`], whole = set && it ? setVsParts(it) : null;
  const fields = [];
  if (whole) {
    lines.push(`Parts ≈${plat(whole.sum)} (${whole.trades} ${whole.trades === 1 ? 'trade' : 'trades'}). ${whole.verdict}`);
    fields.push({ name: 'Parts', value: fit(it.parts.filter(x => x.m).map(x => `${x.n}${x.qty > 1 ? ` ×${x.qty}` : ''} · ≈${plat(prices.get(x.m).p)}`)) });
  } else if (part?.ducats) {
    lines.push(`${part.ducats} ducats${part.ducats / p.p >= 10 ? '. **Better as ducats**: 10 or more per platinum.' : ''}`);
    if (prices.has(it.m)) lines.push(`The full ${link(it.id, it.n)} set is ≈${plat(prices.get(it.m).p)}.`);
  }
  lines.push(`[Current listings](https://warframe.market/items/${slug})`);
  return { embeds: [{ title: name, url: it ? itemURL(it.id) : undefined, color: YELLOW, thumbnail: it?.img && { url: IMG + encodeURIComponent(it.img) }, description: lines.join('\n'), fields, footer: priceNote }] };
}

// Baro's stock: what Framedex knows first, cosmetics only counted
export function baroEmbed(b) {
  const here = baroHere(b);
  const rows = (b.inventory || []).map(i => ({ i, it: findByName(i.item) }));
  const known = rows.filter(x => x.it).sort((a, z) => a.it.cat.localeCompare(z.it.cat) || a.it.n.localeCompare(z.it.n)), other = rows.length - known.length;
  const list = known.map(({ i, it }) => `${link(it.id, i.item)} · ${fmt(i.ducats)} ducats, ${fmt(i.credits)} cr`);
  if (other) list.push(`${known.length ? 'And ' : ''}${other} ${known.length ? 'other ' : ''}${other === 1 ? 'item' : 'items'}, mostly cosmetics`);
  return {
    title: 'Baro Ki’Teer', url: `${SITE}/#/live`, color: YELLOW,
    description: here ? fit([`At ${b.location}. Leaves ${ts(b.expiry)} (${ts(b.expiry, 'f')}).`, '', ...list], 4000)
      : `Arrives ${ts(b.activation)} (${ts(b.activation, 'f')}) at ${b.location}.\nHis stock shows up when he arrives.`,
  };
}
export async function baro() {
  const ws = await world(), b = ws?.voidTrader;
  if (!b || new Date(b.expiry) < Date.now()) return { content: 'Live game data doesn’t show Baro’s next visit right now. Try again in a few minutes.' };
  return { embeds: [baroEmbed(b)] };
}

// ---------- squads: the message itself is the roster, so nothing needs storing ----------
const row = (...components) => [{ type: 1, components }];
const button = (custom_id, label, style = 2, disabled = false) => ({ type: 2, custom_id, label, style, disabled });
const people = embed => [...(embed.description || '').matchAll(/<@!?(\d+)>/g)].map(m => m[1]);
function squad(title, ids, size) {
  const full = ids.length >= size, key = `${ids[0]}:${size}`;
  return {
    embeds: [{ title, color: full ? TIER_COLOR.Lith : VIOLET, description: ids.map((id, i) => `${i + 1}. <@${id}>${i ? '' : ' (host)'}`).join('\n'), footer: { text: full ? 'Squad full' : `${size - ids.length} ${size - ids.length === 1 ? 'slot' : 'slots'} open` } }],
    components: row(button(`lfg:join:${key}`, 'Join', 1, full), button(`lfg:leave:${key}`, 'Leave'), button(`lfg:close:${key}`, 'Close', 4)),
  };
}
async function lfg({ type, mission, slots = 3 }, user, env) {
  const setup = await getSetup(env), kind = LFG.find(k => k.name === type), ch = setup.channels[kind?.role], role = setup.roles[kind?.role];
  if (!ch) return whisper(`I can’t find ${kind ? `#${kind.channel}` : 'that kind of run'}. An admin can fix that with \`/setup\`.`);
  await rest(env, 'POST', `/channels/${ch}/messages`, {
    content: role ? `<@&${role}>` : undefined, allowed_mentions: { parse: [], roles: role ? [role] : [] }, ...squad(escMd(mission.trim()).slice(0, 250), [user], slots + 1),
  });
  return whisper(`Posted in <#${ch}>. Close it there when you’re done.`);
}
// Known limit: two clicks landing in the same instant can drop one of them; clicking again fixes it. A Durable Object would rule it out.
function lfgClick(action, host, size, user, message) {
  const embed = message.embeds[0], ids = people(embed), title = embed.title;
  const update = data => ({ type: 7, data }), no = content => ({ type: 4, data: whisper(content) });
  if (action === 'close' || (action === 'leave' && user === host)) {
    if (user !== host) return no('Only the host can close this squad.');
    return update({ content: '', embeds: [{ title, color: 0x57506e, description: embed.description, footer: { text: 'Closed' } }], components: [] });
  }
  if (action === 'join') {
    if (ids.includes(user)) return no('You’re already in this squad.');
    if (ids.length >= size) return no('This squad is full.');
    return update(squad(title, [...ids, user], size));
  }
  if (!ids.includes(user)) return no('You’re not in this squad.');
  return update(squad(title, ids.filter(id => id !== user), size));
}

// ---------- ping roles ----------
async function rolesPanel(member, env) {
  const { roles } = await getSetup(env);
  if (!isOfficer(member, roles)) return whisper('Only Officers can post the role buttons.');
  const names = Object.keys(PING_ROLES);
  return {
    embeds: [{ title: 'Alert sounds', color: 0xff3d8b, description: `Alerts are silent unless you turn their sound on here.\n\n${names.map(n => `**${n}** · ${PING_ROLES[n]}`).join('\n')}\n\nPress a button to be notified with a sound, and again to make it silent.` }],
    components: [...row(...names.map(n => button(`role:${n}`, n))), ...row(MY_ROLES)],
  };
}
// the shared buttons look the same to everyone, so each person's own picks are shown in a private reply: green when on
function myRoles(mine, roles, line = '') {
  const pick = (role, label) => { const on = mine.has(roles[role]); return button(`role:${role}`, on ? `✓ ${label}` : label, on ? 3 : 2); };
  return {
    ...whisper(`${line ? `${line}\n\n` : ''}**Your choices** are green. Press one to turn it on or off.`),
    components: [...rows(LFG.map(k => pick(k.role, k.name))), ...rows(Object.keys(PING_ROLES).map(n => pick(n, `${n} sound`)))],
  };
}
// one private reply per person: a click on a shared message takes away the reply from the click before.
// Discord allows that for 15 minutes; after that an old reply stays until its reader dismisses it or restarts Discord
async function replaceReply(i, env) {
  const key = `reply:${i.member.user.id}`;
  try {
    const old = i.message?.flags & EPHEMERAL ? null : await env.KV.get(key);
    await Promise.all([
      old && rest(env, 'DELETE', `/webhooks/${i.application_id}/${old}/messages/@original`).catch(() => {}), // already gone
      env.KV.put(key, i.token, { expirationTtl: 900 }),
    ]);
  } catch (err) { console.error('Reply clean-up', err); } // never worth failing the click over
}
async function showRoles(i, env) {
  const [{ roles }] = await Promise.all([getSetup(env), replaceReply(i, env)]);
  return myRoles(new Set(i.member.roles), roles);
}
async function roleClick(name, i, env) {
  const [message] = await Promise.all([toggleRole(name, i, env), replaceReply(i, env)]);
  return message;
}
async function toggleRole(name, i, env) {
  const { roles, channels, guild } = await getSetup(env), squad = LFG.find(k => k.role === name);
  const id = (squad || Object.hasOwn(PING_ROLES, name)) && roles[name];
  if (!id) return whisper(`I can’t find the ${escMd(name)} role. Let an Officer know.`);
  const has = i.member.roles.includes(id);
  try {
    await rest(env, has ? 'DELETE' : 'PUT', `/guilds/${guild}/members/${i.member.user.id}/roles/${id}`);
  } catch (err) {
    if (err.status === 403) return whisper('I’m not allowed to change that role. An Officer needs to drag my role above the ping roles in Server Settings → Roles.');
    throw err;
  }
  const mine = new Set(i.member.roles);
  if (has) mine.delete(id); else mine.add(id);
  return myRoles(mine, roles, squad
    ? (has ? `${squad.name} is off, and its channel is hidden again.` : `${squad.name} is on.${channels[name] ? ` You can now see <#${channels[name]}>.` : ''}`)
    : (has ? `${name} alerts are silent for you again.` : `${name} alerts now notify you with a sound.`));
}

// ---------- relic wishlist: one key per person and relic, so two changes at once can't undo each other ----------
const wishes = async (env, user) => (await env.KV.list({ prefix: `wish:${user}:` })).keys.map(k => byId.get(k.name.split(':')[2])).filter(Boolean);
async function wish(sub, value, user, env) {
  const mine = await wishes(env, user);
  if (sub === 'list') {
    if (!mine.length) return whisper('Your list is empty. Add a relic with `/wish add`.');
    const tiers = openFissures(await world());
    return whisper(`**Your relics**\n${fit(mine.map(r => { const n = openCount(tiers, r.tier); return `${link(r.id, r.n)}${n ? ` · ${n} ${n === 1 ? 'fissure' : 'fissures'} open` : ''}`; }), 1800)}`);
  }
  const it = findItem(value, 'relic');
  if (!it) return notFound(value);
  if (sub === 'remove') {
    if (!mine.includes(it)) return whisper(`${it.n} isn’t on your list.`);
    await env.KV.delete(`wish:${user}:${it.id}`);
    return whisper(`Removed ${it.n} from your list.`);
  }
  if (mine.includes(it)) return whisper(`${it.n} is already on your list.`);
  if (mine.length >= WISH_MAX) return whisper(`Your list is full (${WISH_MAX} relics). Remove one first.`);
  await env.KV.put(`wish:${user}:${it.id}`, '1');
  return whisper(`Added ${it.n}. I’ll ping you when a new ${it.tier === 'Omnia' ? 'Omnia' : `${it.tier} or Omnia`} fissure opens, at most once every ${WISH_HOURS} hours.`);
}

// ---------- autocomplete ----------
const choice = (name, value) => ({ name: name.slice(0, 100), value: value.slice(0, 100) });
export async function autocomplete(i, env) {
  const { name, options = [] } = i.data, sub = options[0]?.type === SUB ? options[0] : null;
  const q = String((sub?.options || options).find(o => o.focused)?.value || '');
  if (name === 'price') return norm(q) ? searchPriced(q).map(x => choice(x.name, x.slug)) : [];
  const label = it => choice(`${it.n}${it.vaulted ? ' (vaulted)' : ''}`, it.id);
  if (name === 'wish' && sub.name === 'remove') return (await wishes(env, i.member.user.id)).filter(r => r._name.includes(norm(q))).slice(0, 25).map(label);
  if (name === 'relic' || name === 'wish') return norm(q) ? search(q, { cat: 'relic' }).map(label) : farmFirst().map(label);
  return norm(q).length > 1 ? search(q).map(label) : [];
}
// nothing typed yet: the relics worth the most
const farmFirst = () => rankedRelics().slice(0, 25).map(x => x.r);

// ---------- dispatch ----------
// `later` answers "thinking…" at once and fills in the reply, for anything that waits on another server (Discord allows 3 seconds)
export async function route(i, env) {
  if (i.type === 5) return { later: () => formSent(i, env), ephemeral: true }; // the only form is the application
  if (i.type === 3) {
    const [kind, a, b, c] = i.data.custom_id.split(':');
    // pressed in someone's private reply: change that reply instead of adding another
    if (kind === 'role') return { later: () => roleClick(a, i, env), ephemeral: true, update: !!(i.message?.flags & EPHEMERAL) };
    if (kind === 'mine') return { later: () => showRoles(i, env), ephemeral: true };
    if (kind === 'lfg') return { now: lfgClick(a, b, Number(c), i.member.user.id, i.message) };
    if (kind === 'join' && a === 'apply') return { now: applyClick(i, env) };
    if (kind === 'join' && (a === 'yes' || a === 'no')) return decide(a === 'yes', b, i, env);
    return { now: { type: 4, data: whisper('That button no longer works.') } };
  }
  const { name, options = [] } = i.data, args = Object.fromEntries(options.map(o => [o.name, o.value])), user = i.member.user.id;
  const now = data => ({ now: Promise.resolve(data).then(data => ({ type: 4, data })) });
  switch (name) {
    // a name that matches nothing is answered at once, so only the person who typed it sees that
    case 'item': return findItem(args.name) ? { later: () => item(args.name) } : now(notFound(args.name));
    case 'relic': return findItem(args.name, 'relic') ? { later: () => relic(args.name) } : now(notFound(args.name));
    case 'farm': return { later: () => farmNow(args) };
    case 'price': return now(price(args.name));
    case 'baro': return { later: baro };
    case 'lfg': return { later: () => lfg(args, user, env), ephemeral: true };
    case 'wish': return { later: () => wish(options[0].name, options[0].options?.[0]?.value, user, env), ephemeral: true };
    case 'roles': return now(rolesPanel(i.member, env));
    case 'setup': return { later: () => buildServer(i, env), ephemeral: true };
    default: return { now: { type: 4, data: whisper('I don’t know that command. Try again in a few minutes.') } };
  }
}
