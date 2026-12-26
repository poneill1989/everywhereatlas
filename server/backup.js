// A copy of the visit history you can keep, and put back, here or in another database.
// Passwords, sign-ins and addresses never go into it.
import zlib from 'node:zlib';
import readline from 'node:readline';
import { Transform, Readable } from 'node:stream';
import { tidy } from './settings.js';
const V = ['id', 'vid', 'day', 'hour', 'start', 'last', 'views', 'engaged', 'entry', 'ref', 'us', 'um', 'uc', 'device', 'browser', 'os', 'tz', 'back'], E = ['t', 'day', 'visit', 'name', 'value', 'num'];
const NUMS = new Set(['hour', 'start', 'last', 'views', 'engaged', 'back', 't']);

async function* lines(store) {
  yield `${JSON.stringify({ atlas: 'backup', v: 1, made: new Date().toISOString() })}\n`;
  const s = await store.get("SELECT v FROM atlas_meta WHERE k='settings'"); if (s) yield `${JSON.stringify(['s', JSON.parse(s.v)])}\n`;
  for (let at = ''; ;) { const r = await store.all(`SELECT ${V.join(',')} FROM atlas_visits WHERE id>? ORDER BY id LIMIT 1000`, [at]); if (!r.length) break; at = r.at(-1).id; yield r.map((x) => `${JSON.stringify(['v', ...V.map((k) => x[k])])}\n`).join(''); }
  for (let at = 0; ;) { const r = await store.all(`SELECT id,${E.join(',')} FROM atlas_events WHERE id>? ORDER BY id LIMIT 1000`, [at]); if (!r.length) break; at = r.at(-1).id; yield r.map((x) => `${JSON.stringify(['e', ...E.map((k) => x[k])])}\n`).join(''); }
  yield `${JSON.stringify(['end'])}\n`;
}
export const make = (store) => Readable.from(lines(store)).pipe(zlib.createGzip());

const bad = (m) => Object.assign(new Error(m), { status: 400 });
function row(cols, a) {
  if (a.length !== cols.length) throw bad('That backup is damaged.');
  return cols.map((k, i) => { const v = a[i]; if (k === 'num') { if (v !== null && !Number.isFinite(v)) throw bad('That backup is damaged.'); return v; } if (NUMS.has(k)) { if (!Number.isSafeInteger(v)) throw bad('That backup is damaged.'); return v; } if (v === null && k === 'value') return null; if (typeof v !== 'string' || v.length > 400 || (k === 'day' && !/^\d{4}-\d\d-\d\d$/.test(v))) throw bad('That backup is damaged.'); return v; });
}
// Adds what is missing and leaves what is already here, so putting a backup back twice does no harm.
export async function restore(store, input, { maxIn = 200 * 1048576, maxOut = 2048 * 1048576 } = {}) {
  let a = 0, b = 0; const cap = (max, get) => new Transform({ transform(d, _, cb) { cb(get(d.length) > max ? bad('That file is too large.') : null, d); } });
  const first = cap(maxIn, (n) => (a += n)), gz = zlib.createGunzip(), last = cap(maxOut, (n) => (b += n)); let fault = null, rl = null;
  const fail = (e) => { fault ??= e.status ? e : bad('That is not a backup from this site.'); last.destroy(); rl?.close(); }; for (const s of [input, first, gz]) s.on('error', fail); last.on('error', () => {});
  input.pipe(first).pipe(gz).pipe(last);
  const out = { visits: 0, events: 0 }, ended = { ok: false };
  const problem = (e) => fault ?? (e?.status ? e : e instanceof SyntaxError ? bad('That backup is damaged.') : e);
  try {
    await store.tx(async (db) => {
      const fresh = new Set(); let head = false, vs = [], es = [];
      const visits = async () => { if (!vs.length) return; const ids = vs.map((v) => v[0]), have = new Set((await db.all(`SELECT id FROM atlas_visits WHERE id IN (${ids.map(() => '?').join(',')})`, ids)).map((r) => r.id)); vs = vs.filter((v) => !have.has(v[0]) && !fresh.has(v[0]) && fresh.add(v[0])); if (vs.length) await store.many(db, `INSERT INTO atlas_visits(${V.join(',')})`, 'ON CONFLICT(id) DO NOTHING', vs, V.length); out.visits += vs.length; vs = []; };
      const events = async () => { if (es.length) await store.many(db, `INSERT INTO atlas_events(${E.join(',')})`, '', es, E.length); out.events += es.length; es = []; };
      if (fault) throw fault; // a damaged file may already have failed while the database was getting ready
      rl = readline.createInterface({ input: last, crlfDelay: Infinity }); // made here, because lines that arrive before the loop starts are lost
      for await (const l of rl) {
        if (fault) break; if (!l) continue; const j = JSON.parse(l);
        if (!head) { if (j?.atlas !== 'backup' || j.v !== 1) throw bad('That is not a backup from this site.'); head = true; continue; }
        if (!Array.isArray(j)) throw bad('That backup is damaged.'); const [k, ...r] = j;
        if (k === 'v') { vs.push(row(V, r)); if (vs.length >= 400) await visits(); }
        else if (k === 'e') { await visits(); const e = row(E, r); if (fresh.has(e[2])) { es.push(e); if (es.length >= 400) await events(); } }
        else if (k === 's' && r[0] && typeof r[0] === 'object') await db.run("INSERT INTO atlas_meta(k,v) VALUES('settings',?) ON CONFLICT(k) DO NOTHING", [JSON.stringify(tidy(r[0]).o)]);
        else if (k === 'end') ended.ok = true;
      }
      if (fault) throw fault; if (!head) throw bad('That is not a backup from this site.'); if (!ended.ok) throw bad('That backup is cut short.'); await visits(); await events();
    });
    return out;
  } catch (e) { throw problem(e); } finally { rl?.close(); input.unpipe?.(first); input.destroy?.(); }
}
