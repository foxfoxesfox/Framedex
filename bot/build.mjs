// Packs the site's data files into generated/data.js, which ships inside the Worker.
// (Cloudflare's free plan allows 10 ms of work per request, too little to parse items.json each time.
// Bundled data is parsed once, when the Worker starts.)
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const read = async p => JSON.parse(await readFile(new URL(p, import.meta.url), 'utf8'));
const data = await read('../public/data/items.json');
const prices = await read('../public/data/prices.json');

const pick = (o, keys) => Object.fromEntries(keys.filter(k => o[k] !== undefined).map(k => [k, o[k]]));
const drops = list => list?.map(d => pick(d, ['l', 'id', 'ch', 'chR', 'vaulted']));
const items = data.items.map(it => ({
  ...pick(it, ['id', 'n', 'cat', 't', 'tier', 'img', 'prime', 'vaulted', 'tradable', 'm', 'mr', 'build', 'farm', 'sold', 'incarnon']),
  mod: it.mod && pick(it.mod, ['compat', 'rank', 'max']),
  drops: drops(it.drops),
  bpDrops: drops(it.bpDrops),
  parts: it.parts?.map(p => ({ ...pick(p, ['n', 'id', 'qty', 'm', 'ducats']), drops: drops(p.drops) })),
  rewards: it.rewards?.map(r => pick(r, ['n', 'id', 'm', 'ch', 'chR'])),
}));

// warframestat.us no longer knows the current Arbitration, but the rotation is fixed and browse.wf publishes it:
// one "unix time,node" line per hour. Keep the next 60 days; every deploy renews them.
async function arbitrations() {
  const get = async url => {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`${url} answered ${res.status}`);
    return res.text();
  };
  try {
    const [schedule, nodeText] = await Promise.all([get('https://browse.wf/arbys.txt'), get('https://api.warframestat.us/solNodes')]);
    const nodes = JSON.parse(nodeText), from = Date.now() / 1000 - 3600, to = from + 60 * 86400;
    const out = {};
    for (const line of schedule.split('\n')) {
      const [at, id] = line.trim().split(',');
      const n = nodes[id];
      if (at >= from && at <= to && n?.type) out[at] = [n.value, n.type, n.enemy];
    }
    return out;
  } catch (err) {
    console.warn(`No Arbitration schedule (${err.message}). The bot will skip Arbitration posts until the next deploy.`);
    return {};
  }
}

// what a Sortie can give, and how likely. The site's data leaves out rewards that aren't items, such as Rivens and Endo
async function sortieRewards() {
  try {
    const res = await fetch('https://drops.warframestat.us/data/sortieRewards.json', { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`answered ${res.status}`);
    return (await res.json()).sortieRewards.map(r => [r.itemName, r.chance]);
  } catch (err) {
    console.warn(`No Sortie rewards (${err.message}). Sortie posts won't show the odds until the next deploy.`);
    return [];
  }
}

const [schedule, rewards] = await Promise.all([arbitrations(), sortieRewards()]);
const out = {
  items,
  locs: (data.locs || []).map(l => l[0]),
  priceDay: prices.day,
  prices: Object.fromEntries(Object.entries(prices.prices).filter(([id]) => data.wfm[id]).map(([id, p]) => [data.wfm[id], p])),
  arbitrations: schedule,
  sortieRewards: rewards,
};
const json = JSON.stringify(out);
await mkdir(new URL('generated/', import.meta.url), { recursive: true });
await writeFile(new URL('generated/data.js', import.meta.url), `export default JSON.parse(${JSON.stringify(json)});\n`);
console.log(`Packed ${items.length} items, ${Object.keys(out.prices).length} prices (${out.priceDay}) and ${Object.keys(out.arbitrations).length} Arbitrations: ${(json.length / 1e6).toFixed(1)} MB`);
