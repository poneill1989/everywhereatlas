// Bundles the browser code and styles into public/build. Runs by itself when Heroku deploys (npm run build).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public/build');
const r = await build({
  absWorkingDir: root,
  entryPoints: { home: 'src/client/home.js', place: 'src/client/place.js', page: 'src/client/page.js', admin: 'src/admin/admin.js', style: 'src/style.css', 'admin-style': 'src/admin/admin.css' },
  bundle: true, splitting: true, format: 'esm', minify: true, target: ['es2022', 'safari16'],
  outdir: 'public/build', entryNames: '[name]-[hash]', chunkNames: 'c-[hash]', assetNames: 'f-[hash]',
  loader: { '.woff2': 'file' }, metafile: true, legalComments: 'none', logLevel: 'warning',
});
const man = { js: {}, css: '', adminCss: '', fonts: [] };
for (const [f, o] of Object.entries(r.metafile.outputs)) {
  const url = '/' + path.relative(path.join(root, 'public'), path.join(root, f)).split(path.sep).join('/');
  if (o.entryPoint?.endsWith('.css')) man[o.entryPoint.includes('admin') ? 'adminCss' : 'css'] = url;
  else if (o.entryPoint) man.js[path.basename(o.entryPoint, '.js')] = { url, needs: o.imports.filter((i) => i.kind === 'import-statement').map((i) => '/' + path.relative('public', i.path).split(path.sep).join('/')) };
  // the two faces every page opens with
  const src = Object.keys(o.inputs)[0] ?? '';
  if (/extra-condensed-latin-wght-normal|sofia-sans-condensed-latin-wght-normal/.test(src)) man.fonts.push(url);
}
fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(man, null, 1));
// tidy up last, so a build that fails leaves the working site alone
const made = new Set(Object.keys(r.metafile.outputs).map((f) => path.basename(f)).concat('manifest.json'));
for (const f of fs.readdirSync(out)) if (!made.has(f)) fs.rmSync(path.join(out, f));
const kb = Object.entries(r.metafile.outputs).filter(([f]) => /\.(js|css)$/.test(f)).map(([f, o]) => `${path.basename(f)} ${Math.round(o.bytes / 1024)}`);
console.log(`built ${kb.join(', ')} (KB)`);
