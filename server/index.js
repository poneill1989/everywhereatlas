// Puts the parts of the admin together and hands server.js what it needs.
import crypto from 'node:crypto';
import express from 'express';
import { readConfig } from './config.js';
import { openStore } from './store.js';
import { createLogbook } from './logbook.js';
import { createSettings } from './settings.js';
import { createAnalytics } from './analytics.js';
import { createAuth } from './auth.js';
import { createAdmin } from './admin.js';
import { cleanIp, netKey, limiter, sameOrigin } from './net.js';
import { assets } from '../site/data.js';

// What burglars try first. They get a short answer and a line in the security list.
export const PROBE = /(^|\/)\.(?!well-known)|\.(php\d?|asp|aspx|jsp|cgi|sql|bak|ini|ya?ml|log|env)$|\/(wp-|wordpress|phpmyadmin|cgi-bin|vendor\/|xmlrpc|boaform|actuator|solr|owa\/)|\.\.|%00|%2e%2e/i;
const QUIET = /^\/(admin\/api\/(me|live|overview|atlas|speed|security|system|settings|logs)|healthz|api\/pulse)$/, ASSET = /^\/(build|g|i)\/|\.(png|svg|jpg|webmanifest|ico)$/;

export function createBackOffice({ onChange = () => {}, env = process.env } = {}) {
  const config = readConfig(env), store = openStore(config), book = createLogbook(config, store), started = Date.now(); let build = ''; try { build = crypto.createHash('sha1').update(JSON.stringify(assets()) + (env.HEROKU_SLUG_COMMIT ?? '')).digest('hex').slice(0, 10); } catch {}
  // Full addresses go into the security list only, which has its own, shorter memory.
  const note = async (kind, ip, detail) => { book.write({ level: 'security', ip, msg: `${kind}${detail ? `: ${detail}` : ''}` }); if (store.ok) try { await store.run('INSERT INTO atlas_security(t,kind,ip,detail) VALUES(?,?,?,?)', [Date.now(), kind, ip || '', String(detail || '').slice(0, 300)]); } catch (e) { console.error('security note failed:', e.message); } };
  // For the things a machine can do ten thousand times a minute: once for each address every ten minutes, and never more than 600 an hour.
  const told = new Map(); let hour = { t: 0, n: 0 };
  const noteOnce = (kind, ip, detail) => { const k = `${kind}|${netKey(ip)}`, n = Date.now(); if (n - (told.get(k) ?? 0) < 6e5) return; if (n - hour.t > 36e5) hour = { t: n, n: 0 }; if (++hour.n > 600) return; if (told.size > 5000) told.clear(); told.set(k, n); note(kind, ip, detail); };
  const settings = createSettings(config, store, onChange), analytics = createAnalytics(config, store, book), auth = createAuth(config, store, note, noteOnce);
  const begin = async () => { if (!store.ok) return; try { await settings.refresh(); await auth.ready(); await store.run('INSERT INTO atlas_boots(t,build,node) VALUES(?,?,?)', [started, build, process.version]); } catch (e) { book.trouble('starting the admin', e); } };
  store.onReady = begin; const ready = store.ready.then(begin).catch((e) => book.trouble('storage', e));

  async function sweep() { if (!store.ok) return; try { await analytics.prune(); await book.prune(); await auth.prune(); await store.run('DELETE FROM atlas_security WHERE t<?', [Date.now() - config.securityDays * 864e5]); await store.run('DELETE FROM atlas_boots WHERE id<(SELECT max(id) FROM atlas_boots)-500'); } catch (e) { book.trouble('housekeeping', e); } }
  const timers = [setTimeout(sweep, 20_000), setInterval(sweep, 3 * 36e5), setInterval(() => settings.refresh().catch(() => {}), 30_000)]; timers.forEach((t) => t.unref());

  // ---- on every request: who is asking, and a line in the logbook when it is over
  function watch(req, res, next) {
    req.clientIp = cleanIp(req.ip); const t = process.hrtime.bigint(), p = req.originalUrl.split('?')[0].slice(0, 300);
    res.once('close', () => { const s = res.statusCode; if (s < 400 && (QUIET.test(p) || ASSET.test(p))) return; const id = s >= 500 ? (res.get('X-Request-Id') ?? '') : ''; book.write({ level: s >= 500 ? 'error' : s >= 400 ? 'warn' : 'info', m: req.method, p, s, ms: Math.round(Number(process.hrtime.bigint() - t) / 1e5) / 10, ip: req.clientIp, ua: req.get('user-agent'), ref: String(req.get('referer') ?? '').split(/[?#]/)[0], id }); });
    next();
  }
  const perHome = limiter(240, 300), everyone = limiter(12000, 6000);
  const pulse = [
    (req, res, next) => { if (!sameOrigin(req)) return res.status(403).type('text').send('No'); if (!perHome(netKey(req.clientIp)) || !everyone('all')) return res.status(429).set('Retry-After', '60').type('text').send('Slow down'); next(); },
    express.json({ limit: '16kb' }), (req, res) => { analytics.take(req.body, { ua: String(req.get('user-agent') ?? '').slice(0, 400), ip: req.clientIp, host: req.get('host') ?? '' }); res.set('Cache-Control', 'no-store').status(204).end(); },
  ];
  const admin = createAdmin({ config, store, settings, analytics, auth, book, note, noteOnce, build, started });
  const close = async () => { timers.forEach(clearTimeout); await ready; await analytics.flush().catch(() => {}); await book.flush().catch(() => {}); await store.close(); };
  return { config, store, ready, watch, pulse, admin, book, noteOnce, close, analytics, settings, sweep };
}
