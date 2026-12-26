// Counts visits without knowing who anyone is. No cookies, no fingerprints, nothing a visitor typed.
// Sends small batches to /api/pulse on this same site. If the owner has set a Google Analytics ID in the admin,
// it passes the same things along, unless the browser asks not to be tracked or the visitor says no.
const root = document.documentElement, LS = 'atlas.';
const ls = { get(k) { try { return localStorage.getItem(LS + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(LS + k, v); } catch {} }, del(k) { try { localStorage.removeItem(LS + k); } catch {} } };
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
const path = root.dataset.lost === undefined ? location.pathname.replace(/\/+$/, '') || '/' : '(not found)';
let counting = ls.get('nocount') !== '1' && !navigator.webdriver;

// ---- one visit ends after half an hour of quiet
const now = () => Date.now(); let S; try { S = JSON.parse(sessionStorage.getItem(`${LS}visit`)); } catch {}
const fresh = !S?.id || now() - S.t > 18e5; if (fresh) S = { id: uid(), t: now(), seen: {} };
const keep = () => { S.t = now(); try { sessionStorage.setItem(`${LS}visit`, JSON.stringify(S)); } catch {} };
// "Have you been here before" is worked out on the visitor's own device; only yes or no is sent.
const today = new Date().toISOString().slice(0, 10), first = ls.get('first'), back = !!first && first !== today; if (!first && counting) ls.set('first', today);

const ONCE = new Set(['chapter', 'peek', 'turned', 'land_turned', 'map_open', 'thing', 'paint', 'rank', 'year', 'hello', 'held', 'pair', 'duel_play', 'globe_ready', 'globe_failed', 'land_failed']);
const q = []; let timer = null, eng = 0, sent = false, lastAct = now(), vis = !document.hidden, mark = performance.now();
export function hit(name, value) {
  if (!counting) return;
  if (ONCE.has(name)) { const k = `${name}:${name === 'globe_ready' ? '' : value ?? ''}`; if (S.seen[k]) return; S.seen[k] = 1; }
  keep(); q.push(value === undefined ? [name] : [name, value]); google(name, value); timer ??= setTimeout(send, 2500);
}
function engaged() { const t = performance.now(); if (vis && now() - lastAct < 6e4) eng += t - mark; mark = t; }
function send(last) {
  clearTimeout(timer); timer = null; if (!counting) return; engaged(); if (!q.length && eng < 900) return;
  const b = { s: S.id, g: Math.round(eng), e: q.splice(0, 40) }; eng = 0;
  if (!sent) { sent = true; const u = new URLSearchParams(location.search), c = (k) => (u.get(k) || '').slice(0, 80); let z = ''; try { z = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch {} b.i = { r: fresh ? document.referrer.split(/[?#]/)[0].slice(0, 200) : '', us: c('utm_source'), um: c('utm_medium'), uc: c('utm_campaign'), w: innerWidth, z, b: back ? 1 : 0 }; }
  const body = JSON.stringify(b); keep(); if (q.length) timer = setTimeout(send, 400);
  if (last === true && navigator.sendBeacon?.('/api/pulse', new Blob([body], { type: 'application/json' }))) return;
  fetch('/api/pulse', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true, credentials: 'omit' }).catch(() => {});
}
for (const t of ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart']) addEventListener(t, () => { const n = now(); if (n - lastAct > 6e4) mark = performance.now(); lastAct = n; }, { passive: true, capture: true });
setInterval(() => { if (vis && now() - lastAct < 6e4) send(); }, 2e4);

// ---- how fast did it feel
const V = {}, watch = (type, f, o) => { try { new PerformanceObserver((l) => l.getEntries().forEach(f)).observe({ type, buffered: true, ...o }); } catch {} };
watch('largest-contentful-paint', (e) => { V.lcp = e.startTime; });
let shift = 0, s0 = 0, s1 = 0; watch('layout-shift', (e) => { if (e.hadRecentInput) return; if (e.startTime - s1 > 1000 || e.startTime - s0 > 5000) { shift = 0; s0 = e.startTime; } s1 = e.startTime; shift += e.value; V.cls = Math.max(V.cls ?? 0, shift); });
watch('event', (e) => { if (e.interactionId) V.inp = Math.max(V.inp ?? 0, e.duration); }, { durationThreshold: 40 });
let told = false; const vitals = () => { if (told) return; told = true; const n = performance.getEntriesByType('navigation')[0]; if (n?.responseStart > 0) hit('v_ttfb', Math.round(n.responseStart)); if (V.lcp) { hit('v_lcp', Math.round(V.lcp)); hit('v_cls', Math.round((V.cls ?? 0) * 1000) / 1000); } if (V.inp) hit('v_inp', Math.round(V.inp)); };
document.addEventListener('visibilitychange', () => { engaged(); vis = !document.hidden; if (document.hidden) { vitals(); send(true); } else mark = performance.now(); });
addEventListener('pagehide', () => { vitals(); send(true); });

// ---- what broke
let errs = 0; const oops = (m, src, line) => { if (errs++ > 4) return; let w = ''; try { w = src ? new URL(src, location.href).pathname : ''; } catch {} hit('js_error', String(m || 'error').slice(0, 160) + (w ? ` @ ${w}:${line || 0}` : '')); };
addEventListener('error', (e) => { if (e.message) oops(e.message, e.filename, e.lineno); });
addEventListener('unhandledrejection', (e) => { if (e.reason?.name !== 'AbortError') oops(e.reason?.message ?? e.reason); });

// ---- links that leave, the book, and the dice
document.addEventListener('click', (e) => { const a = e.target.closest?.('a[href]'); if (!a) return; let u; try { u = new URL(a.href); } catch { return; } if (/\.pdf$/i.test(u.pathname)) hit('book'); else if (u.pathname === '/random' && u.origin === location.origin) hit('surprise'); else if (u.origin !== location.origin && /^https?:$/.test(u.protocol)) hit('outbound', u.hostname.replace(/^www\./, '')); }, true);

// ---- Google Analytics, only if it has been switched on
const GA = root.dataset.ga || '', ASK = root.dataset.ask || 'eu', refuses = navigator.globalPrivacyControl === true || navigator.doNotTrack === '1'; let gaOn = false; const held = [];
const europe = () => { try { return /^(Europe\/|Atlantic\/(Azores|Canary|Faroe|Madeira|Reykjavik)|Arctic\/|Asia\/(Nicosia|Famagusta))/.test(Intl.DateTimeFormat().resolvedOptions().timeZone || ''); } catch { return true; } };
function gtag() { window.dataLayer.push(arguments); }
const GN = { book: () => ['file_download', { file_extension: 'pdf', file_name: 'atlas-of-everywhere' }], outbound: (v) => ['click', { link_domain: v, outbound: true }], js_error: (v) => ['exception', { description: v, fatal: false }], v_lcp: (v) => ['web_vitals', { metric: 'LCP', value: v }], v_cls: (v) => ['web_vitals', { metric: 'CLS', value: v }], v_inp: (v) => ['web_vitals', { metric: 'INP', value: v }], v_ttfb: () => null, view: () => null };
function google(n, v) { if (!GA || refuses) return; if (!gaOn) { if (held.length < 60) held.push([n, v]); return; } const m = GN[n] ? GN[n](v) : [n, v === undefined ? {} : typeof v === 'number' ? { value: v } : { detail: v }]; if (m) gtag('event', m[0], m[1]); }
function gaStart() {
  if (gaOn || !GA || refuses || !counting) return; gaOn = true; window.dataLayer ??= []; const u = new URLSearchParams(location.search), kept = new URLSearchParams(); for (const k of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid']) if (u.get(k)) kept.set(k, u.get(k)); const clean = location.origin + location.pathname + (String(kept) ? `?${kept}` : '');
  // Google's tag sends a page view of its own the moment it loads, before it has read any of this, and skips our 'config'.
  // That counted everyone twice, with the full address and no word on consent. So it stays off until it reaches the line that lets it go.
  const off = `ga-disable-${GA}`, quiet = { page_location: clean, allow_google_signals: false, allow_ad_personalization_signals: false }; window[off] = true;
  gtag('js', new Date()); gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' }); gtag('set', quiet); gtag('config', GA, { ...quiet, send_page_view: false }); window.dataLayer.push(() => { window[off] = false; });
  gtag('event', 'page_view', { page_title: document.title }); held.splice(0).forEach((x) => google(...x));
  const s = document.createElement('script'); s.async = true; s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA)}`; document.head.append(s);
}
function gaAsk() {
  const said = ls.get('ga'); if (said === 'yes') return gaStart(); if (said === 'no') return; if (ASK !== 'all' && !(ASK === 'eu' && europe())) return gaStart();
  const d = document.createElement('div'); d.className = 'ask-ga'; d.setAttribute('role', 'region'); d.setAttribute('aria-label', 'Google Analytics'); d.innerHTML = '<p>May we use Google Analytics to see which places people open? It sets a cookie. <a href="/privacy">More about that</a>.</p><div class="row"><button type="button" class="btn">That’s fine</button><button type="button" class="btn quiet">No, thank you</button></div>';
  const [y, n] = d.querySelectorAll('button'); y.onclick = () => { ls.set('ga', 'yes'); d.remove(); gaStart(); }; n.onclick = () => { ls.set('ga', 'no'); held.length = 0; d.remove(); }; document.body.append(d);
}

export function pulse() {
  hit('view', path); if (GA && !refuses && counting) { const go = () => setTimeout(gaAsk, 400); if (document.readyState === 'complete') go(); else addEventListener('load', go); }
  // the switches on the privacy page
  const b = document.getElementById('nocount'), g = document.getElementById('gachoice'), say = document.getElementById('nocount-say');
  if (b) { const draw = () => { b.textContent = ls.get('nocount') === '1' ? 'Count me again' : 'Do not count me'; }; draw(); b.onclick = () => { const off = ls.get('nocount') !== '1'; if (off) { ls.set('nocount', '1'); ls.del('first'); counting = false; q.length = 0; } else { ls.del('nocount'); counting = !navigator.webdriver; } draw(); say.textContent = off ? 'Done. This browser is not counted any more.' : 'Thank you. This browser is counted again.'; }; }
  if (g) { const out = document.getElementById('ga-say'), draw = () => { g.textContent = ls.get('ga') === 'no' ? 'Allow Google Analytics' : 'Turn Google Analytics off for me'; }; if (refuses) { g.hidden = true; out.textContent = 'Your browser asks sites not to track you, so Google Analytics is already off for you.'; } draw(); g.onclick = () => { ls.set('ga', ls.get('ga') === 'no' ? 'yes' : 'no'); draw(); out.textContent = 'Saved. It takes effect on the next page you open.'; }; }
}
