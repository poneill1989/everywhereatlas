// The admin: a page, and the questions it asks. Everything but signing in needs a session.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { Readable, Transform } from 'node:stream';
import express from 'express';
import { sameOrigin, isPrivate } from './net.js';
import { assets } from '../site/data.js';
import * as backup from './backup.js';

const NOISE = "('probe','refused','login_blocked','login_failed')";
const csv = (rows) => { const k = Object.keys(rows[0] ?? { day: '' }), c = (v) => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v) && !/^-?\d+(\.\d+)?$/.test(v)) v = `'${v}`; return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }; return `${[k.join(','), ...rows.map((r) => k.map((x) => c(r[x])).join(','))].join('\n')}\n`; };
const shell = () => { const a = assets(); return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="color-scheme" content="light dark">
<title>Admin · Atlas of Everywhere</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${a.adminCss}">
<script type="module" src="${a.js.admin.url}"></script>
</head>
<body><div id="app"><p class="wait">One moment…</p></div><noscript>The admin needs JavaScript.</noscript></body>
</html>`; };

export function createAdmin({ config, store, settings, analytics, auth, book, note, noteOnce, build, started }) {
  const r = express.Router({ caseSensitive: true, strict: true });
  r.use((req, res, next) => { res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'Cross-Origin-Opener-Policy': 'same-origin', 'Content-Security-Policy': `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'` }); next(); });
  r.get('/', (req, res) => res.type('html').send(shell()));

  // ---- a page on another site cannot set this header, and the browser says where a request comes from
  r.use('/api', (req, res, next) => { if (req.method === 'GET' || req.method === 'HEAD') return next(); if (req.method === 'POST' && sameOrigin(req) && req.get('x-atlas') === '1') return next(); noteOnce('refused', req.clientIp, `a request from another site: ${req.path.slice(0, 60)}`); res.status(403).json({ error: 'Refused.' }); });
  const json = express.json({ limit: '16kb', strict: true }), body = [json, (req, res, next) => { if (!req.body || typeof req.body !== 'object') return res.status(400).json({ error: 'Bad request.' }); next(); }];
  const signIn = (res, { status, cookie, ...o }) => { if (cookie) res.set('Set-Cookie', cookie); res.status(status).json(status === 200 ? { ok: true } : o); };
  r.get('/api/me', async (req, res) => { await auth.ready(); const s = await auth.session(req).catch(() => null); res.json({ in: !!s, state: store.ok ? auth.state(req) : 'no-storage', live: config.live, storage: store.mode, heroku: config.onHeroku, ...(s ? { why: store.why, full: analytics.full() } : {}) }); });
  r.post('/api/login', body, async (req, res) => signIn(res, await auth.login(req, req.clientIp, req.body)));
  r.post('/api/choose', body, async (req, res) => signIn(res, await auth.choose(req, req.clientIp, req.body.password)));

  // ---- from here on, only for the owner
  r.use('/api', async (req, res, next) => { req.owner = await auth.session(req); if (!req.owner) return res.status(401).json({ error: 'Please sign in.' }); next(); });
  const get = (name, f) => r.get(`/api/${name}`, async (req, res) => res.json(await f(req, res)));
  const range = (req) => String(req.query.range ?? '');
  get('overview', (req) => analytics.overview(range(req))); get('atlas', (req) => analytics.atlas(range(req))); get('speed', (req) => analytics.speed(range(req))); get('live', () => analytics.live());
  get('settings', async () => ({ ...(await settings.get()), fallbackUrl: config.siteUrl, twofa: await auth.twofa() }));
  get('logs', (req) => book.read({ day: String(req.query.day ?? ''), kind: String(req.query.kind ?? ''), find: String(req.query.find ?? '').trim() }));
  get('security', async (req) => ({
    rows: [...(await store.all(`SELECT id,t,kind,ip,detail FROM atlas_security WHERE kind NOT IN ${NOISE} ORDER BY id DESC LIMIT 100`)), ...(await store.all(`SELECT id,t,kind,ip,detail FROM atlas_security WHERE kind IN ${NOISE} ORDER BY id DESC LIMIT 150`))].sort((a, b) => b.id - a.id),
    counts: await store.all('SELECT kind, count(*) n FROM atlas_security WHERE t>? GROUP BY kind', [Date.now() - 7 * 864e5]), sessions: await auth.sessions(req.owner), twofa: await auth.twofa(), keep: config.securityDays,
    you: { ip: req.clientIp, hidden: isPrivate(req.clientIp), chain: req.get('x-forwarded-for') ?? '', host: req.get('host') ?? '', secure: req.secure },
  }));
  get('system', async () => { const f = await store.get('SELECT min(day) d, count(*) n FROM atlas_visits'), boots = await store.all('SELECT build, min(t) first, max(t) last, count(*) n FROM atlas_boots GROUP BY build ORDER BY max(t) DESC LIMIT 20'); return { build, node: process.version, started, memory: process.memoryUsage().rss, timezone: config.timezone, storage: { mode: store.mode, where: store.where, bytes: await store.size(), max: config.maxDbMb * 1048576 }, builds: boots, firstDay: f.d, visits: f.n, keep: { logDays: config.logDays, securityDays: config.securityDays, visitMonths: config.visitMonths } }; });

  const post = (name, f) => r.post(`/api/${name}`, body, async (req, res) => { const o = await f(req, res); if (o?.error || o?.errors) res.status(400); res.json(o); });
  const said = (e) => (e ? { error: e } : { ok: true });
  post('settings', async (req) => { const o = await settings.set(req.body); if (o.errors) return o; note('settings_changed', req.clientIp, o.changed.join(', ')); return o.settings; });
  post('password', async (req) => said(await auth.change(req, req.owner, req.clientIp, req.body)));
  post('twofa-start', (req) => auth.twofaStart(req.get('host'))); post('twofa-confirm', (req) => auth.twofaConfirm(req.clientIp, req.body.code)); post('twofa-off', async (req) => said(await auth.twofaOff(req, req.clientIp, req.body.password)));
  post('logout-others', async (req) => { const n = await auth.logoutOthers(req.owner); note('signed_out_others', req.clientIp, String(n)); return { n }; });
  post('logout', async (req, res) => { res.set('Set-Cookie', await auth.logout(req, req.owner)); return { ok: true }; });

  // ---- files in and out
  const today = () => analytics.local(Date.now()).day, attach = (res, type, name) => res.set({ 'Content-Type': type, 'Content-Disposition': `attachment; filename="${name}"` });
  r.get('/api/days.csv', async (req, res) => { const rows = await analytics.daily(range(req) || '30d'); attach(res, 'text/csv; charset=utf-8', 'visits-by-day.csv').send(csv(rows)); });
  r.get('/api/log-file', async (req, res) => { const d = String(req.query.day ?? ''); if (!/^\d{4}-\d\d-\d\d$/.test(d)) return res.status(404).json({ error: 'No log for that day.' }); attach(res, 'application/x-ndjson', `atlas-log-${d}.jsonl`); await pipeline(Readable.from(book.file(d)), res); });
  r.get('/api/backup', async (req, res) => { await analytics.flush().catch(() => {}); note('backup_downloaded', req.clientIp, ''); attach(res, 'application/gzip', `atlas-backup-${today()}.jsonl.gz`); await pipeline(backup.make(store), res); });
  r.post('/api/restore', async (req, res) => {
    // the upload lands in a file first, so a slow line never holds up the database
    const f = path.join(os.tmpdir(), `atlas-restore-${crypto.randomBytes(8).toString('hex')}`); let n = 0;
    try {
      await pipeline(req, new Transform({ transform(d, _, cb) { n += d.length; cb(n > 200 * 1048576 ? Object.assign(new Error('That file is too large.'), { status: 400 }) : null, d); } }), fs.createWriteStream(f, { mode: 0o600 }));
      await analytics.flush().catch(() => {}); const o = await backup.restore(store, fs.createReadStream(f)); analytics.reset(); await settings.refresh(); note('backup_restored', req.clientIp, `${o.visits} visits`); res.json(o);
    } catch (e) { if (!e.status) throw e; res.status(e.status).json({ error: e.message }); } finally { fs.rm(f, { force: true }, () => {}); }
  });

  r.use('/api', (req, res) => res.status(404).json({ error: 'Nothing here.' }));
  r.use((req, res) => res.redirect(302, '/admin'));
  r.use((err, req, res, next) => {
    if (res.headersSent) return next(err); const s = err.status >= 400 && err.status < 600 ? err.status : 500; if (s === 500) book.trouble('admin request failed', err, { p: req.originalUrl.split('?')[0] });
    res.status(s).json({ error: s === 503 ? 'The database is not answering. Try again in a minute.' : s === 413 ? 'That is too long.' : s < 500 ? 'Bad request.' : 'Something went wrong here. It is in the logs.' });
  });
  return r;
}
