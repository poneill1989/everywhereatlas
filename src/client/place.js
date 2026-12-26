import { $, $$, chrome, calm, hit } from './common.js';
chrome();
const data = JSON.parse($('#data')?.textContent ?? 'null');
const stage = $('#stage');
if (data && stage) {
  const go = async () => { try { const { Land, slider } = await import('./land.js'); const land = new Land(stage); const accent = getComputedStyle(document.body).getPropertyValue('--accent').trim(); await land.show(data.key, data.relief); slider($('#l-range'), $('#l-times'), land); window.__land = land; hit('land_ready', Math.round(performance.now())); } catch (e) { console.warn('3D is not available here, showing the picture', e); hit('land_failed'); stage.classList.add('flat'); $('.slide')?.remove(); } };
  if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 700 }); else setTimeout(go, 200);
}
stage?.addEventListener('pointerdown', () => hit('land_turned'), { once: true });
// pins on the map and the list of sights light each other up
const lit = (j) => { $$('[data-spot]').forEach((e) => e.classList.toggle('on', e.dataset.spot === j)); $$('[data-sight]').forEach((e) => e.classList.toggle('on', e.dataset.sight === j)); };
for (const e of $$('[data-spot],[data-sight]')) { const j = e.dataset.spot ?? e.dataset.sight; e.addEventListener('pointerenter', () => lit(j)); e.addEventListener('pointerleave', () => lit(null)); e.addEventListener('focusin', () => lit(j)); }
$$('[data-spot]').forEach((e) => e.addEventListener('click', (x) => { x.preventDefault(); lit(e.dataset.spot); $(`[data-sight="${e.dataset.spot}"]`).scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'center' }); }));
// the map, full size
const d = $('.bigmap'), inn = $('.bigmap-in'); let z = 1, nat;
const size = (f) => { const im = $('img', inn); if (!im) return; const cx = (inn.scrollLeft + inn.clientWidth / 2) / inn.scrollWidth, cy = (inn.scrollTop + inn.clientHeight / 2) / inn.scrollHeight; z = Math.max(1, Math.min(4, f)); const k = Math.min(inn.clientWidth / nat[0], inn.clientHeight / nat[1]) * z; im.style.width = `${nat[0] * k}px`; im.style.height = `${nat[1] * k}px`; inn.scrollLeft = cx * inn.scrollWidth - inn.clientWidth / 2; inn.scrollTop = cy * inn.scrollHeight - inn.clientHeight / 2; };
$('.map-open')?.addEventListener('click', (e) => { hit('map_open', stage.dataset.key); const b = e.currentTarget; nat = [+b.dataset.w, +b.dataset.h]; if (!inn.firstChild) { const im = new Image(); im.src = b.dataset.big; im.alt = $('img', b).alt; im.draggable = false; inn.append(im); } d.showModal(); size(innerWidth < 800 ? 2 : 1); });
$$('[data-z]').forEach((b) => b.addEventListener('click', () => size(z * (b.dataset.z > 0 ? 1.5 : 1 / 1.5)))); $('[data-close]')?.addEventListener('click', () => d.close());
let pan = null; inn?.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') { pan = [e.clientX + inn.scrollLeft, e.clientY + inn.scrollTop]; inn.setPointerCapture(e.pointerId); } }); inn?.addEventListener('pointermove', (e) => { if (pan) { inn.scrollLeft = pan[0] - e.clientX; inn.scrollTop = pan[1] - e.clientY; } }); inn?.addEventListener('pointerup', () => { pan = null; }); inn?.addEventListener('dblclick', () => size(z >= 3 ? 1 : z * 1.8)); addEventListener('resize', () => d?.open && size(z));
// which part of the page is showing
const links = new Map($$('.local a[href^="#"]:not(.me)').map((a) => [a.getAttribute('href').slice(1), a]));
const o = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { links.forEach((a) => a.removeAttribute('aria-current')); const a = links.get(e.target.id); a?.setAttribute('aria-current', 'true'); if (a) { const p = a.parentElement; p.scrollLeft = a.offsetLeft - p.clientWidth / 2 + a.clientWidth / 2; } } }, { rootMargin: '-30% 0px -65% 0px' });
links.forEach((a, id) => { const s = document.getElementById(id); if (s) o.observe(s); });
addEventListener('keydown', (e) => { if (e.target.closest?.('input,select,dialog,canvas,[tabindex]') || e.metaKey || e.altKey || e.ctrlKey) return; if (e.key === 'ArrowRight') $('[rel=next]').click(); if (e.key === 'ArrowLeft') $('[rel=prev]').click(); });
