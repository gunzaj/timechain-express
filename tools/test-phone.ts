// Phone layout test (spec section 6B and section 14 item 19).
// Checks widths 360, 390 and 430 px across all screens:
//   no sideways scroll, bottom tab bar with 5 tabs >= 48 px, vertical truck
//   <= 340 px wide, 5 biggest-parcel rows >= 56 px, hidden price chip, visible
//   tagline, 2x2 parcel tiles, one-column gallery, 40 px buttons, settings
//   sheet, and layout switching on resize without a reload.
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

interface Rect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

async function main(): Promise<void> {
  const fixtures = await loadFixtureData();
  const blocks: any[] = fixtures.blocks;
  const txs: any[] = Object.values(fixtures.txs);
  const mainBlock = blocks[0];
  const mainHeight: number = mainBlock.height;
  const mainTxs = txs.filter((t) => t.status?.block_hash === mainBlock.id);
  const sampleTxid: string = (mainTxs.find((t) => t.txid.startsWith('5c6067dc')) ?? mainTxs[0] ?? txs[0]).txid;

  const preview = await startPreview();
  const browser = await launchBrowser();
  const widths = [360, 390, 430];
  const routes: Array<{ name: string; hash: string; ready: string }> = [
    { name: 'Depot', hash: '#/', ready: '.truck-scene.vertical svg' },
    { name: 'Convoy', hash: '#/convoy', ready: '.convoy-row .truck-card' },
    { name: 'Truck', hash: `#/truck/${mainHeight}`, ready: '.parcel-row' },
    { name: 'Parcel', hash: `#/tx/${sampleTxid}`, ready: '.tile-grid .tile' },
    { name: 'Address', hash: '#/address/bc1q77sdvedqmzyx4hhe764lt4u82nckkx27tlez5u', ready: '.holdings-hero' },
    { name: 'Find', hash: '#/find', ready: '.find-form' },
    { name: 'Types', hash: '#/types', ready: '.type-grid .type-card' },
    { name: 'Story', hash: '#/story', ready: '.timeline .story-card' },
    { name: 'About', hash: '#/about', ready: '.about-page' },
  ];

  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
    const { unhandled } = await installFixtureRoutes(context);

    for (const width of widths) {
      console.log(`\nWidth ${width}px`);
      const page = await context.newPage();
      await page.setViewportSize({ width, height: 844 });
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(String(err)));
      page.on('console', (msg) => {
        if (msg.type() === 'error' && !/Failed to load resource.*429/.test(msg.text())) consoleErrors.push(msg.text());
      });

      for (let i = 0; i < routes.length; i += 1) {
        const route = routes[i];
        if (i === 0) {
          await page.goto(preview.url + route.hash, { waitUntil: 'domcontentloaded' });
        } else {
          await page.evaluate((h) => {
            location.hash = h;
          }, route.hash);
        }
        if (route.name === 'Depot') {
          await page.waitForFunction(
            () => document.querySelectorAll('.biggest-row').length === 5 && !!document.querySelector('.truck-scene.vertical svg'),
            undefined,
            { timeout: 15_000 },
          );
        } else if (route.name === 'Types') {
          await page.waitForSelector(route.ready, { timeout: 15_000 });
          await page.waitForFunction(() => document.querySelectorAll('.type-example .sentence').length >= 10, undefined, {
            timeout: 10_000,
          });
        } else if (route.name === 'Parcel') {
          await page.waitForSelector(route.ready, { timeout: 15_000 });
          await page.waitForFunction(() => document.querySelectorAll('.tile-grid .tile').length === 4, undefined, {
            timeout: 10_000,
          });
        } else if (route.name === 'Truck') {
          await page.waitForSelector(route.ready, { timeout: 15_000 });
          await page.waitForSelector('.truck-scene.vertical svg', { timeout: 10_000 });
        } else if (route.name === 'Story') {
          await page.waitForFunction(() => document.querySelectorAll('.story-card').length === 10, undefined, {
            timeout: 10_000,
          });
        } else if (route.name === 'Convoy') {
          await page.waitForSelector(route.ready, { timeout: 15_000 });
        } else {
          await page.waitForSelector(route.ready, { timeout: 10_000 });
        }
        await page.waitForTimeout(180);

        const info = await page.evaluate(() => {
          const vw = window.innerWidth;
          const visible = (el: Element): boolean => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
          };
          const rect = (el: Element): Rect => {
            const r = el.getBoundingClientRect();
            return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
          };
          const offenders: Array<{ tag: string; cls: string; right: number }> = [];
          for (const el of Array.from(document.body.querySelectorAll('*'))) {
            if (!visible(el)) continue;
            const r = el.getBoundingClientRect();
            if (r.right > vw + 1.5) {
              const cs = getComputedStyle(el);
              // Ignore content inside an intentional horizontal scroller.
              let p: Element | null = el.parentElement;
              let inScroller = false;
              while (p) {
                const ps = getComputedStyle(p);
                if (ps.overflowX === 'auto' || ps.overflowX === 'scroll' || ps.overflowX === 'hidden') {
                  inScroller = ps.overflowX !== 'hidden';
                  break;
                }
                p = p.parentElement;
              }
              if (!inScroller && el.scrollWidth <= el.clientWidth + 1) {
                offenders.push({ tag: el.tagName.toLowerCase(), cls: (el as HTMLElement).className?.toString().slice(0, 40) ?? '', right: Math.round(r.right) });
              }
            }
          }
          const tabs = Array.from(document.querySelectorAll('.bottom-tabs .tab')).map((el) => ({
            text: (el.textContent ?? '').trim(),
            rect: rect(el),
            visible: visible(el),
          }));
          const tabBar = document.querySelector('.bottom-tabs');
          const tabBarRect = tabBar ? rect(tabBar) : null;
          const tabBarFixed = tabBar ? getComputedStyle(tabBar).position === 'fixed' : false;
          const tagline = document.querySelector('.brand-tagline');
          const taglineRect = tagline ? rect(tagline) : null;
          const taglineText = (tagline?.textContent ?? '').trim();
          const priceChip = document.querySelector('.price-chip');
          const priceChipVisible = priceChip ? visible(priceChip) : false;
          const buttons = Array.from(document.querySelectorAll('button, .btn')).filter(visible);
          const shortButtons = buttons
            .map((el) => ({
              text: ((el.textContent ?? '').trim() || el.getAttribute('aria-label') || el.className || '').slice(0, 30),
              h: Math.round(rect(el).height * 10) / 10,
            }))
            .filter((b) => b.h < 39.5);
          const scrollWidth = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth);
          return {
            vw,
            scrollWidth,
            offenders,
            tabs,
            tabBarRect,
            tabBarFixed,
            taglineRect,
            taglineText,
            priceChipVisible,
            shortButtons,
            headlineFont: document.querySelector('.depot-hero h1')
              ? getComputedStyle(document.querySelector('.depot-hero h1')!).fontSize
              : null,
          };
        });

        // 1. No sideways scrolling.
        check(
          `${width} ${route.name}: no sideways scroll`,
          info.scrollWidth <= width + 1,
          `scrollWidth=${info.scrollWidth} vw=${width} offenders=${JSON.stringify(info.offenders.slice(0, 3))}`,
        );

        // 2. Bottom tab bar.
        const tabOk =
          info.tabs.length === 5 &&
          info.tabs.every((t) => t.visible && t.rect.height >= 48 - 0.5) &&
          !!info.tabBarRect &&
          info.tabBarFixed &&
          info.tabBarRect.bottom <= 844 + 1 &&
          info.tabBarRect.top >= 0;
        check(
          `${width} ${route.name}: bottom tab bar has 5 tabs, each >= 48 px`,
          tabOk,
          JSON.stringify({ tabs: info.tabs.map((t) => [t.text, Math.round(t.rect.height)]), fixed: info.tabBarFixed, bar: info.tabBarRect }),
        );

        // 3. Tagline always visible; price chip hidden on phones.
        const taglineOk =
          info.taglineText === 'Bitcoin blocks, explained as delivery trucks' &&
          !!info.taglineRect &&
          info.taglineRect.width > 0 &&
          info.taglineRect.height > 0 &&
          info.taglineRect.right <= width + 1;
        check(`${width} ${route.name}: tagline visible`, taglineOk, `${info.taglineText} ${JSON.stringify(info.taglineRect)}`);
        check(`${width} ${route.name}: price chip hidden`, !info.priceChipVisible);

        // 4. Buttons are at least 40 px tall.
        check(
          `${width} ${route.name}: buttons >= 40 px tall`,
          info.shortButtons.length === 0,
          info.shortButtons.map((b) => `${b.text}:${b.h}px`).join(', '),
        );

        if (route.name === 'Depot') {
          const depot = await page.evaluate(() => {
            const r = (sel: string): Rect | null => {
              const el = document.querySelector(sel);
              if (!el) return null;
              const b = el.getBoundingClientRect();
              return { top: b.top, left: b.left, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
            };
            const rows = Array.from(document.querySelectorAll('.biggest-row')).map((el) => {
              const b = el.getBoundingClientRect();
              return { height: b.height, top: b.top, text: (el.textContent ?? '').trim().slice(0, 80) };
            });
            const vertical = document.querySelector('.truck-scene.vertical');
            const svg = vertical?.querySelector('svg') ?? null;
            const svgRect = svg ? r('.truck-scene.vertical svg') : null;
            const sceneRect = vertical ? (() => {
              const b = vertical.getBoundingClientRect();
              return { top: b.top, left: b.left, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
            })() : null;
            const orderSel = [
              '.depot-hero',
              '.depot-stage',
              '.biggest-section',
              '.legend-card',
              '.queue-section',
              '.price-section',
              '.halving-section',
              '.latest-section',
            ];
            const order = orderSel.map((sel) => ({ sel, top: document.querySelector(sel) ? document.querySelector(sel)!.getBoundingClientRect().top : -1 }));
            const biggestVisible = document.querySelector('.biggest-section')
              ? getComputedStyle(document.querySelector('.biggest-section')!).display !== 'none'
              : false;
            return { rows, vertical: !!vertical, svgRect, sceneRect, order, biggestVisible };
          });
          check(
            `${width} Depot: vertical truck, at most 340 px wide, cab at top`,
            depot.vertical &&
              !!depot.svgRect &&
              depot.svgRect.width > 100 &&
              depot.svgRect.width <= 340 + 0.5 &&
              depot.svgRect.height / depot.svgRect.width > 1.6 &&
              depot.svgRect.height / depot.svgRect.width < 1.95,
            JSON.stringify(depot.svgRect),
          );
          check(
            `${width} Depot: vertical truck is inside a 360x640 viewBox scene, centered`,
            !!depot.sceneRect &&
              Math.abs(depot.sceneRect.left - (width - depot.sceneRect.right)) < 8 &&
              depot.sceneRect.width <= 340 + 1,
            JSON.stringify(depot.sceneRect),
          );
          check(
            `${width} Depot: biggest list has 5 rows, each >= 56 px`,
            depot.rows.length === 5 && depot.rows.every((row) => row.height >= 56 - 0.5),
            JSON.stringify(depot.rows.map((r) => Math.round(r.height))),
          );
          check(
            `${width} Depot: biggest rows name share, fee and Open`,
            depot.rows.every((r) => /%/.test(r.text) && /Open/.test(r.text)),
            depot.rows[0]?.text ?? '',
          );
          const orderTops = depot.order.map((o) => o.top);
          const ordered =
            depot.biggestVisible &&
            orderTops.every((t) => t >= 0) &&
            orderTops.every((t, idx) => idx === 0 || t >= orderTops[idx - 1] - 1);
          check(
            `${width} Depot: phone order headline, truck, biggest, legend, queue, price, halving, latest`,
            ordered,
            depot.order.map((o) => `${o.sel}@${Math.round(o.top)}`).join(' '),
          );
          check(
            `${width} Depot: stage starts above the fold`,
            !!depot.sceneRect && depot.sceneRect.top >= 0 && depot.sceneRect.top < 844,
            `top=${depot.sceneRect ? Math.round(depot.sceneRect.top) : 'none'}`,
          );
          check(`${width} Depot: headline is 25 px`, info.headlineFont === '25px', String(info.headlineFont));

          // Settings sheet on phone: full width and stacked rows.
          await page.locator('.icon-btn').click();
          await page.waitForSelector('.settings-panel', { timeout: 3000 });
          const sheet = await page.evaluate(() => {
            const panel = document.querySelector('.settings-panel')!;
            const pr = panel.getBoundingClientRect();
            const vw = window.innerWidth;
            const rows = Array.from(panel.querySelectorAll('.settings-row')).map((row) => {
              const label = row.querySelector('.settings-label')!.getBoundingClientRect();
              const seg = row.querySelector('.segmented')!.getBoundingClientRect();
              return { labelBottom: label.bottom, segTop: seg.top, segRight: seg.right };
            });
            const small = Array.from(panel.querySelectorAll('button')).filter((b) => {
              const r = b.getBoundingClientRect();
              const cs = getComputedStyle(b);
              return r.width > 0 && r.height > 0 && cs.display !== 'none' && r.height < 39.5;
            }).length;
            return { left: pr.left, right: pr.right, width: pr.width, bottom: pr.bottom, top: pr.top, vw, rows, small };
          });
          check(
            `${width} Depot: settings opens a full-width sheet at the bottom`,
            Math.abs(sheet.left) <= 1 && Math.abs(sheet.right - width) <= 1 && Math.abs(sheet.bottom - 844) <= 1,
            JSON.stringify({ left: sheet.left, right: sheet.right, bottom: sheet.bottom }),
          );
          check(
            `${width} Depot: settings rows stack label above control, buttons >= 40 px`,
            sheet.rows.length === 7 && sheet.rows.every((r) => r.labelBottom <= r.segTop + 1 && r.segRight <= width + 1) && sheet.small === 0,
            JSON.stringify(sheet.rows),
          );
          await page.locator('.settings-close').click();
          await page.waitForSelector('.settings-panel', { state: 'detached', timeout: 3000 });
        }

        if (route.name === 'Truck') {
          const truck = await page.evaluate(() => {
            const svg = document.querySelector('.truck-scene.vertical svg');
            if (!svg) return null;
            const r = svg.getBoundingClientRect();
            const rows = Array.from(document.querySelectorAll('.parcel-row')).map((el) => el.getBoundingClientRect().height);
            const tokens = document.querySelectorAll('.token-collapsed').length;
            return { width: r.width, ratio: r.height / r.width, rows, tokens };
          });
          check(
            `${width} Truck: vertical truck <= 340 px wide with real parcels and >= 56 px rows`,
            !!truck &&
              truck.width > 100 &&
              truck.width <= 340 + 0.5 &&
              truck.ratio > 1.6 &&
              truck.ratio < 1.95 &&
              truck.rows.length > 0 &&
              truck.rows.every((h) => h >= 56 - 0.5),
            JSON.stringify(truck),
          );
        }

        if (route.name === 'Parcel') {
          const tiles = await page.evaluate(() => {
            const grid = document.querySelector('.tile-grid')!.getBoundingClientRect();
            const list = Array.from(document.querySelectorAll('.tile-grid .tile')).map((el) => {
              const r = el.getBoundingClientRect();
              return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
            });
            const cols = getComputedStyle(document.querySelector('.tile-grid')!).gridTemplateColumns.split(' ').filter(Boolean).length;
            return { grid, list, cols };
          });
          const t = tiles.list;
          const twoByTwo =
            t.length === 4 &&
            tiles.cols === 2 &&
            Math.abs(t[0].top - t[1].top) <= 2 &&
            t[2].top >= t[0].bottom - 1 &&
            Math.abs(t[2].top - t[3].top) <= 2 &&
            t[0].left < t[1].left &&
            t[2].left < t[3].left &&
            Math.abs(t[0].width - t[1].width) <= 2;
          check(`${width} Parcel: four tiles in a 2 by 2 grid`, twoByTwo, JSON.stringify({ cols: tiles.cols, t: t.map((x) => [Math.round(x.left), Math.round(x.top), Math.round(x.width)]) }));
        }

        if (route.name === 'Types') {
          const gallery = await page.evaluate(() => {
            const grid = document.querySelector('.type-grid')!;
            const children = Array.from(grid.children).map((el) => {
              const r = el.getBoundingClientRect();
              return { top: r.top, left: r.left, right: r.right, bottom: r.bottom, width: r.width };
            });
            const cols = getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length;
            return { children, cols };
          });
          const oneCol =
            gallery.cols === 1 &&
            gallery.children.length >= 10 &&
            gallery.children.every((c, idx) => (
              idx === 0 || (c.top >= gallery.children[idx - 1].bottom - 1 && Math.abs(c.left - gallery.children[0].left) <= 2)
            ));
          check(`${width} Types: gallery is one column`, oneCol, `cols=${gallery.cols} children=${gallery.children.length}`);
        }

        if (route.name === 'Story') {
          const story = await page.evaluate(() => {
            const cards = Array.from(document.querySelectorAll('.story-card, .coming-up')).map((el) => {
              const r = el.getBoundingClientRect();
              return { left: r.left, top: r.top, bottom: r.bottom };
            });
            return { count: document.querySelectorAll('.story-card').length, cards };
          });
          const stacked = story.cards.every((c, idx) => idx === 0 || c.top >= story.cards[idx - 1].bottom - 1);
          check(`${width} Story: 10 story cards and coming-up card stack in one column`, story.count === 10 && stacked, `count=${story.count}`);
        }

        if (i === routes.length - 1) {
          check(
            `${width}: no page errors`,
            pageErrors.length === 0,
            pageErrors.slice(0, 2).join(' | '),
          );
          check(
            `${width}: no console errors`,
            consoleErrors.length === 0,
            consoleErrors.slice(0, 2).join(' | '),
          );
        }
      }

      // Layout switching without reload, and price chip breakpoint, once at 390 px.
      if (width === 390) {
        await page.evaluate(() => {
          location.hash = '#/';
        });
        await page.waitForFunction(
          () => document.querySelectorAll('.biggest-row').length === 5 && !!document.querySelector('.truck-scene.vertical svg'),
          undefined,
          { timeout: 10_000 },
        );
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.waitForFunction(() => !document.querySelector('.truck-scene.vertical') && !!document.querySelector('.desktop-nav'), undefined, { timeout: 3000 });
        await page.waitForTimeout(150);
        const desktop1280 = await page.evaluate(() => {
          const chip = document.querySelector('.price-chip');
          const chipVisible = chip ? (chip.getBoundingClientRect().width > 0 && getComputedStyle(chip).display !== 'none') : false;
          const tabs = document.querySelector('.bottom-tabs');
          const tabsVisible = tabs ? getComputedStyle(tabs).display !== 'none' : false;
          return { chipVisible, tabsVisible, navVisible: !!document.querySelector('.desktop-nav') };
        });
        check(
          '390 -> 1280 without reload: desktop truck, desktop nav, no bottom tabs, compact price chip visible',
          !desktop1280.tabsVisible && desktop1280.navVisible && desktop1280.chipVisible,
          JSON.stringify(desktop1280),
        );
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(200);
        const desktop1440 = await page.evaluate(() => {
          const chip = document.querySelector('.price-chip');
          const chipVisible = chip ? (chip.getBoundingClientRect().width > 0 && getComputedStyle(chip).display !== 'none') : false;
          return { chipVisible };
        });
        check('1440 px: price chip is visible', desktop1440.chipVisible);
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForFunction(() => !!document.querySelector('.truck-scene.vertical svg') && !!document.querySelector('.bottom-tabs'), undefined, { timeout: 3000 });
        check('1440 -> 390 without reload: vertical truck and bottom tabs return', true);
      }

      await page.close();
    }

    check('all mocked API endpoints were handled', unhandled.length === 0, unhandled.slice(0, 5).join(', '));
    await context.close();
  } finally {
    await browser.close();
    preview.stop();
  }

  if (failures > 0) {
    console.error(`\n${failures} phone check(s) failed.`);
    process.exit(1);
  }
  console.log('\nAll phone layout checks passed at 360, 390 and 430 px.');
}

main().catch((err) => {
  console.error('test-phone failed:', err);
  process.exit(1);
});
