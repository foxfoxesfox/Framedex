# Framedex by Planarcadia

Framedex is the Planarcadia clan's quick-lookup catalogue for Warframe. The arcade look takes its cue from the clan's namesake, Planarcadia in Honkai: Star Rail, but uses no art or assets from that game. Search any Warframe, weapon, mod, arcane, relic, resource or mission to see:

- how to get it, written out as a route (blueprint source, best place for each part, which relics have a fissure open now);
- where every part drops, with relic odds from Intact to Radiant and which relics are vaulted;
- what it trades for on warframe.market, whether the set or the parts are cheaper, and which parts are worth more as ducats for Baro;
- for relics, the average platinum per opening at Intact and Radiant;
- for missions and enemies, everything they drop.

A Farm now page matches open Void Fissures to the unvaulted relics worth opening, and a side panel shows what's live in the game.

## Run it locally

```
npm run build   # downloads WFCD and warframe.market data → public/data/ and data/market.json
npm run dev     # http://localhost:8787
```

Set `WF_CACHE=some/folder` before `npm run build` to keep the raw downloads and rebuild offline.

## Clan page

Edit `public/clan.json` to fill in the clan page: `tagline`, `about` (a short description) and `discord` (an invite link). Empty fields show as marked placeholders. Wishlists are saved on each device and shared with a link.

## Deploy (Cloudflare Pages)

Live at `wf.foxesvx.dev`.

1. Push this folder to a GitHub repo.
2. In Cloudflare: Workers & Pages → Create → Pages → Connect to Git → pick the repo.
3. Framework preset: None · Build command: `npm run build` · Build output directory: `public`. Node 20 is pinned by `.node-version`.
4. Cloudflare picks up the `functions/` folder automatically, which gives you `/api/live` and `/api/price/:slug` with edge caching.
5. Custom domains → add `wf.foxesvx.dev`.

Item data refreshes every time the site deploys. If WFCD can't be reached during a build, the build keeps the data already in `public/data` instead of failing.

### Prices: refreshed daily by a GitHub Action

warframe.market refuses requests from Cloudflare (403), both from the Pages build and from the functions. So:

- `public/data/prices.json` and `data/market.json` are committed. They hold warframe.market's daily prices and its item list (which links each item to its market page). The Cloudflare build reuses these committed copies when warframe.market refuses it.
- `.github/workflows/prices.yml` runs every day at 02:17 UTC on GitHub's servers. It downloads the prices, commits them, and the push makes Cloudflare rebuild the site. The item list is committed only when warframe.market adds items. To run it now: GitHub → Actions → Update prices → Run workflow.
- If warframe.market refuses GitHub too, the run fails with a red X (GitHub emails you) and the site keeps the last prices. Then refresh by hand: run `npm run build` on your PC, commit those two files and push. The site always shows the date the prices are from.
- The Action pushes to `main`, so pull in GitHub Desktop before you push your own changes.
- Live "cheapest seller online" prices only work where warframe.market answers, which today means the local dev server. On the hosted site the first refused request switches them off for the visit, and pages fall back to the daily averages.

## Files

- `scripts/build-data.mjs`: pulls the WFCD category files and warframe.market's item list and daily prices, and writes `items.json` (about 3.5 MB, 490 KB gzipped), `locations.json` (about 1 MB, 135 KB gzipped, loaded only on location pages) and `prices.json`
- `data/market.json`: saved warframe.market item list, reused by builds that can't reach warframe.market (not served)
- `.github/workflows/prices.yml`: the daily price refresh
- `public/`: the site (`index.html`, `style.css`, `app.js`)
- `functions/api/live.js`: world-state proxy (Baro, fissures, sortie, cycles, Nightwave, invasions), cached 60 seconds
- `functions/api/price/[slug].js`: current warframe.market orders for one item, cached 3 minutes
- `lib/edge-cache.js`: shared edge-cache helper for the functions (kept outside `functions/` so it isn't a route)
- `scripts/dev.mjs`: local server that also runs the functions

Prices marked "≈" come from warframe.market's daily summary data and are estimates; "cheapest seller online" is live.

Data: [WFCD/warframe-items](https://github.com/WFCD/warframe-items), [warframestat.us](https://docs.warframestat.us) and [warframe.market](https://warframe.market). Fan-made and not affiliated with Digital Extremes.
