// Takes in what the browser counted and answers questions about it. It never learns who anybody is:
// a visitor is a scrambled code made with a secret that is thrown away every night.
import crypto from 'node:crypto';
import { METRICS } from '../src/shared/metrics.js';
import { places, byKey, CONTINENTS } from '../site/data.js';

export const CHAPTERS = { globe: 'The globe', paint: 'Paint the world', years: 'Pick a year', hello: 'Say hello', find: 'Where is it?', hold: 'Hold a country', over: 'How big is it really?', duel: 'Higher or lower?', things: 'One of everything', all: 'All 247 places', book: 'It is also a book' };
export const PAGES = { '/': 'The globe (front page)', '/places': 'All places', '/figures': 'Figures', '/cabinet': 'The cabinet', '/compare': 'Compare', '/about': 'About', '/privacy': 'What we count', '(not found)': 'Pages that do not exist' };
const RANKS = Object.fromEntries([...METRICS.map((m) => [m.id, m.name]), ['pop', 'People'], ['area', 'Area'], ['gdp', 'Economy']]);
const things = new Map(places.flatMap((p) => p.things.filter((t) => t.img).map((t) => [t.img.replace(/^thing\/|\.webp$/g, ''), { name: t.name, place: p.name, img: `/i/${t.img}` }])));
const byUrl = new Map(places.map((p) => [p.url, p]));
const label = (p) => (p.kind === 'state' && byKey.has(p.slug) ? `${p.name}, USA` : p.name);

const among = (has) => (v) => (typeof v === 'string' && has(v) ? [v, null] : null);
const one = (o) => among((v) => Object.hasOwn(o, v));
const none = () => ['', null], num = (lo, hi) => (v) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? [null, v] : null);
const place = among((v) => byKey.has(v));
// Anything not on this list is dropped, so nobody can fill the reports with rubbish.
const RULES = {
  view: (v) => (typeof v === 'string' ? [Object.hasOwn(PAGES, v) || byUrl.has(v) ? v : '(not found)', null] : null),
  chapter: one(CHAPTERS), peek: place, turned: none, land_turned: none, map_open: place, thing: among((v) => things.has(v)),
  paint: one(RANKS), rank: one(RANKS), year: none, hello: none, held: place, search: one({ found: 1, not_found: 1 }), surprise: none,
  pair: (v) => { const [a, b, c] = typeof v === 'string' ? v.split('|') : []; return c === undefined && byKey.has(a) && byKey.has(b) && a !== b ? [v, null] : null; },
  find_start: none, find_done: num(0, 5000), duel_play: none, duel_run: num(1, 1000), book: none,
  outbound: (v) => (typeof v === 'string' && /^[a-z0-9.-]{3,100}$/i.test(v) ? [v.toLowerCase(), null] : null),
  globe_ready: num(0, 3e5), globe_failed: none, land_ready: num(0, 3e5), land_failed: none, v_lcp: num(0, 12e4), v_ttfb: num(0, 12e4), v_inp: num(0, 6e4), v_cls: num(0, 50),
  js_error: (v) => (typeof v === 'string' ? [v.replace(/[\u0000-\u001f]+/g, ' ').slice(0, 200), null] : null),
};
const BOT = /bot\b|crawl|spider|slurp|preview|headless|lighthouse|pagespeed|python|curl|wget|axios|node-fetch|go-http|java\/|okhttp|monitor|uptime|facebookexternalhit|embedly|whatsapp|scan/i;

// The country a clock is set for. A hint, not an address.
const zones = new Map();
try { const cc = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' }); for (let i = 0; i < 676; i++) { const c = String.fromCharCode(65 + Math.floor(i / 26), 65 + (i % 26)); const n = cc.of(c); if (!n) continue; for (const z of new Intl.Locale(`und-${c}`).getTimeZones?.() ?? []) if (!zones.has(z)) zones.set(z, n); } } catch { /* an older Node shows the zone instead */ }
for (const [a, b] of [['Asia/Kolkata', 'Asia/Calcutta'], ['Asia/Ho_Chi_Minh', 'Asia/Saigon'], ['Asia/Kathmandu', 'Asia/Katmandu'], ['Asia/Yangon', 'Asia/Rangoon'], ['Europe/Kyiv', 'Europe/Kiev'], ['America/Argentina/Buenos_Aires', 'America/Buenos_Aires'], ['Atlantic/Faroe', 'Atlantic/Faeroe']]) { const n = zones.get(a) ?? zones.get(b); if (n) { zones.set(a, n); zones.set(b, n); } }
export const country = (z) => (!z ? '' : zones.get(z) ?? z.split('/').pop().replace(/_/g, ' '));

function agent(ua, w) {
  const os = /iPhone|iPod/.test(ua) ? 'iOS' : /iPad/.test(ua) ? 'iPadOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const browser = /Edg(e|A|iOS)?\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /DuckDuckGo/.test(ua) ? 'DuckDuckGo' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /FBAN|FBAV|Instagram/.test(ua) ? 'Facebook or Instagram' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Other';
  const device = os === 'iPadOS' || (os === 'Android' && !/Mobile/.test(ua)) ? 'Tablet' : os === 'iOS' || os === 'Android' ? 'Phone' : 'Computer';
  return { os, browser, device: device === 'Computer' && w > 0 && w < 500 && /Mobi/.test(ua) ? 'Phone' : device };
}
const text = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n) : '');

export function createAnalytics(config, store, book) {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const local = (t) => { const p = Object.fromEntries(fmt.formatToParts(t).map((x) => [x.type, x.value])); return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour }; };
  const addDays = (day, n) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

  // ---- taking in
  let salt = { day: '', v: null };
  async function saltFor(day) {
    if (salt.day === day) return salt.v;
    await store.run('INSERT INTO atlas_salts(day,salt) VALUES(?,?) ON CONFLICT(day) DO NOTHING', [day, crypto.randomBytes(32).toString('hex')]);
    await store.run('DELETE FROM atlas_salts WHERE day<?', [day]); // yesterday's secret goes, and with it any way to link the days
    salt = { day, v: (await store.get('SELECT salt FROM atlas_salts WHERE day=?', [day])).salt }; return salt.v;
  }
  let queue = [], timer, flushing = null;
  function take(b, { ua, ip, host }) {
    if (!store.ok) return 'off'; if (!ua || BOT.test(ua)) return 'bot';
    if (!b || typeof b !== 'object' || typeof b.s !== 'string' || !/^[0-9a-f]{24}$/.test(b.s) || !Array.isArray(b.e) || b.e.length > 40) return 'bad';
    const t = Date.now(), ev = []; let long = 0;
    for (const x of b.e) { if (!Array.isArray(x) || typeof x[0] !== 'string' || ((x[0] === 'js_error' || x[0] === 'outbound') && ++long > 6)) continue; const r = Object.hasOwn(RULES, x[0]) && RULES[x[0]](x[1]); if (r) ev.push([x[0], ...r]); }
    const i = b.i && typeof b.i === 'object' ? b.i : {}; let ref = '';
    try { const h = new URL(typeof i.r === 'string' ? i.r : '').hostname.replace(/^www\./, '').toLowerCase(); if (h && h !== String(host).replace(/^www\./, '').replace(/:\d+$/, '')) ref = h.slice(0, 100); } catch {}
    if (queue.length >= 5000) return 'full';
    // the address stays in memory for a second or two, until it has been scrambled
    queue.push({ s: b.s, who: `${ip || b.s}|${ua}`, t, ...local(t), ev, views: ev.filter((e) => e[0] === 'view').length, g: Math.min(12e4, Math.max(0, Number.isFinite(b.g) ? b.g : 0)) | 0, entry: ev.find((e) => e[0] === 'view')?.[1] ?? '', ref, us: text(i.us, 80), um: text(i.um, 80), uc: text(i.uc, 80), tz: typeof i.z === 'string' && i.z.length <= 50 && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(i.z) ? i.z : '', back: i.b === 1 ? 1 : 0, ...agent(ua, Number.isFinite(i.w) ? i.w : 0) });
    later(1200); return 'ok';
  }
  const later = (ms) => { timer ??= setTimeout(() => { timer = null; flush().catch(() => {}); }, ms).unref(); };
  // Two brakes: one day may use a twentieth of the space, and the whole history has a limit.
  // Somebody faking a crowd can spoil a day, but not the year.
  let big = false, sized = 0, stop = '', spent = { day: '', b: 0 };
  async function paused() {
    const n = Date.now(), today = local(n).day; if (n - sized >= 3e4) { sized = n; big = (await store.size()) >= config.maxDbMb * 1048576; }
    if (spent.day !== today) { const e = (await store.get('SELECT count(*) n FROM atlas_events WHERE day=?', [today])).n, v = (await store.get('SELECT count(*) n FROM atlas_visits WHERE day=?', [today])).n; spent = { day: today, b: e * 160 + v * 300 }; }
    const now = big ? 'size' : spent.b >= (config.maxDbMb * 1048576) / 20 ? 'day' : '';
    if (now && now !== stop) book.trouble('counting paused', now === 'size' ? `the history has reached ${config.maxDbMb} MB` : 'too many visits for one day; it starts again tomorrow'); return (stop = now);
  }
  // Nothing a visitor sends may ever stop the site. If the database is away for a moment, the visits wait.
  function flush() {
    if (flushing) return flushing.then(() => (queue.length ? flush() : undefined)); clearTimeout(timer); timer = null; if (!queue.length || !store.ok) return Promise.resolve();
    const work = queue; queue = [];
    return (flushing = (async () => {
      try { if (await paused()) return; await save(work); spent.b += work.reduce((a, v) => a + v.ev.length * 160 + (v.views ? 300 : 0), 0); }
      catch (e) { const tries = work.map((v) => ({ ...v, n: (v.n ?? 0) + 1 })).filter((v) => v.n < 6); queue = tries.concat(queue).slice(0, 5000); if (tries.length < work.length) book.trouble('visits not saved', e); later(3000 * (tries[0]?.n ?? 1)); throw e; }
      finally { flushing = null; }
    })());
  }
  async function save(work) {
    // one row for each visit, however many times it wrote in
    const V = new Map(), quiet = new Map();
    for (const v of work) {
      if (!v.ev.length) { const o = quiet.get(v.s) ?? { t: 0, g: 0 }; quiet.set(v.s, { t: Math.max(o.t, v.t), g: o.g + v.g }); continue; }
      const o = V.get(v.s); if (!o) { V.set(v.s, { ...v, last: v.t }); continue; }
      o.last = Math.max(o.last, v.t); o.views += v.views; o.g += v.g; for (const k of ['entry', 'ref', 'us', 'um', 'uc', 'tz']) o[k] ||= v[k]; o.back = Math.max(o.back, v.back);
    }
    const rows = []; for (const v of [...V.values()].sort((a, b) => (a.s < b.s ? -1 : 1))) rows.push([v.s, crypto.createHmac('sha256', await saltFor(v.day)).update(v.who).digest('hex').slice(0, 20), v.day, v.hour, v.t, v.last, v.views, v.g, v.entry, v.ref, v.us, v.um, v.uc, v.device, v.browser, v.os, v.tz, v.back]);
    const events = work.flatMap((v) => v.ev.map((e) => [v.t, v.day, v.s, ...e])), keep = (k) => `${k}=coalesce(nullif(atlas_visits.${k},''),excluded.${k})`;
    await store.tx(async (db) => {
      await store.many(db, 'INSERT INTO atlas_visits(id,vid,day,hour,start,last,views,engaged,entry,ref,us,um,uc,device,browser,os,tz,back)', `ON CONFLICT(id) DO UPDATE SET last=GREATEST(atlas_visits.last,excluded.last), views=atlas_visits.views+excluded.views, engaged=LEAST(atlas_visits.engaged+excluded.engaged,14400000), ${['entry', 'ref', 'us', 'um', 'uc', 'tz'].map(keep).join(', ')}, back=GREATEST(atlas_visits.back,excluded.back)`, rows, 18);
      await store.many(db, 'INSERT INTO atlas_events(t,day,visit,name,value,num)', '', events, 6);
      // a visit starts with a page; after that, silence only adds time
      for (const [s, o] of [...quiet].sort((a, b) => (a[0] < b[0] ? -1 : 1))) await db.run('UPDATE atlas_visits SET last=GREATEST(last,?), engaged=LEAST(engaged+?,14400000) WHERE id=?', [o.t, o.g, s]);
    });
  }

  // ---- questions
  const SPANS = { today: 1, yesterday: 1, '7d': 7, '30d': 30, '90d': 90, '12m': 365 };
  async function span(range) {
    const today = local(Date.now()).day;
    if (range === 'all') { const from = (await store.get('SELECT min(day) d FROM atlas_visits')).d || today; return { from, to: today, days: Math.round((Date.parse(today) - Date.parse(from)) / 864e5) + 1, all: true }; }
    const n = SPANS[range] ?? 7, to = range === 'yesterday' ? addDays(today, -1) : today, from = addDays(to, 1 - n); return { from, to, days: n, pfrom: addDays(from, -n), pto: addDays(from, -1) };
  }
  const D = 'day BETWEEN ? AND ?';
  const totals = (a, b) => store.get(`SELECT count(DISTINCT vid) visitors, count(*) visits, coalesce(sum(views),0) views, coalesce(avg(engaged),0) engaged, coalesce(avg(back),0) back, coalesce(avg(CASE WHEN views<=1 AND engaged<10000 THEN 1.0 ELSE 0.0 END),0) left_fast FROM atlas_visits WHERE ${D}`, [a, b]);
  const by = (col, a, b, n = 12) => store.all(`SELECT ${col} k, count(*) n FROM atlas_visits WHERE ${D} GROUP BY ${col} ORDER BY count(*) DESC, ${col} LIMIT ${n}`, [a, b]);
  const ev = (name, a, b, n = 20) => store.all(`SELECT value k, count(DISTINCT visit) n, count(*) times FROM atlas_events WHERE name=? AND ${D} GROUP BY value ORDER BY count(DISTINCT visit) DESC, value LIMIT ${n}`, [name, a, b]);
  async function p75(name, a, b) { const n = (await store.get(`SELECT count(*) n FROM atlas_events WHERE name=? AND ${D}`, [name, a, b])).n; return { n, v: n ? (await store.get(`SELECT num FROM atlas_events WHERE name=? AND ${D} ORDER BY num LIMIT 1 OFFSET ?`, [name, a, b, Math.min(n - 1, Math.floor(n * 0.75))])).num : null }; }
  const live = async () => { await flush().catch(() => {}); return { now: (await store.get('SELECT count(*) n FROM atlas_visits WHERE last>?', [Date.now() - 3e5])).n }; };
  const named = (k) => PAGES[k] ?? (byUrl.has(k) ? label(byUrl.get(k)) : k);

  async function overview(range) {
    const { now } = await live(), s = await span(range), { from: a, to: b } = s, hourly = s.days === 1, col = hourly ? 'hour' : 'day';
    const [rows, T, before, pages, refs, campaigns, outbound, device, browser, os, tz, hours] = await Promise.all([
      store.all(`SELECT ${col} k, count(DISTINCT vid) visitors, count(*) visits, coalesce(sum(views),0) views FROM atlas_visits WHERE ${D} GROUP BY ${col}`, [a, b]), totals(a, b), s.all ? null : totals(s.pfrom, s.pto), ev('view', a, b, 15), by('ref', a, b),
      store.all(`SELECT us source, um medium, uc campaign, count(*) n FROM atlas_visits WHERE ${D} AND (us<>'' OR um<>'' OR uc<>'') GROUP BY us,um,uc ORDER BY count(*) DESC LIMIT 12`, [a, b]), ev('outbound', a, b, 10), by('device', a, b), by('browser', a, b), by('os', a, b), by('tz', a, b, 500), store.all(`SELECT hour k, count(*) n FROM atlas_visits WHERE ${D} GROUP BY hour`, [a, b])]);
    const m = new Map(rows.map((r) => [r.k, r])), last = range === 'today' ? local(Date.now()).hour : 23, keys = hourly ? Array.from({ length: last + 1 }, (_, h) => h) : Array.from({ length: s.days }, (_, i) => addDays(a, i));
    const where = new Map(); for (const z of tz) { const c = country(z.k); where.set(c, (where.get(c) ?? 0) + z.n); }
    return { range, from: a, to: b, timezone: config.timezone, hourly, now, totals: T, before, series: keys.map((k) => { const r = m.get(k) ?? {}; return { k, visitors: r.visitors ?? 0, visits: r.visits ?? 0, views: r.views ?? 0 }; }),
      pages: pages.map((p) => ({ ...p, name: named(p.k) })), refs, campaigns, outbound, device, browser, os, hours, where: [...where].map(([k, n]) => ({ k, n })).sort((x, y) => y.n - x.n).slice(0, 15) };
  }
  async function atlas(range) {
    await flush().catch(() => {}); const s = await span(range), { from: a, to: b } = s;
    const [views, chapters, did, pairs, thing, paint, rank, held, search, find, duel] = await Promise.all([ev('view', a, b, 1000), ev('chapter', a, b), store.all(`SELECT name k, count(DISTINCT visit) n, count(*) times FROM atlas_events WHERE ${D} GROUP BY name`, [a, b]), ev('pair', a, b, 12), ev('thing', a, b, 12), ev('paint', a, b), ev('rank', a, b), ev('held', a, b, 12), ev('search', a, b),
      ...['find_done', 'duel_run'].map((n) => store.get(`SELECT count(*) n, coalesce(avg(num),0) mean, coalesce(max(num),0) best FROM atlas_events WHERE name=? AND ${D}`, [n, a, b]))]);
    const seen = new Map(views.map((v) => [v.k, v])), all = places.map((p) => ({ k: p.key, name: label(p), url: p.url, c: CONTINENTS.indexOf(p.continent), flag: p.flag ? `/i/flag/${p.key}.webp` : '', n: seen.get(p.url)?.n ?? 0, times: seen.get(p.url)?.times ?? 0 }));
    const cont = CONTINENTS.map((k, c) => ({ k, n: all.reduce((x, p) => x + (p.c === c ? p.times : 0), 0) })).sort((x, y) => y.n - x.n), name = (k) => label(byKey.get(k));
    return { from: a, to: b, places: all.filter((p) => p.n).sort((x, y) => y.n - x.n || (x.name < y.name ? -1 : 1)), unopened: all.filter((p) => !p.n).map(({ name: n, url }) => ({ name: n, url })), total: places.length, continents: cont,
      chapters: Object.entries(CHAPTERS).map(([k, t]) => ({ k: t, n: chapters.find((c) => c.k === k)?.n ?? 0 })), did, search: Object.fromEntries(search.map((x) => [x.k, x.times])),
      pairs: pairs.map((p) => ({ k: p.k.split('|').map(name).join(' and '), n: p.n })), things: thing.map((t) => ({ k: things.get(t.k)?.name ?? t.k, place: things.get(t.k)?.place ?? '', img: things.get(t.k)?.img ?? '', n: t.n })), held: held.map((h) => ({ k: name(h.k), n: h.n })),
      paint: paint.map((p) => ({ k: RANKS[p.k] ?? p.k, n: p.n })), rank: rank.map((p) => ({ k: RANKS[p.k] ?? p.k, n: p.n })), find, duel };
  }
  async function speed(range) {
    await flush().catch(() => {}); const { from: a, to: b } = await span(range), failed = (n) => store.get(`SELECT count(DISTINCT visit) n FROM atlas_events WHERE name=? AND ${D}`, [n, a, b]).then((r) => r.n);
    const [lcp, inp, cls, ttfb, globe, land, globeFailed, landFailed, errors] = await Promise.all([...['v_lcp', 'v_inp', 'v_cls', 'v_ttfb', 'globe_ready', 'land_ready'].map((n) => p75(n, a, b)), failed('globe_failed'), failed('land_failed'), store.all(`SELECT value k, count(*) n, max(t) last FROM atlas_events WHERE name='js_error' AND ${D} GROUP BY value ORDER BY count(*) DESC LIMIT 25`, [a, b])]);
    return { from: a, to: b, lcp, inp, cls, ttfb, globe, land, globeFailed, landFailed, errors };
  }
  async function daily(range) { await flush().catch(() => {}); const { from, to } = await span(range); return store.all(`SELECT day, count(DISTINCT vid) visitors, count(*) visits, sum(views) views, round(avg(engaged)/1000.0) seconds, sum(back) returning_visits FROM atlas_visits WHERE ${D} GROUP BY day ORDER BY day`, [from, to]); }
  async function prune() { const cut = addDays(local(Date.now()).day, -Math.round(config.visitMonths * 30.44)); await store.run('DELETE FROM atlas_events WHERE day<?', [cut]); await store.run('DELETE FROM atlas_visits WHERE day<?', [cut]); await saltFor(local(Date.now()).day); }
  return { full: () => stop, take, flush, overview, atlas, live, speed, daily, prune, local, reset: () => { sized = 0; spent = { day: '', b: 0 }; } };
}
