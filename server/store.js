// Where visits, sign-ins and settings are kept. Heroku wipes a dyno's disk at every restart, so there it is
// Postgres; on your own computer it is one file. The public site never waits for any of this, and never fails with it.
import fs from 'node:fs';
import path from 'node:path';

// Written once for both databases: ? for values, GREATEST/LEAST, ON CONFLICT
const SCHEMA = `
CREATE TABLE IF NOT EXISTS atlas_meta(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS atlas_visits(id TEXT PRIMARY KEY, vid TEXT NOT NULL, day TEXT NOT NULL, hour INTEGER NOT NULL, start BIGINT NOT NULL, last BIGINT NOT NULL,
  views INTEGER NOT NULL DEFAULT 0, engaged BIGINT NOT NULL DEFAULT 0, entry TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL DEFAULT '', us TEXT NOT NULL DEFAULT '', um TEXT NOT NULL DEFAULT '', uc TEXT NOT NULL DEFAULT '',
  device TEXT NOT NULL DEFAULT '', browser TEXT NOT NULL DEFAULT '', os TEXT NOT NULL DEFAULT '', tz TEXT NOT NULL DEFAULT '', back INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS atlas_visits_day ON atlas_visits(day);
CREATE INDEX IF NOT EXISTS atlas_visits_last ON atlas_visits(last);
CREATE TABLE IF NOT EXISTS atlas_events(id %ID%, t BIGINT NOT NULL, day TEXT NOT NULL, visit TEXT NOT NULL, name TEXT NOT NULL, value TEXT, num DOUBLE PRECISION);
CREATE INDEX IF NOT EXISTS atlas_events_name ON atlas_events(name, day);
CREATE INDEX IF NOT EXISTS atlas_events_day ON atlas_events(day);
CREATE TABLE IF NOT EXISTS atlas_salts(day TEXT PRIMARY KEY, salt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS atlas_admin(id INTEGER PRIMARY KEY CHECK(id=1), hash TEXT NOT NULL, env_mark TEXT, totp TEXT, totp_wait TEXT, totp_last BIGINT NOT NULL DEFAULT 0, spare TEXT, changed BIGINT, dev TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS atlas_sessions(id TEXT PRIMARY KEY, created BIGINT NOT NULL, last BIGINT NOT NULL, ip TEXT, ua TEXT);
CREATE TABLE IF NOT EXISTS atlas_security(id %ID%, t BIGINT NOT NULL, kind TEXT NOT NULL, ip TEXT, detail TEXT);
CREATE INDEX IF NOT EXISTS atlas_security_t ON atlas_security(t);
CREATE TABLE IF NOT EXISTS atlas_boots(id %ID%, t BIGINT NOT NULL, build TEXT, node TEXT);
CREATE TABLE IF NOT EXISTS atlas_lines(id %ID%, t BIGINT NOT NULL, day TEXT NOT NULL, level TEXT NOT NULL, m TEXT, p TEXT, s INTEGER, ms DOUBLE PRECISION, ip TEXT, ua TEXT, ref TEXT, rid TEXT, msg TEXT);
CREATE INDEX IF NOT EXISTS atlas_lines_day ON atlas_lines(day, id);
`;
const statements = (id) => SCHEMA.replaceAll('%ID%', id).split(';').map((s) => s.trim()).filter(Boolean);

export class StoreDown extends Error { constructor(why) { super(why || 'The database is not answering.'); this.status = 503; } }

export function openStore(config, say = console.error) {
  const S = { mode: 'off', ok: false, why: '', where: '' };
  const down = () => { throw new StoreDown(S.why); };
  Object.assign(S, { all: async () => down(), get: async () => down(), run: async () => down(), tx: async () => down(), size: async () => 0, close: async () => {} });
  S.ready = config.databaseUrl ? postgres(S, config, say) : file(S, config, say);
  // many rows in one go
  S.many = async (db, head, tail, rows, width) => { for (let i = 0; i < rows.length; i += 400) { const part = rows.slice(i, i + 400); await db.run(`${head} VALUES ${part.map(() => `(${Array(width).fill('?').join(',')})`).join(',')} ${tail}`, part.flat()); } };
  return S;
}

// ---- Postgres
async function postgres(S, config, say) {
  const { default: pg } = await import('pg');
  let host = ''; try { host = new URL(config.databaseUrl).hostname; } catch {}
  const near = !host || /^(localhost|127\.0\.0\.1|\[?::1\]?)$/.test(host);
  const NUM = new Set([20, 1700]); // counts and averages come back as numbers, not text
  const pool = new pg.Pool({
    connectionString: config.databaseUrl, max: near ? 1 : 4, connectionTimeoutMillis: 8000, idleTimeoutMillis: 60_000, statement_timeout: 25_000,
    // Heroku Postgres signs its own certificates: the line is encrypted, but there is no authority to check them against
    ssl: near ? false : { rejectUnauthorized: false },
    types: { getTypeParser: (oid, format) => (NUM.has(oid) ? Number : pg.types.getTypeParser(oid, format)) },
  });
  pool.on('error', (e) => say('database connection lost:', e.message));
  const known = new Map();
  const sql = (s) => { let t = known.get(s); if (!t) { let n = 0; t = s.replace(/\?/g, () => `$${++n}`); if (known.size < 300) known.set(s, t); } return t; };
  const ops = (c) => ({ all: async (s, a = []) => (await c.query(sql(s), a)).rows, get: async (s, a = []) => (await c.query(sql(s), a)).rows[0], run: async (s, a = []) => ({ changes: (await c.query(sql(s), a)).rowCount ?? 0 }) });
  const tx = async (fn) => { const c = await pool.connect(); let bad; try { await c.query('BEGIN'); const r = await fn(ops(c)); await c.query('COMMIT'); return r; } catch (e) { bad = e; await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(bad && /terminat|ECONN|Connection/i.test(bad.message) ? bad : undefined); } };
  let closed = false, timer;
  S.close = async () => { closed = true; S.ok = false; clearTimeout(timer); await pool.end().catch(() => {}); };
  const start = async () => {
    try {
      // two dynos may start at once, so they take turns
      await tx(async (db) => { await db.run('SELECT pg_advisory_xact_lock(7214607)'); for (const s of statements('BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY')) await db.run(s); });
      Object.assign(S, ops(pool), { tx, mode: 'postgres', where: 'Postgres', ok: true, why: '', size: async () => (await S.get('SELECT pg_database_size(current_database()) n')).n });
      return true;
    } catch (e) { S.why = `Postgres: ${e.message}`; say('database not ready:', e.message); return false; }
  };
  const again = async () => { if (closed) return; if (await start()) { S.onReady?.(); return; } timer = setTimeout(again, 20_000); timer.unref(); };
  if (!(await start()) && !closed) { timer = setTimeout(again, 5000); timer.unref(); }
}

// ---- one file, with the database that comes with Node
async function file(S, config, say) {
  let DatabaseSync; try { ({ DatabaseSync } = await import('node:sqlite')); } catch { S.why = `Node ${process.version} has no built-in database.`; return; }
  const open = (f) => { const d = new DatabaseSync(f); d.exec('PRAGMA busy_timeout=2000; PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON;'); if (f !== ':memory:') d.exec('PRAGMA journal_mode=WAL'); d.exec('PRAGMA synchronous=NORMAL'); for (const s of statements('INTEGER PRIMARY KEY')) d.exec(s); return d; };
  let d;
  try { fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 }); const f = path.join(config.dataDir, 'atlas.db'); d = open(f); try { fs.chmodSync(f, 0o600); } catch {} S.mode = 'file'; S.where = f; }
  catch (e) { S.why = e.message; say('no file for the database, keeping it in memory:', e.message); try { d = open(':memory:'); S.mode = 'memory'; S.where = 'memory'; } catch { return; } }
  const known = new Map();
  const st = (s) => { let p = known.get(s); if (!p) { p = d.prepare(s.replace(/\bGREATEST\(/g, 'max(').replace(/\bLEAST\(/g, 'min(')); if (known.size < 300) known.set(s, p); } return p; };
  const raw = { all: async (s, a = []) => st(s).all(...a), get: async (s, a = []) => st(s).get(...a), run: async (s, a = []) => ({ changes: Number(st(s).run(...a).changes) }) };
  // one connection, so everything else waits its turn while a group of changes is being made
  let tail = Promise.resolve(); const turn = (fn) => { const p = tail.then(fn); tail = p.catch(() => {}); return p; };
  Object.assign(S, Object.fromEntries(Object.entries(raw).map(([k, f]) => [k, (s, a) => turn(() => f(s, a))])), {
    ok: true,
    tx: (fn) => turn(async () => { d.exec('BEGIN IMMEDIATE'); try { const r = await fn(raw); d.exec('COMMIT'); return r; } catch (e) { try { d.exec('ROLLBACK'); } catch {} throw e; } }),
    size: async () => { const n = (k) => Object.values(d.prepare(`PRAGMA ${k}`).get())[0]; return (n('page_count') - n('freelist_count')) * n('page_size'); },
    close: () => turn(async () => { S.ok = false; known.clear(); d.close(); }),
  });
}
