// HTTP 429 handling test (spec sections 10 and 14 item 16).
// Part 1: RateGate + HttpClient pause/doubling/cap/reset logic with a fake clock.
// Part 2: Real browser flow with a fake 429 + Retry-After: 3: no request leaves
//         the browser during the pause, the banner is shown, content stays,
//         and one successful request after the pause clears the banner.
import { RateGate, HttpClient, RateLimitedError } from '../src/lib/data';
import { installFixtureRoutes, loadFixtureData } from './_mock';
import { launchBrowser, startPreview } from './_preview';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function unitTests(): Promise<void> {
  console.log('RateGate with a fake clock');
  let now = 1_000_000;
  const gate = new RateGate({ now: () => now });
  check('first 429 pauses 60 seconds', gate.note429(null) === 60_000);
  check('paused at 59.999 s', gate.isPaused(now + 59_999));
  check('not paused at 60 s', !gate.isPaused(now + 60_000));

  now += 60_000;
  check('second 429 doubles to 120 s', gate.note429(null) === 120_000);
  now += 120_000;
  check('third 429 doubles to 240 s', gate.note429(null) === 240_000);
  now += 240_000;
  check('fourth 429 caps at 300 s', gate.note429(null) === 300_000);
  now += 300_000;
  check('fifth 429 stays capped at 300 s', gate.note429(null) === 300_000);
  gate.noteSuccess();
  check('success resets repeats and pause', gate.repeats === 0 && !gate.isPaused(now) && gate.pauseMs === 0);
  check('after reset, first 429 is 60 s again', gate.note429(null) === 60_000);

  const g2 = new RateGate({ now: () => 500_000 });
  check('Retry-After shorter than 60 s keeps 60 s', g2.note429(3) === 60_000);
  const g3 = new RateGate({ now: () => 500_000 });
  check('Retry-After longer than 60 s is honored', g3.note429(120) === 120_000);
  const g4 = new RateGate({ now: () => 500_000 });
  check('Retry-After is capped at 5 minutes', g4.note429(600) === 300_000);
  const g5 = new RateGate({ now: () => 500_000 });
  check('Retry-After 179 s honored exactly', g5.note429(179) === 179_000);

  let t = 0;
  const g6 = new RateGate({ now: () => t });
  const first = g6.note429(3);
  t += 500;
  const wave = g6.note429(3);
  check(
    'parallel 429s in the same wave do not double the pause',
    first === 60_000 && g6.repeats === 1 && wave === 59_500,
    `first=${first} wave=${wave} repeats=${g6.repeats}`,
  );

  console.log('\nHttpClient stops requests while paused and recovers');
  now = 0;
  const hGate = new RateGate({ now: () => now });
  let calls = 0;
  const fetchImpl = (async () => {
    calls += 1;
    if (calls === 1) {
      return new Response('{}', { status: 429, headers: { 'retry-after': '3' } });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  const http = new HttpClient({ fetchImpl, gate: hGate });
  let firstErr: unknown = null;
  try {
    await http.json('https://mempool.space/api/v1/blocks');
  } catch (err) {
    firstErr = err;
  }
  check('429 throws RateLimitedError', firstErr instanceof RateLimitedError);
  check('gate pauses for 60 s despite Retry-After 3', hGate.pauseMs === 60_000 && hGate.isPaused());
  check('first request was made once', calls === 1);

  now = 30_000;
  let blocked = 0;
  for (let i = 0; i < 6; i += 1) {
    try {
      await http.json('https://mempool.space/api/v1/blocks');
    } catch (err) {
      if (err instanceof RateLimitedError) blocked += 1;
    }
  }
  check('6 calls while paused are blocked locally', blocked === 6 && calls === 1, `calls=${calls} blocked=${blocked}`);

  now = 60_000;
  const res = await http.json<{ ok: boolean }>('https://mempool.space/api/v1/blocks');
  check('one request after the pause succeeds', res.ok === true && calls === 2, `calls=${calls}`);
  check('success clears and resets the gate', !hGate.isPaused() && hGate.repeats === 0 && hGate.pauseMs === 0);
}

async function browserTest(): Promise<void> {
  console.log('\nBrowser flow with a fake 429 (Retry-After: 3)');
  const preview = await startPreview();
  const browser = await launchBrowser();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    let failNext = false;
    let first429At = 0;
    const requests: Array<{ url: string; path: string; t: number; status: number }> = [];
    const { blocks }: { blocks: { height: number }[] } = await loadFixtureData();

    await installFixtureRoutes(context, {
      onRequest(url) {
        requests.push({ url: url.href, path: url.pathname + url.search, t: Date.now(), status: 0 });
      },
      async before(route, url) {
        if (!failNext) return false;
        failNext = false;
        first429At = Date.now();
        const last = requests[requests.length - 1];
        if (last) last.status = 429;
        await route.fulfill({
          status: 429,
          headers: {
            'content-type': 'application/json',
            'access-control-allow-origin': '*',
            'retry-after': '3',
            'access-control-expose-headers': 'Retry-After',
            'cache-control': 'no-store',
          },
          body: '{}',
        });
        void url;
        return true;
      },
    });
    // Shorten the base pause for the test, keeping Retry-After: 3 as the pause (3 s).
    await context.addInitScript({ content: 'window.__tcRateLimitBaseMs = 1200;' });

    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(String(err)));
    page.on('console', (msg) => {
      // Chrome logs the deliberately faked 429 as a network error; ignore it.
      if (msg.type() === 'error' && !/429|Failed to load resource/.test(msg.text())) errors.push(msg.text());
    });

    await page.goto(preview.url, { waitUntil: 'domcontentloaded' });
    const hero = page.locator('main h1');
    const convoy = page.locator('.highway .convoy a');
    const slider = page.locator('main input[type="range"]');
    const convoyLinks = () => convoy.evaluateAll((links) => links.map((link) => link.getAttribute('href')).join(','));
    await page.waitForSelector('.truck-svg .parcel-rect', { timeout: 15_000 });
    await slider.waitFor({ timeout: 15_000 });
    await page.waitForSelector('.parcel-pass .actions a', { timeout: 15_000 });
    const heroText = await hero.innerText();
    const initialLinks = await convoyLinks();
    const priorTrucks = blocks.slice(1, 3).map((block) => `#/truck/${block.height}`).join(',');
    check('Depot loaded the mocked tip and both earlier trucks',
      heroText.includes(blocks[0].height.toLocaleString('en-US')) &&
      initialLinks === priorTrucks, `${heroText} ${initialLinks}`);
    check('no 429 banner before the fake 429', (await page.locator('.rate-banner').count()) === 0);

    // Visit Convoy, let its light refresh finish, then arm the 429 and go back to Depot.
    const [refresh] = await Promise.all([
      page.waitForResponse(/\/api\/v1\/blocks$/, { timeout: 10_000 }),
      page.evaluate(() => { location.hash = '#/convoy'; }),
      page.waitForSelector('.convoy-row .truck-card', { timeout: 10_000 }),
    ]);
    check('Convoy requests completed normally', refresh.ok());

    failNext = true;
    await page.locator('.desktop-nav a[href="#/"]').click();
    await page.waitForSelector('.rate-banner', { timeout: 5000 });
    const bannerText = await page.locator('.rate-banner').innerText();
    check('429 banner is shown', /mempool\.space is busy/.test(bannerText), bannerText);
    check('the 429 response was observed', first429At > 0 && requests.some((r) => r.status === 429));

    // Existing Depot content stays on screen while the pause is active.
    await slider.waitFor({ timeout: 2000 });
    await page.waitForSelector('.parcel-pass .actions a', { timeout: 2000 });
    const keptLinks = await convoyLinks();
    check('screen keeps its current truck, convoy and fee slider during the pause',
      (await hero.innerText()) === heroText && keptLinks === initialLinks &&
      await slider.isEnabled(), `${keptLinks}`);

    // Wait past the in-flight batch, then make sure nothing leaves the browser until the pause ends.
    await page.waitForTimeout(400);
    const settledCount = requests.length;
    await page.waitForTimeout(1200);
    const during = requests.length - settledCount;
    check('0 requests leave the browser during the pause', during === 0, `new requests=${during}`);
    check('banner is still visible mid-pause', await page.locator('.rate-banner').isVisible());

    // Pause is 3 s (Retry-After); the wake-up probe makes one request, then the screen refreshes.
    await Promise.all([
      page.waitForSelector('.rate-banner', { state: 'detached', timeout: 8000 }),
      page.waitForResponse(/\/api\/(?:v1\/fees\/mempool-blocks|mempool)$/, { timeout: 8000 }),
    ]);
    const earlyLeak = requests.filter((r) => r.t > first429At + 450 && r.t < first429At + 2900 && r.status !== 429);
    check('no request timestamp falls inside the pause window', earlyLeak.length === 0, earlyLeak.map((r) => r.path).join(','));
    const afterPause = requests.filter((r) => r.t >= first429At + 2900);
    check('a request is made after the pause', afterPause.length >= 1, `count=${afterPause.length}`);
    check(
      'the first request after the pause is the single wake-up probe',
      afterPause.length >= 1 && afterPause[0].path === '/api/v1/blocks',
      afterPause[0]?.path ?? '(none)',
    );
    const resumedPath = afterPause.some((r) => r.path === '/api/v1/fees/mempool-blocks' || r.path === '/api/mempool');
    check('live refresh resumes after success', resumedPath, afterPause.map((r) => r.path).join(','));
    check('banner is removed after recovery', (await page.locator('.rate-banner').count()) === 0);
    await page.waitForSelector('.truck-svg .parcel-rect', { timeout: 3000 });
    check('Depot still shows its content after recovery',
      (await hero.innerText()) === heroText && await convoyLinks() === initialLinks);
    check('no page or console errors', errors.length === 0, errors.join(' | '));
    await context.close();
  } finally {
    await browser.close();
    preview.stop();
  }
}

async function main(): Promise<void> {
  await unitTests();
  await browserTest();
  if (failures > 0) {
    console.error(`\n${failures} check(s) failed.`);
    process.exit(1);
  }
  console.log('\nAll HTTP 429 checks passed.');
}

main().catch((err) => {
  console.error('test429 failed:', err);
  process.exit(1);
});
