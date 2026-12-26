// One line for each page and each problem, kept for a while, with the last part of the address left off.
import { maskIp } from './net.js';
const MAX_DAY = 40_000;
export function createLogbook(config, store) {
  let q = [], timer, day = '', n = 0, minute = 0, errors = 0;
  const utc = (t) => new Date(t).toISOString().slice(0, 10), cut = (s, k) => (s ? String(s).replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, k) : null);
  function write(l) {
    const keep = l.level === 'error' || l.level === 'security', t = Date.now(), d = utc(t); if (d !== day) { day = d; n = 0; }
    // on a day somebody hammers the site, the everyday lines stop first
    if (q.length > (keep ? 4000 : 3000) || ++n > (keep ? MAX_DAY * 1.5 : MAX_DAY)) return;
    q.push([t, d, l.level, cut(l.m, 10), cut(l.p, 300), l.s ?? null, l.ms ?? null, maskIp(l.ip), cut(l.ua, 200), cut(l.ref, 200), l.id ?? null, cut(l.msg, 1500)]);
    timer ??= setTimeout(() => flush().catch(() => {}), 1500).unref();
  }
  async function flush() {
    clearTimeout(timer); timer = null; if (!q.length || !store.ok) return; const rows = q; q = [];
    try { await store.many(store, 'INSERT INTO atlas_lines(t,day,level,m,p,s,ms,ip,ua,ref,rid,msg)', '', rows, 12); } catch (e) { if (rows.length + q.length < 3000) q = rows.concat(q); throw e; }
  }
  // the same trouble a thousand times over is still one trouble
  function trouble(what, e, more = {}) { const m = Math.floor(Date.now() / 60000); if (m !== minute) { minute = m; errors = 0; } if (++errors > 60) return; console.error(what, e?.stack ?? e?.message ?? e ?? ''); write({ level: 'error', msg: `${what}: ${e?.message ?? e ?? ''}`, ...more }); }
  const days = async () => (await store.all('SELECT day, count(*) n FROM atlas_lines GROUP BY day ORDER BY day DESC')).map((r) => r.day);
  const COL = 'id,t,level,m,p,s,ms,ip,ua,ref,rid,msg';
  async function read({ day: want, kind, find }) {
    await flush().catch(() => {}); const D = await days(), d = D.includes(want) ? want : D[0]; if (!d) return { days: [], day: '', total: 0, rows: [] };
    const w = ['day=?'], a = [d]; if (kind === 'problems') w.push("level<>'info'"); if (kind === 'security') w.push("level='security'"); if (kind === 'pages') w.push("m='GET' AND s<400 AND p NOT LIKE '/admin%'");
    if (find) { const f = `%${find.toLowerCase().slice(0, 100).replace(/[\\%_]/g, (c) => `\\${c}`)}%`, c = ['p', 'ip', 'ua', 'ref', 'rid', 'msg']; w.push(`(${c.map((x) => `lower(coalesce(${x},'')) LIKE ? ESCAPE '\\'`).join(' OR ')} OR cast(s AS TEXT)=?)`); a.push(...c.map(() => f), find.trim()); }
    const total = (await store.get(`SELECT count(*) n FROM atlas_lines WHERE ${w.join(' AND ')}`, a)).n;
    return { days: D, day: d, total, rows: await store.all(`SELECT ${COL} FROM atlas_lines WHERE ${w.join(' AND ')} ORDER BY id DESC LIMIT 300`, a) };
  }
  async function* file(d) { await flush().catch(() => {}); let at = 0; for (;;) { const rows = await store.all(`SELECT ${COL} FROM atlas_lines WHERE day=? AND id>? ORDER BY id LIMIT 1000`, [d, at]); if (!rows.length) return; at = rows.at(-1).id; yield rows.map(({ id, t, ...r }) => `${JSON.stringify({ t: new Date(t).toISOString(), ...Object.fromEntries(Object.entries(r).filter(([, v]) => v != null && v !== '')) })}\n`).join(''); } }
  const prune = () => store.run('DELETE FROM atlas_lines WHERE day<?', [utc(Date.now() - config.logDays * 864e5)]);
  return { write, trouble, flush, read, file, prune };
}
