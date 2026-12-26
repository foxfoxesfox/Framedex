// GET /api/price/:slug — current warframe.market orders for one item (PC).
// Returns the cheapest sellers and highest buyers who are online or in game, cached for 3 minutes.
import { cachedJSON, WFM_HEADERS } from '../../../lib/edge-cache.js';

export async function onRequest(context) {
  const slug = String(context.params.slug || '').toLowerCase();
  if (!/^[a-z0-9_]{2,80}$/.test(slug)) {
    return new Response(JSON.stringify({ error: 'bad slug' }), { status: 400, headers: { 'content-type': 'application/json' } });
  }
  return cachedJSON(context, `/api/price/${slug}`, 180, async () => {
    const res = await fetch(`https://api.warframe.market/v2/orders/item/${slug}/top`, { headers: WFM_HEADERS });
    if (res.status === 404) return { slug, sell: [], buy: [], missing: true };
    if (!res.ok) throw new Error('warframe.market ' + res.status);
    const { data } = await res.json();
    const slim = o => ({ p: o.platinum, q: o.quantity, r: o.rank ?? undefined, s: o.user?.status });
    return { slug, at: Date.now(), sell: (data?.sell || []).map(slim), buy: (data?.buy || []).map(slim) };
  });
}
