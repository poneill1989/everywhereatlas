import { assets } from './data.js';
import { site } from './site.js';

const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => map[c]);
export const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');

const paths = {
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  right: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
  left: '<path d="M19 12H5m6-6-6 6 6 6"/>',
  down: '<path d="M12 5v14m-6-6 6 6 6-6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9h.01M15 15h.01M15 9h.01M9 15h.01" stroke-width="3"/>',
  turn: '<path d="M20 11a8 8 0 1 0-2.3 6.6M20 5v6h-6"/>',
};
export const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[n]}</svg>`;

export const img = (src, alt, w, h, more = '') => `<img src="/i/${src}" alt="${esc(alt)}"${w ? ` width="${w}" height="${h}"` : ''} decoding="async"${/loading=|fetchpriority/.test(more) ? '' : ' loading="lazy"'}${more ? ' ' + more : ''}>`;
export const flag = (p, cls = 'flag') => (p.flag ? img(`flag/${p.key}.webp`, '', p.flagSize[0], p.flagSize[1], `class="${cls}"`) : '');

const NAV = [['/#globe', 'Globe'], ['/places', 'All places'], ['/figures', 'Figures'], ['/compare', 'Compare'], ['/cabinet', 'Cabinet'], ['/about', 'About']];

export function layout({ title, desc, path, body, js = 'page', cls = '', accent = '#0a2c4b', image = '/share.jpg', head = '', data = null, status = 200 }) {
  const a = assets(), j = a.js[js], full = title === 'Atlas of Everywhere' ? title : `${title} · Atlas of Everywhere`;
  return `<!doctype html>
<html lang="en"${site.gaId ? ` data-ga="${esc(site.gaId)}" data-ask="${esc(site.gaAsk)}"` : ''}${status === 404 ? ' data-lost' : ''}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(full)}</title>
<meta name="description" content="${esc(desc)}">
${status === 200 ? `<link rel="canonical" href="${site.url}${esc(path)}">` : '<meta name="robots" content="noindex">'}
<meta property="og:type" content="website">
<meta property="og:site_name" content="Atlas of Everywhere">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${site.url}${esc(path)}">
<meta property="og:image" content="${site.url}${image}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="${accent}">
${site.verify ? `<meta name="google-site-verification" content="${esc(site.verify)}">` : ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/icon-192.png" sizes="192x192" type="image/png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
${a.fonts.map((f) => `<link rel="preload" href="${f}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<link rel="stylesheet" href="${a.css}">
${[j.url, ...j.needs].map((u) => `<link rel="modulepreload" href="${u}">`).join('\n')}
${head}
</head>
<body class="${cls}" data-g="${a.g}" style="--accent:${accent}">
<a class="skip" href="#main">Skip to the page</a>
<header class="top">
  <a class="brand" href="/" aria-label="Atlas of Everywhere, home"><svg viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="14" fill="#2f86c1"/><path d="M6 9c4-4 9-5 13-3 1 3-2 4-3 6s2 3 1 5-4 1-5 4-3 1-4-2-4-4-4-6c0-1 1-3 2-4Zm15 6c3-1 6 0 8 2 0 5-3 9-7 11-2-1-1-4-2-6s-1-6 1-7Z" fill="#8cc152"/><circle cx="16" cy="16" r="14" fill="none" stroke="#fff" stroke-width="2"/></svg><span>Atlas of Everywhere</span></a>
  <nav aria-label="Main" id="nav">${NAV.map(([u, t]) => `<a href="${u}"${u === path ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>
  <button class="find" type="button" data-find aria-label="Find a place">${icon('search')}<span>Find a place</span><kbd>/</kbd></button>
  <button class="burger" type="button" aria-label="Menu" aria-expanded="false" aria-controls="nav">${icon('menu')}</button>
</header>
<main id="main">
${body}
</main>
${footer()}
<dialog class="finder" aria-label="Find a place"><form method="dialog"><label>${icon('search')}<input type="search" placeholder="Where to?" autocomplete="off" spellcheck="false" aria-label="Name of a country, state or capital"></label><button aria-label="Close">${icon('close')}</button></form><ul role="listbox" aria-label="Places"></ul></dialog>
${data ? `<script type="application/json" id="data">${json(data)}</script>` : ''}
<script type="module" src="${j.url}"></script>
</body>
</html>`;
}

const footer = () => `<footer class="foot">
  <div class="wrap">
    <p class="foot-big">Atlas of Everywhere</p>
    <nav aria-label="Footer">${NAV.map(([u, t]) => `<a href="${u}">${t}</a>`).join('')}<a href="/random" rel="nofollow">Surprise me</a><a href="/book/atlas-of-everywhere.pdf" download>Download the book</a></nav>
    <p>Figures and politics are as of December 2026. Text researched and written by Claude; mistakes will remain, so follow the sources where a number matters. Borders © OpenStreetMap contributors (ODbL) and Natural Earth. Elevation from AWS Terrain Tiles. <a href="/about#sources">All sources and picture credits</a>. <a href="/privacy">What we count</a></p>
  </div>
</footer>`;
