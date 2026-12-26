# Framedex

A quick-lookup catalogue for Warframe. Search any Warframe, weapon, mod, arcane, relic or resource to see what it's built from and where each part drops, with relic odds from Intact to Radiant and which relics are vaulted. A side panel shows what's live in the game right now.

## Run it locally

```
npm run build   # downloads WFCD data → public/data/items.json
npm run dev     # http://localhost:8787
```

Set `WF_CACHE=some/folder` before `npm run build` to keep the raw downloads and rebuild offline.

## Deploy (Cloudflare Pages)

1. Push this folder to a GitHub repo.
2. In Cloudflare: Workers & Pages → Create → Pages → connect the repo.
3. Build command: `npm run build` · Build output directory: `public`.
4. The `functions/` folder is picked up automatically, which gives you `/api/live` with 60-second edge caching.
5. Add a custom domain (e.g. `wf.foxesvx.dev`).

Item data refreshes every time it deploys. To keep it fresh after game updates, trigger a redeploy (or add a Cloudflare deploy hook on a schedule).

## Files

- `scripts/build-data.mjs`: pulls the WFCD category files and slims them to one `items.json` (about 3 MB, 430 KB gzipped)
- `public/`: the site (`index.html`, `style.css`, `app.js`)
- `functions/api/live.js`: world-state proxy (Baro, fissures, sortie, cycles, Nightwave, invasions)
- `scripts/dev.mjs`: local server that also runs the function

Data: [WFCD/warframe-items](https://github.com/WFCD/warframe-items) and [warframestat.us](https://docs.warframestat.us). Fan-made and not affiliated with Digital Extremes.
