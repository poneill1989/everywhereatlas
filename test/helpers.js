// Starts the site the way Heroku does, with its own empty storage: one file, or a real Postgres that lives in memory.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
export const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const secret = () => crypto.randomBytes(15).toString('base64url');
export const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
export const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });

export async function startPostgres() {
  const { PGlite } = await import('@electric-sql/pglite'), { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  const db = await PGlite.create(), port = await freePort(), server = new PGLiteSocketServer({ db, port, host: '127.0.0.1' }); await server.start();
  return { url: `postgres://postgres:postgres@127.0.0.1:${port}/postgres`, db, stop: async () => { await server.stop(); await db.close(); } };
}
export async function startSite(env = {}) {
  const port = await freePort(), dir = env.DATA_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-test-')), base = { ...process.env }; for (const k of ['DATABASE_URL', 'ADMIN_PASSWORD', 'SITE_URL', 'GA_MEASUREMENT_ID', 'DYNO']) delete base[k];
  const child = spawn(process.execPath, ['server.js'], { cwd: root, env: { ...base, NODE_ENV: 'production', PORT: String(port), DATA_DIR: dir, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  for (let i = 0; !/is open at/.test(out); i++) { if (i > 200 || child.exitCode !== null) throw new Error(`did not start: ${out}`); await wait(50); }
  const url = `http://127.0.0.1:${port}`, stop = async () => { if (child.exitCode === null) { child.kill('SIGTERM'); await once(child, 'exit'); } };
  const get = (p, headers = {}, o = {}) => fetch(url + p, { redirect: 'manual', ...o, headers: { 'x-forwarded-proto': 'https', 'x-forwarded-for': '203.0.113.7', ...headers } });
  const pulse = (body, headers = {}) => get('/api/pulse', { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'user-agent': UA.mac, ...headers }, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });
  // somebody with a browser: keeps cookies
  const person = (ip = '198.51.100.20', ua = UA.mac) => {
    const jar = new Map(); const take = (r) => { for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'), i = kv.indexOf('='); if (/Max-Age=0/.test(c)) jar.delete(kv.slice(0, i)); else jar.set(kv.slice(0, i), kv.slice(i + 1)); } return r; };
    const h = () => ({ 'x-forwarded-for': ip, 'user-agent': ua, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') });
    const post = async (name, body = {}, more = {}) => take(await get(`/admin/api/${name}`, { ...h(), 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', 'x-atlas': '1', ...more }, { method: 'POST', body: typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body) }));
    return { jar, get: (p) => get(p, h()), api: async (name) => (await get(`/admin/api/${name}`, h())).json(), post, signIn: (password, code) => post('login', { password, code }) };
  };
  return { url, port, dir, get, pulse, person, stop, log: () => out, child };
}
export const UA = { mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15', phone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1', win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36' };
export const visitId = () => crypto.randomBytes(12).toString('hex');
