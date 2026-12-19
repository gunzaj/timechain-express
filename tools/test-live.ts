// Live behaviour test (spec sections 6B, 10, 12, 13 M6 and 14 item 15).
// Covers the real-time web app paths against mocked mempool.space data:
//   - WebSocket subscription payload and live dot states (green / amber / grey)
//   - new-block toast wording, duplicate suppression, departure + entrance
//     animation, halving countdown drop, tip refresh
//   - chime: off by default, never before a user gesture, three notes when On
//   - replay button and prefers-reduced-motion cross-fade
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
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      let announced: any[] = [];
      const { unhandled } = await installFixtureRoutes(context, {
        before: (route, u) => {
          if (u.pathname === '/api/v1/blocks' && announced.length > 0) {
            void route.fulfill({
              status: 200,
              headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' },
              body: JSON.stringify([...announced, ...f.blocks]),
            });
            return true;
          }
          return false;
        },
      });
      await context.addInitScript({ content: WS_AUDIO_INIT });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push('PAGEERR ' + e));
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push('CONSOLE ' + m.text());
      });

      await page.goto(preview.url + '#/', { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.truck-scene svg', { timeout: 15000 });
      await page.waitForSelector('.live-dot.live', { timeout: 10000 });
      await page.waitForTimeout(700);
      check('WebSocket connects and the live dot is green with "Live"', (await page.locator('.live-text').innerText()) === 'Live');

      const tracker = page.locator('#tracking-id');
      await tracker.fill('not a transaction');
      await tracker.press('Enter');
      check('invalid tracking IDs stay at the Depot with an inline error',
        (await tracker.getAttribute('aria-invalid')) === 'true' && page.url().endsWith('#/'));
      await page.locator('.depot-stage .segmented button').last().click();
      check('list view has no invisible departure action', await page.locator('.dispatch-footer button').count() === 0);
      await page.locator('.depot-stage .segmented button').first().click();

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

      const halvingBefore = (await page.locator('.halving-card').innerText()).replace(/\n+/g, ' | ');
      const numBefore = Number(((halvingBefore.match(/([\d,]+)\s*\|?\s*trucks until/i) ?? [])[1] ?? '').replace(/,/g, ''));
      check('halving card shows the trucks-until count', Number.isFinite(numBefore) && numBefore > 0, String(numBefore));

      const b1 = mkBlock(template, 979517, Math.floor(Date.now() / 1000), 'a'.repeat(64));
      announced = [b1];
      await page.evaluate((b) => (window as any).__wsList[0].emit({ block: b }), b1);
      await page.waitForSelector('.toast', { timeout: 3000 });
      const toastText = (await page.locator('.toast').innerText()).replace(/\n+/g, ' | ');
      check('toast reads "Truck #N just left with X parcels"', /Truck #979,517 just left with 1,234 parcels/.test(toastText), toastText);

      const leaving = await page.locator('.truck-anim.leaving').count();
      const animLeave = leaving
        ? await page.locator('.truck-anim.leaving').evaluate((el: any) => getComputedStyle(el).animationName)
        : 'missing';
      const puffs = await page.locator('.exhaust span').count();
      check(
        'departure animation runs with wheel spin and exhaust puffs',
        leaving === 1 && animLeave !== 'none' && puffs === 3,
        `anim=${animLeave} puffs=${puffs}`,
      );

      await page.waitForSelector('.truck-anim.entering', { timeout: 4000 });
      const animEnter = await page.locator('.truck-anim.entering').evaluate((el: any) => getComputedStyle(el).animationName);
      check('new truck slides in after the old one leaves', animEnter !== 'none' && animEnter !== animLeave, `leave=${animLeave} enter=${animEnter}`);
      await page.waitForFunction(() => !document.querySelector('.truck-anim.leaving, .truck-anim.entering'), undefined, { timeout: 4000 });
      check('animation returns to idle', true);

      const freqsOff = await page.evaluate(() => (window as any).__audio.freqs);
      check('chime stays silent when the setting is Off', freqsOff.length === 0, JSON.stringify(freqsOff));

      await page.waitForTimeout(900);
      const halvingAfter = (await page.locator('.halving-card').innerText()).replace(/\n+/g, ' | ');
      const numAfter = Number(((halvingAfter.match(/([\d,]+)\s*\|?\s*trucks until/i) ?? [])[1] ?? '').replace(/,/g, ''));
      check('halving trucks-until drops by exactly one', numAfter === numBefore - 1, `${numBefore} -> ${numAfter}`);
      check('tip and latest trucks update to 979,517', (await page.locator('main').innerText()).includes('979,517'));

      await page.locator('.toast-close').click();
      await page.waitForSelector('.toast', { state: 'detached', timeout: 2000 });
      await page.evaluate((b) => (window as any).__wsList[0].emit({ block: b }), b1);
      await page.waitForTimeout(400);
      check('a repeated block event does not toast twice', (await page.locator('.toast').count()) === 0);

      // Turning chime On in Settings (after the click gesture) enables three notes.
      await page.locator('button[aria-label="Settings"]').click();
      await page.waitForSelector('.settings-panel', { timeout: 3000 });
      await page.locator('[data-theme-choice="midnight"]').click();
      check('Midnight changes the page palette and depot scene',
        await page.locator('html[data-theme="midnight"] .truck-svg.night').count() === 1);
      await page.locator('.settings-panel button', { hasText: /^On$/ }).click();
      await page.locator('.settings-close').click();
      await page.waitForSelector('.settings-panel', { state: 'detached', timeout: 2000 });
      const b2 = mkBlock(template, 979518, Math.floor(Date.now() / 1000), 'b'.repeat(64));
      announced = [b2, b1];
      await page.evaluate((b) => (window as any).__wsList[0].emit({ block: b }), b2);
      await page.waitForSelector('.toast', { timeout: 3000 });
      const freqsOn: number[] = await page.evaluate(() => (window as any).__audio.freqs);
      check(
        'chime On plays three soft sine notes after a gesture',
        freqsOn.length === 3 && Math.abs(freqsOn[0] - 587.33) < 0.1 && Math.abs(freqsOn[2] - 880) < 0.1,
        JSON.stringify(freqsOn),
      );

      await page.waitForFunction(() => !document.querySelector('.truck-anim.leaving, .truck-anim.entering'), undefined, { timeout: 4000 });
      await page.locator('button', { hasText: 'Watch a truck leave' }).click();
      await page.waitForSelector('.truck-anim.leaving', { timeout: 1500 });
      const replayAnim = await page.locator('.truck-anim.leaving').evaluate((el: any) => getComputedStyle(el).animationName);
      check('the replay button runs the departure animation', replayAnim !== 'none', replayAnim);
      await page.waitForFunction(() => !document.querySelector('.truck-anim.leaving, .truck-anim.entering'), undefined, { timeout: 4000 });

      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.locator('button', { hasText: 'Watch a truck leave' }).click();
      await page.waitForSelector('.truck-anim.leaving', { timeout: 1500 });
      const rmAnim = await page.locator('.truck-anim.leaving').evaluate((el: any) => getComputedStyle(el).animationName);
      const rmExhaust = await page.locator('.exhaust').evaluate((el: any) => getComputedStyle(el).display);
      check('reduced motion cross-fades instead of sliding and hides exhaust', rmAnim === 'fade-out' && rmExhaust === 'none', `anim=${rmAnim} exhaust=${rmExhaust}`);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.waitForFunction(() => !document.querySelector('.truck-anim.leaving, .truck-anim.entering'), undefined, { timeout: 4000 });

      const txid = Object.keys(f.txs)[0];
      await tracker.fill(` ${txid.toUpperCase()} `);
      await tracker.press('Enter');
      await page.waitForURL(`**/#/tx/${txid}`);
      await page.waitForSelector('.tile-grid .tile');
      check('tracking opens the matching transaction after trimming and normalizing', page.url().endsWith(txid));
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
      await page.waitForSelector('.truck-scene svg', { timeout: 10000 });
      check(
        'WS down while polling works shows amber "Polling" and keeps content',
        (await page.locator('.live-text').innerText()) === 'Polling' && (await page.locator('.truck-scene svg').count()) >= 1,
      );

      failAll = true;
      await page.evaluate(() => (window as any).__wsList[(window as any).__wsList.length - 1].fail());
      await page.waitForSelector('.live-dot.offline', { timeout: 8000 }).catch(() => null);
      const offlineDot = await page.locator('.live-dot.offline').count();
      const offlineText = await page.locator('.live-text').innerText();
      check('WS down and requests failing shows grey "Offline"', offlineDot === 1 && offlineText === 'Offline', `dot=${offlineDot} text=${offlineText}`);
      check('content stays on screen while offline', (await page.locator('.truck-scene svg').count()) >= 1);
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
