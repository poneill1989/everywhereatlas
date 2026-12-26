// One owner, one password, an optional six-digit code from a phone, and a short memory for strangers who guess.
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { netKey, atThisComputer } from './net.js';
const scrypt = promisify(crypto.scrypt), P = { N: 32768, r: 8, p: 1, maxmem: 128 * 1048576 };
const IDLE = 12 * 36e5, MAX = 7 * 864e5, WINDOW = 15 * 6e4, MIN = 12, NAME = 'Atlas of Everywhere';
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const same = (a, b) => { a = Buffer.from(a); b = Buffer.from(b); return a.length === b.length && crypto.timingSafeEqual(a, b); };
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32 = (buf) => { let bits = '', o = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) o += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return o; };
const unb32 = (s) => { let bits = ''; for (const c of s) bits += B32.indexOf(c).toString(2).padStart(5, '0'); return Buffer.from((bits.match(/.{8}/g) || []).map((b) => parseInt(b, 2))); };
export function totpAt(secret, step) { const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step)); const h = crypto.createHmac('sha1', unb32(secret)).update(m).digest(), o = h[19] & 15; return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0'); }
const hash = async (pw) => { const s = crypto.randomBytes(16), k = await scrypt(pw.normalize('NFKC'), s, 32, P); return `scrypt$${s.toString('base64url')}$${k.toString('base64url')}`; };
const verify = async (pw, h) => { const [, s, k] = String(h).split('$').map((x) => Buffer.from(x, 'base64url')); return k?.length === 32 && crypto.timingSafeEqual(await scrypt(String(pw).normalize('NFKC'), s, 32, P), k); };
const newKey = () => crypto.randomBytes(32).toString('base64url');
export function weak(pw) {
  if (typeof pw !== 'string' || pw.length < MIN) return `Use at least ${MIN} characters.`;
  if (pw.length > 200) return 'That is longer than 200 characters.';
  if (new Set(pw).size < 5 || /^(password|changeme|change-me|atlas|everywhere|atlasofeverywhere|letmein|qwerty|admin)[\W\d]*$/i.test(pw)) return 'That one is too easy to guess.';
  return '';
}

export function createAuth(config, store, note, noteOnce) {
  const row = () => store.get('SELECT * FROM atlas_admin WHERE id=1');
  const dummy = hash(crypto.randomBytes(18).toString('hex')); // so that a missing account takes as long as a wrong password
  let state = 'no-storage', starting;
  async function start() {
    if (!store.ok) return;
    const pw = config.adminPassword, bad = pw ? weak(pw) : '', r = await row();
    if (!pw || bad) { state = r ? 'ready' : bad ? 'weak-password' : 'no-password'; return; }
    if (!r) { await store.run('INSERT INTO atlas_admin(id,hash,env_mark,changed,dev) VALUES(1,?,?,?,?) ON CONFLICT(id) DO NOTHING', [await hash(pw), await hash(pw), Date.now(), newKey()]); state = 'ready'; return; }
    // Changing ADMIN_PASSWORD at the host is the way back in if the password or the phone is lost.
    if (!r.env_mark || !(await verify(pw, r.env_mark))) {
      const a = await hash(pw), b = await hash(pw);
      await store.tx(async (db) => { await db.run('UPDATE atlas_admin SET hash=?,env_mark=?,totp=NULL,totp_wait=NULL,spare=NULL,changed=?,dev=? WHERE id=1', [a, b, Date.now(), newKey()]); await db.run('DELETE FROM atlas_sessions'); await db.run("DELETE FROM atlas_security WHERE kind='login_failed'"); });
      note('password_reset', '', 'ADMIN_PASSWORD changed at the host');
    }
    state = 'ready';
  }
  // in the first moments after a start, wait a little for the storage
  async function ready() { if (state !== 'no-storage') return; let t; await Promise.race([store.ready, new Promise((ok) => { t = setTimeout(ok, 4000); })]); clearTimeout(t); if (state === 'no-storage' && store.ok) await (starting ??= start().finally(() => { starting = null; })); }
  // On your own computer, and only from that computer, the first visit may choose the password.
  const mayChoose = (req) => state === 'no-password' && !config.live && !config.onHeroku && atThisComputer(req);

  const cookieName = (req) => (req.secure ? '__Host-atlas' : 'atlas');
  const cookie = (req, v, age, end = '') => `${cookieName(req)}${end}=${v}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${req.secure ? '; Secure' : ''}`;
  const token = (req, end = '') => { const n = `${cookieName(req)}${end}=`; for (const c of String(req.headers.cookie || '').split(';')) { const s = c.trim(); if (s.startsWith(n)) return s.slice(n.length); } return ''; };
  async function session(req) {
    const t = token(req); if (!store.ok || !/^[A-Za-z0-9_-]{43}$/.test(t)) return null;
    const s = await store.get('SELECT * FROM atlas_sessions WHERE id=?', [sha(t)]), n = Date.now(); if (!s) return null;
    if (n - s.last > IDLE || n - s.created > MAX) { await store.run('DELETE FROM atlas_sessions WHERE id=?', [s.id]); return null; }
    if (n - s.last > 6e4) await store.run('UPDATE atlas_sessions SET last=? WHERE id=?', [n, s.id]); return s;
  }
  // A browser that has signed in before carries a signed note saying so. It gets its own six tries,
  // so strangers who guess all night use up their own and never the owner's.
  const sign = (id, r) => crypto.createHmac('sha256', r.dev).update(`known:${id}`).digest('base64url');
  const known = (req, r) => { const [id, mac] = token(req, '-known').split('.'); return r && /^[0-9a-f]{12}$/.test(id) && same(sign(id, r), mac || '') ? id : ''; };
  async function blocked(ip, dev) {
    const L = await store.all("SELECT ip, detail FROM atlas_security WHERE kind='login_failed' AND t>? ORDER BY id DESC LIMIT 2000", [Date.now() - WINDOW]);
    if (dev) return L.filter((r) => r.detail.endsWith(dev)).length >= 6;
    return L.filter((r) => netKey(r.ip) === netKey(ip)).length >= 6 || L.length >= 60;
  }
  async function codeOk(r, code) {
    const c = String(code || '').replace(/[\s-]/g, '').toLowerCase(), now = Math.floor(Date.now() / 30000);
    if (/^\d{6}$/.test(c)) { for (const s of [now, now - 1, now + 1]) if (s > r.totp_last && same(totpAt(r.totp, s), c)) return (await store.run('UPDATE atlas_admin SET totp_last=? WHERE id=1 AND totp_last<?', [s, s])).changes === 1; return false; }
    if (/^[0-9a-f]{10}$/.test(c)) { const L = JSON.parse(r.spare || '[]'), i = L.indexOf(sha(c)); if (i < 0) return false; L.splice(i, 1); if ((await store.run('UPDATE atlas_admin SET spare=? WHERE id=1 AND spare=?', [JSON.stringify(L), r.spare])).changes !== 1) return false; note('spare_code_used', '', `${L.length} left`); return true; }
    return false;
  }
  async function open(req, ip, r, dev) {
    const t = newKey(), n = Date.now(), id = dev || crypto.randomBytes(6).toString('hex');
    await store.run('INSERT INTO atlas_sessions(id,created,last,ip,ua) VALUES(?,?,?,?,?)', [sha(t), n, n, ip, String(req.headers['user-agent'] || '').slice(0, 200)]); note('login', ip, '');
    return { status: 200, cookie: [cookie(req, t, MAX / 1000), cookie(req, `${id}.${sign(id, r)}`, 400 * 86400, '-known')] };
  }
  let busy = 0;
  async function login(req, ip, { password, code } = {}) {
    await ready(); if (state !== 'ready') return { status: 503, error: 'The admin is not set up yet.' };
    const r = await row(), dev = known(req, r), who = dev ? `, known browser ${dev}` : '';
    if (await blocked(ip, dev)) { noteOnce('login_blocked', ip, ''); return { status: 429, error: 'Too many tries. Wait fifteen minutes.' }; }
    if (busy >= (dev ? 4 : 2)) return { status: 429, error: 'Busy. Try again in a moment.' };
    busy++;
    try {
      const ok = typeof password === 'string' && password.length <= 200 && (await verify(password, r ? r.hash : await dummy));
      if (!ok || !r) { await note('login_failed', ip, `password${who}`); return { status: 401, error: 'That password is not right.' }; }
      if (r.totp) { if (!code) return { status: 401, need: 'code' }; if (!(await codeOk(r, code))) { await note('login_failed', ip, `code${who}`); return { status: 401, need: 'code', error: 'That code is not right.' }; } }
      return await open(req, ip, r, dev);
    } finally { busy--; }
  }
  // asks for the password again before anything that matters
  async function again(req, ip, password, why) {
    const r = await row(), dev = known(req, r); if (await blocked(ip, dev)) return 'Too many tries. Wait fifteen minutes.';
    if (typeof password === 'string' && password.length <= 200 && (await verify(password, r.hash))) return '';
    await note('login_failed', ip, why + (dev && `, known browser ${dev}`)); return 'That password is not right.';
  }
  return {
    ready, session, login,
    state: (req) => (mayChoose(req) ? 'choose' : state),
    async choose(req, ip, password) {
      await ready(); if (!mayChoose(req)) return { status: 403, error: 'The password is already chosen.' };
      const w = weak(password); if (w) return { status: 400, error: w };
      await store.run('INSERT INTO atlas_admin(id,hash,env_mark,changed,dev) VALUES(1,?,NULL,?,?) ON CONFLICT(id) DO NOTHING', [await hash(password), Date.now(), newKey()]); state = 'ready'; note('password_chosen', ip, '');
      return login(req, ip, { password });
    },
    async logout(req, s) { await store.run('DELETE FROM atlas_sessions WHERE id=?', [s.id]); return cookie(req, '', 0); },
    logoutOthers: async (s) => (await store.run('DELETE FROM atlas_sessions WHERE id<>?', [s.id])).changes,
    sessions: async (s) => (await store.all('SELECT id,created,last,ip,ua FROM atlas_sessions ORDER BY last DESC')).map(({ id, ...x }) => ({ ...x, me: id === s.id })),
    twofa: async () => { const r = await row(); return { on: !!r?.totp, spare: r?.spare ? JSON.parse(r.spare).length : 0 }; },
    async change(req, s, ip, { old, next }) {
      const e = await again(req, ip, old, 'changing password') || weak(next); if (e) return e;
      await store.run('UPDATE atlas_admin SET hash=?,changed=? WHERE id=1', [await hash(next), Date.now()]); await store.run('DELETE FROM atlas_sessions WHERE id<>?', [s.id]); note('password_changed', ip, ''); return '';
    },
    async twofaStart(host) { const k = b32(crypto.randomBytes(20)); await store.run('UPDATE atlas_admin SET totp_wait=? WHERE id=1', [k]); return { key: k, uri: `otpauth://totp/${encodeURIComponent(NAME)}:${encodeURIComponent(host || 'admin')}?secret=${k}&issuer=${encodeURIComponent(NAME)}` }; },
    async twofaConfirm(ip, code) {
      const r = await row(), c = String(code || '').replace(/\s/g, ''), now = Math.floor(Date.now() / 30000); if (!r.totp_wait) return { error: 'Start again.' };
      const s = [now, now - 1, now + 1].find((x) => same(totpAt(r.totp_wait, x), c.padEnd(6))); if (!s) return { error: 'That code is not right. Check the clock on your phone.' };
      const spare = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex'));
      await store.run('UPDATE atlas_admin SET totp=totp_wait,totp_wait=NULL,totp_last=?,spare=? WHERE id=1', [s, JSON.stringify(spare.map(sha))]); note('two_step_on', ip, ''); return { spare: spare.map((x) => `${x.slice(0, 5)}-${x.slice(5)}`) };
    },
    async twofaOff(req, ip, password) { const e = await again(req, ip, password, 'turning off two-step'); if (e) return e; await store.run('UPDATE atlas_admin SET totp=NULL,totp_wait=NULL,spare=NULL WHERE id=1'); note('two_step_off', ip, ''); return ''; },
    prune: () => { const n = Date.now(); return store.run('DELETE FROM atlas_sessions WHERE last<? OR created<?', [n - IDLE, n - MAX]); },
  };
}
