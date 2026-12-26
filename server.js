import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import compression from 'compression';
import { places, bySlug, byKey } from './site/data.js';
import * as pages from './site/pages.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const live = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT) || 3000;
const DAY = 86400;

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Heroku's router sits in front
app.set('strict routing', false);

app.get('/healthz', (req, res) => res.type('text').send('ok'));

// Heroku ends TLS at its router, so plain requests are sent on to https here
app.use((req, res, next) => {
  if (live && req.get('x-forwarded-proto') === 'http') return res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
  next();
});

app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  });
  if (live) res.set('Strict-Transport-Security', 'max-age=31536000');
  next();
});

app.use(compression({ filter: (req, res) => req.path.endsWith('.bin') || compression.filter(req, res) }));

const files = (dir, opts) => express.static(path.join(here, 'public', dir), { index: false, redirect: false, ...opts });
app.use('/build', files('build', { maxAge: 365 * DAY * 1000, immutable: true })); // names carry a hash
app.use('/g', files('g', { maxAge: 365 * DAY * 1000 })); // addresses carry ?v=
app.use('/i', files('i', { maxAge: 30 * DAY * 1000 }));
app.use('/book', files('book', { maxAge: DAY * 1000 }));
app.use(files('.', { maxAge: DAY * 1000 }));

// Pages are the same for everyone, so each is made once and kept
const kept = new Map();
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
app.get('/random', (req, res) => res.set('Cache-Control', 'no-store').redirect(302, places[Math.floor(Math.random() * places.length)].url));
app.get('/robots.txt', (req, res) => res.type('text').send(`User-agent: *\nAllow: /\nDisallow: /random\n\nSitemap: ${pages.SITE}/sitemap.xml\n`));
app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(pages.sitemap()));

app.use((req, res) => {
  if (/\.\w{2,5}$/.test(req.path)) return res.status(404).type('text').send('Not found');
  page(req, res, '404', pages.missing, 404);
});
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).type('text').send(status === 500 ? 'Something went wrong here. Please try again.' : 'That address could not be read.');
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = app.listen(port, () => console.log(`Atlas of Everywhere is open at http://localhost:${port}`));
  process.on('SIGTERM', () => server.close(() => process.exit(0)));
}
