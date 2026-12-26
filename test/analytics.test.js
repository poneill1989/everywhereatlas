// What a page hands to Google Analytics, and in which order. A pretend browser in a sealed box: nothing is sent.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url'; import { buildSync } from 'esbuild';

const GA = 'G-TEST123456', OFF = `ga-disable-${GA}`;
const code = buildSync({ entryPoints: [fileURLToPath(new URL('../src/client/pulse.js', import.meta.url))], bundle: true, write: false, format: 'iife', globalName: 'P' }).outputFiles[0].text;
async function visit({ nav = {}, said = null, zone = 'America/Los_Angeles' } = {}) {
  const box = (m) => ({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }), scripts = [], shown = [], nothing = () => {};
  const w = {
    URL, URLSearchParams, crypto, performance, navigator: nav, innerWidth: 1200, addEventListener: nothing, setInterval: nothing, clearTimeout: nothing, setTimeout: (f, ms) => { if (ms < 1000) setImmediate(f); }, fetch: async () => ({}),
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: zone }) }) }, localStorage: box(new Map(said ? [['atlas.ga', said]] : [])), sessionStorage: box(new Map()), location: new URL('https://atlas.example/country/japan?q=private&utm_source=letter'),
    document: { documentElement: { dataset: { ga: GA, ask: 'eu' } }, readyState: 'complete', referrer: '', title: 'Japan', addEventListener: nothing, getElementById: () => null, createElement: () => ({ setAttribute: nothing, remove: nothing, querySelectorAll: () => [{}, {}] }), head: { append: (s) => scripts.push({ src: s.src, off: w[OFF] }) }, body: { append: (d) => shown.push(d.className) } },
  }; w.window = w; vm.runInNewContext(`${code}; P.pulse(); P.hit('land_ready', 5);`, w); await new Promise((r) => setTimeout(r, 20));
  return { w, scripts, shown, layer: (w.dataLayer ?? []).map((a) => (typeof a === 'function' ? a : [...a])) };
}

test('Google is held back until it has read the settings, and gets one page view', async () => {
  const { w, scripts, layer } = await visit(), at = (f) => layer.findIndex(f), is = (name) => at((a) => a[0] === name);
  assert.equal(scripts.length, 1); assert.equal(scripts[0].off, true, 'off when the script is added'); assert.equal(layer.filter((a) => a[1] === 'page_view').length, 1); assert.equal(layer.filter((a) => a[1] === 'land_ready').length, 1);
  const go = at((a) => typeof a === 'function'), order = [is('consent'), is('set'), is('config'), go, is('event')]; assert.ok(order.every((x, i) => x >= 0 && (!i || x > order[i - 1])), `consent, settings, let go, then events: ${order}`);
  const c = layer[order[0]][2]; assert.deepEqual([c.ad_storage, c.ad_user_data, c.ad_personalization], ['denied', 'denied', 'denied']); assert.equal(layer[order[2]][2].send_page_view, false);
  assert.equal(layer[order[1]][1].page_location, 'https://atlas.example/country/japan?utm_source=letter'); assert.ok(!JSON.stringify(layer).includes('private'), 'nothing private in the address');
  layer[go](); assert.equal(w[OFF], false, 'and then let go');
});
test('Google hears nothing from people who said no, ask not to be tracked, or have not answered yet', async () => {
  for (const o of [{ said: 'no' }, { nav: { globalPrivacyControl: true } }, { nav: { doNotTrack: '1' } }]) { const v = await visit(o); assert.equal(v.scripts.length + v.layer.length + v.shown.length, 0, JSON.stringify(o)); }
  const eu = await visit({ zone: 'Europe/Paris' }); assert.equal(eu.scripts.length + eu.layer.length, 0); assert.deepEqual(eu.shown, ['ask-ga']);
  assert.equal((await visit({ zone: 'Europe/Paris', said: 'yes' })).scripts.length, 1);
});
