import { $, $$, chrome, world, load, calm, esc, img, flagOf, kindOf, pick, shuffle, whenSeen, hit } from './common.js';
import { METRICS, MONTHS, colorOf, legend, big } from '../shared/metrics.js';
import { filterShelf, openThing } from './shelf.js';
import { overlay, verdict } from './overlay.js';

const HUE = ['#6b4ba3', '#cf4527', '#e09a2b', '#1ba597', '#6fbf4a', '#28b4e0', '#5f86dd'];
const OWNER = { greenland: ['Greenland', 'denmark'], 'western sahara': ['Western Sahara', null, 'disputed, and kept separate in the book'], 'new caledonia': ['New Caledonia', 'france'], 'falkland is': ['Falkland Islands', 'united-kingdom'], 'fr s antarctic lands': ['French Southern Lands', 'france'], 'puerto rico': ['Puerto Rico', 'united-states'], 's geo and the is': ['South Georgia', 'united-kingdom'], 'french polynesia': ['French Polynesia', 'france'], 'faeroe is': ['Faroe Islands', 'denmark'], aland: ['Åland', 'finland'], 'hong kong': ['Hong Kong', 'china'], 'isle of man': ['Isle of Man', 'united-kingdom'], 'heard i and mcdonald is': ['Heard Island', 'australia'], 'n mariana is': ['Northern Mariana Islands', 'united-states'], guam: ['Guam', 'united-states'], 'turks and caicos is': ['Turks and Caicos', 'united-kingdom'], curacao: ['Curaçao', 'netherlands'], 'saint helena': ['Saint Helena', 'united-kingdom'], 'us virgin is': ['US Virgin Islands', 'united-states'], 'saint pierre and miquelon': ['Saint Pierre and Miquelon', 'france'], 'cayman is': ['Cayman Islands', 'united-kingdom'], niue: ['Niue', 'new-zealand'], 'cook is': ['Cook Islands', 'new-zealand'], 'american samoa': ['American Samoa', 'united-states'], aruba: ['Aruba', 'netherlands'], bermuda: ['Bermuda', 'united-kingdom'], macao: ['Macau', 'china'] };
const wide = () => innerWidth > 900;
let W, globe, chapter = 'globe';
const hover = $('#hover'), peek = $('#peek'), enter = {}, leave = {};
const place = (k) => W.places.findIndex((w) => w.k === k);

// ---- the card that opens when you tap a country
function closePeek() { if (peek.hidden) return; peek.hidden = true; globe.setPick(null); }
function openPeek(i) {
  const w = W.places[i]; hit('peek', w.k); peek.style.setProperty('--accent', HUE[w.c]);
  peek.innerHTML = `<button type="button" class="x" aria-label="Close">×</button><p class="peek-top">${flagOf(w)}<span>${esc(kindOf(w, W))}</span></p><h2>${esc(w.n)}</h2><p class="peek-hi"><b dir="auto">${esc(w.hi)}</b><small>${esc(w.say)}</small></p><p>${esc(w.tag)}.</p><dl><div><dt>People</dt><dd>${big(w.pop)}</dd></div><div><dt>Capital</dt><dd>${esc(w.cap ?? '')}</dd></div>${w.le ? `<div><dt>Life</dt><dd>${w.le} years</dd></div>` : ''}</dl><a class="btn" href="${w.u}">Open the page</a>`;
  peek.hidden = false; $('.x', peek).onclick = closePeek; hover.hidden = true;
}
function visit(w) { const i = W.places.indexOf(w); scrollTo({ top: 0, behavior: 'instant' }); requestAnimationFrame(() => { globe.show(i); openPeek(i); }); }

function drawHover(h, m) {
  if (chapter === 'find' && game.on) { hover.hidden = true; return; }
  if (!h || !m || (h.i == null && !h.name)) { hover.hidden = true; return; }
  if (h.name) { const o = OWNER[h.name] ?? [h.name.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/ Is$/, ' Islands')]; hover.innerHTML = `<b>${esc(o[0])}</b><span>${o[1] ? `part of or tied to ${esc(W.places[place(o[1])].n)}` : esc(o[2] ?? '')}</span>`; }
  else { const w = W.places[h.i]; const v = paint.now && chapter === 'paint' ? paint.now.get(w, paint.month) : null; hover.innerHTML = `${flagOf(w)}<b>${esc(w.n)}</b><span dir="auto">${chapter === 'paint' && paint.now ? (v == null ? 'no figure' : esc(paint.now.fmt(v))) : esc(w.hi)}</span>`; }
  hover.hidden = false; const x = Math.min(m[0] + 16, innerWidth - hover.offsetWidth - 10), y = m[1] + 18 + hover.offsetHeight > innerHeight ? m[1] - hover.offsetHeight - 12 : m[1] + 18; hover.style.transform = `translate(${x}px,${y}px)`;
}

// ---- paint the world
const paint = { now: null, month: new Date().getMonth(), timer: 0 };
function setMetric(id) {
  const m = paint.now = METRICS.find((x) => x.id === id); $$('[data-metric]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.metric === id)); clearInterval(paint.timer);
  $('#p-title').textContent = m.full; $('#p-note').textContent = m.note; $('#p-legend').innerHTML = legend(m).map((l) => `<li><i style="background:${l.color}"></i>${esc(l.text)}</li>`).join(''); $('#p-legend').className = `legend ${m.cat ? 'cat' : 'ramp'}`;
  const mo = $('#p-month'); mo.hidden = !m.month; if (m.month) { if (!mo.firstChild) { mo.innerHTML = MONTHS.map((n, i) => `<button type="button" data-m="${i}" aria-label="${n}">${n[0]}</button>`).join(''); mo.addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) { clearInterval(paint.timer); paint.month = +b.dataset.m; dye(); } }); } if (!calm) paint.timer = setInterval(() => { paint.month = (paint.month + 1) % 12; dye(); }, 1100); }
  dye();
}
function dye() {
  const m = paint.now, vals = W.places.map((w) => (w.c < 6 ? m.get(w, paint.month) : null)); globe.paint(vals.map((v) => colorOf(m, v)));
  $$('[data-m]').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.m === paint.month)); if (m.month) $('#p-title').textContent = `Daily high in ${MONTHS[paint.month]}, in the capital`;
  const el = $('#p-ends'); if (m.cat) { const c = {}; vals.forEach((v) => { if (v) c[v] = (c[v] ?? 0) + 1; }); el.innerHTML = `<p>${Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `<b>${n}</b> ${esc(k.toLowerCase())}`).join(', ')}</p>`; return; }
  const r = vals.map((v, i) => [v, i]).filter((x) => x[0] != null).sort((a, b) => b[0] - a[0]); const one = (l, t) => `<div><h4>${t}</h4>${l.map(([v, i]) => `<button type="button" data-go="${i}">${flagOf(W.places[i])}<span>${esc(W.places[i].n)}</span><b>${esc(m.id === 'peak' ? (v >= 2099 ? '2100+' : v) : m.fmt(v).replace(/ (years|per sq mi)$/, '').replace(/ \(.*/, ''))}</b></button>`).join('')}</div>`; el.innerHTML = one(r.slice(0, 3), m.high) + one(r.slice(-3).reverse(), m.low);
}
enter.paint = () => { setMetric(paint.now?.id ?? 'le'); globe.home(); if (!calm) globe.spin = 4; };
leave.paint = () => { clearInterval(paint.timer); globe.paint(null); };

// ---- pick a year
const SPANS = [[-Infinity, -10000, 'Before 10,000 BCE'], [-10000, -3000, '10,000 to 3000 BCE'], [-3000, -1500, '3000 to 1500 BCE'], [-1500, -500, '1500 to 500 BCE'], [-500, 0, '500 BCE to year 1'], [0, 300, 'Years 1 to 300'], [300, 600, '300 to 600'], [600, 800, '600 to 800']]; for (let y = 800; y < 1500; y += 100) SPANS.push([y, y + 100, `The ${y}s`]); for (let y = 1500; y < 1800; y += 25) SPANS.push([y, y + 25, `${y} to ${y + 24}`]); for (let y = 1800; y < 1900; y += 10) SPANS.push([y, y + 10, `The ${y}s`]); for (let y = 1900; y < 2020; y += 5) SPANS.push([y, y + 5, `${y} to ${y + 4}`]); SPANS.push([2020, 2023, '2020 to 2022'], [2023, 2027, '2023 to 2026']);
const years = { ev: null, at: 0, timer: 0 };
async function setYear(n) {
  years.at = n; years.ev ??= await load('events.json'); const [a, b, name] = SPANS[n]; $('#y-out').textContent = name; const r = $('#y-range'); r.value = n; r.setAttribute('aria-valuetext', name); if (chapter !== 'years') return;
  const ev = years.ev.filter((e) => e[0] >= a && e[0] < b), seen = new Map(); ev.forEach((e) => seen.set(e[1], (seen.get(e[1]) ?? 0) + 1)); globe.light([...seen].map(([i, c]) => ({ at: W.places[i].at, color: HUE[W.places[i].c], size: 26 + Math.min(c, 4) * 7 })));
  // the ones you can see from here come first
  const near = (e) => { const p = globe.project(W.places[e[1]].at); return p.f > 0.25 ? 0 : 1; }; const list = shuffle(ev).sort((x, y) => near(x) - near(y)).slice(0, wide() ? 4 : 3).sort((x, y) => x[0] - y[0]);
  $('#y-list').innerHTML = list.map((e) => `<li><button type="button" data-go="${e[1]}">${flagOf(W.places[e[1]])}<span><b>${esc(e[2])}, ${esc(W.places[e[1]].n)}</b>${esc(e[3])}</span></button></li>`).join('') + (ev.length > list.length ? `<li class="small">and ${ev.length - list.length} more lights on the globe</li>` : '');
}
const playIcon = '<svg class="ic" viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>', pauseIcon = '<svg class="ic" viewBox="0 0 24 24"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>';
function playYears(on) { clearInterval(years.timer); years.timer = 0; const b = $('#y-play'); b.innerHTML = on ? pauseIcon : playIcon; b.setAttribute('aria-label', on ? 'Pause' : 'Play'); if (on) years.timer = setInterval(() => setYear((years.at + 1) % SPANS.length), 2200); }
enter.years = () => { globe.home(); globe.spin = calm ? 0 : 3; setYear(years.at || SPANS.findIndex((s) => 1969 >= s[0] && 1969 < s[1])); };
leave.years = () => { playYears(false); globe.light([]); };

// ---- hello
const hi = { els: null, on: new Set(), at: null };
function setHello(i, fly = true) { hi.at = i; const w = W.places[i]; const el = $('#h-word'); el.textContent = w.hi; el.classList.toggle('long', w.hi.length > 13); $('#h-say').textContent = w.say; const a = $('#h-link'); a.href = w.u; a.removeAttribute('rel'); a.innerHTML = `${flagOf(w)}${esc(w.n)}`; if (fly) globe.show(i, false); else globe.setPick(i); }
function layHello() {
  if (chapter !== 'hello') return; hi.els ??= W.places.map((w, i) => { if (w.c === 6) return null; const b = document.createElement('button'); b.type = 'button'; b.className = 'word'; b.dir = 'auto'; b.textContent = w.hi; b.tabIndex = -1; b.style.setProperty('--c', HUE[w.c]); if (w.c < 2) b.style.color = '#fff'; b.onclick = () => setHello(i, false); $('#pins').append(b); b.w = 0; return b; });
  const boxes = [], card = $('#hello .card').getBoundingClientRect(), order = W.places.map((w, i) => i).filter((i) => hi.els[i]).sort((a, b) => (b === hi.at) - (a === hi.at) || hi.on.has(b) - hi.on.has(a) || W.places[b].pop - W.places[a].pop), next = new Set();
  for (const i of order) { const e = hi.els[i], p = globe.project(W.places[i].at, 1.01); e.w ||= [e.offsetWidth, e.offsetHeight]; const w = e.w[0] + 8, h = e.w[1] + 4, x = p.x - w / 2, y = p.y - h / 2; const ok = p.f > (hi.on.has(i) ? 0.3 : 0.42) && x > 4 && x + w < innerWidth - 4 && y > 60 && !(x < card.right && x + w > card.left && y < card.bottom && y + h > card.top) && !boxes.some((b) => x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1]); if (ok) { boxes.push([x, y, w, h]); next.add(i); e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; } if (ok !== hi.on.has(i)) e.classList.toggle('on', ok); e.classList.toggle('me', i === hi.at); }
  hi.on = next;
}
enter.hello = () => { globe.home(); if (hi.at == null) setHello(place('japan')); else globe.setPick(hi.at); globe.dirty = true; };
leave.hello = () => { hi.els?.forEach((e) => e?.classList.remove('on')); hi.on = new Set(); globe.setPick(null); };

// ---- where is it?
const game = { on: false, n: 0, sum: 0 };
const say = (a, b, t) => { $('#g-ask').innerHTML = a; $('#g-out').textContent = b; const go = $('#g-go'); go.hidden = !t; if (t) go.textContent = t; };
const best = () => { try { return +localStorage.atlasBest || 0; } catch { return 0; } };
async function round() { const { miles } = await import('./globe.js'); game.miles = miles; globe.setPick(null); globe.light([]); game.n++; game.on = true; const pool = W.places.map((w, i) => i).filter((i) => W.places[i].c < 6 && W.places[i].at[2] > (game.n < 3 ? 3.2 : game.n < 5 ? 1.2 : 0.5) && !game.done.includes(i)); game.goal = pick(pool); game.done.push(game.goal); const w = W.places[game.goal]; globe.hideLines = $('#g-hard').checked; globe.dirty = true; say(`${flagOf(w)}Tap <b>${esc(w.n)}</b>`, `Round ${game.n} of 5${game.sum ? `, ${game.sum.toLocaleString('en-US')} points so far` : ''}`, ''); globe.home(); }
function guess(h) {
  if (!game.on || !h?.ll) return; game.on = false; const w = W.places[game.goal], hit = h.i === game.goal, d = hit ? 0 : Math.max(25, game.miles(h.ll, w.at) - w.at[2] * 55), pts = Math.round(1000 * Math.exp(-d / 1400)); game.sum += pts; if (game.n === 5) hit('find_done', game.sum); globe.hideLines = false; globe.show(game.goal, false); if (!hit) globe.light([{ at: h.ll, color: '#ffffff', size: 34 }]);
  const last = game.n === 5; let end = ''; if (last) { const b = best(); if (game.sum > b) { try { localStorage.atlasBest = game.sum; } catch {} end = b ? ' A new best.' : ''; } else end = ` Your best is ${b.toLocaleString('en-US')}.`; }
  say(hit ? `Yes, that’s <b>${esc(w.n)}</b>` : `<b>${esc(w.n)}</b> is about ${(Math.round(d / 25) * 25).toLocaleString('en-US')} miles away`, last ? `${pts} points. You finish with ${game.sum.toLocaleString('en-US')} out of 5,000.${end}` : `${pts.toLocaleString('en-US')} points`, last ? 'Play again' : 'Next place'); if (last) game.n = 0;
}
enter.find = () => { globe.home(); say(game.n ? 'Carry on?' : 'Ready?', game.n ? `Round ${game.n + 1} of 5 is next.` : `You can get 1,000 points a round.${best() ? ` Your best is ${best().toLocaleString('en-US')}.` : ''}`, game.n ? 'Next place' : 'Start'); };
leave.find = () => { if (game.on) { game.on = false; game.n--; } globe.hideLines = false; globe.light([]); globe.setPick(null); };

// ---- which chapter are we in
const seat = () => { const top = chapter === 'globe'; if (wide()) globe.sit(top ? 0.7 : 0.67, 0.53, top ? 0.86 : 0.8); else globe.sit(0.5, top ? 0.72 : 0.29, top ? 0.86 : 0.8); };
function follow() {
  const y = innerHeight * 0.5; let now = 'globe'; for (const s of $$('[data-chapter]')) { const r = s.getBoundingClientRect(); if (r.top <= y) now = s.dataset.chapter; }
  if (now !== follow.at) { follow.at = now; hit('chapter', now); }
  const solid = $('.solid').getBoundingClientRect().top; document.body.classList.toggle('past', solid < 90); document.body.classList.toggle('under', solid < innerHeight * 0.4); if (!globe) return; if (solid <= 0) globe.stop(); else globe.start();
  if (now !== chapter) { leave[chapter]?.(); closePeek(); hover.hidden = true; chapter = now; document.body.dataset.at = now; seat(); enter[now]?.(); if (now === 'globe') { globe.home(); globe.spin = calm ? 0 : 3; } }
}

// ---- the coloured blocks under the globe
function hold() {
  const stage = $('#stage'), reel = $('#l-reel'); let land, sl;
  const show = async (k) => { const w = W.places[place(k)]; $$('button', reel).forEach((b) => b.setAttribute('aria-pressed', b.dataset.land === k)); $('#l-name').textContent = w.n; $('#l-cap').textContent = `${w.tag}.`; $('#l-link').href = w.u; const [a, h, km, times, lo, hi2, slab] = w.r; try { if (!land) { const m = await import('./land.js'); land = new m.Land(stage); sl = m.slider($('#l-range'), $('#l-times'), land); } await land.show(k, { w: a, h, km, times, lo, hi: hi2, slab: !!slab, tags: [] }); sl.reset(); } catch (e) { console.warn(e); stage.innerHTML = img(`model/${k}.webp`, w.m, 'class="poster"'); } };
  reel.addEventListener('click', (e) => { const b = e.target.closest('[data-land]'); if (b) { hit('held', b.dataset.land); show(b.dataset.land); } }); show('nepal');
}
function over() { const a = $('#o-a'), b = $('#o-b'), box = $('#o-table'); const draw = () => { const x = W.places[place(a.value)], y = W.places[place(b.value)]; overlay(box, x, y); $('#o-out').textContent = verdict(x, y); $('#o-link').href = `/compare?a=${x.k}&b=${y.k}`; }; const mine = () => { hit('pair', `${a.value}|${b.value}`); draw(); }; a.onchange = b.onchange = mine; $$('[data-pair]').forEach((e) => e.addEventListener('click', () => { [a.value, b.value] = e.dataset.pair.split(','); mine(); })); draw(); let w = innerWidth; addEventListener('resize', () => { if (innerWidth !== w) { w = innerWidth; draw(); } }); }
function duel() {
  const Q = [{ q: 'Which has more people?', get: (w) => w.pop, f: (v) => big(v) }, { q: 'Which is bigger?', get: (w) => w.area, f: (v) => `${Math.round(v).toLocaleString('en-US')} sq mi` }, { q: 'Where do people live longer?', get: (w) => w.le, f: (v) => `${v} years` }, { q: 'Where is income per person higher?', get: (w) => w.pp, f: (v) => `$${v.toLocaleString('en-US')}` }, { q: 'Which is more crowded?', get: (w) => w.pop / w.area, f: (v) => `${Math.round(v).toLocaleString('en-US')} per sq mi` }, { q: 'Where is July hotter in the capital?', get: (w) => w.t[6], f: (v) => `${v}°F` }, { q: 'Where do women have more children?', get: (w) => w.kids, f: (v) => `${v} each` }];
  let run = 0, top = 0; try { top = +localStorage.atlasRun || 0; } catch {} const pool = W.places.filter((w) => w.c < 6 && w.m); const score = () => { $('#d-score').textContent = `${run} in a row${top ? `, best ${top}` : ''}`; };
  const deal = () => { let a, b, q; do { q = pick(Q); a = pick(pool); b = pick(pool); } while (a === b || q.get(a) == null || q.get(b) == null || Math.abs(Math.log(q.get(a) / q.get(b))) < 0.06); $('#d-ask').textContent = q.q; const box = $('#d-cards'); box.className = 'duel-cards'; box.innerHTML = [a, b].map((w, i) => `<button type="button" data-d="${i}">${img(`model/${w.k}.webp`, w.m)}<b>${flagOf(w)}${esc(w.n)}</b><span class="val">${esc(q.f(q.get(w)))}</span></button>`).join(''); score(); let done = false; box.onclick = (e) => { const c = e.target.closest('[data-d]'); if (!c) return; if (done) { deal(); return; } done = true; const right = q.get(a) > q.get(b) ? 0 : 1, ok = +c.dataset.d === right; box.classList.add('open'); box.children[right].classList.add('win'); hit('duel_play'); if (!ok) { c.classList.add('lose'); if (run) hit('duel_run', run); } run = ok ? run + 1 : 0; if (run > top) { top = run; try { localStorage.atlasRun = top; } catch {} } score(); $('#d-score').textContent = `${ok ? 'Right.' : 'Not this time.'} ${run} in a row. Tap a card for the next pair.`; }; }; deal();
}
async function heap() { const T = await load('things.json'), box = $('#heap'), d = document.createElement('dialog'); d.className = 'card-of'; d.setAttribute('aria-label', 'Object'); document.body.append(d); const toss = () => { const n = innerWidth > 900 ? 22 : 12; box.innerHTML = shuffle(T).slice(0, n).map((t, i) => `<button type="button" data-t="${T.indexOf(t)}" style="--r:${(Math.random() * 16 - 8).toFixed(1)}deg;--d:${i * 22}ms" aria-label="${esc(t[0])}, ${esc(W.places[t[1]].n)}">${img(t[3], [t[4], t[5]])}</button>`).join(''); }; box.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) openThing(d, T[b.dataset.t], W); }); $('#heap-more').addEventListener('click', toss); toss(); }

chrome((w) => (globe ? visit(w) : (location.href = w.u))); filterShelf();
addEventListener('scroll', follow, { passive: true });
world().then(async (w) => {
  W = w; whenSeen($('#hold'), hold); whenSeen($('#over'), over); whenSeen($('#duel'), duel); whenSeen($('#things'), heap); for (const id of ['hold', 'over', 'duel', 'things', 'all', 'book']) whenSeen($(`#${id}`), () => hit('chapter', id), '-35% 0px');
  try { const { Globe } = await import('./globe.js'); globe = new Globe($('#earth'), W, { hover: drawHover, drag: () => hit('turned'), tap: (h) => { hover.hidden = true; if (chapter === 'find') { if (game.on) guess(h); return; } if (h?.i == null) { closePeek(); return; } if (chapter === 'hello') { hit('hello'); setHello(h.i, false); return; } globe.spin = 0; globe.setPick(h.i); openPeek(h.i); }, frame: layHello, lit: () => { document.body.classList.add('lit'); hit('globe_ready', Math.round(performance.now())); } }); } catch (e) { console.warn('No WebGL, so no globe', e); hit('globe_failed'); document.body.classList.add('no-globe'); return; }
  globe.view.lon = -40 + Math.random() * 100; seat(); globe.shift = [...globe.center]; globe.fitNow = globe.fit; globe.view.dist = globe.base(); globe.start(); globe.ready.catch((e) => console.warn(e)); globe.spin = calm ? 0 : 3; window.__globe = globe;
  $$('[data-metric]').forEach((b) => b.addEventListener('click', () => { hit('paint', b.dataset.metric); setMetric(b.dataset.metric); })); $$('[data-zoom]').forEach((b) => b.addEventListener('click', () => globe.zoom(b.dataset.zoom > 0 ? 0.72 : 1.38)));
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) globe.show(+b.dataset.go, false); });
  const r = $('#y-range'); r.max = SPANS.length - 1; r.addEventListener('input', () => { hit('year'); playYears(false); setYear(+r.value); }); $('#y-play').addEventListener('click', () => { hit('year'); playYears(!years.timer); });
  $('#h-next').addEventListener('click', () => hit('hello') ?? setHello(pick(W.places.map((x, i) => i).filter((i) => i !== hi.at)))); $('#g-go').addEventListener('click', () => { if (!game.n) { hit('find_start'); game.sum = 0; game.done = []; } round(); });
  addEventListener('resize', () => { seat(); hi.els?.forEach((e) => { if (e) e.w = 0; }); }); addEventListener('keydown', (e) => { if (e.key === 'Escape') closePeek(); }); document.body.dataset.at = 'globe'; chapter = 'globe'; follow();
});
