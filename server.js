import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import { places, bySlug, byKey } from './site/data.js';
import * as pages from './site/pages.js';
import { site } from './site/site.js';
import { createBackOffice, PROBE } from './server/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const DAY = 86400;

// Pages are the same for everyone, so each is made once and kept, until something in the admin's settings changes
const kept = new Map();
export const office = createBackOffice({ onChange: () => kept.clear() });
const { live, port, proxyHops } = office.config;

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', proxyHops); // Heroku's router sits in front
app.set('strict routing', false);

app.get('/healthz', (req, res) => res.type('text').send('ok'));

// Heroku ends TLS at its router, so plain requests are sent on to https here
app.use((req, res, next) => {
  if (live && req.get('x-forwarded-proto') === 'http') return res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
  next();
});

app.use(office.watch);

const TAG = ' https://*.googletagmanager.com', GA = ` https://*.google-analytics.com https://*.analytics.google.com${TAG}`; // only while Google Analytics is switched on
app.use((req, res, next) => {
  const ga = site.gaId ? GA : '';
  res.set({
    'Content-Security-Policy': `default-src 'self'; script-src 'self'${ga && TAG}; img-src 'self' data: blob:${ga}; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'${ga}; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'`,
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  if (live) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});

app.use(compression({ filter: (req, res) => req.path.endsWith('.bin') || compression.filter(req, res) }));

app.use('/admin', office.admin);
app.post('/api/pulse', office.pulse);
app.all('/api/pulse', (req, res) => res.status(405).set('Allow', 'POST').type('text').send('POST only'));

const files = (dir, opts) => express.static(path.join(here, 'public', dir), { index: false, redirect: false, ...opts });
app.use('/build', files('build', { maxAge: 365 * DAY * 1000, immutable: true })); // names carry a hash
app.use('/g', files('g', { maxAge: 365 * DAY * 1000 })); // addresses carry ?v=
app.use('/i', files('i', { maxAge: 30 * DAY * 1000 }));
app.use('/book', files('book', { maxAge: DAY * 1000 }));
app.use(files('.', { maxAge: DAY * 1000 }));

function page(req, res, id, make, status = 200) {
  let p = kept.get(id);
  if (!p) {
    const html = make();
    p = { html, tag: `W/"${crypto.createHash('sha1').update(html).digest('base64url').slice(0, 20)}"` };
    if (live) { if (kept.size > 600) kept.delete(kept.keys().next().value); kept.set(id, p); }
  }
  res.status(status).set({ ETag: p.tag, 'Cache-Control': 'public, max-age=300' }).type('html').send(p.html);
}

app.get('/', (req, res) => page(req, res, '/', pages.home));
for (const kind of ['country', 'state']) {
  app.get(`/${kind}/:slug`, (req, res, next) => {
    const want = req.params.slug.toLowerCase();
    const p = bySlug(kind, want);
    if (!p) return next();
    if (want !== req.params.slug) return res.redirect(301, p.url);
    page(req, res, p.url, () => pages.place(p));
  });
}
app.get('/places', (req, res) => page(req, res, '/places', pages.shelf));
app.get('/figures', (req, res) => page(req, res, '/figures', pages.figures));
app.get('/cabinet', (req, res) => page(req, res, '/cabinet', pages.cabinet));
app.get('/compare', (req, res) => {
  const pick = (v, d) => byKey.get(String(v ?? '')) ?? byKey.get(d);
  const a = pick(req.query.a, 'us-texas');
  let b = pick(req.query.b, 'france');
  if (a === b) b = byKey.get(a.key === 'france' ? 'us-texas' : 'france');
  page(req, res, `/compare?${a.key}&${b.key}`, () => pages.compare(a, b));
});
app.get('/about', (req, res) => page(req, res, '/about', pages.about));
app.get('/favicon.ico', (req, res) => res.redirect(301, '/favicon.svg'));
app.get('/privacy', (req, res) => page(req, res, '/privacy', () => pages.privacy(office.config)));
app.get('/random', (req, res) => res.set('Cache-Control', 'no-store').redirect(302, places[Math.floor(Math.random() * places.length)].url));
app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nAllow: /\nDisallow: /random\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${site.url}/sitemap.xml\n`));
app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(pages.sitemap()));

app.use((req, res) => {
  if (PROBE.test(req.path)) { office.noteOnce('probe', req.clientIp, req.path.slice(0, 200)); return res.status(404).type('text').send('Not found'); }
  if (/\.\w{2,5}$/.test(req.path)) return res.status(404).type('text').send('Not found');
  page(req, res, '404', pages.missing, 404);
});
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) office.book.trouble('request failed', err, { p: req.path });
  res.status(status).type('text').send(status === 500 ? 'Something went wrong here. Please try again.' : 'That address could not be read.');
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = app.listen(port, () => console.log(`Atlas of Everywhere is open at http://localhost:${port}`));
  // Heroku gives thirty seconds: finish what is open, write down the last visits, and go
  const stop = () => { server.close(); server.closeIdleConnections(); const t = setTimeout(() => process.exit(0), 9000); office.close().finally(() => { clearTimeout(t); setTimeout(() => process.exit(0), 200); }); };
  process.once('SIGTERM', stop); process.once('SIGINT', stop);
}
