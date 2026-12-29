// The bot must say what the site says. This runs the site's own code (public/app.js, with a pretend page)
// next to the bot's copy of the logic, on every item.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NOW, sample } from './helpers.mjs';

const file = p => readFileSync(new URL('../../public/' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const els = new Map();
const fakeEl = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, innerHTML: '', children: [], addEventListener() {}, insertAdjacentHTML() {}, setAttribute() {}, scrollIntoView() {}, querySelector: () => null, querySelectorAll: () => [] });
const el = s => { if (!els.has(s)) els.set(s, fakeEl()); return els.get(s); };
const document = { querySelector: s => (/^#(detail|side|live|live-hint|rows|count|list-title|list-q|built|price)$/.test(s) ? el(s) : null), querySelectorAll: () => [], title: '' };
const siteFetch = async p => (p.startsWith('data/') ? new Response(file(p)) : new Response('no', { status: 502 }));

const src = file('app.js'), end = src.indexOf('\nbind();\n');
assert.ok(end > 0, 'app.js no longer starts with bind(); update this test');
const site = new Function('document', 'fetch', 'localStorage', 'location', 'matchMedia', `${src.slice(0, end)}
  return { state, loadItems, applyFilters, howToGet, load48, renderFarm, fillPrices, statusBadge, farmCard, farmPrefs, setWorld: w => { ws = w; liveResolve(); } };`)(
  document, siteFetch, { getItem: () => null, setItem() {} }, { hash: '' }, () => ({ matches: false }));
await site.loadItems();

const bot = await import('../src/framedex.js');
const ws = sample();
const plainHTML = s => s.replace(/<[^>]+>/g, '').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"');
const plainMD = s => s.replace(/\[((?:[^\[\]]|\[[^\]]*\])*)\]\(https:[^)]*\)/g, '$1').replace(/\*\*/g, '');

for (const [name, w] of [['no game data', null], ['live game data', ws]]) {
  test(`how to get it reads the same for every item: ${name}`, () => {
    assert.ok(Date.now() === NOW);
    site.setWorld(w);
    assert.equal(bot.items.length, site.state.items.length);
    for (const it of site.state.items) {
      assert.deepEqual(bot.howToGet(bot.byId.get(it.id), w).map(plainMD), site.howToGet(it).map(plainHTML), it.n);
      assert.equal(bot.status(bot.byId.get(it.id)), plainHTML(site.statusBadge(it)), it.n);
      if (it.farm) {
        const card = site.farmCard(it, it.farm), route = card.match(/<div class="route">([\s\S]*?)<\/div>/)?.[1] || '';
        assert.equal(bot.farmRoute(bot.byId.get(it.id), it.farm).join(''), plainHTML(route), it.n);
      }
    }
  });
}

test('search lists the same items in the same order', () => {
  const queries = ['rhino', 'rhino prime', 'rhino prime chassis', 'chassis', 'lith g1', 'axi a', 'primed', 'brton prme', 'energize', 'neurodes', 'rifle', 'forma', 'nikana prime blade', 'incarnon', 'xqzwv'];
  for (const q of queries) {
    site.state.q = q;
    site.applyFilters();
    // the site also lists missions, which have no command
    assert.deepEqual(bot.search(q).map(i => i.n), site.state.results.filter(i => !i.loc).slice(0, 25).map(i => i.n), q);
  }
});

test('Farm now recommends the same relics with the same scores, at every setting', async () => {
  site.setWorld(ws);
  for (const by of ['plat', 'ducats']) for (const squad of [1, 4]) for (const refine of [0, 1, 2, 3]) {
  Object.assign(site.farmPrefs, { by, squad, refine });
  await site.renderFarm(site.state.view);
  const html = el('#detail').innerHTML, card = html.slice(html.indexOf('Best relics right now'), html.indexOf('For your wishlist'));
  const want = [...card.matchAll(/<li>[\s\S]*?href="#\/i\/([^"]+)"[\s\S]*?hs-score[^>]*>([\s\S]*?)<\/span><\/li>/g)].slice(0, 3).map(m => [m[1], plainHTML(m[2])]);
  assert.equal(want.length, 3);
  const lead = bot.farm(ws, { refine, squad, valueOf: by === 'ducats' ? bot.rewardDucats : bot.rewardPlat }).lead;
  assert.deepEqual(lead.map(({ r, v }) => [r.id, by === 'ducats' ? `≈${Math.round(v)}d` : `≈${bot.plat(v)}`]), want, `${by} ${squad} ${refine}`);
  }
});

test('relic values and set-or-parts advice match the site', async () => {
  site.setWorld(ws);
  const box = el('#price');
  el('#detail').querySelector = s => (s === '#price' ? box : null);
  let sets = 0, relics = 0;
  for (const it of site.state.items) {
    const mine = bot.byId.get(it.id), cmp = bot.setVsParts(mine);
    if (it.cat !== 'relic' && !it.prime) continue;
    box.innerHTML = ''; box.remove = () => {}; box.parentElement = { children: [1] };
    await site.fillPrices(it, site.state.view);
    const said = plainHTML(box.innerHTML);
    if (cmp) {
      sets++;
      assert.ok(said.includes(plainMD(cmp.verdict)) && said.includes(`≈${bot.plat(cmp.set)}`) && said.includes(`≈${bot.plat(cmp.sum)}`), `${it.n}: ${said}`);
    } else assert.ok(!/usually/i.test(said), `${it.n}: ${said}`);
    if (it.rewards?.some(r => bot.prices.has(r.m))) {
      relics++;
      for (const [k, name] of [[0, 'Intact'], [3, 'Radiant']]) for (const [n, who] of [[1, 'solo'], [4, 'squad of 4']]) {
        assert.ok(said.includes(`${name} · ${who}≈${bot.plat(bot.relicValue(mine.rewards, bot.rewardPlat, k, n))}`), `${it.n}: ${said}`);
      }
    }
  }
  assert.ok(sets > 100 && relics > 500, `${sets} sets, ${relics} relics`);
});
