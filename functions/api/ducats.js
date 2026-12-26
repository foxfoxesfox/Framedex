// GET /api/ducats — daily price data for every prime part and set, from warframe.market's
// ducat tool (previous day). Keyed by market item id: [median plat, volume, ducats]. Cached for an hour.
// These are warframe.market's daily summary figures, not closed-trade prices; the site labels them as estimates.
import { cachedJSON, WFM_HEADERS } from '../../lib/edge-cache.js';

export async function onRequest(context) {
  return cachedJSON(context, '/api/ducats', 3600, async () => {
    const res = await fetch('https://api.warframe.market/v1/tools/ducats', { headers: WFM_HEADERS });
    if (!res.ok) throw new Error('warframe.market ' + res.status);
    const { payload } = await res.json();
    const out = {};
    for (const row of payload?.previous_day || []) {
      out[row.item] = [row.median ?? row.wa_price, row.volume, row.ducats];
    }
    return { at: Date.now(), prices: out };
  });
}
