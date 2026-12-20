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
        viewport: { width, height: width === 390 ? 844 : 900 },
        timezoneId: 'UTC', reducedMotion: 'reduce', serviceWorkers: 'block',
      });
      const tx = Object.values(f.txs).find((t: any) =>
        t.status?.block_hash === f.blocks[0].id && !t.vin[0].is_coinbase) as any;
      let mined = false;
      const { unhandled } = await installFixtureRoutes(context, {
        before: async (route, url) => {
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
      await page.waitForSelector('.planner .saving');
      await page.waitForSelector('.truck-scene .parcel-link');
      await page.waitForSelector('.live-dot.live');
      await page.evaluate(() => document.fonts.ready);
      const elapsed = await page.evaluate(() => performance.now());
      console.log(`${width}px: interactive Depot with fixture data in ${Math.round(elapsed)}ms`);
      assert(elapsed < 3000, 'Fixture Depot took over three seconds');
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (visual) await compare(page, `depot-${width}`);
      await audit(page);
      await page.locator('.icon-btn').click();
      await page.locator('.settings-panel strong').filter({ hasText: '$100,000' }).waitFor();
      await page.getByRole('button', { name: '€ EUR' }).click();
      await page.locator('.settings-panel strong').filter({ hasText: '€90,000' }).waitFor();
      await page.locator('.settings-close').click();
      await page.locator('#fee-size').fill('200');
      assert.match(await page.locator('.tier dd').first().innerText(), /€0\.72[\s\S]*800/);
      await page.locator('#fee-size').fill('0');
      await page.waitForSelector('#fee-error');
      await page.locator('.learn-toggle').click();
      await page.waitForSelector('.learn details[open] p');
      await page.locator('.depot-road button[aria-haspopup]').click();
      await page.waitForSelector('.depot-road dialog[open] svg');
      await page.keyboard.press('Escape');
      await page.waitForSelector('.depot-road dialog', { state: 'hidden' });
      const searchId = width === 390 ? '#tracking-id' : '#site-search';
      await page.locator(searchId).fill(tx.txid);
      await page.locator(searchId).press('Enter');
      await page.waitForSelector('.learn details[open] p');
      await page.getByRole('button', { name: 'Pin parcel', exact: true }).click();
      await page.waitForSelector('.journey-step.current:first-child');
      mined = true;
      // Reconnect triggers a fresh status request within the transaction cache TTL.
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await page.waitForSelector('.journey-step.done:first-child');
      await page.locator('.brand').click();
      await page.waitForSelector('.saved-parcels a');
      await page.reload();
      await page.waitForSelector('.saved-parcels a');
      await page.locator('.tier dd').first().filter({ hasText: '€0.50' }).waitFor();
      await page.getByRole('button', { name: /^Remove parcel/ }).click();
      await page.waitForSelector('.saved-parcels', { state: 'detached' });
      await page.goto(`${preview.url}#/find?ts=${f.blocks[0].timestamp}&tz=UTC&name=Birthday`);
      await page.waitForSelector('.snapshot');
      await page.locator('.snapshot').getByText('≈ €55,000').waitFor();
      await page.locator('.icon-btn').click();
      await page.getByRole('button', { name: '£ GBP' }).click();
      await page.locator('.settings-close').click();
      await page.locator('.snapshot').getByText('≈ £50,000').waitFor();
      const download = page.waitForEvent('download');
      await page.getByRole('button', { name: /Download ticket/ }).click();
      const ticket = PNG.sync.read(readFileSync(await (await download).path()));
      assert.deepEqual([ticket.width, ticket.height], [900, 1200]);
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
