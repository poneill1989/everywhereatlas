import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// started the way Heroku starts it
const port = 4300 + (process.pid % 500);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const child = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...process.env, NODE_ENV: 'production', PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
test.before(() => once(child.stdout, 'data'));
test.after(() => child.kill());
const get = (u, h = {}) => fetch(`http://127.0.0.1:${port}${u}`, { redirect: 'manual', headers: { 'x-forwarded-proto': 'https', ...h } });

test('plain http is sent to https', async () => {
  const r = await get('/country/japan?x=1', { 'x-forwarded-proto': 'http' });
  assert.equal(r.status, 301); assert.match(r.headers.get('location'), /^https:\/\/.*\/country\/japan\?x=1$/);
});
test('pages carry the safety headers and are compressed', async () => {
  const r = await get('/', { 'accept-encoding': 'gzip' });
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-encoding'), 'gzip');
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(r.headers.get('strict-transport-security')); assert.equal(r.headers.get('x-powered-by'), null);
});
test('an unchanged page is not sent twice', async () => {
  const a = await get('/country/peru'); const tag = a.headers.get('etag'); await a.text();
  // fetch adds its own no-cache header here, so ask the way a browser does
  const [r] = await once(http.get({ port, path: '/country/peru', headers: { 'if-none-match': tag, 'x-forwarded-proto': 'https' } }), 'response'); r.resume();
  assert.equal(r.statusCode, 304);
});
test('unknown and awkward addresses are answered kindly', async () => {
  for (const u of ['/nowhere', '/country/atlantis', '/state/japan', '/i/map/none.webp', '/country/__proto__', '/country/constructor']) assert.equal((await get(u)).status, 404, u);
  assert.equal((await get('/country/%E0%A4%A')).status, 400);
  assert.equal((await get('/country/Japan')).headers.get('location'), '/country/japan');
  for (const u of ['/compare?a=x&b=y', '/compare?a=japan&b=japan', '/compare?a[]=1&b[c]=2', '/compare?a=%3Cscript%3E']) { const r = await get(u); assert.equal(r.status, 200, u); assert.doesNotMatch(await r.text(), /<script>%3C|a=<script/); }
  assert.equal((await get('/favicon.ico')).headers.get('location'), '/favicon.svg');
  const r = await get('/random'); assert.equal(r.status, 302); assert.match(r.headers.get('location'), /^\/(country|state)\//);
});
test('private files are not served', async () => {
  for (const u of ['/server.js', '/package.json', '/data/places.json', '/../server.js', '/%2e%2e/server.js', '/.gitignore']) assert.notEqual((await get(u)).status, 200, u);
});
test('search engines and sharing get full addresses', async () => {
  const map = await (await get('/sitemap.xml')).text(); assert.equal(map.match(/<loc>/g).length, 254); assert.match(map, /<loc>https:\/\/atlas\.patrickery\.com\/country\/japan<\/loc>/);
  assert.match(await (await get('/robots.txt')).text(), /Sitemap: https:\/\/atlas\.patrickery\.com\/sitemap\.xml/);
  const h = await (await get('/state/texas')).text(); assert.match(h, /property="og:image" content="https:\/\/atlas\.patrickery\.com\//);
});
test('the book downloads, and can be resumed part way', async () => {
  const r = await get('/book/atlas-of-everywhere.pdf', { range: 'bytes=0-7' });
  assert.equal(r.status, 206); assert.match(await r.text(), /^%PDF-/);
  assert.ok(Number(r.headers.get('content-range').split('/')[1]) < 100 * 1024 * 1024);
});
