# Atlas of Everywhere

The website of the book: 197 countries and 50 states on a globe you can turn, each with its own page.
Node and Express, no database. Everything it needs is in this folder.

## Look at it here

```bash
npm install
npm run dev
```

Then open http://localhost:3000. Run `npm test` to check every page, link and picture.

## Put it on Heroku

Heroku installs the packages, runs `npm run build` and starts `node server.js` by itself.

```bash
heroku create your-app-name
git push heroku main
heroku domains:add atlas.patrickery.com
heroku certs:auto:enable
```

`heroku domains:add` prints a DNS target. Add it at your DNS provider as a CNAME record for `atlas`.
Automatic certificates need a Basic dyno or better.

The push is about 270 MB, mostly maps, so the first one takes a few minutes.

| Setting | What it does | If you leave it out |
|---|---|---|
| `SITE_URL` | The address used in sharing links and the sitemap | `https://atlas.patrickery.com` |
| `PORT` | Set by Heroku | `3000` |

## Where things are

- `server.js`: the routes, headers and caching
- `site/`: the pages, drawn on the server from `data/`
- `src/`: the globe, the 3D land, the games and the styles, bundled into `public/build`
- `data/`: the words and numbers of the book
- `public/i`, `public/g`, `public/book`: pictures, globe data and the PDF
- `tools/`: how the book was turned into data and pictures. Only `build.mjs` is needed to run the site; the Python scripts need the original PDF.

## Where it comes from

Words, figures, maps and photographs are the book's; each page lists its picture credits. The 3D land uses
elevation from AWS Terrain Tiles, and the globe's borders use Natural Earth.
