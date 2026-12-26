// The few things that can be changed from the admin.
import { site } from '../site/site.js';
const DEFAULTS = { gaId: '', gaAsk: 'eu', verify: '', siteUrl: '' };
export function tidy(input) {
  const o = {}, e = {}, s = (v) => String(v ?? '').trim();
  if ('gaId' in input) { const m = s(input.gaId).toUpperCase().match(/G-[A-Z0-9]{6,14}/); o.gaId = m ? m[0] : ''; if (s(input.gaId) && !m) e.gaId = 'It should look like G-ABC123XYZ9.'; }
  if ('gaAsk' in input) { if (['eu', 'all', 'none'].includes(input.gaAsk)) o.gaAsk = input.gaAsk; else e.gaAsk = 'Choose one.'; }
  if ('verify' in input) { const v = s(input.verify), m = v.match(/content=["']([^"']+)["']/), t = (m ? m[1] : v).replace(/^google-site-verification=/, ''); if (t && !/^[A-Za-z0-9_-]{20,100}$/.test(t)) e.verify = 'Paste the whole tag Google gives you, or just the code inside it.'; else o.verify = t; }
  if ('siteUrl' in input) { const v = s(input.siteUrl); if (!v) o.siteUrl = ''; else try { const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); if (!/\./.test(u.hostname) || u.username) throw 0; o.siteUrl = u.origin; } catch { e.siteUrl = 'It should look like https://example.com.'; } }
  return { o, e };
}
export function createSettings(config, store, onChange) {
  const env = Object.fromEntries(Object.entries(tidy({ gaId: config.gaId }).o).filter(([, v]) => v));
  let mark = ''; const base = config.siteUrl.replace(/\/$/, '');
  const read = async (db = store) => { let saved = {}; try { saved = JSON.parse((await db.get("SELECT v FROM atlas_meta WHERE k='settings'"))?.v || '{}'); } catch (e) { if (!(e instanceof SyntaxError)) throw e; } return { ...DEFAULTS, ...env, ...saved }; };
  // puts what was saved into the pages; a change made on another dyno arrives within half a minute
  function use(s) { const m = JSON.stringify(s); if (m === mark) return; mark = m; Object.assign(site, { url: s.siteUrl || base, gaId: s.gaId, gaAsk: s.gaAsk, verify: s.verify }); onChange(); }
  use({ ...DEFAULTS, ...env });
  return {
    get: read,
    refresh: async () => { if (store.ok) use(await read()); },
    async set(input) {
      const { o, e } = tidy(input); if (Object.keys(e).length) return { errors: e };
      const s = await store.tx(async (db) => { const next = { ...(await read(db)), ...o }; await db.run("INSERT INTO atlas_meta(k,v) VALUES('settings',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", [JSON.stringify(next)]); return next; });
      use(s); return { settings: s, changed: Object.keys(o) };
    },
  };
}
