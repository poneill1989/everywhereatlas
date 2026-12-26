// Charts are drawn here, on the server, as plain SVG. Anything with data-tip gets a tooltip in the browser.
import { esc } from './html.js';
import { big, MONTHS } from '../src/shared/metrics.js';

const BLUE = '#2268b4', ORANGE = '#d9622b';
const f1 = (n) => +n.toFixed(1);
const nice = (lo, hi, n = 4) => { const raw = (hi - lo) / n, p = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= raw); const o = []; for (let v = Math.ceil(lo / s) * s; v <= hi + 1e-9; v += s) o.push(+v.toPrecision(10)); return o; };
const C = (f) => Math.round(((f - 32) * 5) / 9);
const svg = (w, h, label, inner) => `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">${inner}</svg>`;
const bar = (x, y, w, h, r, fill, more = '') => `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(Math.max(h, 0))}" rx="${Math.min(r, w / 2, Math.max(h, 0) / 2)}" fill="${fill}" ${more}/>`;
const table = (head, rows) => `<details class="asrows"><summary>See the numbers</summary><table><thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => (i ? `<td>${esc(c)}</td>` : `<th scope="row">${esc(c)}</th>`)).join('')}</tr>`).join('')}</tbody></table></details>`;
const fig = (title, sub, inner, cls = '') => `<figure class="plot ${cls}"><figcaption><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</figcaption>${inner}</figure>`;

export function climate(c) {
  const W = 560, L = 40, R = 8, top = 16, H1 = 170, gap = 46, H2 = 74, bw = (W - L - R) / 12;
  const lo = Math.floor((Math.min(...c.lo) - 6) / 10) * 10, hi = Math.ceil((Math.max(...c.hi) + 6) / 10) * 10, y = (v) => top + H1 - ((v - lo) / (hi - lo)) * H1;
  const rm = Math.max(...c.rain, 1), yr = (v) => (v / rm) * H2, base = top + H1 + gap + H2;
  const hot = c.hi.indexOf(Math.max(...c.hi)), cold = c.lo.indexOf(Math.min(...c.lo)), wet = c.rain.indexOf(Math.max(...c.rain));
  let s = nice(lo, hi, 4).map((v) => `<line x1="${L}" x2="${W - R}" y1="${f1(y(v))}" y2="${f1(y(v))}" class="grid"/><text x="${L - 8}" y="${f1(y(v) + 4)}" text-anchor="end">${v}°</text>`).join('');
  s += `<text x="${L}" y="${top + H1 + gap - 14}" class="lab">Rain and snow, inches</text>`;
  c.hi.forEach((h, i) => {
    const x = L + i * bw, w = Math.min(bw - 14, 20), cx = x + bw / 2;
    s += `<g class="hit" tabindex="0" data-tip="${esc(`${MONTHS[i]}|${h}°F (${C(h)}°C) by day, ${c.lo[i]}°F (${C(c.lo[i])}°C) at night|${c.rain[i]} in of rain or snow`)}"><rect x="${f1(x)}" y="${top}" width="${f1(bw)}" height="${base - top}" class="band"/>`;
    s += bar(cx - w / 2, y(h), w, y(c.lo[i]) - y(h), 6, ORANGE) + bar(cx - w / 2, base - yr(c.rain[i]), w, Math.max(yr(c.rain[i]), 1), 3, BLUE);
    if (i === hot) s += `<text x="${f1(cx)}" y="${f1(y(h) - 5)}" text-anchor="middle" class="num">${h}°</text>`;
    if (i === cold) s += `<text x="${f1(cx)}" y="${f1(y(c.lo[i]) + 14)}" text-anchor="middle" class="num">${c.lo[i]}°</text>`;
    if (i === wet) s += `<text x="${f1(cx)}" y="${f1(base - yr(c.rain[i]) - 4)}" text-anchor="middle" class="num">${c.rain[i]}</text>`;
    s += `<text x="${f1(cx)}" y="${base + 18}" text-anchor="middle">${MONTHS[i][0]}</text></g>`;
  });
  s += `<line x1="${L}" x2="${W - R}" y1="${base}" y2="${base}" class="axis"/>`;
  return fig(`Weather in ${esc(c.city)}`, 'Usual night-to-day range, °F', svg(W, base + 26, `Monthly temperature and rain in ${c.city}`, s) + table(['Month', 'Day', 'Night', 'Rain'], MONTHS.map((m, i) => [m, `${c.hi[i]}°F`, `${c.lo[i]}°F`, `${c.rain[i]} in`])));
}

export function population(p, name) {
  const past = p.past, next = p.next ?? [], all = [...past, ...next], W = 560, H = 250, L = 8, R = 8, T = 34, B = 26;
  const x0 = all[0][0], x1 = all.at(-1)[0], max = Math.max(...all.map((d) => d[1])) * 1.04, x = (v) => L + ((v - x0) / (x1 - x0)) * (W - L - R), y = (v) => T + (1 - v / max) * (H - T - B);
  const path = (d) => d.map((q, i) => `${i ? 'L' : 'M'}${f1(x(q[0]))} ${f1(y(q[1]))}`).join('');
  const now = past.at(-1), peak = all.reduce((a, b) => (b[1] > a[1] ? b : a)), end = all.at(-1);
  let s = nice(0, max, 3).filter((v) => v).map((v) => `<line x1="${L}" x2="${W - R}" y1="${f1(y(v))}" y2="${f1(y(v))}" class="grid"/><text x="${L}" y="${f1(y(v) - 4)}">${big(v).replace('.0 ', ' ')}</text>`).join('');
  s += `<path d="${path(past)}L${f1(x(now[0]))} ${H - B}L${f1(x(x0))} ${H - B}Z" fill="${BLUE}" opacity=".12"/><path d="${path(past)}" class="line" stroke="${BLUE}"/>`;
  if (next.length) s += `<path d="${path([now, ...next])}" class="line dash" stroke="${BLUE}"/>`;
  const step = x1 - x0 > 160 ? 50 : 25; for (let v = Math.ceil(x0 / step) * step; v <= x1 + 1; v += step) s += `<text x="${f1(Math.min(Math.max(x(v), 14), W - 14))}" y="${H - 6}" text-anchor="middle">${v}</text>`;
  s += `<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="axis"/>`;
  const near = next.length && Math.abs(peak[0] - now[0]) > 14 && Math.abs(x(peak[0]) - x(now[0])) < 150 ? Math.sign(peak[0] - now[0]) : 0;
  const tag = (d, t, dir = 0) => { const a = x(d[0]); if (dir) return `<circle cx="${f1(a)}" cy="${f1(y(d[1]))}" r="5" fill="${BLUE}" class="dot"/><text x="${f1(a + dir * 3)}" y="${f1(y(d[1]) - 12)}" text-anchor="${dir > 0 ? 'start' : 'end'}" class="num">${t}</text>`; return `<circle cx="${f1(a)}" cy="${f1(y(d[1]))}" r="5" fill="${BLUE}" class="dot"/><text x="${f1(Math.min(Math.max(a, 60), W - 60))}" y="${f1(y(d[1]) - 12)}" text-anchor="middle" class="num">${t}</text>`; };
  s += tag(now, `${big(now[1])} now`, -near);
  if (next.length && Math.abs(peak[0] - now[0]) > 14) s += tag(peak, `${big(peak[1])} in ${Math.round(peak[0])}`, near);
  else if (next.length) s += tag(end, `${big(end[1])} in 2100`);
  all.forEach((d, i) => { const a = i ? (x(all[i - 1][0]) + x(d[0])) / 2 : L, b = i < all.length - 1 ? (x(all[i + 1][0]) + x(d[0])) / 2 : W - R; s += `<g class="hit" data-tip="${esc(`${Math.round(d[0])}|${big(d[1])}${d[0] > 2026.4 ? ' projected' : ''}`)}"><rect x="${f1(a)}" y="${T - 10}" width="${f1(b - a)}" height="${H - B - T + 10}" class="band"/><circle cx="${f1(x(d[0]))}" cy="${f1(y(d[1]))}" r="5" fill="${BLUE}" class="dot show"/></g>`; });
  return fig('How many people', next.length ? 'Solid is counted, dashed is the UN’s projection' : 'Census counts, and an estimate for 2026', svg(W, H, `Population of ${name} over time`, s) + table(['Year', 'People'], all.filter((d, i) => i % (next.length ? 2 : 1) === 0).map((d) => [Math.round(d[0]), big(d[1])])));
}

export function ages(a, p) {
  const n = a.men.length, W = 560, rh = 14, mid = W / 2, gut = 26, T = 24, max = Math.max(...a.men, ...a.women), k = (mid - gut - 8) / max;
  let s = `<text x="${mid - gut}" y="12" text-anchor="end" class="lab">Men and boys</text><text x="${mid + gut}" y="12" class="lab">Women and girls</text>`;
  for (let i = 0; i < n; i++) {
    const y = T + (n - 1 - i) * rh, name = i === n - 1 ? '85 and over' : `${i * 5} to ${i * 5 + 4}`;
    s += `<g class="hit" data-tip="${esc(`Aged ${name}|${a.men[i].toFixed(1)}% are men or boys|${a.women[i].toFixed(1)}% are women or girls`)}"><rect x="0" y="${y}" width="${W}" height="${rh}" class="band"/>${bar(mid - gut - a.men[i] * k, y + 1, a.men[i] * k, rh - 2, 4, BLUE)}${bar(mid + gut, y + 1, a.women[i] * k, rh - 2, 4, ORANGE)}`;
    if (i % 3 === 0) s += `<text x="${mid}" y="${y + 11}" text-anchor="middle">${i * 5}${i === n - 1 ? '+' : ''}</text>`;
    s += '</g>';
  }
  return fig('Who is how old', `${Math.round(p.under15)}% are under 15, ${Math.round(p.over65)}% are 65 or older`, svg(W, T + n * rh + 4, `Ages of the people of ${p.name}`, s) + table(['Age', 'Men, % of all', 'Women, % of all'], a.men.map((m, i) => [i === n - 1 ? '85+' : `${i * 5}–${i * 5 + 4}`, m.toFixed(1), a.women[i].toFixed(1)])));
}

export function profile(p, accent) {
  if (!p?.seg?.length) return '';
  const W = 1100, H = 250, T = 34, B = 26, pts = p.seg.flat(), miles = parseFloat(String(p.miles).replace(/,/g, '')), max = Math.max(...pts.map((d) => d[1]), 60) * 1.05, min = Math.min(0, ...pts.map((d) => d[1]));
  const x = (v) => (v / 1000) * W, y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B), base = y(Math.max(min, 0) ? 0 : min);
  let s = nice(min, max, 3).filter((v) => v > 0).map((v) => `<line x1="0" x2="${W}" y1="${f1(y(v))}" y2="${f1(y(v))}" class="grid"/><text x="0" y="${f1(y(v) - 4)}">${v.toLocaleString('en-US')} ft</text>`).join('');
  for (const g of p.seg) { if (g.length < 2) continue; const d = g.map((q, i) => `${i ? 'L' : 'M'}${f1(x(q[0]))} ${f1(y(q[1]))}`).join(''); s += `<path d="${d}L${f1(x(g.at(-1)[0]))} ${f1(base)}L${f1(x(g[0][0]))} ${f1(base)}Z" fill="${accent}" opacity=".2"/><path d="${d}" class="line" stroke="${accent}"/>`; }
  const top = pts.reduce((a, b) => (b[1] > a[1] ? b : a));
  s += `<line x1="0" x2="${W}" y1="${f1(y(0))}" y2="${f1(y(0))}" class="axis"/><circle cx="${f1(x(top[0]))}" cy="${f1(y(top[1]))}" r="5" fill="${accent}" class="dot"/><text x="${f1(Math.min(Math.max(x(top[0]), 50), W - 50))}" y="${f1(y(top[1]) - 11)}" text-anchor="middle" class="num">${Math.round(top[1]).toLocaleString('en-US')} ft</text>`;
  for (let i = 0; i <= 4; i++) s += `<text x="${(W * i) / 4}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === 4 ? 'end' : 'middle'}">${i ? `${Math.round((miles * i) / 4).toLocaleString('en-US')} mi` : '0'}</text>`;
  const st = Math.max(1, Math.floor(pts.length / 90)); for (let i = 0; i < pts.length; i += st) { const d = pts[i]; s += `<g class="hit" data-tip="${esc(`${Math.round((d[0] / 1000) * miles).toLocaleString('en-US')} miles across|${Math.round(d[1]).toLocaleString('en-US')} ft up`)}"><rect x="${f1(x(d[0]) - 6)}" y="${T - 10}" width="13" height="${H - B - T + 10}" class="band"/><circle cx="${f1(x(d[0]))}" cy="${f1(y(d[1]))}" r="5" fill="${accent}" class="dot show"/></g>`; }
  return fig('A slice through the land', `${esc(p.title)}, heights stretched`, svg(W, H, `Elevation profile, ${p.title}`, s), 'wide');
}

const pct = (v) => (/^</.test(v) ? 0.6 : parseFloat(v) || 0);
// one stacked bar with every part named underneath
export function parts(title, sub, rows, cls = '') {
  if (!rows?.length) return '';
  const tot = rows.reduce((a, r) => a + pct(r[1]), 0);
  return fig(title, sub, `<div class="stack" aria-hidden="true">${rows.map((r) => `<i style="flex-grow:${f1((pct(r[1]) / tot) * 100)};background:${r[2]}" data-tip="${esc(`${r[0]}|${r[1]}`)}"></i>`).join('')}</div><ul class="key">${rows.map((r) => `<li><i style="background:${r[2]}"></i><span>${esc(r[0])}</span><b>${esc(r[1])}</b></li>`).join('')}</ul>`, cls);
}
export function bars(title, sub, rows, cls = '') {
  if (!rows?.length) return '';
  const max = Math.max(...rows.map((r) => pct(r[1])));
  return fig(title, sub, `<ul class="bars">${rows.map((r) => `<li><span>${r[2] ? `<a href="${r[2]}">${esc(r[0])}</a>` : esc(r[0])}</span><i style="width:${f1((pct(r[1]) / max) * 100)}%"></i><b>${esc(r[1])}</b></li>`).join('')}</ul>`, cls);
}
