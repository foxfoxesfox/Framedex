// Cloudflare Pages Function: GET /api/profile?n=<in-game name>
// Reads a player's public Warframe profile (the same data the game's "View Profile" shows) and returns only what
// the mastery tracker needs: display name, Mastery Rank, and the XP each item has earned towards mastery.
// DE's server sends no CORS headers, so the site asks through here. Cached for 10 minutes per name.
const UPSTREAM = 'https://content.warframe.com/dynamic/getProfileViewingData.php?n=';
const json = (body, status = 200, cache = 'no-store') => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache },
});

export async function onRequest({ request, waitUntil }) {
  const name = (new URL(request.url).searchParams.get('n') || '').trim();
  if (!name || name.length > 40 || /[\u0000-\u001f<>"]/.test(name)) return json({ error: 'Type your in-game name.' }, 400);

  // the cache key has to be on the site's own address; a cache failure never stops the lookup
  const edge = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(new URL(`/api/profile?n=${encodeURIComponent(name.toLowerCase())}`, request.url).toString());
  try { const hit = await edge?.match(key); if (hit) return hit; } catch { /* no cache, ask DE */ }

  let data;
  try {
    const res = await fetch(UPSTREAM + encodeURIComponent(name), { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
    if (res.status === 404) return json({ error: 'No Warframe profile with that name. Check the spelling (it’s your in-game name, not your Discord one).' }, 404);
    if (!res.ok) throw new Error('Warframe’s server answered ' + res.status);
    data = await res.json();
  } catch (err) {
    return json({ error: `Couldn’t reach Warframe’s profile server: ${err.message}` }, 502);
  }
  const p = data?.Results?.[0];
  const xp = p?.LoadOutInventory?.XPInfo;
  if (!p || !Array.isArray(xp)) return json({ error: 'That profile has no item data. It may be set to private in the game’s privacy settings.' }, 404);

  const out = json({
    name: p.DisplayName || name,
    mr: typeof p.PlayerLevel === 'number' ? p.PlayerLevel : null,
    xp: xp.filter(x => x?.ItemType && typeof x.XP === 'number').map(x => [x.ItemType, x.XP]),
  }, 200, 'public, max-age=600');
  try { if (edge) (waitUntil || (() => {}))(edge.put(key, out.clone()).catch(() => {})); } catch { /* caching is optional */ }
  return out;
}
