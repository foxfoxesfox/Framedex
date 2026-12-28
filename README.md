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
npm run build   # downloads WFCD data → public/data/items.json and locations.json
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
4. Cloudflare picks up the `functions/` folder automatically, which gives you `/api/live`, `/api/price/:slug` and `/api/ducats` with edge caching.
5. Custom domains → add `wf.foxesvx.dev`.

Item data refreshes every time the site deploys. If WFCD can't be reached during a build, the build keeps the data already in `public/data` instead of failing. To keep data fresh after game updates, trigger a redeploy (or add a Cloudflare deploy hook on a schedule).

## Files

- `scripts/build-data.mjs`: pulls the WFCD category files and warframe.market's item list, and writes `items.json` (about 3.5 MB, 490 KB gzipped) and `locations.json` (about 1 MB, 135 KB gzipped, loaded only on location pages)
- `public/`: the site (`index.html`, `style.css`, `app.js`)
- `functions/api/live.js`: world-state proxy (Baro, fissures, sortie, cycles, Nightwave, invasions), cached 60 seconds
- `functions/api/price/[slug].js`: current warframe.market orders for one item, cached 3 minutes
- `functions/api/ducats.js`: warframe.market's daily price data for all prime parts and sets, cached an hour
- `lib/edge-cache.js`: shared edge-cache helper for the functions (kept outside `functions/` so it isn't a route)
- `scripts/dev.mjs`: local server that also runs the functions

Prices marked "≈" come from warframe.market's daily summary data and are estimates; "cheapest seller online" is live.

Data: [WFCD/warframe-items](https://github.com/WFCD/warframe-items), [warframestat.us](https://docs.warframestat.us) and [warframe.market](https://warframe.market). Fan-made and not affiliated with Digital Extremes.
