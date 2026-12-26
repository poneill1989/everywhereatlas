import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { places } from '../site/data.js';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-pages-')); delete process.env.DATABASE_URL; // never the preview's own numbers
const { app, office } = await import('../server.js');

const pub = path.join(path.dirname(fileURLToPath(import.meta.url)), '../public');
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
const get = (u, o) => fetch(base + u, { redirect: 'manual', ...o });
test.after(async () => { server.close(); server.closeAllConnections(); await office.close(); });

const urls = ['/', '/places', '/figures', '/cabinet', '/compare', '/about', '/privacy', ...places.map((p) => p.url)];
const html = new Map();
test.before(async () => { for (let i = 0; i < urls.length; i += 16) await Promise.all(urls.slice(i, i + 16).map(async (u) => { const r = await get(u); html.set(u, { status: r.status, text: await r.text() }); })); });

test('there are 197 countries and 50 states', () => {
  assert.equal(places.filter((p) => p.kind === 'country').length, 197);
  assert.equal(places.filter((p) => p.kind === 'state').length, 50);
});

test('every page opens, with its own title, description and one main heading', () => {
  const titles = new Set();
  for (const [u, { status, text }] of html) {
    assert.equal(status, 200, u);
    const title = text.match(/<title>(.*?)<\/title>/)?.[1];
    assert.ok(title && !titles.has(title), `${u} title ${title}`); titles.add(title);
    assert.match(text, /<meta name="description" content="[^"]{20,}"/, u);
    assert.equal(text.match(/<h1[\s>]/g)?.length, 1, `${u} h1`);
  }
});

test('nothing unfinished shows on any page', () => {
  for (const [u, { text }] of html) {
    const seen = text.replace(/<script[\s\S]*?<\/script>/g, '');
    assert.doesNotMatch(seen, /\bundefined\b|\bNaN\b|\[object |>null<|="null"|\bInfinity\b/, u);
  }
});

test('every link inside the site leads somewhere, and every file exists', async () => {
  const links = new Set(), files = new Set();
  for (const { text } of html.values()) {
    for (const [, , v] of text.matchAll(/\s(href|src|data-big|poster)="(\/[^"]*)"/g)) add(v);
    for (const [, v] of text.matchAll(/\ssrcset="([^"]+)"/g)) v.split(',').forEach((s) => add(s.trim().split(' ')[0]));
  }
  function add(v) { const u = v.replaceAll('&amp;', '&').split('#')[0]; if (!u || u === '/random') return; (/\.\w{2,11}(\?|$)/.test(u) ? files : links).add(u); }
  const gone = [...files].filter((f) => !fs.existsSync(path.join(pub, decodeURIComponent(f.split('?')[0]))));
  assert.deepEqual(gone, []);
  assert.ok(files.size > 3000, `${files.size} files`);
  const list = [...links].filter((u) => !html.has(u)); const bad = [];
  for (let i = 0; i < list.length; i += 16) await Promise.all(list.slice(i, i + 16).map(async (u) => { const r = await get(u); await r.arrayBuffer(); if (r.status !== 200) bad.push([u, r.status]); }));
  assert.deepEqual(bad, []);
});

test('links to a part of a page have that part', () => {
  for (const [u, { text }] of html) {
    const ids = new Set([...text.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    for (const [, h] of text.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.has(h), `${u} #${h}`);
  }
});

test('the 3D land, globe data and pictures the browser asks for are all there', () => {
  const things = JSON.parse(fs.readFileSync(path.join(pub, 'g/things.json')));
  for (const t of things) assert.ok(fs.existsSync(path.join(pub, 'i', t[3])), t[3]);
  for (const p of places) if (p.relief) for (const f of [`relief/${p.key}.bin`, `skin/${p.key}.webp`]) assert.ok(fs.existsSync(path.join(pub, 'i', f)), f);
  for (const f of ['earth-1k.webp', 'earth-4k.webp', 'earth-8k.webp', 'who.bin', 'states.bin', 'borders.bin', 'state-lines.bin', 'world.json', 'events.json']) assert.ok(fs.existsSync(path.join(pub, 'g', f)), f);
});

test('every place is where it should be on the globe', () => {
  const world = JSON.parse(fs.readFileSync(path.join(pub, 'g/world.json'))).places;
  const grid = (f) => { const b = fs.readFileSync(path.join(pub, 'g', f)), rows = []; for (let o = 0; o < b.length;) { const n = b.readUInt16LE(o), r = new Uint8Array(4096); o += 2; for (let i = 0, x = 0; i < n; i++, o += 3) { const l = b.readUInt16LE(o + 1); r.fill(b[o], x, x + l); x += l; } rows.push(r); } return rows; };
  const who = grid('who.bin'), states = grid('states.bin'), first = world.findIndex((p) => p.c === 6); assert.equal(who.length, 2048);
  world.forEach((p, i) => { // its centre has to lie in the country, or a few miles off for a crescent like Croatia
    const [lon, lat] = p.at, g = p.c === 6 ? states : who, id = p.c === 6 ? i - first + 1 : i + 1, x = Math.round(((lon + 180) / 360) * 4096), y = Math.round(((90 - lat) / 180) * 2048), R = Math.max(3, Math.ceil(p.at[2] * 4)); let ok = false;
    assert.ok(Math.abs(lon) <= 180 && Math.abs(lat) <= 90, p.n); for (let a = -R; a <= R && !ok; a++) for (let b = -R; b <= R && !ok; b++) ok = g[y + a]?.[(x + b + 4096) % 4096] === id; assert.ok(ok, `${p.n} is not at ${lon}, ${lat}`);
  });
});

test('no picture is missing, and the ones found for the site name their source', () => {
  for (const p of places) { assert.ok(p.flag && p.map && p.model, p.name); for (const x of [...p.photos, ...p.things]) assert.ok(x.img, `${p.name}: ${x.name}`); }
  const added = places.flatMap((p) => [...p.photos, ...p.things, p.flagBy]).filter((x) => x?.from); assert.equal(added.length, 32); for (const x of added) { assert.ok(x.by); assert.match(x.from, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/); }
  assert.equal(html.get('/about').text.match(/href="https:\/\/commons\.wikimedia/g).length, 30); assert.match(html.get('/country/belize').text, /Flag by <a href/);
});

test('the figures add up', () => {
  for (const p of places) {
    assert.equal(p.photos.length, 5, p.name);
    assert.equal(p.timeline.length, p.name === 'Rwanda' ? 8 : 9, `${p.name} timeline`); // Rwanda has eight in the book
    for (const k of ['faith', 'power', 'sectors', 'use']) {
      const rows = k === 'power' ? p.power?.mix : p[k]; if (!rows?.length) continue;
      const sum = rows.reduce((a, r) => a + (r[1].startsWith('<') ? 0.5 : parseFloat(r[1])), 0);
      if (k !== 'faith' && k !== 'sectors') assert.ok(sum > 95 && sum < 104, `${p.name} ${k} ${sum}`);
    }
    assert.ok(Math.abs(p.ages.men.length - p.ages.women.length) === 0, p.name);
  }
});
