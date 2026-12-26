// Framedex — quick-lookup catalogue for Warframe items.
const IMG = 'https://cdn.warframestat.us/img/';
const WS_DIRECT = 'https://api.warframestat.us/pc/?language=en';
const PAGE = 80;

const CATS = [
  ['all', 'All'], ['warframe', 'Warframes'], ['primary', 'Primary'], ['secondary', 'Secondary'],
  ['melee', 'Melee'], ['archwing', 'Archwing'], ['companion', 'Companions'], ['mod', 'Mods'],
  ['arcane', 'Arcanes'], ['relic', 'Relics'], ['resource', 'Resources'],
];
const CAT_LABEL = Object.fromEntries(CATS);
const ORDER = CATS.map(c => c[0]);
const DMG_COLORS = {
  impact: '#8aa0c8', puncture: '#c9ced8', slash: '#e27a6f', heat: '#f29a4a', cold: '#8fd3ff',
  electricity: '#b98cff', toxin: '#8ee08a', blast: '#f2c94c', radiation: '#e0e36b', gas: '#9bd18a',
  magnetic: '#6fa8ff', viral: '#d977b0', corrosive: '#b6d957', void: '#62d2c3', tau: '#f5f0dc', true: '#ffffff',
};
const POL = { madurai: 'Madurai', vazarin: 'Vazarin', naramon: 'Naramon', zenurik: 'Zenurik', unairu: 'Unairu', penjaga: 'Penjaga', umbra: 'Umbra', aura: 'Aura', any: 'Any' };

// one stroke icon set, 24px grid, 2px stroke
const ICONS = {
  back: '<path d="M15 18l-6-6 6-6"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  next: '<path d="M9 18l6-6-6-6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
};
const icon = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;
const ARROW = '<span class="arrow" aria-hidden="true">→</span><span class="sr-only"> to </span>';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => (typeof n === 'number' ? n.toLocaleString('en-US') : n);
const img = (name, cls = 'thumb') => name
  ? `<img class="${cls}" src="${IMG}${encodeURIComponent(name)}" alt="" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">`
  : `<span class="${cls}"></span>`;
const link = (id, text) => (id ? `<a href="#/i/${esc(id)}">${esc(text)}</a>` : esc(text));
const norm = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const state = { items: [], byId: new Map(), byName: new Map(), q: '', cat: 'all', prime: false, unvaulted: false, tradable: false, sort: 'name', results: [], shown: 0, active: -1, current: null };

// ---------- data ----------
async function loadItems() {
  const res = await fetch('data/items.json');
  if (!res.ok) throw new Error(res.status);
  const data = await res.json();
  state.items = data.items;
  for (const it of data.items) {
    state.byId.set(it.id, it);
    const key = norm(it.n);
    if (!state.byName.has(key)) state.byName.set(key, it);
    // haystack: name + type + part names + relic reward names, for "where does X come from" searches
    it._name = norm(it.n);
    it._hay = norm([it.n, it.t, it.mod?.compat, ...(it.parts || []).map(p => p.n), ...(it.rewards || []).map(r => r.n)].filter(Boolean).join(' '));
  }
  $('#built').textContent = `data from ${new Date(data.built).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
const findByName = name => (name && state.byName.get(norm(name.replace(/ Blueprint$/i, '')))) || state.byName.get(norm(name || ''));

function skeletonRows(n = 9) {
  $('#rows').innerHTML = Array.from({ length: n }, () => `<li class="skel"><div class="row"><span class="thumb"></span><span><i></i><i></i></span><span></span></div></li>`).join('');
  $('#count').textContent = 'Loading…';
}

// ---------- list ----------
function score(it, tokens, q) {
  if (!tokens.length) return 1;
  for (const t of tokens) if (!it._hay.includes(t)) return 0;
  if (it._name === q) return 100;
  if (q.startsWith(it._name + ' ')) return 90; // "rhino prime chassis" → Rhino Prime
  if (it._name.startsWith(q)) return 80;
  if (tokens.every(t => it._name.includes(t))) return 60;
  return 20; // matched through a part / reward / type
}

function applyFilters() {
  const q = norm(state.q);
  const tokens = q ? q.split(' ') : [];
  const out = [];
  for (const it of state.items) {
    if (state.cat !== 'all' && it.cat !== state.cat) continue;
    if (state.prime && !it.prime && !/prime/i.test(it.n)) continue;
    if (state.unvaulted && it.vaulted) continue;
    if (state.tradable && !it.tradable) continue;
    const s = score(it, tokens, q);
    if (s) out.push([s, it]);
  }
  const by = {
    // with no search in "All", group by category (Warframes first) instead of a pure A–Z list
    name: !tokens.length && state.cat === 'all'
      ? (a, b) => ORDER.indexOf(a[1].cat) - ORDER.indexOf(b[1].cat) || a[1].n.localeCompare(b[1].n)
      : (a, b) => a[1].n.localeCompare(b[1].n),
    new: (a, b) => (b[1].added || '').localeCompare(a[1].added || '') || a[1].n.localeCompare(b[1].n),
    mr: (a, b) => (b[1].mr || 0) - (a[1].mr || 0) || a[1].n.localeCompare(b[1].n),
  }[state.sort];
  out.sort((a, b) => (tokens.length ? b[0] - a[0] : 0) || by(a, b));
  state.results = out.map(x => x[1]);
  state.shown = 0;
  state.active = tokens.length && state.results.length ? 0 : -1;
  $('#rows').innerHTML = '';
  $('#count').textContent = `${fmt(state.results.length)} ${state.results.length === 1 ? 'item' : 'items'}`;
  $('#list-title').textContent = state.q ? `Results for “${state.q}”` : state.cat === 'all' ? 'All items' : CAT_LABEL[state.cat];
  if (!state.results.length) {
    const narrowed = state.cat !== 'all' || state.prime || state.unvaulted || state.tradable;
    $('#rows').innerHTML = `<li class="empty"><b>No items match${state.q ? ` “${esc(state.q)}”` : ''}</b>
      ${narrowed ? 'Filters are narrowing the list. Clear them to search everything.' : 'Check the spelling, or search a part name like “chassis” or a relic like “lith g1”.'}
      ${narrowed ? `<br><button class="btn" type="button" id="clear-filters">Clear filters</button>` : ''}</li>`;
  }
  renderMore();
}

function clearFilters() {
  Object.assign(state, { cat: 'all', prime: false, unvaulted: false, tradable: false });
  for (const id of ['#f-prime', '#f-unvaulted', '#f-tradable']) $(id).checked = false;
  document.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-selected', c.dataset.cat === 'all'));
  applyFilters();
}

function rowMeta(it) {
  const bits = [esc(it.t || CAT_LABEL[it.cat])];
  if (it.mr) bits.push(`MR ${it.mr}`);
  if (it.mod?.compat && it.cat === 'mod') bits.push(esc(it.mod.compat));
  if (it.mod?.rarity) bits.push(`<span class="r-${esc(it.mod.rarity)}">${esc(it.mod.rarity)}</span>`);
  const q = norm(state.q);
  if (q && !q.split(' ').every(t => it._name.includes(t))) {
    const via = [...(it.parts || []), ...(it.rewards || [])].find(p => q.split(' ').every(t => norm(p.n).includes(t)));
    if (via) bits.push(`has <mark>${esc(via.n)}</mark>`);
  }
  return bits.join(' · ');
}

function statusBadge(it) {
  if (it.vaulted) return '<span class="badge vaulted">Vaulted</span>';
  if (it.cat === 'relic' || it.prime) return '<span class="badge avail">Available</span>';
  return '';
}

function rowHTML(it, i) {
  return `<li><a class="row" href="#/i/${esc(it.id)}" data-i="${i}" ${state.current === it.id ? 'aria-current="true"' : ''}>
    ${img(it.img)}
    <span><div class="row-name">${esc(it.n)}</div><div class="row-meta">${rowMeta(it)}</div></span>
    <span class="row-tags">${statusBadge(it)}</span></a></li>`;
}

function renderMore() {
  const next = state.results.slice(state.shown, state.shown + PAGE);
  if (!next.length) return;
  $('#rows').insertAdjacentHTML('beforeend', next.map((it, k) => rowHTML(it, state.shown + k)).join(''));
  state.shown += next.length;
  markActive();
}

function markActive() {
  document.querySelectorAll('.row.kbd').forEach(r => r.classList.remove('kbd'));
  if (state.active < 0) return;
  const el = document.querySelector(`.row[data-i="${state.active}"]`);
  if (el) { el.classList.add('kbd'); el.scrollIntoView({ block: 'nearest' }); }
}

// ---------- detail ----------
const fmtTime = s => { if (!s) return ''; const d = Math.floor(s / 86400), h = Math.round((s % 86400) / 3600); return d ? `${d}d${h ? ` ${h}h` : ''}` : h ? `${h}h` : `${Math.round(s / 60)}m`; };
const chance = d => (d.chR != null ? `<b>${d.ch}%</b>${ARROW}${d.chR}%` : d.ch != null ? `<b>${d.ch}%</b>` : '');

function dropsHTML(drops, cap = 4) {
  if (!drops?.length) return '';
  const li = d => {
    const tag = d.vaulted ? '<span class="badge vaulted">Vaulted</span>' : d.id ? '<span class="badge avail">Available</span>' : '';
    return `<li><span class="loc${d.vaulted ? ' vaulted' : ''}">${link(d.id, d.l)}${tag}</span><span class="ch">${chance(d)}</span></li>`;
  };
  const rest = drops.slice(cap);
  return drops.slice(0, cap).map(li).join('') +
    (rest.length ? `<li><button class="more" type="button" data-more='${esc(JSON.stringify(rest))}'>${rest.length} more ${rest.length === 1 ? 'source' : 'sources'} ${icon('down')}</button></li>` : '');
}

const stat = (k, v) => `<div class="stat"><dt>${esc(k)}</dt><dd>${v}</dd></div>`;
const pips = n => `<span class="pips" role="img" aria-label="${n} of 5">${[1, 2, 3, 4, 5].map(i => `<span class="${i <= n ? 'on' : ''}"></span>`).join('')}</span>`;

function renderDetail(it) {
  const tags = [`<span class="badge">${esc(it.t || CAT_LABEL[it.cat])}</span>`];
  if (it.prime) tags.push('<span class="badge prime">Prime</span>');
  const sb = statusBadge(it); if (sb) tags.push(sb);
  if (it.mr) tags.push(`<span class="badge">MR ${it.mr}</span>`);
  if (it.tradable) tags.push('<span class="badge">Tradable</span>');

  const s = [];
  s.push(`<div class="card"><a class="detail-close" href="#/"><span class="d">${icon('close')} Close</span><span class="m">${icon('back')} All items</span></a>
    <div class="hero">${img(it.img, 'thumb lg')}<div><h2>${esc(it.n)}</h2>
    <div class="sub">${esc(CAT_LABEL[it.cat] || '')}${it.added ? ` · added ${esc(it.added.slice(0, 4))}` : ''}</div>
    <div class="tags">${tags.join('')}</div></div></div>
    ${it.desc ? `<p class="desc">${esc(it.desc)}</p>` : ''}
    <div class="actions">
      ${it.wiki ? `<a class="btn" href="${esc(it.wiki)}" target="_blank" rel="noopener">Wiki ${icon('external')}</a>` : ''}
      ${marketLink(it)}
      <button class="btn" id="copy-link" type="button">${icon('link')} <span>Copy link</span></button>
    </div></div>`);

  if (it.parts?.length) {
    const ducats = it.parts.reduce((t, p) => t + (p.ducats || 0) * (p.qty || 1), 0);
    const meta = [it.build?.credits && `${fmt(it.build.credits)} credits`, it.build?.time && fmtTime(it.build.time), ducats && `${ducats} ducats in parts`].filter(Boolean).join(' · ');
    s.push(`<div class="card"><h2>How to build <small>${meta}</small></h2>
      ${it.parts.map(p => `<div class="part"><div class="part-head">${img(p.img, 'thumb sm')}
        <div><div class="nm">${p.id ? link(p.id, p.n) : esc(p.n)}</div>${p.qty > 1 ? `<div class="meta">×${fmt(p.qty)}</div>` : ''}</div>
        ${p.ducats ? `<span class="ducats">${p.ducats} ducats</span>` : '<span></span>'}</div>
        ${p.drops?.length ? `<ul class="drops">${dropsHTML(p.drops)}</ul>` : ''}</div>`).join('')}
      ${it.bpDrops?.length ? `<div class="label">Blueprint drops from</div><ul class="drops flat">${dropsHTML(it.bpDrops)}</ul>` : ''}
      ${it.build?.plat ? `<p class="note">Or buy it pre-built from the in-game market for ${fmt(it.build.plat)} platinum.</p>` : ''}</div>`);
  }

  if (it.rewards?.length) {
    s.push(`<div class="card"><h2>Rewards <small>Intact${ARROW}Radiant</small></h2><table class="rewards">
      <thead><tr><th>Item</th><th>Rarity</th><th class="num">Chance</th></tr></thead><tbody>
      ${it.rewards.map(r => `<tr><td>${link(r.id, r.n)}</td><td class="r-${esc(r.r)}">${esc(r.r)}</td><td class="num">${r.ch}%${r.chR != null ? `${ARROW}${r.chR}%` : ''}</td></tr>`).join('')}
      </tbody></table></div>`);
  }

  if (it.mod) {
    const m = it.mod;
    s.push(`<div class="card"><h2>At max rank <small>${m.rank != null ? `rank ${m.rank}` : ''}</small></h2>
      ${m.max?.length ? `<ul class="modlines">${m.max.map(l => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}
      <div class="label">Details</div><dl class="stats">
      ${m.rarity ? stat('Rarity', `<span class="r-${esc(m.rarity)}">${esc(m.rarity)}</span>`) : ''}
      ${m.pol ? stat('Polarity', esc(POL[m.pol] || m.pol)) : ''}
      ${m.drain != null ? stat('Base drain', m.drain) : ''}
      ${m.compat ? stat('Fits', esc(m.compat)) : ''}
      ${m.set ? stat('Set', esc(m.set)) : ''}
      ${m.augment ? stat('Augment', 'Yes') : ''}
      ${m.exilus ? stat('Exilus', 'Yes') : ''}</dl></div>`);
  }

  if ((it.stats && Object.keys(it.stats).length) || it.dispo) {
    s.push(`<div class="card"><h2>Stats</h2><dl class="stats">${Object.entries(it.stats || {}).map(([k, v]) => stat(k, esc(fmt(v)))).join('')}
      ${it.aura ? stat('Aura', esc(POL[it.aura] || it.aura)) : ''}
      ${it.pol?.length ? stat('Polarities', esc(it.pol.map(p => POL[p] || p).join(', '))) : ''}
      ${it.exilus ? stat('Exilus', esc(POL[it.exilus] || it.exilus)) : ''}
      ${it.dispo ? stat('Riven disposition', pips(it.dispo)) : ''}</dl>
      ${it.dmg && Object.keys(it.dmg).length ? dmgHTML(it.dmg) : ''}</div>`);
  }

  if (it.abilities?.length) {
    s.push(`<div class="card"><h2>Abilities</h2><ol class="abil">
      ${it.passive ? `<li><span class="n"></span><b>Passive</b><p>${esc(it.passive.replace(/\|[A-Z_]+\|/g, 'X'))}</p></li>` : ''}
      ${it.abilities.map((a, i) => `<li><span class="n">${i + 1}</span><b>${esc(a.n)}</b><p>${esc(a.d)}</p></li>`).join('')}</ol></div>`);
  }

  if (it.drops?.length) {
    s.push(`<div class="card"><h2>${it.cat === 'relic' ? 'Where to get this relic' : 'Where it drops'}</h2><ul class="drops flat">${dropsHTML(it.drops, 6)}</ul></div>`);
  } else if (it.cat === 'resource' && !it.parts) {
    const where = it.desc?.match(/Location:\s*(.+)/i);
    if (where) s.push(`<div class="card"><h2>Where to find it</h2><p style="margin:0">${esc(where[1])}</p></div>`);
  }

  if (it.usedIn?.length) {
    s.push(`<div class="card"><h2>Used in <small>${fmt(it.usedCount)} ${it.usedCount === 1 ? 'recipe' : 'recipes'}</small></h2><div class="pills">
      ${it.usedIn.map(id => state.byId.get(id)).filter(Boolean).map(u => `<a class="pill" href="#/i/${esc(u.id)}">${esc(u.n)}</a>`).join('')}
      ${it.usedCount > it.usedIn.length ? `<span class="pill muted">and ${it.usedCount - it.usedIn.length} more</span>` : ''}</div></div>`);
  }

  const el = $('#detail');
  el.innerHTML = s.join('');
  el.hidden = false;
  el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
  $('#live').hidden = true;
  $('#side').scrollTop = 0;
  document.title = `${it.n} · Framedex`;
  $('#copy-link')?.addEventListener('click', e => {
    const b = e.currentTarget;
    navigator.clipboard?.writeText(location.href).then(() => {
      b.classList.add('done'); b.innerHTML = `${icon('check')} <span>Link copied</span>`;
      setTimeout(() => { b.classList.remove('done'); b.innerHTML = `${icon('link')} <span>Copy link</span>`; }, 1600);
    });
  });
}

function marketLink(it) {
  if (!it.tradable) return '';
  const slug = it.market || (['mod', 'arcane'].includes(it.cat) ? it.n.toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') : it.prime ? it.n.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '_set' : '');
  return slug ? `<a class="btn" href="https://warframe.market/items/${esc(slug)}" target="_blank" rel="noopener">Prices ${icon('external')}</a>` : '';
}
function dmgHTML(dmg) {
  const total = Object.values(dmg).reduce((a, b) => a + b, 0) || 1;
  const e = Object.entries(dmg).sort((a, b) => b[1] - a[1]);
  const name = k => k[0].toUpperCase() + k.slice(1);
  return `<div class="label">Damage</div><div class="dmgbar" role="img" aria-label="${esc(e.map(([k, v]) => `${name(k)} ${v}`).join(', '))}">${e.map(([k, v]) => `<span style="flex:${v / total};background:${DMG_COLORS[k] || '#888'}"></span>`).join('')}</div>
    <div class="dmglegend">${e.map(([k, v]) => `<span><i style="background:${DMG_COLORS[k] || '#888'}"></i>${esc(name(k))}<b>${fmt(v)}</b></span>`).join('')}</div>`;
}

// ---------- routing ----------
function route() {
  const m = location.hash.match(/^#\/i\/(.+)$/);
  const it = m && state.byId.get(decodeURIComponent(m[1]));
  state.current = it ? it.id : null;
  document.body.classList.toggle('item', !!it);
  document.body.classList.toggle('live', !it && location.hash === '#/live');
  document.querySelectorAll('.row[aria-current]').forEach(r => r.removeAttribute('aria-current'));
  if (it) {
    document.querySelector(`.row[href="#/i/${CSS.escape(it.id)}"]`)?.setAttribute('aria-current', 'true');
    renderDetail(it);
    if (matchMedia('(max-width: 960px)').matches) window.scrollTo(0, 0);
  } else {
    $('#detail').hidden = true;
    $('#live').hidden = false;
    document.title = 'Framedex · every Warframe item, part and relic';
  }
}

// ---------- live world state ----------
let ws = null, fissMode = 'normal';
function liveSkeleton() {
  $('#live').innerHTML = `<div class="live-title"><h2>Now in Warframe</h2><span>PC · your local time</span></div>` +
    [3, 6, 4].map(n => `<div class="card skel">${Array.from({ length: n }, () => '<i style="margin:10px 0"></i>').join('')}</div>`).join('');
}
async function loadLive() {
  lastFetch = Date.now();
  try {
    let res = await fetch('/api/live').catch(() => null);
    if (!res?.ok || !(res.headers.get('content-type') || '').includes('json')) res = await fetch(WS_DIRECT);
    ws = await res.json();
    renderLive();
  } catch {
    if (ws) return; // keep the last good state on a failed refresh
    $('#live').innerHTML = `<div class="live-title"><h2>Now in Warframe</h2></div><div class="card"><p style="margin:0">Couldn't reach the live game data. The catalogue still works, and this panel retries every 5 minutes.</p></div>`;
    $('#ticker').innerHTML = '<span class="tick"><span class="dot off"></span>Live game data unavailable</span>';
  }
}

function left(exp) {
  const ms = new Date(exp) - Date.now();
  if (!(ms > 0)) return 'ended';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
}
const cdText = (exp, prefix) => { const t = left(exp); return t === 'ended' ? 'updating…' : prefix + t; };
const cd = (exp, prefix = '') => `<span class="cd" data-exp="${esc(exp)}" data-prefix="${esc(prefix)}">${cdText(exp, prefix)}</span>`;
const nameLink = name => { const it = findByName(name); return it ? link(it.id, name) : esc(name); };

function renderLive() {
  if (!ws) return;
  const now = Date.now();
  const baro = ws.voidTrader;
  const baroHere = baro && new Date(baro.activation) <= now && new Date(baro.expiry) > now;
  const cyc = [
    ['Cetus', ws.cetusCycle], ['Orb Vallis', ws.vallisCycle], ['Cambion Drift', ws.cambionCycle], ['Duviri', ws.duviriCycle],
  ].filter(c => c[1]);

  // ticker
  const t = [`<a class="tick tick-more" href="#/live">Live info ${icon('next')}</a>`];
  if (baro) t.push(`<span class="tick"><span class="dot ${baroHere ? '' : 'off'}"></span>${baroHere ? `<b>Baro Ki'Teer</b> at ${esc(baro.location)} · leaves in ${cd(baro.expiry)}` : `Baro arrives in ${cd(baro.activation)}`}</span>`);
  for (const [n, c] of cyc) t.push(`<span class="tick">${n} <b class="st-${esc(c.state)}">${esc(c.state)}</b> ${cd(c.expiry)}</span>`);
  if (ws.steelPath?.currentReward) t.push(`<span class="tick">Teshin <b>${esc(ws.steelPath.currentReward.name)}</b></span>`);
  if (ws.sortie?.boss) t.push(`<span class="tick">Sortie <b>${esc(ws.sortie.boss)}</b> ${cd(ws.sortie.expiry)}</span>`);
  $('#ticker').innerHTML = t.join('');

  const cards = [`<div class="live-title"><h2>Now in Warframe</h2><span>PC · your local time</span></div>`];

  if (cyc.length) cards.push(`<div class="card"><h2>Open worlds</h2><div class="cycles">${cyc.map(([n, c]) => `<div class="cycle"><div class="where">${n}</div><div class="state st-${esc(c.state)}">${esc(c.state)}</div><div class="left">${cd(c.expiry, 'changes in ')}</div></div>`).join('')}</div>
    ${ws.duviriCycle?.choices?.length ? `<div class="label">Circuit picks this week</div>${ws.duviriCycle.choices.map(ch => `<div class="pills" style="margin-bottom:6px">${ch.choices.map(c => { const it = findByName(c); return it ? `<a class="pill" href="#/i/${esc(it.id)}">${esc(c)}</a>` : `<span class="pill">${esc(c)}</span>`; }).join('')}</div>`).join('')}` : ''}</div>`);

  if (baro) cards.push(`<div class="card"><h2>Baro Ki'Teer <small>${baroHere ? `${esc(baro.location)} · leaves in ${cd(baro.expiry)}` : `arrives in ${cd(baro.activation)} · ${esc(baro.location)}`}</small></h2>
    ${baroHere && baro.inventory?.length ? `<ul class="baro-inv">${baro.inventory.map(i => `<li><span>${nameLink(i.item)}</span><span class="ducats">${fmt(i.ducats)} ducats <span class="cr">· ${fmt(i.credits)} cr</span></span></li>`).join('')}</ul>` : '<p class="muted" style="margin:0;font-size:13.5px">His stock shows up here when he arrives.</p>'}</div>`);

  const fis = (ws.fissures || []).filter(f => !f.expired && new Date(f.expiry) > now);
  if (fis.length) {
    const pick = f => fissMode === 'storm' ? f.isStorm : fissMode === 'hard' ? f.isHard && !f.isStorm : !f.isHard && !f.isStorm;
    const tiers = ['Lith', 'Meso', 'Neo', 'Axi', 'Requiem', 'Omnia'];
    const list = fis.filter(pick).sort((a, b) => tiers.indexOf(a.tier) - tiers.indexOf(b.tier) || new Date(a.expiry) - new Date(b.expiry));
    cards.push(`<div class="card"><h2>Void Fissures <span class="seg" id="fiss-seg" role="group" aria-label="Fissure type">
      ${[['normal', 'Normal'], ['hard', 'Steel Path'], ['storm', 'Void Storm']].map(([k, l]) => `<button type="button" data-mode="${k}" aria-pressed="${fissMode === k}">${l}</button>`).join('')}</span></h2>
      ${list.length ? `<ul class="fiss">${list.map(f => `<li><span class="tier">${esc(f.tier)}</span><span>${esc(f.missionType)} <span class="node">${esc(f.node)} · ${esc(f.enemy)}</span></span>${cd(f.expiry)}</li>`).join('')}</ul>` : '<p class="muted" style="margin:0;font-size:13.5px">None of this type right now.</p>'}</div>`);
  }

  if (ws.sortie?.variants?.length) cards.push(`<div class="card"><h2>Sortie <small>${esc(ws.sortie.boss)} · ${cd(ws.sortie.expiry)}</small></h2><ul class="list">
    ${ws.sortie.variants.map(v => `<li>${esc(v.missionType)} <span class="node">${esc(v.node)}</span><div class="sub">${esc(v.modifier)}</div></li>`).join('')}</ul></div>`);

  if (ws.archonHunt?.missions?.length) cards.push(`<div class="card"><h2>Archon Hunt <small>${ws.archonHunt.boss ? `${esc(ws.archonHunt.boss)} · ` : ''}${cd(ws.archonHunt.expiry)}</small></h2><ul class="list">
    ${ws.archonHunt.missions.map(m => `<li>${esc(m.type)} <span class="node">${esc(m.node)}</span></li>`).join('')}</ul></div>`);

  if (ws.steelPath?.currentReward) cards.push(`<div class="card"><h2>Steel Path honors <small>rotates in ${cd(ws.steelPath.expiry)}</small></h2>
    <p style="margin:0">Teshin has <b>${nameLink(ws.steelPath.currentReward.name)}</b> for ${ws.steelPath.currentReward.cost} Steel Essence.</p></div>`);

  const inv = (ws.invasions || []).filter(i => !i.completed);
  if (inv.length) cards.push(`<div class="card"><h2>Invasions</h2><ul class="list">${inv.map(i => {
    const rw = side => (side?.reward?.countedItems || []).map(c => `${c.count > 1 ? c.count + '× ' : ''}${nameLink(c.type)}`).join(', ');
    const a = rw(i.attacker), d = rw(i.defender);
    return `<li>${esc(i.desc)} <span class="node">${esc(i.node)}</span><div class="sub">${[a, d].filter(Boolean).join(' <span class="muted">or</span> ') || '<span class="muted">Credits only</span>'}</div></li>`;
  }).join('')}</ul></div>`);

  if (ws.nightwave?.activeChallenges?.length) cards.push(`<div class="card"><h2>Nightwave <small>season ${esc(ws.nightwave.season)}</small></h2><ul class="list">
    ${ws.nightwave.activeChallenges.sort((a, b) => (a.isDaily ? 0 : 1) - (b.isDaily ? 0 : 1) || b.reputation - a.reputation).map(c => `<li>${esc(c.title)} <span class="node">${fmt(c.reputation)} standing${c.isDaily ? ' · daily' : c.isElite ? ' · elite' : ''}</span><div class="sub">${esc(c.desc)}</div></li>`).join('')}</ul></div>`);

  $('#live').innerHTML = cards.join('');
  $('#fiss-seg')?.addEventListener('click', e => { const m = e.target.closest('button')?.dataset.mode; if (m) { fissMode = m; renderLive(); } });
}

let lastFetch = 0;
function tickCountdowns() {
  let ended = false;
  document.querySelectorAll('.cd[data-exp]').forEach(el => {
    const t = left(el.dataset.exp);
    if (t === 'ended') ended = true;
    el.textContent = cdText(el.dataset.exp, el.dataset.prefix);
  });
  // a cycle or mission just rolled over: fetch the next state instead of showing "ended" for minutes
  if (ended && Date.now() - lastFetch > 60_000) loadLive();
}

// ---------- events ----------
function bind() {
  $('#cats').innerHTML = CATS.map(([k, l]) => `<button class="chip" type="button" role="tab" data-cat="${k}" aria-selected="${k === state.cat}">${l}</button>`).join('');
  $('#cats').addEventListener('click', e => {
    const k = e.target.closest('.chip')?.dataset.cat; if (!k) return;
    state.cat = k;
    document.querySelectorAll('.chip').forEach(c => c.setAttribute('aria-selected', c.dataset.cat === k));
    applyFilters();
  });
  let timer;
  const flush = () => { clearTimeout(timer); if (state.q !== $('#q').value.trim()) { state.q = $('#q').value.trim(); applyFilters(); } };
  $('#q').addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(flush, 90); });
  $('#q').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); flush();
      const n = state.results.length; if (!n) return;
      state.active = Math.max(0, Math.min(n - 1, state.active + (e.key === 'ArrowDown' ? 1 : -1)));
      while (state.active >= state.shown) renderMore();
      markActive();
    } else if (e.key === 'Enter') {
      flush();
      const it = state.results[Math.max(0, state.active)];
      if (it) location.hash = `#/i/${it.id}`;
    } else if (e.key === 'Escape') {
      e.target.value = ''; flush();
    }
  });
  document.addEventListener('keydown', e => {
    const typing = /input|select|textarea/i.test(document.activeElement.tagName);
    if (e.key === '/' && !typing) { e.preventDefault(); $('#q').focus(); $('#q').select(); }
    if (e.key === 'Escape' && state.current && !typing) location.hash = '#/';
  });
  for (const [id, key] of [['#f-prime', 'prime'], ['#f-unvaulted', 'unvaulted'], ['#f-tradable', 'tradable']]) {
    $(id).addEventListener('change', e => { state[key] = e.target.checked; applyFilters(); });
  }
  $('#f-sort').addEventListener('change', e => { state.sort = e.target.value; applyFilters(); });
  $('#rows').addEventListener('click', e => { if (e.target.closest('#clear-filters')) clearFilters(); });
  $('#detail').addEventListener('click', e => {
    const b = e.target.closest('.more'); if (!b) return;
    const rest = JSON.parse(b.dataset.more);
    const ul = b.closest('ul');
    b.parentElement.remove();
    ul.insertAdjacentHTML('beforeend', dropsHTML(rest, rest.length));
  });
  new IntersectionObserver(es => { if (es[0].isIntersecting) renderMore(); }, { rootMargin: '600px' }).observe($('#sentinel'));
  addEventListener('hashchange', route);
}

bind();
skeletonRows();
liveSkeleton();
loadLive();
setInterval(tickCountdowns, 1000);
setInterval(loadLive, 5 * 60 * 1000);
try {
  await loadItems();
  applyFilters();
  route();
  if (ws) renderLive(); // re-render so Baro / Circuit names link to items once the catalogue is loaded
} catch {
  $('#count').textContent = '';
  $('#rows').innerHTML = `<li class="empty"><b>The item list didn't load</b>Check your connection, then <a href="">reload the page</a>.</li>`;
}
