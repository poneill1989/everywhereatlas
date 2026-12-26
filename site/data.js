import fs from 'node:fs';
import crypto from 'node:crypto';

const root = new URL('../', import.meta.url);
const read = (f) => JSON.parse(fs.readFileSync(new URL(f, root), 'utf8'));

export const places = read('data/places.json');
export const lists = read('data/figures.json');
export const howto = read('data/howto.json');
export const CONTINENTS = ['Europe', 'Asia', 'Africa', 'North America', 'South America', 'Oceania', 'The 50 states'];
export const ACCENT = { Europe: '#6b4ba3', Asia: '#cf4527', Africa: '#9c5f05', 'North America': '#0c7a72', 'South America': '#3b8131', Oceania: '#0a769b', 'The 50 states': '#27468f' };

export const byKey = new Map(places.map((p) => [p.key, p]));
const slugs = new Map(places.map((p) => [`${p.kind}/${p.slug}`, p]));
export const bySlug = (kind, slug) => slugs.get(`${kind}/${slug}`);
export const inContinent = (c) => places.filter((p) => p.continent === c);

// Addresses of the built files. In development they are read again on every page.
const live = process.env.NODE_ENV === 'production';
let kept;
export function assets() {
  if (kept && live) return kept;
  const h = crypto.createHash('sha1');
  const dir = new URL('public/g/', root);
  for (const f of fs.readdirSync(dir).sort()) { const s = fs.statSync(new URL(f, dir)); h.update(`${f}${s.size}`); if (s.size < 4e5) h.update(fs.readFileSync(new URL(f, dir))); }
  kept = { ...read('public/build/manifest.json'), g: h.digest('hex').slice(0, 10) };
  return kept;
}
