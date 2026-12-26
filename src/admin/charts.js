// Small charts, drawn by hand. Every number they show is also in a table or a list beside them.
export function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) { if (v == null || v === false) continue; if (k === 'on') for (const n in v) e.addEventListener(n, v[n]); else if (k === 'style') Object.assign(e.style, v); else if (k === 'class') e.className = v; else if (k in e && typeof v !== 'string') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c))); return e;
}
const NS = 'http://www.w3.org/2000/svg';
export const s = (tag, a, ...kids) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); for (const c of kids) e.append(c); return e; };
export const num = (n) => Math.round(n || 0).toLocaleString('en-US');
export const short = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M` : n >= 1e4 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}K` : n % 1 ? String(n) : num(n));
function ceil(m) { if (m <= 4) return 4; const p = 10 ** Math.floor(Math.log10(m)); for (const k of [1, 2, 4, 6, 8, 10]) if (k * p >= m) return k * p; return 10 * p; }
const table = (head, rows) => h('details', {}, h('summary', {}, 'Show the numbers'), h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: i ? 'r' : '' }, t)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: i ? 'r' : 'k' }, c))))))));
const seat = (tip, box, x, y, min = 50) => { const half = tip.offsetWidth / 2; tip.style.left = `${Math.min(box.clientWidth - half, Math.max(half, x))}px`; tip.style.top = `${Math.max(min, y)}px`; };

export function line(rows, { unit, label, first = 'Day' }) {
  const box = h('div', { class: 'plot' });
  const draw = () => {
    const W = Math.max(300, box.clientWidth || 800), H = W < 560 ? 220 : 270, L = 42, R = 14, T = 14, B = 30, high = Math.max(...rows.map((r) => r.v), 0), top = ceil(high), n = rows.length;
    const x = (i) => (n === 1 ? (L + W - R) / 2 : L + (i / (n - 1)) * (W - L - R)), y = (v) => T + (1 - v / top) * (H - T - B), g = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${label}. Highest ${num(high)}. The numbers are in the table below.` });
    for (let k = 0; k <= 4; k++) { const v = (top * k) / 4; g.append(s('line', { class: 'g', x1: L, x2: W - R, y1: y(v), y2: y(v) }), s('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, short(v))); }
    const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor((W - L) / 86)))); for (let i = n - 1; i >= 0; i -= step) { if (i && x(i) - L < 34) continue; g.append(s('text', { x: Math.min(W - R, x(i)), y: H - 8, 'text-anchor': i === n - 1 && n > 1 ? 'end' : i === 0 && n > 1 ? 'start' : 'middle' }, rows[i].k)); }
    const P = rows.map((r, i) => `${x(i).toFixed(1)},${y(r.v).toFixed(1)}`); if (n > 1) g.append(s('path', { class: 'ar', d: `M${x(0)},${y(0)}L${P.join('L')}L${x(n - 1)},${y(0)}Z` }), s('path', { class: 'ln', d: `M${P.join('L')}` }));
    const end = s('circle', { class: 'dot', r: 5, cx: x(n - 1), cy: y(rows[n - 1].v) }), cross = s('line', { class: 'cross', y1: T, y2: H - B, visibility: 'hidden' }), dot = s('circle', { class: 'dot', r: 5, visibility: 'hidden' }), tip = h('div', { class: 'tip', hidden: true, role: 'status' }); g.append(cross, end, dot); let at = n - 1;
    const show = (i) => { at = i; const X = x(i), Y = y(rows[i].v), k = box.clientWidth / W; for (const [e, a] of [[cross, { x1: X, x2: X }], [dot, { cx: X, cy: Y }]]) { for (const q in a) e.setAttribute(q, a[q]); e.setAttribute('visibility', 'visible'); } tip.replaceChildren(h('b', {}, num(rows[i].v)), `${unit(rows[i].v)}, ${rows[i].full || rows[i].k}`); tip.hidden = false; seat(tip, box, X * k, Y * k); };
    const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); };
    g.addEventListener('pointermove', (e) => { const r = g.getBoundingClientRect(), px = ((e.clientX - r.left) / r.width) * W; show(n === 1 ? 0 : Math.max(0, Math.min(n - 1, Math.round(((px - L) / (W - L - R)) * (n - 1))))); }); g.addEventListener('pointerleave', hide);
    g.setAttribute('tabindex', '0'); g.addEventListener('focus', () => show(at)); g.addEventListener('blur', hide); g.addEventListener('keydown', (e) => { const d = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0; if (d) { e.preventDefault(); show(Math.max(0, Math.min(n - 1, at + d))); } });
    box.replaceChildren(g, tip);
  };
  let w = 0; new ResizeObserver(() => { if (Math.abs(box.clientWidth - w) > 4) { w = box.clientWidth; draw(); } }).observe(box);
  return [box, table([first, label], rows.map((r) => [r.full || r.k, num(r.v)]))];
}
export function bars(rows, { of, empty = 'Nothing yet.' } = {}) {
  if (!rows.length) return h('p', { class: 'none' }, empty); const top = of || Math.max(...rows.map((r) => r.v), 1);
  return h('ul', { class: 'bars' }, rows.map((r) => h('li', {}, h('span', { class: 'n' }, r.img && h('img', { src: r.img, alt: '', loading: 'lazy', class: r.cls || 'fl' }), r.href ? h('a', { href: r.href }, r.k) : r.k, r.sub && h('small', {}, r.sub)), h('span', { class: 'c' }, r.show || num(r.v)), h('span', { class: 't', 'aria-hidden': 'true' }, h('i', { style: { width: `${Math.min(100, (r.v / top) * 100)}%` } })))));
}
export function hours(rows, { label }) {
  const v = Array(24).fill(0); rows.forEach((r) => { v[r.k] = r.n; }); const nm = (i) => `${i % 12 || 12} ${i < 12 ? 'am' : 'pm'}`, W = 480, H = 170, L = 34, B = 24, T = 8, top = ceil(Math.max(...v)), bw = (W - L) / 24, y = (q) => T + (1 - q / top) * (H - T - B), g = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'group', 'aria-label': label }), box = h('div', { class: 'plot' }), tip = h('div', { class: 'tip', hidden: true });
  for (const k of [0, 0.5, 1]) g.append(s('line', { class: 'g', x1: L, x2: W, y1: y(top * k), y2: y(top * k) }), s('text', { x: L - 6, y: y(top * k) + 4, 'text-anchor': 'end' }, short(top * k)));
  v.forEach((q, i) => {
    const x = L + i * bw + 2, w = bw - 4, Y = y(q), b = y(0), r = Math.min(4, b - Y), hit = s('rect', { class: 'hitcol', x: L + i * bw, y: T, width: bw, height: H - T - B, tabindex: 0, role: 'img', 'aria-label': `${nm(i)}: ${num(q)} visits` });
    const show = () => { tip.replaceChildren(h('b', {}, num(q)), `${q === 1 ? 'visit' : 'visits'}, ${nm(i)}`); tip.hidden = false; const k = box.clientWidth / W; seat(tip, box, (x + w / 2) * k, Y * k, 46); }, hide = () => { tip.hidden = true; };
    for (const [n, f] of [['pointerenter', show], ['focus', show], ['pointerleave', hide], ['blur', hide]]) hit.addEventListener(n, f); g.append(hit);
    if (q) g.append(s('path', { class: 'col', 'pointer-events': 'none', d: `M${x},${b}V${Y + r}Q${x},${Y} ${x + r},${Y}H${x + w - r}Q${x + w},${Y} ${x + w},${Y + r}V${b}Z` })); if (i % 6 === 0) g.append(s('text', { x: L + i * bw + 2, y: H - 6 }, nm(i)));
  });
  box.append(g, tip); return [box, table(['Hour', 'Visits'], v.map((q, i) => [nm(i), num(q)]))];
}
