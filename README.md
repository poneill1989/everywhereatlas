# Atlas of Everywhere

The website of the book: 197 countries and 50 states on a globe you can turn, each with its own page.
Node and Express. Everything the site needs is in this folder. No database: Google Analytics keeps the visitor counts.

## Look at it here

```bash
npm install
npm run dev
```

Then open http://localhost:3000. Run `npm test` to check every page, link and picture, and the admin on both kinds of storage.

The admin is at http://localhost:3000/admin. On your own computer the first visit lets you choose the password.
What it saves here goes into `storage/`, which is never uploaded.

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

Two settings go under Settings, Config Vars on heroku.com. The site restarts by itself when you save one.

- `GA_MEASUREMENT_ID`: the ID of your Google Analytics web stream. It starts with `G-`.
- `ADMIN_PASSWORD`: at least 12 characters. It opens `/admin`.

Set Google Analytics there and not in the admin: Heroku wipes the disk at least once a day, and what the admin saves
goes with it. To keep the admin's own counts and settings as well, add Heroku's paid Postgres
(`heroku addons:create heroku-postgresql:essential-0`). Nothing else has to change.

| Setting | What it does | If you leave it out |
|---|---|---|
| `ADMIN_PASSWORD` | The admin password. Changing it resets the password and signs everybody out | The admin stays shut |
| `DATABASE_URL` | Set by the Postgres add-on, if you want it | Saves to the disk, which Heroku wipes daily |
| `SITE_URL` | The address used in sharing links and the sitemap. The admin can change it too | `https://atlas.patrickery.com` |
| `GA_MEASUREMENT_ID` | Turns on Google Analytics. Visitors in Europe are asked first | Off |
| `TIMEZONE` | Where a day begins and ends in the counts | `America/Los_Angeles` |
| `TRUST_PROXY_HOPS` | How many servers stand in front of the site. Use 2 if you add Cloudflare | `1` |
| `VISIT_MONTHS`, `LOG_DAYS`, `SECURITY_DAYS` | How long each is kept | 14 months, 14 days, 30 days |
| `MAX_DB_MB` | Stops counting before the database is full | `500` |
| `PORT` | Set by Heroku | `3000` |

## The admin

`/admin` shows visitors, which places they open, what they play with, how fast the site feels, errors, logs and sign-ins.
Settings has two-step sign-in, backups, the site's address, Google Search and Google Analytics.

- Forgot the password? Change `ADMIN_PASSWORD` in Config Vars.
- Lost the phone? Use a spare code, which you get when you turn two-step sign-in on.
- Visitors are counted without cookies, and their addresses are not kept with the counts. `/privacy` tells them what is counted.

## Where things are

- `server.js`: the routes, headers and caching
- `site/`: the pages, drawn on the server from `data/`
- `server/`: the admin, sign-in, visit counting, logs, settings and backups
- `src/`: the globe, the 3D land, the games and the styles, and the admin's screens, bundled into `public/build`
- `data/`: the words and numbers of the book
- `public/i`, `public/g`, `public/book`: pictures, globe data and the PDF
- `tools/`: how the book was turned into data and pictures. Only `build.mjs` is needed to run the site; the Python scripts need the original PDF.

## Where it comes from

Words, figures, maps and photographs are the book's; each page lists its picture credits. Thirty-two pictures the book had
left blank were found on Wikimedia Commons; `tools/found-pictures.json` lists who made each one, its license and where it came from. The 3D land uses
elevation from AWS Terrain Tiles, and the globe's borders use Natural Earth.
