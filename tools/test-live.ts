// Live behaviour test (spec sections 6B, 10, 12, 13 M6 and 14 item 15).
// Covers the real-time web app paths against mocked mempool.space data:
//   - WebSocket subscription payload and live dot states (green / amber / grey)
//   - new-block toast wording, duplicate suppression, departure + entrance
//     animation, halving countdown drop, tip refresh
//   - chime: off by default, never before a user gesture, three notes when On
//   - light-only theme migration and prefers-reduced-motion cross-fade
//   - example-data fallback banner and Find my block refusal
import { installFixtureRoutes, loadFixtureData } from './_mock';
import { launchBrowser, startPreview } from './_preview';

let failures = 0;

function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

// Controllable WebSocket + fake AudioContext injected after _mock's init script.
const WS_AUDIO_INIT = `(() => {
  window.__wsList = [];
  window.__audio = { freqs: [], contexts: 0 };
  class FakeOsc {
    constructor() {
      this.type = '';
      this.frequency = { setValueAtTime: (f) => window.__audio.freqs.push(f) };
    }
    connect() {} start() {} stop() {}
  }
  class FakeGain {
    constructor() { this.gain = { setValueAtTime() {}, exponentialRampToValueAtTime() {} }; }
    connect() {}
  }
  class FakeAC {
    constructor() { window.__audio.contexts++; this.state = 'running'; this.currentTime = 0; this.destination = {}; }
    createOscillator() { return new FakeOsc(); }
    createGain() { return new FakeGain(); }
    resume() { return Promise.resolve(); }
  }
  window.AudioContext = FakeAC;
  class CtlWS {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      window.__wsList.push(this);
      setTimeout(() => {
        if (this.readyState !== 0) return;
        if (window.__wsAutoOpen !== false) {
          this.readyState = 1;
          if (typeof this.onopen === 'function') this.onopen({});
        } else {
          this.readyState = 3;
          if (typeof this.onerror === 'function') this.onerror({});
          if (typeof this.onclose === 'function') this.onclose({});
        }
      }, 10);
    }
    emit(obj) { if (typeof this.onmessage === 'function') this.onmessage({ data: JSON.stringify(obj) }); }
    fail() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      if (typeof this.onerror === 'function') this.onerror({});
      if (typeof this.onclose === 'function') this.onclose({});
    }
    send(d) { this.sent.push(String(d)); }
    close() {
      if (this.readyState === 3) return;
      this.readyState = 3;
      if (typeof this.onclose === 'function') this.onclose({});
    }
    addEventListener() {} removeEventListener() {}
  }
  CtlWS.CONNECTING = 0; CtlWS.OPEN = 1; CtlWS.CLOSING = 2; CtlWS.CLOSED = 3;
  window.WebSocket = CtlWS;
})();`;

function mkBlock(template: any, height: number, timestamp: number, id: string): any {
  return {
    ...JSON.parse(JSON.stringify(template)),
    id,
    height,
    timestamp,
    tx_count: 1234,
    extras: { medianFee: 2, totalFees: 1000 },
  };
}

function featuredTxid(block: { id: string }): string {
  return `${block.id.slice(1)}0`;
}

async function main(): Promise<void> {
  const f = await loadFixtureData();
  const template = f.blocks[f.blocks.length - 1];
  const preview = await startPreview();
  const browser = await launchBrowser();

  try {
    // -----------------------------------------------------------------------
    // 1. Live WebSocket, new block, animation, chime toggle, reduced motion
    // -----------------------------------------------------------------------
    console.log('New block, toast, animation and chime');
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: 'dark' });
      await context.addInitScript(() => localStorage.setItem('pp.theme', 'midnight'));
      let announced: any[] = [];
      const { unhandled } = await installFixtureRoutes(context, {
        before: async (route, u) => {
          if (!announced.length) return false;
          // The Depot now requests confirmed cargo and a featured transaction
          // for each new tip, not just the projected mempool.
          const block = announced.find((b) => u.pathname === `/api/v1/block/${b.id}/summary` ||
            u.pathname === `/api/tx/${featuredTxid(b)}`);
          const headers = { 'access-control-allow-origin': '*' };
          if (u.pathname === '/api/v1/blocks') {
            await route.fulfill({ headers, json: [...announced, ...f.blocks] });
          } else if (block) {
            const txid = featuredTxid(block);
            const tx = f.txs[Object.keys(f.txs)[0]];
            const status = { confirmed: true, block_hash: block.id, block_height: block.height, block_time: block.timestamp };
            const json = u.pathname.endsWith('/summary')
              ? [
                  { txid: `${block.id.slice(1)}1`, vsize: 200, fee: 0 },
                  { txid, vsize: Math.ceil(tx.weight / 4), fee: tx.fee },
                ]
              : { ...tx, txid, status };
            await route.fulfill({ headers, json });
          } else return false;
          return true;
        },
      });
      await context.addInitScript({ content: WS_AUDIO_INIT });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push('PAGEERR ' + e));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push('CONSOLE ' + m.text());
      });

      const readCountdown = async () => {
        const count = page.locator('.halving-card .facts > p > strong');
        await count.waitFor({ timeout: 10000 });
        return Number((await count.innerText()).replace(/,/g, ''));
      };
      await page.goto(preview.url + '#/story', { waitUntil: 'domcontentloaded' });
      const numBefore = await readCountdown();
      check('Milestones shows the exact trucks-until count', numBefore === 1_050_000 - f.blocks[0].height, String(numBefore));
      await page.locator('header .brand').click();
      await page.waitForSelector('.truck-svg .parcel-rect', { timeout: 15000 });
      await page.waitForSelector('.live-dot.live', { timeout: 10000 });
      await page.waitForTimeout(700);
      const status = page.locator('header .live-wrap');
      check('WebSocket connects and the live dot is green with an accessible Live label',
        await status.getAttribute('aria-label') === 'Live connection: live' &&
        await page.locator('.live-dot.live').evaluate((dot) => getComputedStyle(dot).backgroundColor === 'rgb(47, 122, 77)'));
      const palette = await page.evaluate(() => ({
        saved: localStorage.getItem('pp.theme'),
        chrome: document.querySelector('meta[name="theme-color"]')?.getAttribute('content')?.toLowerCase(),
        paper: getComputedStyle(document.body).backgroundColor,
        sky: getComputedStyle(document.querySelector('.highway .viewport')!).backgroundImage,
      }));
      check('legacy midnight becomes sunlit paper even with a dark OS preference',
        palette.saved === 'paper' && palette.chrome === '#f7f3e8' && palette.paper === 'rgb(247, 243, 232)' &&
        palette.sky.includes('rgb(230, 240, 236)') && palette.sky.includes('rgb(239, 244, 238)'),
        JSON.stringify(palette));

      const tracker = page.locator('#site-search');
      await tracker.fill('not a transaction');
      await tracker.press('Enter');
      check('invalid tracking IDs stay at the Depot with an inline error',
        (await tracker.getAttribute('aria-invalid')) === 'true' && page.url().endsWith('#/'));
      await tracker.fill('');
      await tracker.press('Escape');
      await page.getByRole('button', { name: 'List view', exact: true }).click();
      const rows = page.locator('main tbody tr');
      const txCount = Object.values(f.txs).filter((tx: any) => tx.status?.block_hash === f.blocks[0].id).length;
      check('list view replaces the road and its actions with real parcels',
        await rows.count() === txCount && await page.locator('.highway').count() === 0);
      const selected = await rows.first().locator('button').getAttribute('title');
      await page.getByRole('searchbox', { name: 'Search by transaction ID' }).fill(selected!);
      check('list search finds exactly the requested transaction',
        await rows.count() === 1 && await rows.first().locator('button').getAttribute('title') === selected);
      await page.getByRole('button', { name: 'Truck view', exact: true }).click();
      await page.waitForSelector('.truck-svg .parcel-rect');

      const sent: string[] = await page.evaluate(() => (window as any).__wsList.flatMap((w: any) => w.sent));
      const want = sent.map((s) => JSON.parse(s)).find((m: any) => m.action === 'want');
      check(
        'WS wants blocks, mempool-blocks, stats and projected-block-transactions',
        !!want && ['blocks', 'mempool-blocks', 'stats', 'projected-block-transactions'].every((k) => want.data.includes(k)),
        sent.join(' ; ').slice(0, 180),
      );
      check(
        'WS asks to track mempool block 0 (Depot only)',
        sent.some((s) => s.replace(/\s+/g, '').includes('"track-mempool-block":0')),
      );

      const b1 = mkBlock(template, 979517, Math.floor(Date.now() / 1000), 'a'.repeat(64));
      announced = [b1];
      await page.evaluate((b) => (window as any).__wsList.at(-1).emit({ block: b }), b1);
      await page.waitForSelector('.toast', { timeout: 3000 });
      const toastText = (await page.locator('.toast').innerText()).replace(/\n+/g, ' | ');
      check('toast reads "Truck #N just left with X parcels"', /Truck #979,517 just left with 1,234 parcels/.test(toastText), toastText);

      const leaving = await page.locator('.truck-anim.leaving').count();
      const animLeave = leaving
        ? await page.locator('.truck-anim.leaving').evaluate((el: any) => getComputedStyle(el).animationName)
        : 'missing';
      const puffs = await page.locator('.exhaust span').count();
      check('a new block brings two cheering birds and confetti',
        await page.locator('.block-cheer .bird').count() === 2 &&
        await page.locator('.block-cheer .confetti').evaluate(el => el.getAnimations().length > 0));
      check(
        'departure animation runs with wheel spin and exhaust puffs',
        leaving === 1 && animLeave !== 'none' && puffs === 3 &&
          await page.locator('.truck-anim .wheel').first().evaluate(el => getComputedStyle(el).animationName !== 'none'),
        `anim=${animLeave} puffs=${puffs}`,
      );

      await page.waitForSelector('.truck-anim.entering', { timeout: 4000 });
      const animEnter = await page.locator('.truck-anim.entering').evaluate((el: any) => getComputedStyle(el).animationName);
      check('new truck slides in after the old one leaves', animEnter !== 'none' && animEnter !== animLeave, `leave=${animLeave} enter=${animEnter}`);
      await page.waitForFunction(() => !document.querySelector('.truck-anim.leaving, .truck-anim.entering'), undefined, { timeout: 4000 });
      check('animation returns to idle', true);

      const freqsOff = await page.evaluate(() => (window as any).__audio.freqs);
      check('chime stays silent when the setting is Off', freqsOff.length === 0, JSON.stringify(freqsOff));

      await page.locator(`.parcel-pass .actions a[href="#/tx/${featuredTxid(b1)}"]`).waitFor({ timeout: 3000 });
      check('the main truck updates to 979,517 and the former tip joins the convoy',
        (await page.locator('main h1').innerText()).includes('979,517') &&
        await page.locator('.convoy a').first().getAttribute('href') === '#/truck/979516');

      await page.locator('.toast-close').click();
      await page.waitForSelector('.toast', { state: 'detached', timeout: 2000 });
      await page.evaluate((b) => (window as any).__wsList.at(-1).emit({ block: b }), b1);
      await page.waitForTimeout(400);
      check('a repeated block event does not toast twice', (await page.locator('.toast').count()) === 0);

      await page.locator('header nav a[href="#/story"]').click();
      const numAfter = await readCountdown();
      check('halving trucks-until drops by exactly one', numAfter === numBefore - 1, `${numBefore} -> ${numAfter}`);
      await page.locator('header .brand').click();
      await page.waitForSelector('.live-dot.live', { timeout: 10000 });
      await page.waitForSelector('.truck-svg', { timeout: 10000 });

      // Turning chime On in Settings (after the click gesture) enables three notes.
      await page.locator('header .icon-btn[aria-label="Settings"]').click();
      await page.waitForSelector('.settings-panel', { timeout: 3000 });
      check('Settings has no theme choices', await page.locator('.settings-panel [data-theme-choice]').count() === 0);
      await page.getByRole('group', { name: 'New truck chime' }).getByRole('button', { name: 'On', exact: true }).click();
      await page.locator('.settings-close').click();
      await page.waitForSelector('.settings-panel', { state: 'detached', timeout: 2000 });
      const b2 = mkBlock(template, 979518, Math.floor(Date.now() / 1000), 'b'.repeat(64));
      announced = [b2, b1];
      await page.evaluate((b) => (window as any).__wsList.at(-1).emit({ block: b }), b2);
      await page.waitForSelector('.toast', { timeout: 3000 });
      const freqsOn: number[] = await page.evaluate(() => (window as any).__audio.freqs);
      check(
        'chime On plays three soft sine notes after a gesture',
        freqsOn.length === 3 && Math.abs(freqsOn[0] - 587.33) < 0.1 && Math.abs(freqsOn[2] - 880) < 0.1,
        JSON.stringify(freqsOn),
      );

      await page.waitForFunction(() => !document.querySelector('.truck-anim.leaving, .truck-anim.entering'), undefined, { timeout: 4000 });

      await page.emulateMedia({ reducedMotion: 'reduce' });
      check('reduced motion stops the loading parcel',
        await page.locator('.highway .loading-box').evaluate((el) => getComputedStyle(el).animationName === 'none'));
      const b3 = mkBlock(template, 979519, Math.floor(Date.now() / 1000), 'c'.repeat(64));
      announced = [b3, b2, b1];
      await page.evaluate((b) => (window as any).__wsList.at(-1).emit({ block: b }), b3);
      await page.locator('main h1').filter({ hasText: '979,519' }).waitFor({ timeout: 1500 });
      const rmAnim = await page.locator('.truck-anim').evaluate(el => getComputedStyle(el).animationName);
      check('reduced motion updates the truck without sliding or exhaust',
        rmAnim === 'none' && await page.locator('.exhaust').count() === 0);
      check('reduced motion keeps the birds and confetti still',
        await page.locator('.block-cheer').evaluate(el => !el.getAnimations({ subtree: true }).length));
      const horn = page.locator('.truck-scene .horn');
      await horn.hover();
      const beforeHonk = await page.evaluate(() => (window as any).__audio.freqs.length);
      await horn.click();
      const notes = await page.evaluate(() => (window as any).__audio.freqs.slice(-3));
      check('only pressing the headlight sounds the horn',
        beforeHonk === 6 && notes.join(',') === '330,415,494', JSON.stringify(notes));
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForFunction(() => !document.querySelector('.truck-anim.leaving, .truck-anim.entering'), undefined, { timeout: 4000 });

      const txid = Object.keys(f.txs)[0];
      await tracker.fill(` ${txid.toUpperCase()} `);
      await tracker.press('Enter');
      await page.waitForURL(`**/#/tx/${txid}`);
      await page.waitForSelector('.parcel-pass.expanded .tile-grid .tile');
      check('tracking opens the matching transaction after trimming and normalizing',
        page.url().endsWith(txid) && (await page.locator('.parcel-pass .id').innerText()).includes(txid));
      check('no page or console errors during the live flow', errors.length === 0, errors.slice(0, 4).join(' || '));
      check('all mocked endpoints were handled', unhandled.length === 0, unhandled.slice(0, 4).join(', '));
      await context.close();
    }

    // -----------------------------------------------------------------------
    // 2. Chime saved On but no gesture yet -> nothing plays, no context created
    // -----------------------------------------------------------------------
    console.log('\nChime never autoplays before a gesture');
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await installFixtureRoutes(context);
      await context.addInitScript({ content: `try { localStorage.setItem('pp.sound', '1'); } catch {}` + WS_AUDIO_INIT });
      const page = await context.newPage();
      await page.goto(preview.url + '#/', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.live-dot.live', { timeout: 10000 });
      await page.waitForTimeout(700);
      const b1 = mkBlock(template, 979517, Math.floor(Date.now() / 1000), 'c'.repeat(64));
      await page.evaluate((b) => (window as any).__wsList[0].emit({ block: b }), b1);
      await page.waitForSelector('.toast', { timeout: 3000 });
      const audio = await page.evaluate(() => (window as any).__audio);
      check('chime does not play and no AudioContext is made before a gesture', audio.freqs.length === 0 && audio.contexts === 0, JSON.stringify(audio));
      await context.close();
    }

    // -----------------------------------------------------------------------
    // 3. WebSocket down with polling -> amber; then requests fail -> grey
    // -----------------------------------------------------------------------
    console.log('\nPolling and offline dot states');
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      let failAll = false;
      await installFixtureRoutes(context, {
        before: (route, _u) => {
          if (failAll) {
            void route.abort('failed');
            return true;
          }
          return false;
        },
      });
      await context.addInitScript({ content: `window.__wsAutoOpen = false;` + WS_AUDIO_INIT });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on('pageerror', (e) => pageErrors.push(String(e)));

      await page.goto(preview.url + '#/', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.live-dot.polling', { timeout: 10000 });
      await page.waitForSelector('.truck-svg .parcel-rect', { timeout: 10000 });
      const status = page.locator('header .live-wrap');
      check(
        'WS down while polling works shows amber "Polling" and keeps content',
        await status.getAttribute('aria-label') === 'Live connection: polling' &&
        await page.locator('.live-dot.polling').evaluate((dot) => getComputedStyle(dot).backgroundColor === 'rgb(224, 161, 26)'),
      );

      failAll = true;
      await page.evaluate(() => (window as any).__wsList[(window as any).__wsList.length - 1].fail());
      await page.waitForSelector('.live-dot.offline', { timeout: 8000 }).catch(() => null);
      const offlineDot = await page.locator('.live-dot.offline').count();
      const offlineText = await status.getAttribute('aria-label');
      check('WS down and requests failing shows grey "Offline"', offlineDot === 1 && offlineText === 'Live connection: offline' &&
        await page.locator('.live-dot.offline').evaluate((dot) => getComputedStyle(dot).backgroundColor === 'rgb(154, 163, 173)'),
        `dot=${offlineDot} text=${offlineText}`);
      check('content and cached fee rates stay on screen while offline',
        (await page.locator('.truck-svg .parcel-rect').count()) > 1 && await page.getByText('Estimated from cached rates').isVisible());
      check('example banner does not appear while content is loaded', (await page.locator('.example-banner').count()) === 0);
      check('no page errors in polling or offline state', pageErrors.length === 0, pageErrors.slice(0, 2).join(' || '));
      await context.close();
    }

    // -----------------------------------------------------------------------
    // 4. Live data cannot load at all -> yellow Example data banner; Find refuses
    // -----------------------------------------------------------------------
    console.log('\nExample-data fallback');
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      await installFixtureRoutes(context, {
        before: (route) => {
          void route.abort('failed');
          return true;
        },
      });
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on('pageerror', (e) => pageErrors.push(String(e)));
      await page.goto(preview.url + '#/', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.example-banner', { timeout: 20000 });
      const banner = (await page.locator('.example-banner').innerText()).replace(/\n+/g, ' | ');
      check('loud yellow "Example data" banner is shown', /Example data/.test(banner), banner.slice(0, 140));
      await page.waitForSelector('.truck-scene svg', { timeout: 10000 });
      check('example data still fills the Depot', (await page.locator('.truck-scene svg').count()) >= 1);
      check('live dot shows Offline in example mode', (await page.locator('.live-text').innerText()) === 'Offline');

      await page.evaluate(() => {
        location.hash = '#/find';
      });
      await page.waitForSelector('.refusal', { timeout: 10000 });
      const refusal = (await page.locator('.refusal').innerText()).replace(/\n+/g, ' | ');
      check('Find my block refuses to answer in example mode', /needs live block data/i.test(refusal), refusal.slice(0, 140));
      check('Find hides the lookup form while in example mode', (await page.locator('.find-form').count()) === 0);
      check('no page errors in example mode', pageErrors.length === 0, pageErrors.slice(0, 2).join(' || '));
      await context.close();
    }
  } finally {
    await browser.close();
    preview.stop();
  }

  if (failures > 0) {
    console.error(`\n${failures} live behaviour check(s) failed.`);
    process.exit(1);
  }
  console.log('\nAll live behaviour checks passed.');
}

main().catch((err) => {
  console.error('test-live failed:', err);
  process.exit(1);
});
