import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Page } from 'playwright-core';
import type axe from 'axe-core';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import { installFixtureRoutes, loadFixtureData } from './_mock';
import { launchBrowser, ROOT, startPreview } from './_preview';

const visual = process.argv.includes('--visual');
const update = process.argv.includes('--update');
const capture = process.argv.includes('--capture');

async function inspect(page: Page, name: string) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.evaluate(() => document.fonts.ready);
  const width = page.viewportSize()!.width;
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} overflow at ${width}`);
  if (capture) {
    await page.screenshot({ path: `test-results/${name}-${width}.png`, animations: 'disabled', fullPage: true });
  }
  await audit(page);
}

async function compare(page: Page, name: string) {
  const folder = resolve(ROOT, 'tests/visual');
  const file = resolve(folder, `${name}.png`);
  const image = await page.screenshot({ animations: 'disabled', caret: 'hide' });
  if (update) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, image);
    return;
  }
  const expected = PNG.sync.read(readFileSync(file));
  const actual = PNG.sync.read(image);
  const { width, height } = actual;
  assert.deepEqual([width, height], [expected.width, expected.height]);
  const diff = new PNG({ width, height });
  const pixels = pixelmatch(expected.data, actual.data, diff.data, width, height, { threshold: 0.15 });
  if (pixels > width * height * .005) {
    mkdirSync('test-results', { recursive: true });
    writeFileSync(`test-results/${name}-diff.png`, PNG.sync.write(diff));
    writeFileSync(`test-results/${name}-actual.png`, image);
    assert.fail(`${name}: ${pixels} pixels changed. Inspect test-results before updating baselines.`);
  }
}

async function audit(page: Page) {
  const problems = await page.evaluate(async () => {
    const engine = (window as Window & { axe?: typeof axe }).axe!;
    const { violations } = await engine.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] },
    });
    return violations.map(v => ({ rule: v.id, count: v.nodes.length, examples: v.nodes.slice(0, 2).map(n => n.target) }));
  });
  assert.deepEqual(problems, [], JSON.stringify(problems));
}

async function main() {
  const f = await loadFixtureData();
  const preview = await startPreview();
  const browser = await launchBrowser();
  try {
    for (const width of [1280, 390]) {
      const context = await browser.newContext({
        viewport: { width, height: width === 390 ? 844 : 800 }, colorScheme: 'dark',
        timezoneId: 'UTC', reducedMotion: 'reduce', serviceWorkers: 'block', hasTouch: width === 390,
      });
      const tx = Object.values(f.txs).find((t: any) =>
        t.status?.block_hash === f.blocks[0].id && !t.vin[0].is_coinbase) as any;
      let mined = false;
      let releaseLookup!: () => void;
      const lookupGate = new Promise<void>(resolve => releaseLookup = resolve);
      const { unhandled } = await installFixtureRoutes(context, {
        before: async (route, url) => {
          if (url.pathname.includes('/mining/blocks/timestamp/')) await lookupGate;
          const path = `/api/tx/${tx.txid}`;
          if (![path, `${path}/status`].includes(url.pathname)) return false;
          const status = mined ? tx.status : { confirmed: false };
          await route.fulfill({ json: url.pathname === path ? { ...tx, status } : status,
            headers: { 'access-control-allow-origin': '*' } });
          return true;
        },
      });
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript({ path: resolve(ROOT, 'node_modules/axe-core/axe.min.js') });
      if (width === 390) await page.addInitScript(() => localStorage.setItem('pp.theme', 'midnight'));
      await page.clock.setFixedTime(new Date('2026-12-19T12:00:00Z'));
      await page.goto(preview.url);
      await page.waitForSelector('.parcel-pass .primary');
      await page.waitForSelector('.truck-scene .parcel-link');
      await page.waitForSelector('.live-dot.live');
      await page.evaluate(() => document.fonts.ready);
      const elapsed = await page.evaluate(() => performance.now());
      console.log(`${width}px: interactive Depot with fixture data in ${Math.round(elapsed)}ms`);
      assert(elapsed < 3000, 'Fixture Depot took over three seconds');
      assert.equal(await page.evaluate(() => localStorage.getItem('pp.theme')), 'paper');
      assert.equal(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(247, 243, 232)');
      const truck = await page.locator('.main .truck-svg').boundingBox();
      assert(truck && Math.abs(truck.x + truck.width / 2 - width / 2) < 3);
      const cargo = page.locator('.parcel-link');
      assert(await cargo.count() > 1 && await cargo.count() <= (width === 390 ? 48 : 110));
      await page.waitForSelector('.hatch-pile');
      if (visual) await compare(page, `depot-${width}`);
      const parcel = cargo.nth(1);
      if (width === 390) await parcel.tap();
      else await parcel.hover();
      const label = await page.locator('.truck-scene .tooltip').boundingBox();
      const subtitle = await page.locator('.highway .main p').boundingBox();
      const road = await page.locator('.highway .viewport').boundingBox();
      assert(label && subtitle && road && label.y >= subtitle.y + subtitle.height, 'Parcel details cover the truck subtitle');
      assert(label.y + label.height <= road.y + road.height, 'Parcel details are cut off by the road');
      if (width === 1280) {
        await page.setViewportSize({ width: 2560, height: 800 });
        for (const hill of await page.locator('.sky .hill').all()) {
          const box = await hill.boundingBox();
          assert(box && box.x <= 0 && box.x + box.width >= 2560, 'Hills stop short of the window edge');
        }
        await page.setViewportSize({ width, height: 800 });
      }
      await parcel.blur();
      await page.mouse.move(0, 0);
      await inspect(page, 'depot');
      const driver = page.locator('.truck-scene .wave');
      await driver.focus();
      await driver.locator('.hand').waitFor();
      assert.equal(await driver.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
      await driver.blur();
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      for (const kind of ['wave', 'cat', 'shades']) {
        const spot = page.locator(`.highway button.${kind}`);
        if (width === 390) await spot.tap();
        else await spot.hover();
        await spot.locator('svg').waitFor();
        assert(await spot.evaluate(el => el.getAnimations({ subtree: true }).length > 0));
        if (capture) await spot.screenshot({ path: `test-results/${kind}-${width}.png`, animations: 'disabled' });
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.locator('.truck-scene').evaluate(el => el.scrollIntoView({ inline: 'center', block: 'nearest' }));
      const horn = page.locator('.truck-scene .horn');
      await horn.focus();
      assert.equal(await page.locator('.reward').count(), 0);
      if (width === 390) await horn.tap();
      else await horn.press('Enter');
      await page.waitForSelector('.gold .sparkles');
      const paint = page.locator('.reward button');
      await paint.click();
      assert.equal(await page.locator('.truck-scene.gold').count(), 0);
      await paint.click();
      assert.equal(await page.locator('.pizza-scooter').count(), 0);
      await page.clock.setFixedTime(new Date('2026-05-22T12:00:00Z'));
      await page.reload();
      await page.waitForSelector('.pizza-scooter');
      await page.waitForSelector('.gold .sparkles');
      await page.waitForSelector('.parcel-pass .primary');
      await inspect(page, 'gold');
      await page.clock.setFixedTime(new Date('2026-12-19T12:00:00Z'));
      await page.locator('.departures-jump').click();
      assert(await page.locator('.departures').evaluate(el => document.activeElement === el));
      assert.equal(await page.locator('.latest-grid a').first().getAttribute('href'), `#/truck/${f.blocks[0].height}`);
      assert.match(await page.locator('.queue-row').first().innerText(), /979,518/);
      assert.match(await page.locator('.halving-section').innerText(), /1,050,000/);
      await page.locator('.biggest-row').last().click();
      await page.waitForSelector('.biggest-row.current');
      await page.waitForSelector('.parcel-pass .primary');
      const next = page.locator('.parcel-link:not([aria-current])').first();
      const href = await next.getAttribute('href');
      await next.press('Enter');
      await page.locator(`.parcel-pass a[href="${href}"]`).waitFor();
      const slider = page.getByRole('slider');
      await slider.press('End');
      await page.locator('.filters button[aria-pressed=true]').filter({ hasText: 'Rushed' }).waitFor();
      assert(await page.locator('.parcel-link.dim').count() > 0);
      await page.locator('.filters button').first().click();
      assert.equal(await page.locator('.parcel-link.dim').count(), 0);
      await page.locator('.next button').click();
      await page.waitForSelector('.next .summary');
      await page.locator('.next button').click();
      await page.locator('.icon-btn').click();
      await page.locator('.settings-panel strong').filter({ hasText: '$100,000' }).waitFor();
      await page.getByRole('button', { name: '€ EUR' }).click();
      await page.locator('.settings-panel strong').filter({ hasText: '€90,000' }).waitFor();
      await page.locator('.settings-close').click();
      await slider.press('End');
      await page.getByText(/€2\.52 for a normal payment/).waitFor();
      await page.locator('.learn-toggle').click();
      await page.waitForSelector('.learn details[open] p');
      const searchId = '#site-search';
      await page.locator(searchId).fill(tx.txid);
      await page.locator(searchId).press('Enter');
      await page.waitForSelector('.learn details[open] p');
      await page.getByRole('button', { name: 'Pin parcel', exact: true }).click();
      await page.waitForSelector('.journey-step.current:first-child');
      mined = true;
      // Reconnect triggers a fresh status request within the transaction cache TTL.
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await page.waitForSelector('.journey-step.done:first-child');
      await inspect(page, 'parcel');
      await page.locator('.brand').click();
      await page.waitForSelector('.saved-parcels a');
      await page.reload();
      await page.waitForSelector('.saved-parcels a');
      await page.getByText(/€0\.25 for a normal payment/).waitFor();
      await page.getByRole('button', { name: /^Remove parcel/ }).click();
      await page.waitForSelector('.saved-parcels', { state: 'detached' });
      await page.goto(`${preview.url}#/address`);
      await page.waitForSelector('.examples a');
      await inspect(page, 'addresses');
      await page.locator('.examples a[href^="#/address/"]').click();
      await page.waitForSelector('.holdings-hero dl');
      await inspect(page, 'house');
      await page.goto(`${preview.url}#/address`);
      await page.locator('.examples a[href^="#/wallet/"]').click();
      await page.waitForSelector('.scan progress');
      assert.equal(await page.locator('.branches > div').count(), 4);
      await page.getByRole('button', { name: 'Stop scan' }).click();
      await page.waitForSelector('.scan', { state: 'detached' });
      await inspect(page, 'wallet');
      await page.goto(`${preview.url}#/story`);
      await page.waitForSelector('.story-card');
      const courier = page.locator('.courier').first();
      await courier.waitFor();
      assert.equal(await courier.evaluate(el => el.getAnimations().length), 0);
      await inspect(page, 'milestones');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForFunction(() => document.querySelector('.courier')!.getBoundingClientRect().top > 0);
      const start = await courier.evaluate(el => el.getBoundingClientRect().top);
      await page.waitForFunction(y => document.querySelector('.courier')!.getBoundingClientRect().top > y + 2, start);
      await page.getByRole('button', { name: 'Pause traffic' }).click();
      assert.equal(await courier.evaluate(el => getComputedStyle(el).animationPlayState), 'paused');
      await page.getByRole('button', { name: 'Resume traffic' }).click();
      await page.goto(`${preview.url}#/truck/0`);
      await page.locator('.genesis-newspaper blockquote').getByText(/Chancellor/).waitFor();
      assert.notEqual(await page.locator('.genesis-newspaper .fold').evaluate(el => getComputedStyle(el).animationName), 'none');
      await page.goto(`${preview.url}#/find?ts=${f.blocks[0].timestamp}&tz=UTC&name=${'W'.repeat(40)}`);
      await page.waitForSelector('.rewinding .minute-hand');
      assert.notEqual(await page.locator('.minute-hand').evaluate(el => getComputedStyle(el).animationName), 'none');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      assert.equal(await page.locator('.minute-hand').evaluate(el => el.getAnimations().length), 0);
      releaseLookup();
      await page.waitForSelector('.snapshot');
      assert.equal(await page.locator('.rewinding').count(), 0);
      const match = await page.locator('.match').boundingBox();
      const print = await page.locator('.keepsake').boundingBox();
      assert(match && print && (width === 390 ? match.y >= print.y + print.height : match.x + match.width <= print.x));
      await page.locator('.nearby summary').click();
      await page.waitForSelector('.neighbour.winner');
      await page.locator('.nearby summary').click();
      await page.locator('.snapshot summary').click();
      await page.locator('.snapshot').getByText('≈ €55,000').waitFor();
      await page.locator('.icon-btn').click();
      await page.getByRole('button', { name: '£ GBP' }).click();
      await page.locator('.settings-close').click();
      await page.locator('.snapshot').getByText('≈ £50,000').waitFor();
      await page.locator('.snapshot summary').click();
      await page.waitForSelector('.downloads button:enabled');
      for (const theme of ['parchment', 'airmail', 'sunny']) {
        await page.locator(`.themes label:has(input[value="${theme}"])`).click();
        await inspect(page, theme);
      }
      for (const [format, w, h] of [['Portrait', 900, 1200], ['Landscape', 1200, 675]] as const) {
        if (format === 'Landscape') await page.locator('.show-price input').uncheck();
        const download = page.waitForEvent('download');
        await page.getByRole('button', { name: new RegExp(`Download ${format}`, 'i') }).click();
        const bytes = readFileSync(await (await download).path());
        const ticket = PNG.sync.read(bytes);
        assert.deepEqual([ticket.width, ticket.height], [w, h]);
        if (capture) writeFileSync(`test-results/${format}-${width}.png`, bytes);
      }
      assert.deepEqual(errors, []);
      assert.deepEqual(unhandled, []);
      await context.close();
    }
    // Verify a cold offline reload, not just an already-rendered page.
    const context = await browser.newContext();
    await installFixtureRoutes(context);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    await page.goto(`${preview.url}#/truck/${f.blocks[0].height}`);
    await page.waitForSelector('.parcel-row');
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    const cached = await page.evaluate(async () => {
      const stores = await Promise.all((await caches.keys()).map(key => caches.open(key)));
      const requests = (await Promise.all(stores.map(store => store.keys()))).flat();
      return requests.map(r => r.url);
    });
    assert(cached.some(url => url.endsWith('/index.html')));
    assert(cached.every(url => url.startsWith(preview.url)), 'Only app assets belong in the shell cache');
    await context.unrouteAll();
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByText(/snapshot of a confirmed block/).waitFor();
    await page.waitForSelector('.parcel-row');
    await context.close();
    console.log('Experience, accessibility, ticket export and offline reload checks passed.');
  } finally {
    await browser.close();
    preview.stop();
  }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
