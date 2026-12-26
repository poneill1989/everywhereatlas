import { places, lists, howto, byKey, inContinent, CONTINENTS, ACCENT } from './data.js';
import { esc, icon, img, flag, layout } from './html.js';
import { site } from './site.js';
import * as chart from './charts.js';
import { METRICS, big, ordinal } from '../src/shared/metrics.js';

// who made a picture; the ones found for this site also link to where they came from
const credit = (x) => (x.from ? `<a href="${esc(x.from)}">${esc(x.by)}</a>` : esc(x.by ?? 'credit not given in the book'));
const creditLine = (x) => `<li><b>${esc(x.name)}</b> ${credit(x)}</li>`;
const countries = places.filter((p) => p.kind === 'country');
const byName = new Map(places.map((p) => [(p.kind === 'state' ? 's:' : '') + p.name, p]));
const link = (n) => (byName.get(n) ?? byName.get(`s:${n}`))?.url;
const moments = places.reduce((n, p) => n + p.timeline.length, 0);
const objects = places.reduce((n, p) => n + p.things.filter((t) => t.img).length, 0);
const the = (p) => (/^(United|Netherlands|Philippines|Bahamas|Gambia|Maldives|Seychelles|Comoros|Marshall|Solomon|Dominican|Central African|DR Congo|Czech Rep)/.test(p.name) ? `the ${p.name}` : p.name);
const lang = (s) => (/[؀-ۿݐ-ݿ]/.test(s) ? ' dir="auto" class="rtl"' : ' dir="auto"');
const button = (href, text, cls = '', ic = 'right') => `<a class="btn ${cls}" href="${href}">${text}${ic ? icon(ic) : ''}</a>`;
const options = (sel) => CONTINENTS.map((c) => `<optgroup label="${c}">${inContinent(c).map((p) => `<option value="${p.key}"${p === sel ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</optgroup>`).join('');

export function home() {
  const chapter = (id, cls, inner) => `<section class="chapter ${cls}" id="${id}" data-chapter="${id}"><div class="card">${inner}</div></section>`;
  const body = `
<div class="sky" aria-hidden="true"></div>
<canvas id="earth" aria-label="A globe you can turn. Every country on it opens a page." tabindex="0"></canvas>
<div id="pins" aria-hidden="true"></div>
<div class="globe-tools"><button type="button" data-zoom="1" aria-label="Closer">${icon('plus')}</button><button type="button" data-zoom="-1" aria-label="Further">${icon('minus')}</button></div>
<div id="hover" class="hover" hidden></div>
<aside id="peek" class="peek" hidden aria-live="polite"></aside>

<section class="hero" id="globe" data-chapter="globe">
  <div class="hero-in">
    <h1>Atlas of Everywhere</h1>
    <p class="lead">197 countries and 50 states, each with its mountains in 3D, its numbers, its lunch and its way of saying hello.</p>
    <button type="button" class="where" data-find>${icon('search')}<span>Where to?</span></button>
    <p class="tries">Or try ${['Japan', 'Bhutan', 'Chile', 'Iceland'].map((n) => `<a href="${link(n)}">${n}</a>`).join(', ')} or <a href="/random" rel="nofollow">anywhere at all</a></p>
  </div>
  <p class="hint">${icon('turn')} Turn the globe and tap a country</p>
</section>

${chapter('paint', 'c-teal', `<h2>Paint the world</h2><p>Pick a number and the globe changes color.</p>
  <div class="chips" role="group" aria-label="Number to paint">${METRICS.map((m, i) => `<button type="button" data-metric="${m.id}" aria-pressed="${!i}">${m.name}</button>`).join('')}</div>
  <div class="paint-out"><h3 id="p-title"></h3><div id="p-month" hidden></div><ul class="legend" id="p-legend"></ul><div class="ends" id="p-ends"></div><p class="small" id="p-note"></p></div>
  ${button('/figures', 'See every ranking', 'quiet')}`)}

${chapter('years', 'c-red', `<h2>Pick a year</h2><p>${moments.toLocaleString('en-US')} moments from the book’s timelines, lit up in the country they belong to.</p>
  <div class="year"><button type="button" id="y-play" aria-label="Play">${icon('play')}</button><output id="y-out">1969</output></div>
  <input type="range" id="y-range" min="0" max="10" value="5" aria-label="Year">
  <ul class="moments" id="y-list" aria-live="off"></ul>`)}

${chapter('hello', 'c-purple', `<h2>Say hello</h2><p>There are 247 greetings in the book, with a guide to saying each one out loud.</p>
  <p class="greet"><span id="h-word" dir="auto">こんにちは</span><small id="h-say"></small></p>
  <div class="row"><button type="button" class="btn" id="h-next">Another one${icon('dice')}</button><a class="btn quiet" id="h-link" href="/random" rel="nofollow">Where is this?</a></div>`)}

${chapter('find', 'c-blue', `<h2>Where is it?</h2><p>Five places, one tap each. The closer you land, the more points you get.</p>
  <div id="game"><p class="ask" id="g-ask">Ready?</p><p class="small" id="g-out">You can have 1,000 points a round.</p><div class="row"><button type="button" class="btn" id="g-go">Start${icon('play')}</button><label class="check"><input type="checkbox" id="g-hard"> Hide the borders</label></div></div>`)}

<div class="solid">
<section class="block hold" id="hold">
  <div class="wrap">
    <div class="hold-head"><h2>Hold a country</h2><p>Real elevation, cut out along the border and stretched so you can see the shape of the land. Turn it with a finger.</p></div>
    <div class="stage" id="stage"><canvas id="land"></canvas><div class="stage-pins"></div></div>
    <div class="hold-side"><p class="hold-name" id="l-name"></p><p id="l-cap"></p><label class="slide">Heights <output id="l-times"></output><input type="range" id="l-range" min="1" max="100" value="40"></label><a class="btn light" id="l-link" href="/country/nepal">Open the page${icon('right')}</a></div>
    <div class="reel" id="l-reel">${['nepal', 'japan', 'chile', 'iceland', 'us-california', 'new-zealand', 'switzerland', 'ethiopia', 'papua-new-guinea', 'peru', 'norway', 'us-hawaii', 'lesotho', 'turkey', 'us-colorado', 'taiwan'].filter((k) => byKey.has(k)).map((k, i) => { const p = byKey.get(k); return `<button type="button" data-land="${k}" aria-pressed="${!i}">${img(`thumb/${k}.webp`, '', ...p.thumb)}<span>${esc(p.name)}</span></button>`; }).join('')}</div>
  </div>
</section>

<section class="block over" id="over">
  <div class="wrap">
    <div class="over-head"><h2>How big is it really?</h2><p>Flat maps stretch the north. Here any two places sit at the same scale, so slide one over the other.</p>
      <div class="pickers"><label>This <select id="o-a">${options(byKey.get('madagascar'))}</select></label><label>on top of this <select id="o-b">${options(byKey.get('united-kingdom'))}</select></label></div>
      <div class="chips dark">${[['us-texas', 'france', 'Texas on France'], ['japan', 'us-california', 'Japan on California'], ['italy', 'us-florida', 'Italy on Florida'], ['iceland', 'us-kentucky', 'Iceland on Kentucky'], ['bangladesh', 'us-iowa', 'Bangladesh on Iowa'], ['new-zealand', 'united-kingdom', 'New Zealand on the UK']].map(([a, b, t]) => `<button type="button" data-pair="${a},${b}">${t}</button>`).join('')}</div>
      <p class="verdict" id="o-out"></p><a class="btn quiet" id="o-link" href="/compare">Compare everything else${icon('right')}</a></div>
    <div class="table" id="o-table"></div>
  </div>
</section>

<section class="block duel" id="duel">
  <div class="wrap"><h2>Higher or lower?</h2><p id="d-ask"></p><div class="duel-cards" id="d-cards"></div><p class="score" id="d-score"></p></div>
</section>

<section class="block shelfie" id="things">
  <div class="wrap"><h2>One of everything</h2><p>Every page has a few objects on it: an animal, a dish, something people make. There are ${objects} in all.</p></div>
  <div class="heap" id="heap"></div>
  <div class="wrap row"><button type="button" class="btn light" id="heap-more">Shake the drawer${icon('dice')}</button>${button('/cabinet', 'See all of them', 'ghost')}</div>
</section>

<section class="block all" id="all"><div class="wrap"><h2>All 247 places</h2>${shelfList(false)}</div></section>

<section class="block thebook" id="book"><div class="wrap">
  <img src="/i/cover.webp" alt="The cover of Atlas of Everywhere" width="900" height="600" loading="lazy" decoding="async">
  <div><h2>It is also a book</h2><p>519 pages, a spread for every place, made to be left on a table and opened anywhere. Take the PDF home.</p>${button('/book/atlas-of-everywhere.pdf', 'Download the book', 'light', 'down').replace('<a ', '<a download ')}</div>
</div></section>
</div>`;
  return layout({ title: 'Atlas of Everywhere', desc: '197 countries and 50 US states: a globe to turn, every place in 3D, and the numbers, history, food and greetings of each one.', path: '/', body, js: 'home', cls: 'home' });
}

function shelfList(full) {
  return `<div class="shelf-tools"><label class="filter">${icon('search')}<input type="search" id="filter" placeholder="Type a name" aria-label="Filter places by name" autocomplete="off"></label><nav class="chips dark" aria-label="Jump to">${CONTINENTS.map((c) => `<a href="#${c.replace(/ /g, '-')}">${c}</a>`).join('')}</nav></div>
  <p class="none" id="none" hidden>Nothing by that name. Try another spelling.</p>
  ${CONTINENTS.map((c) => { const l = inContinent(c); return `<section class="shelf" id="${c.replace(/ /g, '-')}" style="--accent:${ACCENT[c]}"><h3>${c} <small>${l.length}</small></h3><ul>${l.map((p) => `<li data-n="${esc(p.name)}"><a href="${p.url}"><span class="pic">${p.thumb ? img(`thumb/${p.key}.webp`, '', ...p.thumb) : ''}</span><b>${esc(p.name)}</b>${full ? `<small>${esc(p.tagline)}</small>` : ''}</a></li>`).join('')}</ul></section>`; }).join('')}`;
}

export function shelf() {
  return layout({ title: 'All places', desc: 'Every country and US state in the atlas, by continent.', path: '/places', js: 'page', cls: 'plain', body: `<section class="block all first"><div class="wrap"><h1>All 247 places</h1><p class="lead">197 countries, then the 50 states.</p>${shelfList(true)}</div></section>` });
}

const paras = (t) => (Array.isArray(t) ? t : [t]).filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join('');
const thing = (t) => (t.img ? `<figure class="thing">${img(t.img, t.name, ...t.px)}<figcaption><b>${esc(t.name)}</b>${esc(t.text)}</figcaption></figure>` : `<figure class="thing bare"><figcaption><b>${esc(t.name)}</b>${esc(t.text)}</figcaption></figure>`);

export function place(p) {
  const state = p.kind === 'state', i = places.indexOf(p), prev = places[(i + places.length - 1) % places.length], next = places[(i + 1) % places.length];
  const land = p.things.filter((t) => t.where === 'land'), life = p.things.filter((t) => t.where !== 'land'), fact = (k) => p.facts.find((f) => f[0] === k)?.[1];
  const rel = p.relief, of = (f) => (f.rank && f.of ? `<span class="rank" style="--at:${((f.rank - 1) / Math.max(f.of - 1, 1)) * 100}%"><i></i></span><small>${ordinal(f.rank)} of ${f.of}${f.note ? ` · ${esc(f.note)}` : ''}</small>` : `<small>${esc(f.note)}</small>`);
  const nav = [['map', 'Map'], ['land-text', 'Land'], ['people', 'People'], ['economy', 'Work'], ['timeline', 'Then'], ['life', 'Life'], ['facts', 'Facts']];
  const body = `
<section class="p-hero">
  <div class="wrap">
    <div class="p-title">
      <p class="crumb"><a href="/places#${p.continent.replace(/ /g, '-')}">${p.continent}</a></p>
      <h1>${esc(p.name)}</h1>
      <p class="p-tag">${esc(p.tagline)}.</p>
      <p class="p-hello"><span${lang(p.hello)}>${esc(p.hello)}</span><small>${esc(p.say)}</small></p>
      <p class="p-id">${flag(p, 'flag big')}<span><b>${esc(fact('Capital') ?? '')}</b> ${state ? 'is the capital' : 'is the capital'}${p.ppl ? `<br>${big(p.ppl)} people` : ''}</span></p>
    </div>
    <div class="p-model">
      <div class="stage" id="stage" data-key="${p.key}">${p.model ? img(`model/${p.key}.webp`, `${p.name} in 3D`, p.model[0], p.model[1], 'class="poster" fetchpriority="high"') : ''}${rel ? '<canvas id="land"></canvas><div class="stage-pins"></div>' : ''}</div>
      <div class="p-model-foot"><p>${esc(p.modelCaption)}</p>${rel ? `<label class="slide">Heights <output id="l-times">×${rel.times}</output><input type="range" id="l-range" min="0" max="100" value="50"></label>` : ''}</div>
    </div>
  </div>
</section>
<nav class="local" aria-label="On this page"><div class="wrap"><a href="#main" class="me">${flag(p)}${esc(p.name)}</a>${nav.map(([a, t]) => `<a href="#${a}">${t}</a>`).join('')}<a href="/compare?a=${p.key}&amp;b=${p.near[0]}">Compare</a></div></nav>

<section class="sec"><div class="wrap two">
  <div class="intro">${paras(p.intro)}</div>
  <aside class="now"><h2>Where things stand</h2><p class="asof">${esc(p.asof)}</p>${paras(p.status)}<dl>${p.leaders.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl></aside>
</div></section>

<section class="sec numbers"><div class="wrap"><h2 class="sr">In numbers</h2><ul class="tiles">${p.figures.map((f) => `<li><span>${esc(f.k)}</span><b>${esc(f.v.replace(/ (sq mi|years|of people|of adults|of 1)$/, ''))}${/(sq mi|years)$/.test(f.v) ? `<em> ${f.v.match(/(sq mi|years)$/)[0]}</em>` : ''}</b>${of(f)}</li>`).join('')}</ul></div></section>

<section class="sec" id="map"><div class="wrap">
  <h2>Five places to stand</h2>
  <div class="mapbox">
    <figure class="map"><button type="button" class="map-open" data-big="/i/map/${p.key}.webp" data-w="${p.map[0]}" data-h="${p.map[1]}" aria-label="Open the map larger"><img src="/i/map/${p.key}-s.webp" srcset="/i/map/${p.key}-s.webp ${p.mapS[0]}w, /i/map/${p.key}.webp ${p.map[0]}w" sizes="(max-width: 900px) 94vw, 620px" width="${p.map[0]}" height="${p.map[1]}" alt="Map of ${esc(the(p))} with its cities, rivers, mountains and five numbered sights" loading="lazy" decoding="async"></button>${p.pins.map((q, j) => (q && p.photos[j] ? `<a class="spot" href="#sight-${j + 1}" data-spot="${j}" style="left:${q[0] * 100}%;top:${q[1] * 100}%" aria-label="${j + 1}: ${esc(p.photos[j].name)}"></a>` : '')).join('')}<figcaption>Tap the map to see it full size${p.scale ? '' : ''}</figcaption></figure>
    <ol class="sights">${p.photos.map((q, j) => `<li id="sight-${j + 1}" data-sight="${j}">${q.img ? img(q.img, q.name, 408, 272) : '<span class="nopic" aria-hidden="true"></span>'}<div><h3><i>${j + 1}</i>${esc(q.name)}</h3><p>${esc(q.text)}.</p></div></li>`).join('')}</ol>
  </div>
</div></section>

<section class="sec" id="land-text"><div class="wrap">
  <div class="theme"><div><h2>The land</h2>${paras(p.land)}</div><div class="objects">${land.map(thing).join('')}</div></div>
  <div class="plots">${chart.climate(p.climate)}${sizeFig(p)}</div>
  ${chart.profile(p.profile, p.accent)}
</div></section>

<section class="sec tint" id="people"><div class="wrap">
  <div class="theme"><div><h2>The people</h2>${paras(p.people)}</div></div>
  <div class="plots">${chart.population(p.population, p.name)}${chart.ages(p.ages, p)}</div>
  ${chart.parts(state ? 'Who lives here' : 'What people believe', '', p.faith, 'wide')}
</div></section>

<section class="sec" id="economy"><div class="wrap">
  <div class="theme"><div><h2>How it earns a living</h2>${paras(p.economy)}</div></div>
  <div class="plots">${[chart.parts('What the economy is made of', 'Share of output', p.sectors), chart.bars('Biggest industries', 'Share of output', p.industries), chart.parts('Where electricity comes from', p.power ? String(p.power.year) : '', p.power?.mix), chart.parts('How the land is used', 'Share of area', p.use), chart.bars('Where exports go', 'Share of goods sold abroad', p.partners?.map((r) => [...r, link(r[0])]))].join('')}
  ${p.exports?.length ? `<figure class="plot"><figcaption><b>Biggest exports</b><span>In order of value</span></figcaption><ol class="sold">${p.exports.map((e) => `<li>${esc(e[0].toUpperCase() + e.slice(1))}</li>`).join('')}</ol></figure>` : ''}</div>
</div></section>

<section class="sec then" id="timeline"><div class="wrap"><h2>How it got here</h2></div><ol class="line-of" tabindex="0" aria-label="Timeline">${p.timeline.map(([a, b]) => `<li><b>${esc(a)}</b><p>${esc(b)}</p></li>`).join('')}</ol></section>

<section class="sec" id="life"><div class="wrap">
  <h2>What life is like</h2>
  <div class="life"><dl>${Object.entries(p.life).map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}.</dd></div>`).join('')}</dl><div class="objects">${life.map(thing).join('')}</div></div>
  <div class="two pair"><div><h2>Worth knowing</h2><ul class="worth">${p.worth.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></div><div><h2>People to look up</h2><ul class="folk">${p.folk.map(([a, b, c]) => `<li><b>${esc(a)}</b> <span>${esc(b)}</span><p>${esc(c[0].toUpperCase() + c.slice(1))}</p></li>`).join('')}</ul></div></div>
</div></section>

<section class="sec tint" id="facts"><div class="wrap"><h2>The plain facts</h2><dl class="facts">${p.facts.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd dir="auto">${esc(b)}</dd></div>`).join('')}</dl></div></section>

<section class="sec go"><div class="wrap"><h2>${state ? 'States' : 'Countries'} nearby</h2><ul class="near">${p.near.map((k) => byKey.get(k)).map((n) => `<li><a href="${n.url}" style="--accent:${n.accent}">${n.thumb ? img(`thumb/${n.key}.webp`, '', ...n.thumb) : ''}<b>${esc(n.name)}</b></a></li>`).join('')}</ul>
  <p class="turn"><a href="${prev.url}" rel="prev">${icon('left')}<span><small>Page before</small>${esc(prev.name)}</span></a><a href="${next.url}" rel="next"><span><small>Next page</small>${esc(next.name)}</span>${icon('right')}</a></p>
  <details class="credits"><summary>Picture credits for this page</summary><ul>${[...p.photos, ...p.things].filter((x) => x.img).map((x) => creditLine(x)).join('')}</ul><p>From Wikimedia Commons, cropped and in some cases cut out from the background. Map data © OpenStreetMap contributors, Natural Earth, HydroRIVERS and GeoNames.${p.flag ? (p.flagBy ? ` Flag by ${credit(p.flagBy)}, from Wikimedia Commons.` : ' Flag from flagcdn.') : ''}</p></details>
</div></section>
<dialog class="bigmap" aria-label="Map of ${esc(p.name)}"><div class="bigmap-in"></div><div class="bigmap-tools"><button type="button" data-z="1" aria-label="Closer">${icon('plus')}</button><button type="button" data-z="-1" aria-label="Further">${icon('minus')}</button><button type="button" data-close aria-label="Close the map">${icon('close')}</button></div></dialog>`;
  return layout({ title: state && byKey.has(p.slug) ? `${p.name}, USA` : p.name, desc: `${p.tagline}. Maps, a 3D model, figures, history and daily life in ${the(p)}.`, path: p.url, body, js: 'place', cls: 'place', accent: p.accent === '#b9740a' ? ACCENT.Africa : ACCENT[p.continent], image: `/i/map/${p.key}-s.webp`, data: rel ? { key: p.key, name: p.name, relief: rel, photos: p.photos.map((q) => q.name) } : null });
}

function sizeFig(p) {
  const s = p.sizeShapes; if (!s) return '';
  return `<figure class="plot size"><figcaption><b>How big is it?</b><span>${esc(p.size)}</span></figcaption><svg viewBox="0 0 ${s.w} ${s.h}" role="img" aria-label="${esc(p.size)}"><path d="${s.other}" class="other"/><path d="${s.me}" fill="${p.accent}"/></svg><ul class="key flat"><li><i style="background:${p.accent}"></i><span>${esc(p.name)}</span></li><li><i class="o"></i><span>${esc(p.size.replace(/^.*?(?:size of|than|as big as|as large as)\s+/i, '').replace(/^the /, 'The '))}</span></li></ul></figure>`;
}

export function figures() {
  const list = (t) => `<section class="rank-list"><h3>${esc(t.title)}</h3><ol>${t.rows.map(([a, b]) => `<li><a href="${link(a) ?? '#'}">${esc(a)}</a><b>${esc(b)}</b></li>`).join('')}</ol></section>`;
  const states = (t) => list(t).replace(/href="[^"]*">([^<]+)</g, (m, n) => `href="${byName.get(`s:${n}`)?.url ?? '#'}">${n}<`);
  return layout({ title: 'Figures', desc: 'Rank all 197 countries by life expectancy, income, crowding, children, internet use and more.', path: '/figures', js: 'page', cls: 'plain', body: `
<section class="block first figs"><div class="wrap"><h1>Every country, in order</h1><p class="lead">Pick a number. Tap a country to open its page.</p>
<div class="chips dark" role="group" aria-label="Number">${METRICS.filter((m) => !m.cat && !m.month).map((m, i) => `<button type="button" data-rank="${m.id}" aria-pressed="${!i}">${m.name}</button>`).join('')}<button type="button" data-rank="pop" aria-pressed="false">People</button><button type="button" data-rank="area" aria-pressed="false">Area</button><button type="button" data-rank="gdp" aria-pressed="false">Economy</button></div>
<div class="rank-head"><h2 id="r-title">Life expectancy</h2><button type="button" class="btn quiet" id="r-flip">Turn upside down</button></div><p class="small" id="r-note"></p>
<ol class="ranking" id="ranking"><noscript><li>Turn on JavaScript to sort all 197. The book’s own lists are below.</li></noscript></ol></div></section>
<section class="sec tint"><div class="wrap"><h2>The world’s dozen</h2><p>Twelve lists from the front of the book.</p><div class="lists">${lists.world.map(list).join('')}</div></div></section>
<section class="sec"><div class="wrap"><h2>And the states</h2><div class="lists">${lists.states.map(states).join('')}</div></div></section>` });
}

export function cabinet() {
  return layout({ title: 'The cabinet', desc: `${objects} objects from around the world: animals, dishes and things people make.`, path: '/cabinet', js: 'page', cls: 'plain', body: `
<section class="block first cab"><div class="wrap"><h1>The cabinet</h1><p class="lead">${objects} objects from ${places.length} pages. Tap one to see what it is.</p>
<div class="chips dark" role="group" aria-label="Show"><button type="button" data-kind="all" aria-pressed="true">Everything</button><button type="button" data-kind="1" aria-pressed="false">Animals and plants</button><button type="button" data-kind="0" aria-pressed="false">Food and handiwork</button></div>
<label class="filter">${icon('search')}<input type="search" id="c-filter" placeholder="Pelican, noodles, Peru" aria-label="Search the cabinet" autocomplete="off"></label>
<p class="none" id="c-none" hidden>Nothing like that in the drawers.</p></div><div class="drawers" id="drawers"><noscript><p>The cabinet needs JavaScript. Each object is also on its country’s page.</p></noscript></div></section>
<dialog class="card-of" aria-label="Object"></dialog>` });
}

export function compare(a, b) {
  const both = a.figures.map((f) => [f, b.figures.find((g) => g.k === f.k)]).filter(([, g]) => g);
  if (!both.some(([f]) => f.k === 'People')) both.unshift();
  const ratio = a.area / b.area, say = ratio >= 1 ? `${esc(a.name)} is ${ratio < 1.05 ? 'almost exactly the size of' : `${ratio < 10 ? ratio.toFixed(1) : Math.round(ratio).toLocaleString('en-US')} times the size of`} ${esc(the(b))}.` : `${esc(a.name)} would fit into ${esc(the(b))} ${1 / ratio < 1.05 ? 'almost exactly' : `${1 / ratio < 10 ? (1 / ratio).toFixed(1) : Math.round(1 / ratio).toLocaleString('en-US')} times`}.`;
  const rows = [['Hello', a.hello, b.hello], ['Capital', ...[a, b].map((p) => p.facts.find((f) => f[0] === 'Capital')?.[1])], ...both.map(([f, g]) => [f.k, f.v, g.v, f.n, g.n]), ['Under 15', `${Math.round(a.under15)}%`, `${Math.round(b.under15)}%`, a.under15, b.under15], ['Hottest month, daily high', ...[a, b].map((p) => `${Math.max(...p.climate.hi)}°F`), Math.max(...a.climate.hi), Math.max(...b.climate.hi)], ['Biggest source of electricity', ...[a, b].map((p) => (p.power?.mix?.[0] ? `${p.power.mix[0][0]}, ${p.power.mix[0][1]}` : 'not listed'))], ['Highest point', ...[a, b].map((p) => p.facts.find((f) => f[0] === 'Highest point')?.[1])], ['At play', a.life['At play'], b.life['At play']], ['On the table', a.life['On the table'], b.life['On the table']]];
  const head = (p) => `<a href="${p.url}">${flag(p)}<b>${esc(p.name)}</b></a>`;
  return layout({ title: `${a.name} and ${b.name}`, desc: `${a.name} beside ${b.name}: true size, people, money, weather and food.`, path: `/compare?a=${a.key}&b=${b.key}`, js: 'page', cls: 'plain', data: { a: a.key, b: b.key }, body: `
<section class="block first cmp"><div class="wrap"><h1>Side by side</h1>
<form class="pickers" action="/compare" method="get" id="cmp"><label>This <select name="a">${options(a)}</select></label><button type="button" class="btn quiet" id="swap" aria-label="Swap the two">${icon('turn')}</button><label>with this <select name="b">${options(b)}</select></label><noscript><button class="btn">Compare</button></noscript></form>
<div id="cmp-out"><div class="over in-cmp"><div class="table" id="o-table"></div><p class="verdict">${a.area && b.area ? say : ''}</p></div>
<table class="versus"><thead><tr><th scope="col"><span class="sr">Subject</span></th><th scope="col">${head(a)}</th><th scope="col">${head(b)}</th></tr></thead><tbody>${rows.map(([k, x, y, n, m]) => { const t = n != null && m != null && n > 0 && m > 0, mx = Math.max(n, m); const cell = (v, q, c) => `<td dir="auto">${esc(v ?? 'not listed')}${t ? `<i class="mini ${c}" style="width:${Math.max((q / mx) * 100, 1).toFixed(1)}%"></i>` : ''}</td>`; return `<tr><th scope="row">${esc(k)}</th>${cell(x, n, 'a')}${cell(y, m, 'b')}</tr>`; }).join('')}</tbody></table></div></div></section>` });
}

export function about() {
  const added = places.flatMap((p) => [...p.photos, ...p.things, p.flagBy]).filter((x) => x?.from).length;
  const rows = howto.map(([h, t]) => `<section${h === 'Sources' ? ' id="sources"' : ''}>${h ? `<h2>${esc(h)}</h2>` : ''}<p>${esc(t)}</p></section>`).join('');
  const credits = places.map((p) => `<details><summary>${esc(p.name)}${p.kind === 'state' && p.name === 'Georgia' ? ' (state)' : ''}</summary><ul>${[...p.photos, ...p.things].filter((x) => x.img).map((x) => creditLine(x)).join('')}</ul></details>`).join('');
  return layout({ title: 'About', desc: 'How to read the atlas, how borders are drawn, and where every map, figure and picture comes from.', path: '/about', js: 'page', cls: 'plain about', body: `
<section class="block first"><div class="wrap narrow"><h1>How to read it</h1>${rows}
<section><h2>On this site</h2><p>The globe and the turning models use the book’s own map colors laid over the same public elevation data. Outlines on the globe are simplified, so for a border look at the map on the country’s page. It counts visits without knowing who anyone is; <a href="/privacy">here is what it counts</a>.</p></section>
<section id="credits"><h2>Picture credits</h2><p>Photographs and objects come from Wikimedia Commons under the licenses named here. They were cropped, and the objects cut out from their backgrounds. ${added} pictures that the book had left blank were found later for this site; their credits link to the originals.</p><div class="credit-list">${credits}</div></section></div></section>` });
}

// Every promise on this page is kept in server/analytics.js, server/logbook.js and src/client/pulse.js. Change them together.
export function privacy({ logDays, securityDays, visitMonths }) {
  const ga = site.gaId ? `<section><h2>Google Analytics</h2><p>This site also uses Google Analytics, which sets its own cookies and tells Google which pages you opened. ${site.gaAsk === 'none' ? '' : site.gaAsk === 'all' ? 'It stays off until you say yes. ' : 'In Europe it stays off until you say yes. '}Advertising features are turned off. If your browser asks sites not to track you, it is never loaded at all.</p><p class="row"><button class="btn" id="gachoice" type="button">Turn Google Analytics off for me</button></p><p id="ga-say" role="status"></p></section>` : '';
  return layout({ title: 'What we count', desc: 'What this site counts, what it does not, and how to switch the counting off.', path: '/privacy', js: 'page', cls: 'plain about', body: `
<section class="block first"><div class="wrap narrow"><h1>What we count</h1>
<p class="lead">We like to know which places people open. We do not need to know who they are, so the site is built not to find out.</p>
<section><h2>Counted</h2><p>The pages you open, how long you stay, the site that sent you, whether you are on a phone or a computer, which browser it is, and the time zone your clock is set to. Also which parts of the atlas you use: the globe, the games, the cabinet, the comparisons. If something breaks, we get the error message.</p></section>
<section><h2>Not counted</h2><p>What you type into a search box. We learn only whether it found something. The counting uses no cookies. Your browser keeps a few notes to itself, such as your best score and the day you first came, and tells us only whether you have been here before.</p></section>
<section><h2>Your internet address</h2><p>It is mixed with your browser’s name and a secret, and turned into a code that cannot be turned back. The secret is replaced every night, so nobody, including us, can tell that yesterday’s visitor and today’s are the same person. Counts are kept for ${visitMonths} months.</p><p>The server also keeps a logbook of requests for ${logDays} days, with the last part of each address left off. Full addresses are written down only for sign-ins to the admin and for attempts to break in, and are deleted after ${securityDays} days.</p></section>
<section><h2>Your choice</h2><p>Switch the counting off for this browser whenever you like.</p><p class="row"><button class="btn" id="nocount" type="button">Do not count me</button></p><p id="nocount-say" role="status"></p></section>${ga}</div></section>` });
}

export const missing = () => layout({ title: 'Off the map', desc: 'This page does not exist.', path: '/404', js: 'page', cls: 'plain lost', status: 404, body: `<section class="block first"><div class="wrap narrow"><h1>Off the map</h1><p class="lead">The atlas has 247 places in it, and this isn’t one of them.</p><div class="row"><button type="button" class="btn" data-find>Find a place${icon('search')}</button>${button('/', 'Back to the globe', 'quiet')}</div></div></section>` });

export const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['/', '/places', '/figures', '/compare', '/cabinet', '/about', '/privacy', ...places.map((p) => p.url)].map((u) => `<url><loc>${site.url}${u}</loc></url>`).join('\n')}\n</urlset>\n`;
