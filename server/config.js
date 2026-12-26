// Everything that can be set from outside. On Heroku these are the app's Config Vars.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const int = (v, d, lo, hi) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const zone = (z) => { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return z; } catch { return 'America/Los_Angeles'; } };

export function readConfig(env = process.env) {
  const live = env.NODE_ENV === 'production';
  return {
    live,
    onHeroku: !!env.DYNO,
    port: Number(env.PORT) || 3000,
    // Heroku Postgres sets this by itself. Without it, a file in this folder is used.
    databaseUrl: env.DATABASE_URL || '',
    dataDir: env.DATA_DIR || path.join(root, 'storage'),
    siteUrl: env.SITE_URL || 'https://atlas.patrickery.com',
    adminPassword: env.ADMIN_PASSWORD || '',
    gaId: env.GA_MEASUREMENT_ID || '',
    timezone: zone(env.TIMEZONE || 'America/Los_Angeles'),
    // How many proxies stand in front. 1 is Heroku by itself; 2 with something like Cloudflare in front of it.
    proxyHops: int(env.TRUST_PROXY_HOPS, 1, 0, 5),
    logDays: int(env.LOG_DAYS, 14, 1, 90),
    securityDays: int(env.SECURITY_DAYS, 30, 1, 365),
    visitMonths: int(env.VISIT_MONTHS, 14, 1, 120),
    // Past this size new visits are not written down, so nobody can fill the database by faking a crowd.
    maxDbMb: int(env.MAX_DB_MB, 500, 1, 20000),
  };
}
