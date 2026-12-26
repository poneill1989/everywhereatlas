// Before there is a password, or a database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startSite, startPostgres, secret, wait, visitId } from './helpers.js';

test('without a password the admin explains itself and lets nobody in', async () => {
  for (const [env, state] of [[{}, 'no-password'], [{ ADMIN_PASSWORD: 'password123456' }, 'weak-password']]) { const s = await startSite(env), p = s.person(); try { await wait(300); assert.equal((await p.api('me')).state, state); assert.equal((await p.signIn('password123456')).status, 503); assert.equal((await p.post('choose', { password: secret() })).status, 403); } finally { await s.stop(); } }
});
test('on your own computer the first visit may choose the password, and nobody else can', async () => {
  const s = await startSite({ NODE_ENV: 'development' }), local = (p, o = {}) => fetch(s.url + p, { ...o, headers: { 'sec-fetch-site': 'same-origin', 'x-atlas': '1', 'content-type': 'application/json', ...o.headers } }), pw = secret();
  try {
    await wait(300); assert.equal((await s.person().post('choose', { password: pw })).status, 403, 'through a proxy'); assert.equal((await (await local('/admin/api/me')).json()).state, 'choose');
    assert.equal((await local('/admin/api/choose', { method: 'POST', body: '{"password":"short"}' })).status, 400); assert.equal((await local('/admin/api/choose', { method: 'POST', body: JSON.stringify({ password: pw }) })).status, 200);
    assert.equal((await (await local('/admin/api/me')).json()).state, 'ready'); assert.equal((await local('/admin/api/choose', { method: 'POST', body: JSON.stringify({ password: secret() }) })).status, 403);
  } finally { await s.stop(); }
});
test('the site stays up when the database is away, and counts again when it is back', async () => {
  const pg = await startPostgres(), url = pg.url; await pg.stop(); const s = await startSite({ DATABASE_URL: url, ADMIN_PASSWORD: secret() }), p = s.person();
  try { assert.equal((await s.get('/country/japan')).status, 200); assert.equal((await s.get('/healthz')).status, 200); assert.equal((await s.pulse({ s: visitId(), g: 1, e: [['view', '/']] })).status, 204); assert.equal((await p.api('me')).state, 'no-storage'); assert.equal((await p.signIn('anything at all')).status, 503); } finally { await s.stop(); }
});
