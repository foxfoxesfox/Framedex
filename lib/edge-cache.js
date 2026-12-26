// Shared edge-cache helper for the Pages Functions. It lives outside functions/ so Cloudflare
// never treats it as a route. Caches the JSON body in Cloudflare's edge cache for `ttl` seconds
// so a group of friends browsing the same items shares one upstream request.
export async function cachedJSON(context, cacheKey, ttl, produce) {
  const edge = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(new URL(cacheKey, context.request.url).toString());
  if (edge) {
    const hit = await edge.match(key);
    if (hit) return hit;
  }
  let body;
  try {
    body = JSON.stringify(await produce());
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err?.message || err) }), {
      status: 502, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
  const res = new Response(body, {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${ttl}` },
  });
  if (edge) context.waitUntil?.(edge.put(key, res.clone()));
  return res;
}

// warframe.market rejects anonymous clients, so identify the site honestly
export const WFM_HEADERS = { accept: 'application/json', language: 'en', platform: 'pc', crossplay: 'true', 'user-agent': 'Framedex/1.0 (Warframe item catalogue fan site)' };
