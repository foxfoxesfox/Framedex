// Cloudflare Pages Function: GET /api/live
// Fetches the PC world state from warframestat.us, keeps only what the site shows,
// and caches it at the edge for 60 seconds so friends hitting the site share one upstream call.
const UPSTREAM = 'https://api.warframestat.us/pc/?language=en';
const KEEP = ['timestamp', 'voidTrader', 'sortie', 'archonHunt', 'steelPath', 'nightwave', 'fissures', 'invasions', 'cetusCycle', 'vallisCycle', 'cambionCycle', 'duviriCycle', 'arbitration',
  'alerts', 'vaultTrader', 'dailyDeals', 'zarimanCycle', 'earthCycle'];

export async function onRequest(context) {
  const edge = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(new URL('/api/live', context.request.url).toString());
  if (edge) {
    const hit = await edge.match(key);
    if (hit) return hit;
  }

  let body;
  try {
    const res = await fetch(UPSTREAM, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new Error('upstream ' + res.status);
    const ws = await res.json();
    const slim = {};
    for (const k of KEEP) if (ws[k] !== undefined) slim[k] = ws[k];
    if (slim.voidTrader?.inventory) slim.voidTrader.inventory = slim.voidTrader.inventory.map(({ item, ducats, credits }) => ({ item, ducats, credits }));
    if (slim.vaultTrader?.inventory) slim.vaultTrader.inventory = slim.vaultTrader.inventory.map(({ item }) => ({ item }));
    if (slim.alerts) slim.alerts = slim.alerts.map(({ expiry, expired, mission: m }) => ({ expiry, expired, mission: m && {
      type: m.type, node: m.node, faction: m.faction, minEnemyLevel: m.minEnemyLevel, maxEnemyLevel: m.maxEnemyLevel,
      nightmare: m.nightmare, archwingRequired: m.archwingRequired, reward: m.reward && { countedItems: m.reward.countedItems, items: m.reward.items, credits: m.reward.credits },
    } }));
    if (slim.fissures) slim.fissures = slim.fissures.map(({ node, missionType, enemy, tier, expiry, expired, isStorm, isHard }) => ({ node, missionType, enemy, tier, expiry, expired, isStorm, isHard }));
    body = JSON.stringify(slim);
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err.message || err) }), { status: 502, headers: { 'content-type': 'application/json' } });
  }

  const out = new Response(body, {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=60' },
  });
  if (edge) context.waitUntil?.(edge.put(key, out.clone()));
  return out;
}
