# Timechain Express

Bitcoin blocks, explained as delivery trucks.

Live site: [https://timechainexpress.com](https://timechainexpress.com)

Timechain Express is a friendly, read-only Bitcoin block explorer. Each parcel is a
transaction, each truck is a block, and each stamp is a confirmation. It runs entirely
in the browser as a static site: no backend, no accounts, no cookies, no analytics, and no
third-party fonts or scripts.

## What it does

| Route | What it is |
| --- | --- |
| `#/` | **Depot**: latest confirmed truck, next truck and projected queue, searchable parcels, Parcel Pass, Fee-O-Meter, biggest parcels by virtual size, recent departures and halving countdown |
| `#/convoy` | **Convoy**: recent trucks, newest first, with "Load older" paging |
| `#/truck/:height` | **Truck**: one block drawn as a truck loaded with its parcels, plus plain-English fee and total sentences |
| `#/tx/:txid` | **Parcel**: one transaction, its sentence, stamps, badges, technical details, and opt-in checks |
| `#/address` | **Addresses & XPUBs**: paste a public address or extended public key, or try the samples |
| `#/address/:address` | **Address**: holdings, received and sent totals, recent parcels, and unspent pieces |
| `#/wallet/:xpub` | **XPUB**: derive account addresses in the browser and add up their holdings |
| `#/find` | **Time Machine**: find the closest truck, expand nearby blocks or historical details, and share or download a 900x1200 portrait or 1200x675 landscape keepsake |
| `#/types` | **Parcel types**: the 20 parcel kinds the classifier knows, with real examples |
| `#/story` | **Milestones**: the halving countdown and ten verified stories along a road with pausable traffic. Vehicles stay still with reduced motion enabled. |
| `#/about` | **About**: sources, limits, privacy, and plain-English caveats |

On phones the header tabs scroll sideways. Swipe the road to see the loading truck on the left and earlier trucks on the right.

### Tracking, fees, and learning

Search on the Depot accepts a parcel ID, truck number, truck hash, Bitcoin address, or
account XPUB. Address pages show holdings and history. An XPUB scan derives receiving
and change addresses in the browser, then looks up each one, stopping after 20 unused
addresses in a row. Paste a transaction ID on the Depot to follow its first confirmation. Pin up to ten
parcels to keep watching across pages. The list lives on this device; checking status
sends the IDs to mempool.space. Confirmation sounds and browser notifications are
opt-in for the current tab, not a push service. Browsers may suspend background tabs.

Bitcoin prices default to USD. Switch to EUR or GBP in **Settings > Bitcoin price currency**.
The choice is saved locally and applies to fees, historical quotes, and tickets.
The **Fee-O-Meter** estimates the cost of a 140 vB payment and highlights the
matching fee tier. Wait times are estimates, not deadlines. Open **Learn as you explore**
on the Depot or a parcel for explanations using the current data. Select the next truck
to see the forecast. In **Time Machine**, historical quotes are optional: missing prices are
never replaced with today's price on a ticket.

### Storybook surprises
Wave at the cab window, visit the cat in the depot doorway, give the sun shades
and press the headlight to honk. Finding all four unlocks the **Gold paint** switch.
Discovery progress and paint choice stay in this browser. The horn only sounds
on activation and is separate from the automatic new-truck chime.

Watch for birds and confetti when a new truck arrives, a pizza scooter on May 22
(local date), the newspaper on truck #0, and the clock rewinding during a Time
Machine lookup. Reduced motion keeps these illustrations still.

### Install and use offline

Open a production build over HTTPS (or localhost), then choose Install in a supported
browser or Share > Add to Home Screen on iOS. After one successful online load, the
service worker can serve the versioned app shell, including lazy routes, offline.
Only static assets go into Cache Storage. Up to twelve recently viewed block snapshots
and limited parcel previews are indexed locally in IndexedDB; large previews may be
omitted. Offline snapshots are timestamped. Live fees and tracking require a connection.
Clearing site data removes the cache, preferences, pins, and saved moments.

## Run locally

Requires Node 22 or newer. Node 22 is pinned in `.nvmrc` and declared in `package.json`
under `engines` (`>=22`).

```sh
npm install
npm run dev        # Vite dev server
npm run build      # production build into dist/
npm run preview    # serve dist/ locally
```

The development server's hot-reload WebSocket is blocked by the production Content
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
4. `audit`: the independent classifier audit
5. `check:copy`: refuses hard-coded UI wording in `.svelte` templates
6. `build`, then `check:bundle`: initial JS + CSS under 400 KB, self-hosted fonts under 250 KB, no third-party page-shell requests, example fixtures stay lazy
7. browser tests in headless Chrome via `playwright-core`: `test:429` (rate-limit handling), `test:phone` (360 / 390 / 430 px layouts), `test:live` (WebSocket, new block, toast, chime, reduced motion, offline and example modes), `test:experience` (fixture startup budget, Depot accessibility, tracking, ticket download, and offline reload)
8. `story-facts/verify.sh`: checks every Milestones fact against mempool.space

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
and 2023/2023 live parcels agree on both type and badges. A wider run (15 trucks x 400
parcels, 6023 parcels) also passed 6023/6023.

## Data sources

All network calls go through one `DataSource` layer (`src/lib/data.ts`):

- **Primary:** [mempool.space](https://mempool.space) REST API and WebSocket (`wss://mempool.space/api/v1/ws`) for live blocks, the projected block, fees, difficulty, prices, and historical blocks.
- **Fallback:** [blockstream.info](https://blockstream.info) Esplora API when mempool.space REST calls fail.
- **Price fallback:** [CoinGecko](https://www.coingecko.com) simple price API, named in the interface whenever it is used.

If neither live data nor saved trucks are available, the app enters **Example data** mode with a yellow
banner and a small bundled set of real historical transactions. "Find my block" refuses to
answer in example mode because a wrong answer would be worse than none.

### Live updates

- One WebSocket carries blocks, mempool blocks, stats, and the projected block; it reconnects
  with exponential backoff (2 s to 60 s).
- If the socket is down, 30 s polling keeps data fresh (amber "Polling" dot).
  Parcel status checks pause in hidden tabs unless first-stamp alerts are enabled.
- HTTP 429 pauses every data request, shows a banner with a countdown, honours a longer
  `Retry-After`, and backs off further on repeats (60 s to 300 s, capped at 5 minutes).
- IndexedDB caches older confirmed transactions, block data, and historical quotes.
  Unconfirmed transactions expire after 15 s. Status checks bypass that cache.

## Privacy and no tracking

- No analytics, cookies, accounts, or ads.
- Self-hosted fonts (three files, about 92 KB total).
- A strict Content Security Policy in `index.html` allows network access only to
  `mempool.space`, `blockstream.info`, and `api.coingecko.com` (plus `blob:` for local
  inscription image previews).
- Inscription previews are opt-in and built locally from bytes already in the transaction;
  SVG, HTML, and other active content are never rendered.
- Settings, saved moments, and pinned IDs use `localStorage`. If storage is blocked,
  persistence and offline features may be unavailable.

## Deploy to Cloudflare

The live site is hosted on Cloudflare at [https://timechainexpress.com](https://timechainexpress.com).
The build is a static site. `wrangler.jsonc` points Cloudflare Workers at the `dist` folder and enables branch previews. The same build also works on Cloudflare Pages or any other static host.

| Setting | Value |
| --- | --- |
| Build command | `npm run build` |
| Output directory | `dist` |
| Node version | 22 (pinned in `.nvmrc` and declared in `package.json` `engines`) |

### Connect the Git repository

1. Push this repository to GitHub.
2. In the Cloudflare dashboard, open **Workers & Pages > Create > Pages > Connect to Git**
   and pick the repository.
3. Set the build command to `npm run build` and the output directory to `dist`. Cloudflare
   reads Node 22 from `.nvmrc`; you can also set `NODE_VERSION=22` in the project's
   environment variables.
4. Click **Save and Deploy**. Later pushes to `main` deploy automatically, and pull
   requests get preview deployments.

### Direct upload with Wrangler

```sh
npm run build
npx wrangler deploy
```

`wrangler.jsonc` already sets the Worker name, the `dist` assets folder, and an empty `previews` block. Branch builds run `npx wrangler preview`, which needs that block.

### Hosting notes

- The Content Security Policy is shipped as a `<meta>` tag in `index.html`, so it travels
  with the build to Cloudflare and any other host.
- `vite.config.ts` uses relative base paths (`base: './'`), so the site also works from a
  sub-path or any static host.
- Routing is hash-based, so no server redirect rules are needed.
- Cloudflare's build image does not need the browser tests; they run separately in GitHub
  Actions (`.github/workflows/ci.yml`). Keep the build command as `npm run build`.

## Project layout

```
index.html                 page shell, CSP meta, local font preloads
wrangler.jsonc             Cloudflare Worker assets and preview settings
LICENSE                    MIT license
.nvmrc                     Node 22 version pin
src/
  main.ts, App.svelte      bootstrap, hash router, header, desktop nav, bottom tabs
  app.css                  design tokens, layout, phone and reduced-motion rules
  screens/                 Depot, Convoy, Truck, Parcel, Address, Wallet, Find, Types, Story, About
  components/              icons, stickers, sentence chips, truck SVG, halving card, banners, settings
  lib/
    copy.ts                every user-visible string
    classify.ts            the 20-type parcel classifier and sentence builder
    script.ts              Bitcoin script parsing, multisig/timelock, inscriptions, Runes, BRC-20
    data.ts                DataSource interface, HttpClient with 429 gate, mempool.space + Esplora sources, WebSocket
    live.ts, store.ts      live state machine, settings, example-mode fallback
    market.ts, find.ts     fee-tier ladder, timezone-safe block finder
    card.ts, halving.ts, moments.ts, ...
    fixtures.json          real sample transactions used by tests, audit, and example mode
tools/                     test scripts, audit, bundle/copy checks, verification helper
tests/                     Vitest suites (core + regression) and visual baselines
story-facts/verify.sh      wrapper for the live story-fact check
.github/workflows/         CI (every push/PR) and weekly story-facts check
```

## Contact

Questions or feedback: [satoshi@timechainexpress.com](mailto:satoshi@timechainexpress.com)

Source code: [https://github.com/gunzaj/timechain-express](https://github.com/gunzaj/timechain-express)

## License

MIT. See [`LICENSE`](LICENSE). Copyright 2026 Gunther Zajic.

## Known limits

- Exact fiat values depend on the price source; historical prices have hourly resolution and
  none exist before about 2013, so old parcels show bitcoin only.
- Change detection is a three-tier guess and is skipped for CoinJoin and token types.
- Only the first inscription envelope in a parcel is decoded; content types are what the
  sender wrote, not verified.
- CPFP detection only sees parents in the same truck.
- Live mempool parcels can be replaced before they are loaded, so their type can change.
- Browser tests run against installed Chrome. Safari, Firefox, and physical phones have not
  been automated here, and Lighthouse has not been run in CI.
- XPUB scans cover common single-signature account types. Multisig keys, custom derivation
  paths, and wallets that skipped the usual gap limit can show incomplete holdings.
- Address and XPUB lookups are sent to mempool.space. Never paste a seed phrase or private key.
