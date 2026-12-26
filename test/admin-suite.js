// The whole admin, end to end. Runs once for each kind of storage, side by side.
import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { startSite, startPostgres, secret, wait, visitId, UA } from './helpers.js';
import { totpAt } from '../server/auth.js';

export function adminWorks(kind) {
  test(`the admin, keeping its numbers in ${kind === 'file' ? 'a file' : 'Postgres'}`, async (t) => {
    const pg = kind === 'postgres' ? await startPostgres() : null, password = secret(), env = { ADMIN_PASSWORD: password, ...(pg ? { DATABASE_URL: pg.url } : {}) };
    let site = await startSite(env); const me = site.person();
    t.after(async () => { await site.stop(); await pg?.stop(); });

    await t.test('asks for the password, and lets the right one in', async () => {
      assert.deepEqual((({ in: a, state, storage }) => ({ a, state, storage }))(await me.api('me')), { a: false, state: 'ready', storage: kind });
      for (const name of ['overview', 'atlas', 'speed', 'logs', 'security', 'system', 'settings', 'live', 'backup', 'days.csv', 'log-file']) assert.equal((await me.get(`/admin/api/${name}`)).status, 401, name);
      assert.equal((await me.signIn('not the password')).status, 401);
      const r = await me.signIn(password); assert.equal(r.status, 200, await r.text()); const c = r.headers.getSetCookie()[0];
      assert.match(c, /^__Host-atlas=/); for (const x of ['HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/']) assert.ok(c.includes(x), x);
      assert.equal((await me.api('me')).in, true);
    });

    await t.test('counts visits, places, games and errors', async () => {
      const a = visitId(), b = visitId();
      const one = await site.pulse({ s: a, g: 4000, e: [['view', '/'], ['chapter', 'globe'], ['peek', 'japan'], ['turned'], ['globe_ready', 900], ['find_start'], ['find_done', 3200], ['search', 'not_found'], ['v_lcp', 1200]], i: { r: 'https://www.example.org/x?secret=1', us: 'newsletter', w: 1400, z: 'Asia/Tokyo', b: 0 } });
      assert.equal(one.status, 204);
      await site.pulse({ s: a, g: 9000, e: [['view', '/country/japan'], ['pair', 'japan|us-california'], ['thing', 'albania-1'], ['book'], ['js_error', 'Boom @ /x.js:1']] });
      await site.pulse({ s: a, g: 5000, e: [] });
      await site.pulse({ s: b, g: 100, e: [['view', '/country/japan'], ['view', '/country/peru'], ['view', '/made-up'], ['peek', '__proto__'], ['constructor', 1], ['thing', 'nothing-9'], ['pair', 'japan|japan'], ['find_done', 99999]], i: { w: 390, z: 'America/Los_Angeles', b: 1 } }, { 'x-forwarded-for': '203.0.113.99', 'user-agent': UA.phone });
      await wait(1600); const o = await me.api('overview?range=today');
      assert.deepEqual((({ visitors, visits, views }) => ({ visitors, visits, views }))(o.totals), { visitors: 2, visits: 2, views: 5 });
      assert.equal(o.now, 2); assert.equal(o.totals.engaged, 9050); assert.equal(o.totals.back, 0.5);
      assert.deepEqual(o.refs.map((r) => [r.k, r.n]).sort(), [['', 1], ['example.org', 1]]); assert.equal(o.campaigns[0].source, 'newsletter');
      assert.deepEqual(o.where.map((w) => w.k).sort(), ['Japan', 'United States']); assert.deepEqual(o.device.map((d) => d.k).sort(), ['Computer', 'Phone']);
      assert.equal(o.pages[0].name, 'Japan'); assert.equal(o.pages[0].n, 2); assert.ok(o.pages.some((p) => p.k === '(not found)'));
      for (const r of ['yesterday', '7d', '30d', '90d', '12m', 'all', 'nonsense']) { const x = await me.api(`overview?range=${r}`); assert.ok(Array.isArray(x.series), r); assert.equal(x.totals.visits, r === 'yesterday' ? 0 : 2, r); }
      const d = await me.api('atlas?range=today'); assert.deepEqual(d.places.map((p) => [p.name, p.n]), [['Japan', 2], ['Peru', 1]]); assert.equal(d.total, 247); assert.equal(d.unopened.length, 245);
      assert.deepEqual(d.pairs, [{ k: 'Japan and California', n: 1 }]); assert.equal(d.things.length, 1); assert.equal(d.things[0].place, 'Albania'); assert.equal(d.find.best, 3200); assert.equal(d.find.n, 1); assert.equal(d.search.not_found, 1); assert.equal(d.did.find((x) => x.k === 'peek').n, 1);
      const s = await me.api('speed?range=today'); assert.equal(s.lcp.v, 1200); assert.equal(s.globe.n, 1); assert.equal(s.errors[0].k, 'Boom @ /x.js:1');
      assert.match(await (await me.get('/admin/api/days.csv?range=7d')).text(), /^day,visitors,visits,views,seconds,returning_visits\n\d{4}-\d\d-\d\d,2,2,5,9,1\n$/);
    });

    await t.test('the logbook leaves off the end of each address', async () => {
      await site.get('/country/peru'); await site.get('/wp-login.php'); await wait(1700);
      const l = await me.api('logs?kind=all'); assert.ok(l.rows.some((r) => r.p === '/country/peru' && r.s === 200)); assert.ok(!JSON.stringify(l).includes('203.0.113.7')); assert.ok(l.rows.some((r) => r.ip === '203.0.113.0'));
      assert.ok((await me.api('logs?kind=problems')).rows.every((r) => r.level !== 'info')); assert.equal((await me.api('logs?find=%25%25')).total, 0); assert.ok((await me.api('logs?find=WP-LOGIN')).total >= 1);
      const f = await (await me.get(`/admin/api/log-file?day=${l.day}`)).text(); assert.ok(f.trim().split('\n').every((x) => JSON.parse(x).t));
      const s = await me.api('security'); assert.ok(s.rows.some((r) => r.kind === 'probe' && r.detail === '/wp-login.php' && r.ip === '203.0.113.7')); assert.equal(s.sessions.length, 1); assert.ok(s.sessions[0].me); assert.equal(s.sessions[0].id, undefined);
      const y = await me.api('system'); assert.equal(y.storage.mode, kind); assert.ok(y.storage.bytes > 1000); assert.equal(y.visits, 2);
    });

    await t.test('settings reach the pages at once', async () => {
      assert.equal((await me.post('settings', { siteUrl: 'not an address' })).status, 400); assert.equal((await me.post('settings', { gaId: 'UA-1' })).status, 400);
      assert.doesNotMatch(await (await site.get('/about')).text(), /data-ga=/);
      const r = await me.post('settings', { siteUrl: 'example.com/x', gaId: ' g-abc123xyz9 ', gaAsk: 'all', verify: '<meta name="google-site-verification" content="abcdefghijklmnopqrstuvwxyz012345" />' }); assert.equal(r.status, 200);
      const p = await site.get('/about'), h = await p.text(); assert.match(h, /<html lang="en" data-ga="G-ABC123XYZ9" data-ask="all">/); assert.match(h, /rel="canonical" href="https:\/\/example\.com\/about"/); assert.match(h, /content="abcdefghijklmnopqrstuvwxyz012345"/); assert.match(p.headers.get('content-security-policy'), /googletagmanager/);
      assert.match(await (await site.get('/robots.txt')).text(), /Sitemap: https:\/\/example\.com\//); assert.match(await (await site.get('/privacy')).text(), /Turn Google Analytics off/);
      assert.equal((await me.post('settings', { siteUrl: '', gaId: '', verify: '' })).status, 200); assert.doesNotMatch((await site.get('/about')).headers.get('content-security-policy'), /google/);
    });

    let file;
    await t.test('a backup holds the visits and none of the secrets', async () => {
      const r = await me.get('/admin/api/backup'); assert.match(r.headers.get('content-disposition'), /atlas-backup-.*\.jsonl\.gz/); file = Buffer.from(await r.arrayBuffer());
      const s = zlib.gunzipSync(file).toString(); assert.equal(s.split('\n').filter((l) => l.startsWith('["v"')).length, 2); assert.doesNotMatch(s, /scrypt|203\.0\.113|198\.51\.100/); assert.ok(!s.includes(password));
      const again = await (await me.post('restore', file, { 'content-type': 'application/octet-stream' })).json(); assert.deepEqual(again, { visits: 0, events: 0 });
      const lines = s.trim().split('\n'), pack = (l) => zlib.gzipSync(`${l.join('\n')}\n`);
      for (const [why, b] of [['not gzip', Buffer.from('hello')], ['empty', pack([''])], ['another file', pack(['{"a":1}'])], ['cut short', pack(lines.slice(0, -1))], ['cut in the middle', file.subarray(0, file.length >> 1)], ['wrong types', pack([lines[0], '["v","x",1,2,3]', '["end"]'])], ['not json', pack([lines[0], '{oops', '["end"]'])]]) { const x = await me.post('restore', b, { 'content-type': 'application/octet-stream' }); assert.equal(x.status, 400, `${why}: ${await x.text()}`); }
      assert.equal((await me.api('overview?range=today')).totals.visits, 2);
    });

    await t.test('and can be put back in an empty copy of the other kind', async () => {
      const other = await startSite({ ADMIN_PASSWORD: password }), p = other.person();
      try { await p.signIn(password); const r = await (await p.post('restore', file, { 'content-type': 'application/octet-stream' })).json(); assert.equal(r.visits, 2); assert.ok(r.events > 10); assert.equal((await p.api('overview?range=today')).totals.views, 5); assert.equal((await (await p.post('restore', file, { 'content-type': 'application/octet-stream' })).json()).visits, 0); } finally { await other.stop(); }
    });

    await t.test('two-step sign-in, spare codes and turning it off', async () => {
      const { key } = await (await me.post('twofa-start')).json(); assert.equal((await me.post('twofa-confirm', { code: '000000' })).status, 400);
      const step = Math.floor(Date.now() / 30000), { spare } = await (await me.post('twofa-confirm', { code: totpAt(key, step) })).json(); assert.equal(spare.length, 8);
      const p = site.person('198.51.100.30'); const need = await p.signIn(password); assert.equal(need.status, 401); assert.equal((await need.json()).need, 'code');
      assert.equal((await p.signIn(password, totpAt(key, step))).status, 401, 'a code works once'); assert.equal((await p.signIn(password, spare[0])).status, 200); assert.equal((await site.person('198.51.100.31').signIn(password, spare[0])).status, 401, 'a spare code works once');
      assert.equal((await me.post('twofa-off', { password: 'wrong' })).status, 400); assert.equal((await me.post('twofa-off', { password })).status, 200);
      assert.equal((await me.api('security')).sessions.length, 2); assert.equal((await (await me.post('logout-others')).json()).n, 1); assert.equal((await p.api('me')).in, false);
    });

    await t.test('the numbers, the sign-in and a changed password survive a restart', async () => {
      const next = secret(); assert.equal((await me.post('password', { old: 'wrong', next })).status, 400); assert.equal((await me.post('password', { old: password, next: 'short' })).status, 400); assert.equal((await me.post('password', { old: password, next })).status, 200);
      const id = visitId(); await site.pulse({ s: id, g: 0, e: [['view', '/about']] }, { 'x-forwarded-for': '203.0.113.50' }); // still in memory when the stop arrives
      await site.stop(); site = await startSite({ ...env, DATA_DIR: site.dir }); let again = site.person(); for (const [k, v] of me.jar) again.jar.set(k, v);
      for (let i = 0; i < 40 && !(await again.api('me')).in; i++) await wait(100); assert.equal((await again.api('me')).in, true);
      assert.equal((await again.api('overview?range=today')).totals.visits, 3); assert.equal((await site.person('198.51.100.40').signIn(password)).status, 401); assert.equal((await site.person('198.51.100.41').signIn(next)).status, 200);
      await site.stop(); const fresh = secret(); site = await startSite({ ...env, ADMIN_PASSWORD: fresh, DATA_DIR: site.dir }); // the way back in after forgetting it
      const old = again; again = site.person(); for (const [k, v] of old.jar) again.jar.set(k, v); const last = site.person('198.51.100.42'); let r; for (let i = 0; i < 40; i++) { r = await last.signIn(fresh); if (r.status === 200) break; await wait(100); } assert.equal(r.status, 200); assert.equal((await again.api('me')).in, false);
      assert.equal((await last.post('logout')).status, 200); assert.equal((await last.api('me')).in, false);
    });
  });
}
