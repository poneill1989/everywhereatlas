// Where in the atlas people go: a circle on each place, its area the number of visits that opened the page.
import { feature } from 'topojson-client';
import land from 'world-atlas/land-110m.json';
import { h, s, num } from './charts.js';
// Equal Earth, so a circle in the north sits on land drawn at its true size
const A = [1.340264, -0.081106, 0.000893, 0.003796], M = Math.sqrt(3) / 2, W = 1000, K = W / 5.4133;
const ee = (lon, lat) => { const t = Math.asin(M * Math.sin((lat * Math.PI) / 180)), a = t * t, b = a * a * a; return [W / 2 + (K * ((lon * Math.PI) / 180) * Math.cos(t)) / (M * (A[0] + 3 * A[1] * a + b * (7 * A[2] + 9 * A[3] * a))), 246 - K * t * (A[0] + A[1] * a + b * (A[2] + A[3] * a))]; };
// land that crosses the date line is joined up, then drawn once at each edge of the map
const cut = (ring) => { let add = 0; const r = ring.map(([x, y], i) => { if (i) { const j = x - ring[i - 1][0]; if (j > 180) add -= 360; else if (j < -180) add += 360; } return [x + add, y]; }), xs = r.map((c) => c[0]), lo = Math.min(...xs), hi = Math.max(...xs); return [-360, 0, 360].filter((k) => lo + k < 180 && hi + k > -180).map((k) => r.map(([x, y]) => [Math.min(180, Math.max(-180, x + k)), y])); };
const H = 446;
export async function map(places) {
  const world = await (await fetch('/g/world.json')).json(), at = new Map(world.places.map((p) => [p.k, p.at])), polys = feature(land, land.objects.land).features.flatMap((f) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates)).filter((p) => Math.max(...p[0].map((c) => c[1])) > -60);
  const d = polys.flatMap((p) => p.flatMap(cut)).map((r) => `M${r.map((c) => ee(...c).map((v) => v.toFixed(1)).join(',')).join('L')}Z`).join(''), box = h('div', { class: 'plot worldmap' }), tip = h('div', { class: 'tip', hidden: true });
  const max = Math.max(...places.map((p) => p.n), 1), spots = places.filter((p) => at.has(p.k)).map((p) => { const [lon, lat] = at.get(p.k), [x, y] = ee(lon, lat); return { ...p, x, y, r: Math.max(3, 24 * Math.sqrt(p.n / max)) }; }); // the list is sorted, so big circles go under small ones
  const g = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `World map. The most opened place is ${spots[0]?.name ?? 'none yet'}. The list has the numbers.` }, s('path', { class: 'land', d }), ...spots.map((p) => s('circle', { class: 'spot', cx: p.x, cy: p.y, r: p.r })));
  g.addEventListener('pointermove', (e) => { const b = g.getBoundingClientRect(), k = W / b.width, x = (e.clientX - b.left) * k, y = (e.clientY - b.top) * k; let hit = null, near = 1e9; for (const p of spots) { const q = Math.hypot(p.x - x, p.y - y), over = q - p.r; if (over < 10 * Math.min(k, 2) && q < near) { near = q; hit = p; } } tip.hidden = !hit; if (hit) { tip.replaceChildren(h('b', {}, num(hit.n)), `${hit.n === 1 ? 'visit' : 'visits'} opened ${hit.name}`); const half = tip.offsetWidth / 2; tip.style.left = `${Math.min(box.clientWidth - half, Math.max(half, hit.x / k))}px`; tip.style.top = `${Math.max(46, (hit.y - hit.r) / k)}px`; } });
  g.addEventListener('pointerleave', () => { tip.hidden = true; }); box.append(g, tip); return box;
}
