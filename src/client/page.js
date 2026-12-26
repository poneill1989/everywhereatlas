import { $, $$, chrome, world, load, img, esc, fold, flagOf, shuffle, hit } from './common.js';
import { METRICS, colorOf, big } from '../shared/metrics.js';
import { filterShelf, openThing } from './shelf.js';
chrome(); filterShelf();

// ---- figures
if ($('#ranking')) world().then((W) => {
  const more = [{ id: 'pop', full: 'People', get: (w) => w.pop, fmt: big, note: 'UN estimates for mid-2026.' }, { id: 'area', full: 'Area', get: (w) => w.area, fmt: (v) => `${Math.round(v).toLocaleString('en-US')} sq mi`, note: 'Total area, including lakes.' }, { id: 'gdp', full: 'Size of the economy', get: (w) => w.gdp, fmt: (v) => `$${big(v)}`, note: 'GDP in dollars, IMF, 2026.' }];
  const all = [...METRICS, ...more]; let m = all[0], flip = false; const list = $('#ranking');
  const draw = () => { const r = W.places.filter((w) => w.c < 6).map((w) => [w, m.get(w)]).filter((x) => x[1] != null).sort((a, b) => b[1] - a[1]), n = r.length, max = r[0][1]; r.forEach((x, i) => { x[2] = i && r[i - 1][1] === x[1] ? r[i - 1][2] : i + 1; }); if (flip) r.reverse(); const lo = m.id === 'peak' ? 1940 : m.id === 'le' ? 40 : 0; list.innerHTML = r.map(([w, v, k]) => `<li><a href="${w.u}"><span class="n">${k}</span>${flagOf(w)}<b>${esc(w.n)}</b><i style="width:${Math.max(((v - lo) / (max - lo)) * 100, 0.4)}%;background:${m.ramp ? colorOf(m, v) : '#2268b4'}"></i><em>${m.fmt(v)}</em></a></li>`).join(''); $('#r-title').textContent = m.full; $('#r-note').textContent = `${m.note}${n < 197 ? ` ${n} countries have a figure.` : ''}`; $$('[data-rank]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.rank === m.id)); history.replaceState(null, '', m === all[0] ? '/figures' : `#${m.id}`); };
  $$('[data-rank]').forEach((b) => b.addEventListener('click', () => { hit('rank', b.dataset.rank); m = all.find((x) => x.id === b.dataset.rank); draw(); })); $('#r-flip').addEventListener('click', () => { flip = !flip; draw(); }); m = all.find((x) => x.id === location.hash.slice(1) && !x.cat && !x.month) ?? m; draw();
});

// ---- cabinet
if ($('#drawers')) Promise.all([world(), load('things.json')]).then(([W, T]) => {
  const box = $('#drawers'), d = $('.card-of'), order = shuffle(T.map((t, i) => i)); let kind = 'all', shown = [], n = 0; const end = document.createElement('i'); end.className = 'end'; box.after(end);
  const more = () => { const l = shown.slice(n, n + 60); n += l.length; box.insertAdjacentHTML('beforeend', l.map((i) => { const t = T[i]; return `<button type="button" data-t="${i}" aria-label="${esc(t[0])}, ${esc(W.places[t[1]].n)}">${img(t[3], [t[4], t[5]])}</button>`; }).join('')); };
  const draw = () => { const q = fold($('#c-filter').value.trim()); shown = order.filter((i) => { const t = T[i]; return (kind === 'all' || t[6] === +kind) && (!q || fold(`${t[0]} ${W.places[t[1]].n} ${t[2]}`).includes(q)); }); n = 0; box.innerHTML = ''; more(); $('#c-none').hidden = shown.length > 0; };
  $$('[data-kind]').forEach((b) => b.addEventListener('click', () => { kind = b.dataset.kind; $$('[data-kind]').forEach((x) => x.setAttribute('aria-pressed', x === b)); draw(); })); $('#c-filter').addEventListener('input', draw); new IntersectionObserver((e) => { if (e[0].isIntersecting && n < shown.length) more(); }, { rootMargin: '900px' }).observe(end);
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (b) openThing(d, T[b.dataset.t], W); }); draw();
});

// ---- compare
if ($('#cmp')) world().then(async (W) => {
  const { overlay } = await import('./overlay.js'); const f = $('#cmp'), at = (k) => W.places.find((w) => w.k === k); const table = () => overlay($('#o-table'), at(f.a.value), at(f.b.value)); const count = () => hit('pair', `${f.a.value}|${f.b.value}`); if (new URLSearchParams(location.search).has('a')) count(); table(); addEventListener('resize', table);
  let turn = 0; const go = async (push = true) => { const me = ++turn, u = `/compare?a=${f.a.value}&b=${f.b.value}`; try { const r = await fetch(u); if (!r.ok) throw 0; const t = new DOMParser().parseFromString(await r.text(), 'text/html'); if (me !== turn) return; $('#cmp-out').replaceWith(t.querySelector('#cmp-out')); document.title = t.title; if (push) { history.pushState(null, '', u); count(); } table(); } catch { location.href = u; } };
  f.addEventListener('change', () => go()); f.addEventListener('submit', (e) => { e.preventDefault(); go(); }); $('#swap').addEventListener('click', () => { [f.a.value, f.b.value] = [f.b.value, f.a.value]; go(); }); addEventListener('popstate', () => { const q = new URLSearchParams(location.search); f.a.value = q.get('a') ?? 'us-texas'; f.b.value = q.get('b') ?? 'france'; go(false); });
});
