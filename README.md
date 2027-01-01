# Framedex by Planarcadia

Framedex is the Planarcadia clan's quick-lookup catalogue for Warframe. The arcade look takes its cue from the clan's namesake, Planarcadia in Honkai: Star Rail, but uses no art or assets from that game. Search any Warframe, weapon, mod, arcane, relic, resource or mission to see:

- how to get it, written out as a route (blueprint source, best place for each part, which relics have a fissure open now);
- where every part drops, with relic odds from Intact to Radiant and which relics are vaulted;
- what it trades for on warframe.market, whether the set or the parts are cheaper, and which parts are worth more as ducats for Baro;
- for relics, the average platinum per opening at Intact and Radiant;
- for missions and enemies, everything they drop.

A Farm now page matches open Void Fissures to the unvaulted relics worth opening, and Live now shows what's happening in the game. Each open world and activity (Duviri, Baro, the Sortie and so on) also has its own page with what's on, what comes next and when, and what you can get there. The menu (Items, Live now, Farm now, Wishlist, Clan) is at the top on a computer and along the bottom on a phone.

## Run it locally

```
npm run build   # downloads WFCD and warframe.market data → public/data/ and data/market.json
npm run dev     # http://localhost:8787
```

Set `WF_CACHE=some/folder` before `npm run build` to keep the raw downloads and rebuild offline.

## Clan page

Edit `public/clan.json` to fill in the clan page: `tagline`, `about` (a short description) and `discord` (an invite link). Empty fields show as marked placeholders. Wishlists have their own page (`#/wishlist`); they are saved on each device and shared with a link.

## Deploy (Cloudflare Pages)

Live at `wf.foxesvx.dev`.

1. Push this folder to a GitHub repo.
2. In Cloudflare: Workers & Pages → Create → Pages → Connect to Git → pick the repo.
3. Framework preset: None · Build command: `npm run build` · Build output directory: `public`. Node 24 is pinned by `.node-version`. Keep it the same as `bot/.node-version`: Cloudflare may read either one when it builds the bot, which needs at least 22.19.
4. Cloudflare picks up the `functions/` folder automatically, which gives you `/api/live` and `/api/price/:slug` with edge caching.
5. Custom domains → add `wf.foxesvx.dev`.

Item data refreshes every time the site deploys. If WFCD can't be reached during a build, the build keeps the data already in `public/data` instead of failing.

### Trackers: one setup step for shared lists

The Trackers page has two tabs. **Mastery** saves on each visitor's device and needs nothing on Cloudflare. **Decorations** keeps checklists of every decoration with how many you have, shared by link (a view link for everyone, an edit link for whoever keeps it up to date), in a Cloudflare D1 database, which you attach once:

1. Cloudflare dashboard → Storage & Databases → D1 → Create database. Name it `framedex`.
2. Workers & Pages → the Pages project → Settings → Bindings → Add → D1 database. Variable name `DB`, database `framedex`. Save.
3. Redeploy (Deployments → the latest → Retry deployment), or push any change.

The tables create themselves on first use. Until the binding exists, the Decorations tab says shared lists aren't switched on yet. Locally, `npm run dev` keeps lists in `.wrangler/dev-lists.sqlite`.

The mastery tracker imports from a pasted spreadsheet or CSV. It has no import from a player's Warframe profile. Since update 38.0.8, Warframe only looks profiles up by account ID (`api.warframe.com/cdn/getProfileViewingData.php?playerId=`), and players can't easily find that ID: warframe.com/api/user-data is gone and the game log no longer prints it. Warframe's server also refuses Cloudflare (403) and sends no CORS headers.

### Prices: refreshed daily by a GitHub Action

warframe.market refuses requests from Cloudflare (403), both from the Pages build and from the functions. So:

- `public/data/prices.json` and `data/market.json` are committed. They hold warframe.market's daily prices and its item list (which links each item to its market page). The Cloudflare build reuses these committed copies when warframe.market refuses it.
- `.github/workflows/prices.yml` runs every day at 02:17 UTC on GitHub's servers. It downloads the prices, commits them, and the push makes Cloudflare rebuild the site. The item list is committed only when warframe.market adds items. To run it now: GitHub → Actions → Update prices → Run workflow.
- If warframe.market refuses GitHub too, the run fails with a red X (GitHub emails you) and the site keeps the last prices. Then refresh by hand: run `npm run build` on your PC, commit those two files and push. The site always shows the date the prices are from.
- The Action pushes to `main`, so pull in GitHub Desktop before you push your own changes.
- Live "cheapest seller online" prices only work where warframe.market answers, which today means the local dev server. On the hosted site the first refused request switches them off for the visit, and pages fall back to the daily averages.

## Discord bot

`bot/` is Planarcadia's own Discord bot. It runs as a small Cloudflare Worker, separate from the site, and answers with the same data. There's no server to rent.

| Command | What it does |
| --- | --- |
| `/item`, `/relic`, `/price` | Look something up: how to get it, best sources, daily average price |
| `/farm` | The best relics to open right now, ranked like the site's Farm now page, with the same choices: refinement, solo or squad of 4, platinum or ducats |
| `/baro` | Baro's stock or next visit |
| `/now` | Everything that's on: alerts, Sortie, Arbitration, Baro, Archon Hunt, Teshin, the Circuit, open worlds |
| `/help` | The channels and commands |
| `/lfg` | Posts a squad in #lfg, with Join, Leave and Close buttons, and pings its role |
| `/wish add`, `/wish remove`, `/wish list` | A relic list per person, with a ping when a fissure opens for one of them |
| `/setup` | Admins only: creates the bot's channels and roles and posts its messages. Safe to run again |
| `/staff` | Admins only: opens or closes staff applications |

Every 5 minutes it also checks the game and posts what's new, one channel per alert:

- **#baro**: his arrival with his stock (mentions @Baro), and a reminder 4 hours before he leaves. Between visits it says when and where he lands next
- **#fissures**: one board of open fissures, edited in place, plus a @Fissures mention for new Steel Path Omnia fissures (at most every 3 hours)
- **#sortie**: the daily Sortie, with its likeliest rewards (mentions @Sortie)
- **#archon-hunt**: the weekly Archon Hunt and the shard it gives (mentions @Archon Hunt)
- **#dailies**: what starts over at midnight UTC: Nightwave's daily acts, Darvo's deal and the other daily limits (mentions @Dailies)
- **#weeklies**: Monday's list: Archon shard, Teshin's offer, the Circuit, Archimedeas, Nightwave's weekly acts and Prime Resurgence (mentions @Weeklies)
- **#mission-alerts**: limited-time alerts, and invasions with rare rewards such as Vandal or Wraith parts; the everyday Fieldron, Detonite and Mutagen ones are left out (mentions @Mission Alerts)
- **#open-worlds**: one board with the Plains, Orb Vallis, Cambion Drift, Duviri and Zariman, edited in place, plus a @Open Worlds mention 5 minutes before night on the Plains
- **#arbitration**: the current Arbitration (mentions @Arbitration every hour; the old one is deleted)

Each post is deleted when what it's about is over, so a channel shows only what's current.

Alerts are silent by default. People who want a ping react with that alert's emoji in #alerts-setup, which gives them its role; only they are mentioned and notified. For this, **Server Settings** → **Engagement** → **Default Notification Settings** has to be **Only @mentions**; `/setup` checks it. Wishlist pings always make a sound.

**Squads.** People react with emoji in #lfg-roles to pick what they like to run. Each one gives them a role; taking the reaction back removes it. Everyone looks for squads in #lfg, where a role ping reaches only the people who picked it. Discord highlights everyone's own reactions for them. The bot looks every few seconds and makes the roles match the reactions, so giving someone one of these roles by hand doesn't last. Only people with Member, Aeon or Emanator get them. Anyone can tag these roles in a message, like `LF3 Archon Hunt @LFG Weeklies`, or use `/lfg`.

**Joining.** Newcomers see only #welcome and #announcements. They read the rules, press **Apply to join** and give their Warframe name. The application lands in #applications, where an Aeon or Emanator clicks **Approve** (gives Member and Trailblazer) or **Reject** (gives Guest). The bot then sends the applicant a private message with the decision and what to do next, or tells the officers when that person doesn't accept messages.

**Ranks.** The roles match the clan's ranks in the game: Aeon, Emanator, Arbiter, Pathstrider, Navigator, Memokeeper, Ranger, Trailblazer and Guest. Trailblazer comes with Member, which opens the clan channels. Ranger to Pathstrider are only a title and a name colour. Arbiter (moderator), Emanator (admin) and Aeon (leader) are staff, and those roles are always given by hand. The bot itself only takes decisions from Aeon and Emanator. Member is what opens the clan channels, so it stays on whatever someone's rank is.

Newcomers get Guest within 5 minutes of joining, and Trailblazer when they're approved. After 6 months in the server the bot sends someone a private message that they can apply for Ranger, after 1 year Memokeeper, 2 years Navigator and 3 years Pathstrider. They press the button there, or **Apply for promotion** in #ranks, which also tells anyone who's too early when they can. **My rank and days** shows someone's rank, what's next and how long they've been in the server, without applying. The application lands in #applications with a ping for everyone who has Aeon or Emanator, and one of them looks at their contributions and clicks **Promote** or **Not yet** (they can apply again after 30 days). The bot tells the member either way. If someone's private messages are closed, the bot asks the officers about them directly. The rank in Warframe has to be changed by hand. The bot never moves anyone down. To put someone on hold, give them Guest. #ranks explains all this to members; `/setup` posts it. The names, colours, times and the list of contributions are in `bot/config.js`.

**Staff applications.** Closed until an admin runs `/staff` and chooses Open; the same command closes them again. While they're open, #ranks has an **Apply for staff** button with a short form. Members can choose Arbiter after 1 year in the server and Emanator after 2. The application lands in #applications with a ping for the Aeon, and only an Aeon can **Accept** or **Decline** it. The bot tells the applicant, but doesn't give out the role. The questions and times are in `bot/config.js`.

**Reading only.** #info has the links to the website. There, and in #welcome, #announcements, #ranks, #alerts-setup, #lfg-roles and the alert channels, members can only read and react: `/setup` turns off writing and threads for @everyone. Admins, and roles that are allowed to write in those channels, still can. The list is `READ_ONLY` in `bot/config.js`.

Channel names and topics, role names, squad types, the rules and how often it pings are in `bot/config.js`.

### Set it up

You need one secret, the bot token. Treat it like a password: it goes from Discord straight into Cloudflare, never into this repo or a chat.

**1. Create the bot in Discord**

1. Open <https://discord.com/developers/applications> and click **New Application**. Name it (for example Framedex) and create it.
2. Open **Installation** on the left. Set **Install Link** to **None** and save.
3. Open **Bot**. Turn **Public Bot** off and save, so only you can add it to servers. Under "Privileged Gateway Intents", turn on only **Server Members Intent**, which lets it see when people joined.
4. Still on **Bot**, click **Reset Token**, then **Copy**. Discord shows it only once. Keep this tab open.

**2. Create the Worker in Cloudflare**

1. In the Cloudflare dashboard, open **Workers & Pages** → **Create application**, choose **GitHub** and pick the Framedex repo.
2. Fill in the project settings:
   - Name: `framedex-bot` (it has to be exactly this)
   - Build command: `npm run build:live`
   - Deploy command: `npx wrangler deploy`
   - Root directory (may be called Path, or sit under advanced settings): `bot`
3. Click **Save and Deploy** and wait for the build to finish. Cloudflare also creates the bot's storage.

**3. Add the token**

1. Open the `framedex-bot` Worker → **Settings** → **Variables and Secrets** → **Add**.
2. Type: **Secret**. Name: `DISCORD_TOKEN`. Value: paste the token. Click **Deploy**.

**4. Invite the bot**

1. In the Worker's **Settings** → **Domains & Routes**, open its `workers.dev` address. The page shows how the setup is going.
2. Within 5 minutes it shows an invite link. Open it, pick Planarcadia and approve. The bot asks for six permissions: View Channels, Send Messages, Embed Links, Add Reactions, Read Message History and Manage Roles.

**5. Let it into the private channels**

1. In Discord, right-click the **Alerts** category → **Edit Category** → **Permissions** → add the bot's role, and allow **View Channel**, **Send Messages** and **Embed Links**. In #welcome's own permissions, allow the bot's role **Send Messages**. In #lfg's, allow the same three as for Alerts.
2. In **Server Settings** → **Roles**, drag the bot's role to just below Emanator. Discord only lets a bot give out roles below its own.
3. In the same place, open the bot's role and turn on **Manage Channels**. It needs that only for `/setup`, so you can turn it off again afterwards.

**6. Connect the commands**

1. Copy the Worker's `workers.dev` address.
2. In the Discord Developer Portal, open your application → **General Information**, paste it into **Interactions Endpoint URL** and save. Discord tests it on the spot, so if it saves, it works.

The bot registers its own slash commands, so there's nothing to run for that. Run `/setup` once: it creates #lfg-roles, the alert and application channels and the roles, and lists anything left to do.

### If something's off

Open the Worker's `workers.dev` address. It lists what's missing.

- **"Missing Access" or "Missing Permissions"**: repeat step 5.
- **"Not found by name"**: a channel or role is missing (run `/setup`), hidden from the bot (step 5), or was renamed. Change it in `bot/config.js`, or rename it back.
- **"401"**: the token is wrong or was reset. Add the new one as in step 3.
- **The build says it needs a workers.dev subdomain**: open **Workers & Pages** once, pick a subdomain, then retry the build.

### Costs

It's built for Cloudflare's free plan, which stops at its limits instead of charging. A busy day uses about 300 of the 1,000 daily storage writes and 300 of the 1,000 daily storage lists. Each command is one of 100,000 daily requests.

### Good to know

- Every push redeploys the bot, and the daily price update is a push, so its prices and items stay as fresh as the site's.
- warframestat.us doesn't report the current Arbitration any more. The bot uses the fixed schedule from [browse.wf](https://browse.wf), packed in on each deploy for 60 days ahead. The Sortie's reward odds come from Digital Extremes' published drop tables the same way.
- It can't log deleted messages or react when someone joins; newcomers start by pressing the button in #welcome. That needs a program connected to Discord around the clock, which a Worker isn't.
- Forma, Orokin Reactors and Catalysts, Rivens, Archon Shards and a few other things aren't in the site's item list. `/item` answers those from a short list in `bot/src/game.js`.
- To test changes: `cd bot`, `npm install`, `npm test`. The tests also check that the bot still says the same as the site, so they fail if the two drift apart.
## Files

- `scripts/build-data.mjs`: pulls the WFCD category files and warframe.market's item list and daily prices, and writes `items.json` (about 3.5 MB, 490 KB gzipped), `locations.json` (about 1 MB, 135 KB gzipped, loaded only on location pages) and `prices.json`
- `data/market.json`: saved warframe.market item list, reused by builds that can't reach warframe.market (not served)
- `.github/workflows/prices.yml`: the daily price refresh
- `scripts/stamp.mjs`: during Cloudflare's build, adds a version to `app.js` and `style.css` in `index.html`, so visitors never get a mix of old and new files after an update
- `public/`: the site (`index.html`, `style.css`, `app.js`)
- `functions/api/live.js`: world-state proxy (Baro, fissures, sortie, cycles, Nightwave, invasions), cached 60 seconds. If warframestat.us fails or takes over 7 seconds, it serves the last good copy (kept up to a week); the page shows how old that is and works out the world timers itself
- `functions/api/price/[slug].js`: current warframe.market orders for one item, cached 3 minutes
- `lib/edge-cache.js`: shared edge-cache helper for the functions (kept outside `functions/` so it isn't a route)
- `scripts/dev.mjs`: local server that also runs the functions
- `bot/`: the Discord bot. `src/index.js` receives commands, `src/commands.js` answers them, `src/members.js` handles applications, `src/ranks.js` promotions, `src/staff.js` staff applications, `src/setup.js` builds the channels and roles, `src/alerts.js` posts the alerts, `src/framedex.js` is the site's lookup logic, and `build.mjs` packs the data in

Prices marked "≈" come from warframe.market's daily summary data and are estimates; "cheapest seller online" is live.

Data: [WFCD/warframe-items](https://github.com/WFCD/warframe-items), [warframestat.us](https://docs.warframestat.us) and [warframe.market](https://warframe.market). Fan-made and not affiliated with Digital Extremes.
