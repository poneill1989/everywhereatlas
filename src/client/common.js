// Shared by every page: loading, search, menu, tooltips.
import { hit, pulse } from './pulse.js';
export { hit };
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const g = (f) => `/g/${f}?v=${document.body.dataset.g}`;
export const img = (src, wh, more = '') => `<img src="/i/${src}" alt=""${wh ? ` width="${wh[0]}" height="${wh[1]}"` : ''} loading="lazy" decoding="async" ${more}>`;
export const fold = (s) => s.normalize('NFKD').replace(/[̀-ͯ’'ʻ.]/g, '').toLowerCase();
const once = {};
export const load = (f) => (once[f] ??= fetch(g(f)).then((r) => { if (!r.ok) throw new Error(`${f} ${r.status}`); return f.endsWith('.json') ? r.json() : r.arrayBuffer(); }).catch((e) => { delete once[f]; throw e; }));
export const world = () => load('world.json');
export const flagOf = (w, cls = 'flag') => (w.f ? img(`flag/${w.k}.webp`, w.f, `class="${cls}"`) : `<span class="${cls} noflag"></span>`);
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const shuffle = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
export const kindOf = (w, W) => W.continents[w.c].replace('The 50 states', 'US state');
export function whenSeen(el, fn, margin = '600px') { if (!el) return; const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { o.disconnect(); fn(); } }, { rootMargin: margin }); o.observe(el); }

// ---- search
export function score(w, q) {
  const n = fold(w.n), c = fold(w.cap ?? ''), h = fold(w.hi ?? '');
  if (n === q) return 100; if (n.startsWith(q)) return 80 - n.length / 100; if (n.split(/[ -]/).some((x) => x.startsWith(q))) return 60; if (c.startsWith(q)) return 50; if (n.includes(q)) return 40; if (h.startsWith(q)) return 30; if (c.includes(q)) return 20; return 0;
}
const ALIAS = { uk: 'united kingdom', britain: 'united kingdom', england: 'united kingdom', scotland: 'united kingdom', wales: 'united kingdom', usa: 'united states', us: 'united states', america: 'united states', holland: 'netherlands', burma: 'myanmar', persia: 'iran', uae: 'united arab emirates', swaziland: 'eswatini', 'czech republic': 'czechia', 'ivory coast': 'ivory coast', turkiye: 'turkey', congo: 'congo', drc: 'dr congo', 'timor': 'timor-leste', vatican: 'vatican city' };
let finder;
export async function openFinder(onPick) {
  const d = $('.finder'), input = $('input', d), list = $('ul', d);
  if (!finder) {
    finder = { at: 0, hits: [] };
    const W = await world();
    const draw = () => {
      const raw = fold(input.value.trim()), q = ALIAS[raw] ?? raw;
      finder.hits = (q ? W.places.map((w) => [score(w, q), w]).filter((x) => x[0]).sort((a, b) => b[0] - a[0]).map((x) => x[1]) : finder.some ??= shuffle(W.places)).slice(0, 8);
      finder.at = 0;
      list.innerHTML = finder.hits.map((w, i) => `<li role="option" aria-selected="${!i}"><a href="${w.u}" tabindex="-1">${flagOf(w)}<b>${esc(w.n)}</b><small>${esc(kindOf(w, W))}${w.cap && w.cap !== w.n ? `, ${esc(w.cap)}` : ''}</small><em dir="auto">${esc(w.hi)}</em></a></li>`).join('') || `<li class="none">Nothing by that name. Try another spelling.</li>`;
    };
    input.addEventListener('input', draw);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = finder.hits.length; if (!n) return; finder.at = (finder.at + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; [...list.children].forEach((l, i) => l.setAttribute('aria-selected', i === finder.at)); }
      if (e.key === 'Enter') { e.preventDefault(); const w = finder.hits[finder.at]; if (w) { hit('search', 'found'); go(w); } }
    });
    const go = (w) => { if (finder.pick) { d.close(); finder.pick(w); } else location.href = w.u; };
    list.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a) hit('search', 'found'); if (!a || e.metaKey || e.ctrlKey) return; const w = finder.hits.find((x) => x.u === a.getAttribute('href')); if (w && finder.pick) { e.preventDefault(); go(w); } });
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => { if (input.value.trim() && !finder.hits.length) hit('search', 'not_found'); }); // whether, never what
    finder.draw = draw;
  }
  finder.pick = onPick; input.value = ''; finder.draw(); if (!d.open) d.showModal(); input.focus();
}
export function chrome(onPick) {
  pulse();
  $$('[data-find]').forEach((b) => b.addEventListener('click', () => openFinder(onPick)));
  addEventListener('keydown', (e) => { if (e.key === '/' && !e.metaKey && !e.ctrlKey && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); openFinder(onPick); } });
  const b = $('.burger'), nav = $('#nav'); const set = (o) => { nav.classList.toggle('open', o); b.setAttribute('aria-expanded', o); };
  b.addEventListener('click', () => set(!nav.classList.contains('open'))); nav.addEventListener('click', (e) => { if (e.target.closest('a')) set(false); }); addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.top')) set(false); });
  tips();
}

// ---- chart tooltips
function tips() {
  if (!$('[data-tip]')) return;
  const t = document.createElement('div'); t.className = 'tip'; t.hidden = true; document.body.append(t); let on;
  const show = (el, x, y) => { if (el !== on) { on?.classList.remove('on'); on = el; el.classList.add('on'); const [a, ...b] = el.dataset.tip.split('|'); t.innerHTML = `<b>${esc(a)}</b>${b.map((l) => `<span>${esc(l)}</span>`).join('')}`; t.hidden = false; } const w = t.offsetWidth, h = t.offsetHeight; t.style.transform = `translate(${Math.round(Math.min(Math.max(x - w / 2, 8), innerWidth - w - 8))}px,${Math.round(y - h - 16 < 8 ? y + 20 : y - h - 16)}px)`; };
  const hide = () => { on?.classList.remove('on'); on = null; t.hidden = true; };
  addEventListener('pointermove', (e) => { const el = e.target.closest?.('[data-tip]'); if (el) show(el, e.clientX, e.clientY); else if (on && e.pointerType === 'mouse') hide(); }, { passive: true });
  addEventListener('pointerdown', (e) => { const el = e.target.closest?.('[data-tip]'); if (el) show(el, e.clientX, e.clientY); else hide(); }, { passive: true });
  addEventListener('focusin', (e) => { const el = e.target.closest?.('[data-tip]'); if (el && el.matches(':focus-visible')) { const r = el.getBoundingClientRect(); show(el, r.x + r.width / 2, r.y + 10); } }); addEventListener('focusout', hide); addEventListener('scroll', hide, { passive: true });
}

// ---- drag to turn, pinch to zoom, page still scrolls
export function turnable(el, { drag, pinch, tap, end, move }) {
  const ps = new Map(); let far = 0, t0 = 0, gap = 0; el.style.touchAction = 'pan-y';
  el.addEventListener('pointerdown', (e) => { if (e.button > 0) return; ps.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); if (ps.size === 1) { far = 0; t0 = e.timeStamp; } else gap = 0; });
  el.addEventListener('pointermove', (e) => {
    const p = ps.get(e.pointerId); if (!p) { if (e.pointerType === 'mouse') move?.(e); return; }
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; far += Math.abs(dx) + Math.abs(dy);
    if (ps.size === 1) { if (far > 5) drag(dx, e.pointerType === 'touch' ? 0 : dy, e.timeStamp); }
    else { const [a, b] = [...ps.values()], n = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) pinch?.(n / gap); gap = n; far = 99; }
  });
  const up = (e) => { if (!ps.delete(e.pointerId)) return; gap = 0; if (e.type === 'pointerup' && far <= 8 && e.timeStamp - t0 < 600) tap?.(e); if (!ps.size) end?.(); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
}
