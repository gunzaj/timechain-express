# Timechain Express

Bitcoin blocks, explained as delivery trucks.

Timechain Express is a friendly, read-only Bitcoin block explorer. Each parcel is a
transaction, each truck is a block, and each stamp is a confirmation. It runs entirely
in the browser as a static site: no backend, no accounts, no cookies, no analytics, no
third-party fonts or scripts.

## Pages

| Route | What it is |
| --- | --- |
| `#/` | **Depot** — the truck being loaded now, the next block forecast, fee tiers, halving countdown and biggest parcels |
| `#/convoy` | **Convoy** — recent trucks, newest first, with “Load older” paging |
| `#/truck/:height` | **Truck** — one block drawn as a truck loaded with its parcels, plus the plain-English fee and total sentences |
| `#/tx/:txid` | **Parcel** — one transaction, its sentence, stamps, badges, technical details and opt-in checks |
| `#/find` | **Find my block** — enter a date and time to find the truck that was closest to leaving then; share a link or download a 900×1200 keepsake card |
| `#/types` | **Parcel types** — the 20 parcel kinds the classifier knows, with real examples |
| `#/story` | **Milestones** — the halving countdown and ten stories from Bitcoin’s history, each checked against the chain |
| `#/about` | **About** — sources, limits, privacy and plain-English caveats |

On phones (≤ 640 px) the app uses a bottom tab bar and one-column layouts.

### Tracking, fees and learning

Paste a transaction ID on the Depot to follow its first confirmation. Pin up to ten
parcels to keep watching across pages. The list lives on this device; checking status
sends the IDs to mempool.space. Confirmation sounds and browser notifications are
opt-in for the current tab, not a push service. Browsers may suspend background tabs.

Bitcoin prices default to USD. Switch to EUR or GBP in **Settings → Bitcoin price currency**.
The choice is saved locally and applies to fees, historical quotes and tickets.
Use the fee calculator to compare three time targets at a given virtual size. The
targets are estimates, not deadlines. Open **Learn as you explore** on the Depot or a
parcel for explanations using the current data. **Ambient view** expands the live
block forecast. In **Find**, historical quotes are optional: missing prices are
never replaced with today's price on a ticket.

### Install and use offline

Open a production build over HTTPS (or localhost), then choose Install in a supported
browser or Share → Add to Home Screen on iOS. After one successful online load, the
service worker can serve the versioned app shell, including lazy routes, offline.
Only static assets go into Cache Storage. Up to twelve recently viewed block snapshots
and limited parcel previews are indexed locally in IndexedDB; large previews may be
omitted. Offline snapshots are timestamped. Live fees and tracking require a connection.
Clearing site data removes the cache, preferences, pins and saved moments.

## Run it

Requires Node 22 or newer.

```sh
npm install
npm run dev        # Vite dev server
npm run build      # production build into dist/
npm run preview    # serve dist/ locally
```

The development server’s hot-reload WebSocket is blocked by the production Content
Security Policy in `index.html`; `npm run build && npm run preview` is the right way to
try the real, CSP-locked build.

## Test and verify

```sh
npm test              # unit tests (Vitest)
npm run verify        # everything below, in order
```

`npm run verify` runs:

1. `tsc --noEmit` and `svelte-check`
2. unit tests
3. tool tests against real transaction fixtures: `test:market`, `test:explain`, `test:find`, `test:classifier`
4. `audit` — the independent classifier audit
5. `check:copy` — refuses hard-coded UI wording in `.svelte` templates
6. `build`, then `check:bundle` — initial JS + CSS under 400 KB, self-hosted fonts under 250 KB, no third-party page-shell requests, example fixtures stay lazy
7. browser tests in headless Chrome via `playwright-core`: `test:429` (rate-limit handling), `test:phone` (360 / 390 / 430 px layouts), `test:live` (WebSocket, new block, toast, chime, reduced motion, offline and example modes), `test:experience` (fixture startup budget, Depot accessibility, tracking, ticket download and offline reload)
8. `story-facts/verify.sh` — checks every Milestones fact against mempool.space

Useful switches: `SKIP_BROWSER=1 npm run verify` skips tests that need Chrome;
`SKIP_NETWORK=1 npm run verify` skips the live story check. Browser tests use an installed
Chrome; set `CHROME_PATH` if it is not in a standard location. On Linux CI with no Chrome,
run `npx playwright-core install chromium`.

After a production build, `npm run test:visual` also compares desktop and phone
screenshots against `tests/visual/` with a 0.5% pixel-change allowance. Run separately
on a consistent Chrome/OS setup because font rendering varies. Review differences in
`test-results/` before intentionally regenerating with `npm run test:visual -- --update`.

### Classifier audit

The classifier is compared against a second, independent set of rules written from raw
transaction fields:

```sh
npm run audit                       # 23 bundled real fixtures
npm run audit -- --live 20 --per-block 100   # plus the newest 20 trucks from mempool.space
```

The saved report is in [`tools/audit.out.txt`](tools/audit.out.txt): 23/23 fixture parcels
and 2023/2023 live parcels agree on both type and badges. A wider run (15 trucks × 400
parcels, 6023 parcels) also passed 6023/6023.

## Data sources

All network calls go through one `DataSource` layer (`src/lib/data.ts`):

- **Primary:** [mempool.space](https://mempool.space) REST API and WebSocket (`wss://mempool.space/api/v1/ws`) for live blocks, the projected block, fees, difficulty, prices and historical blocks.
- **Fallback:** [blockstream.info](https://blockstream.info) Esplora API when mempool.space REST calls fail.
- **Price fallback:** [CoinGecko](https://www.coingecko.com) simple price API, named in the interface whenever it is used.

If neither live data nor saved trucks are available, the app enters **Example data** mode with a yellow
banner and a small bundled set of real historical transactions. “Find my block” refuses to
answer in example mode because a wrong answer would be worse than none.

### Live updates

- One WebSocket carries blocks, mempool blocks, stats and the projected block; it reconnects
  with exponential backoff (2 s → 60 s).
- If the socket is down, 30 s polling keeps data fresh (amber “Polling” dot).
  Parcel status checks pause in hidden tabs unless first-stamp alerts are enabled.
- HTTP 429 pauses every data request, shows a banner with a countdown, honours a longer
  `Retry-After`, and backs off further on repeats (60 s → 300 s, capped at 5 minutes).
- IndexedDB caches older confirmed transactions, block data and historical quotes.
  Unconfirmed transactions expire after 15 s. Status checks bypass that cache.

## Privacy and security

- No analytics, cookies, accounts or ads.
- Self-hosted fonts (three files, ~92 KB total).
- A strict Content Security Policy in `index.html` allows network access only to
  `mempool.space`, `blockstream.info` and `api.coingecko.com` (plus `blob:` for local
  inscription image previews).
- Inscription previews are opt-in and built locally from bytes already in the transaction;
  SVG, HTML and other active content are never rendered.
- Settings, saved moments and pinned IDs use `localStorage`. If storage is blocked,
  persistence and offline features may be unavailable.

## Deploy to Netlify

The repository is Netlify-ready: `netlify.toml` sets the build command (`npm run build`),
the publish directory (`dist`), Node 22, long-lived caching for fingerprinted assets,
revalidation for `index.html`, and basic security headers. Routing is hash-based, so no
redirect rules are needed.

### Option A — connect the Git repository (recommended)

1. Push this repository to GitHub/GitLab.
2. In Netlify: **Add new site → Import an existing project**, pick the repository.
3. Netlify reads `netlify.toml`; confirm build command `npm run build`, publish directory
   `dist`. Click **Deploy**.
4. Every later push to `main` deploys automatically; pull requests get deploy previews.

### Option B — Netlify CLI from your machine

```sh
npm install -g netlify-cli   # or use npx netlify-cli
netlify login
netlify init                 # link or create a site, picks up netlify.toml
netlify deploy --build --prod
```

### Option C — drag and drop

```sh
npm run build
```

Open the Netlify dashboard, **Add new site → Deploy manually**, and drop the `dist/` folder
onto the upload area. (No Git integration, deploy previews or automatic rebuilds with this
option.)

After the first deploy, add the URL to this README and, if you like, a custom domain under
**Domain management**.

### Netlify notes

- `netlify.toml` sets `NODE_VERSION = "22"`; `vite.config.ts` uses relative base paths so the
  site also works from a sub-path or any other static host (Cloudflare Pages, GitHub Pages,
  S3, a USB stick).
- The Content Security Policy is shipped as a `<meta>` tag in `index.html`, so it travels
  with the build on every host. If you prefer a response header on Netlify, add the same
  policy under `[[headers]]` in `netlify.toml` and remove the meta tag.
- Netlify’s build image has no need for the browser tests; they run separately in GitHub
  Actions (`.github/workflows/ci.yml`). Keep the build command as `npm run build`.

## Project layout

```
index.html                 page shell, CSP meta, local font preloads
src/
  main.ts, App.svelte      bootstrap, hash router, header, desktop nav, bottom tabs
  app.css                  design tokens, layout, phone and reduced-motion rules
  screens/                 Depot, Convoy, Truck, Parcel, Find, Types, Story, About
  components/              icons, stickers, sentence chips, truck SVG, halving card, banners, settings
  lib/
    copy.ts                every user-visible string
    classify.ts            the 20-type parcel classifier and sentence builder
    script.ts              Bitcoin script parsing, multisig/timelock, inscriptions, Runes, BRC-20
    data.ts                DataSource interface, HttpClient with 429 gate, mempool.space + Esplora sources, WebSocket
    live.ts, store.ts      live state machine, settings, example-mode fallback
    market.ts, find.ts     fee-tier ladder, timezone-safe block finder
    card.ts, halving.ts, moments.ts, …
    fixtures.json          real sample transactions used by tests, audit and example mode
tools/                     test scripts, audit, bundle/copy checks, verification helper
tests/                     Vitest suites (core + regression)
story-facts/verify.sh      wrapper for the live story-fact check
.github/workflows/         CI (every push/PR) and weekly story-facts check
netlify.toml               Netlify build, cache and headers
```

## Known limits

- Exact fiat values depend on the price source; historical prices have hourly resolution and
  none exist before about 2013, so old parcels show bitcoin only.
- Change detection is a three-tier guess and is skipped for CoinJoin and token types.
- Only the first inscription envelope in a parcel is decoded; content types are what the
  sender wrote, not verified.
- CPFP detection only sees parents in the same truck.
- Live mempool parcels can be replaced before they are loaded, so their type can change.
- Browser tests run against installed Chrome. Safari, Firefox and physical phones have not
  been automated here, and Lighthouse has not been run in CI.
