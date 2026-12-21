// Storybook phone layouts: only the highway and tab strip should need
// horizontal scrolling. Exercise the shared header and route-specific layouts
// at each phone width, then resize through tablet and desktop without reloading.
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
    { name: 'Depot', hash: '#/', ready: '.truck-svg .parcel-rect' },
    { name: 'Convoy', hash: '#/convoy', ready: '.convoy-row .truck-card' },
    { name: 'Truck', hash: `#/truck/${mainHeight}`, ready: '.parcel-row' },
    { name: 'Parcel', hash: `#/tx/${sampleTxid}`, ready: '.tile-grid .tile' },
    { name: 'Addresses', hash: '#/address', ready: '#address-search' },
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
        await page.waitForSelector(route.ready, { timeout: 15_000 });
        if (route.name === 'Depot') {
          await page.waitForSelector('main input[type="range"]');
          await page.getByRole('link', { name: /Inspect full parcel/ }).waitFor();
        } else if (route.name === 'Types') {
          await page.waitForFunction(() => document.querySelectorAll('.type-example .sentence').length >= 10, undefined, {
            timeout: 10_000,
          });
        } else if (route.name === 'Parcel') {
          await page.waitForFunction(() => document.querySelectorAll('.tile-grid .tile').length === 4, undefined, {
            timeout: 10_000,
          });
        } else if (route.name === 'Truck') {
          await page.waitForSelector('.truck-svg .parcel-rect', { timeout: 10_000 });
        } else if (route.name === 'Story') {
          await page.waitForFunction(() => document.querySelectorAll('.story-card').length === 10, undefined, {
            timeout: 10_000,
          });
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
          const nav = document.querySelector('header nav.desktop-nav')!;
          const tabs = Array.from(nav.querySelectorAll('a')).map((el) => ({
            text: (el.textContent ?? '').trim(),
            href: el.getAttribute('href'),
            rect: rect(el),
            visible: visible(el),
          }));
          const header = ['.brand', '.price-chip', '.icon-btn', '#site-search', 'nav.desktop-nav'].map((selector) => {
            const el = document.querySelector(`header ${selector}`)!;
            return { selector, ...rect(el), visible: visible(el), text: (el.textContent ?? '').trim() };
          });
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
            header,
            navOverflow: getComputedStyle(nav).overflowX,
            shortButtons,
          };
        });

        // 1. No sideways scrolling.
        check(
          `${width} ${route.name}: no sideways scroll`,
          info.scrollWidth <= width + 1,
          `scrollWidth=${info.scrollWidth} vw=${width} offenders=${JSON.stringify(info.offenders.slice(0, 3))}`,
        );

        // 2. The five links may extend past the header, but must remain reachable.
        const destinations = [/^#\/$/, /^#\/tx\/[0-9a-f]{64}$/, /^#\/(address|wallet)(\/|$)/, /^#\/find/, /^#\/story$/];
        const labels = ['Depot', 'Parcel', 'Addresses & XPUBs', 'Time Machine', 'Milestones'];
        check(
          `${width} ${route.name}: scrollable header has five labeled destinations`,
          info.tabs.length === 5 && ['auto', 'scroll'].includes(info.navOverflow) &&
          info.tabs.every((t, i) => t.visible && t.rect.height >= 39.5 && t.text === labels[i] &&
            destinations[i].test(t.href ?? '') && Math.abs(t.rect.top - info.tabs[0].rect.top) <= 1),
          JSON.stringify(info.tabs),
        );

        // 3. Both rows fit the viewport, including the price and universal search.
        const [brand, price, gear, search, nav] = info.header;
        check(`${width} ${route.name}: brand, price and Settings above search and tabs`,
          info.header.every((el) => el.visible && el.left >= -1 && el.right <= width + 1) &&
          brand.text.includes('Timechain Express') && price.text.includes('$100,000') &&
          brand.right <= price.left + 1 && price.right <= gear.left + 1 &&
          Math.max(brand.bottom, price.bottom, gear.bottom) <= Math.min(search.top, nav.top) + 1 &&
          search.right <= nav.left + 1 && search.bottom > nav.top && nav.bottom > search.top,
          JSON.stringify(info.header));

        // 4. Buttons are at least 40 px tall.
        check(
          `${width} ${route.name}: buttons >= 40 px tall`,
          info.shortButtons.length === 0,
          info.shortButtons.map((b) => `${b.text}:${b.h}px`).join(', '),
        );

        if (route.name === 'Depot') {
          const depot = await page.evaluate(() => {
            const truck = document.querySelector('.truck-svg')!;
            const svg = truck.getBoundingClientRect();
            const headline = document.querySelector('main h1')!;
            const pass = document.querySelector('.parcel-pass')!.getBoundingClientRect();
            const meter = document.querySelector('[aria-labelledby="meter-title"]')!.getBoundingClientRect();
            const boxes = Array.from(truck.querySelectorAll('.parcel-link'), (link) => {
              const r = link.querySelector('rect')!.getBoundingClientRect();
              return { href: link.getAttribute('href'), area: r.width * r.height };
            });
            const road = document.querySelector('.highway .viewport')!;
            return {
              width: svg.width, height: svg.height, center: (svg.left + svg.right) / 2,
              scrollable: getComputedStyle(road).overflowX === 'auto' &&
                road.scrollLeft > 0 && road.scrollLeft + road.clientWidth < road.scrollWidth &&
                // Chromium may omit the initial strictness value, proximity.
                ['x', 'x proximity'].includes(getComputedStyle(road).scrollSnapType),
              aboveFold: svg.top >= 0 && svg.bottom < innerHeight,
              ordered: headline.getBoundingClientRect().bottom <= svg.top + 1 && svg.bottom <= pass.top && pass.bottom <= meter.top + 1,
              headline: headline.textContent, font: getComputedStyle(headline).fontFamily,
              boxes, bundle: truck.querySelector('.hatch-pile')?.textContent,
              selected: truck.querySelector('.parcel-link[aria-current="true"]')?.getAttribute('href'),
              inspect: document.querySelector('.parcel-pass .actions a')?.getAttribute('href'),
            };
          });
          check(`${width} Depot: horizontal truck at least 340 px wide, centered with room to swipe both ways`,
            depot.width >= 339.5 && depot.width > depot.height && Math.abs(depot.center - width / 2) < 8 &&
            depot.scrollable && depot.aboveFold, JSON.stringify(depot));
          check(`${width} Depot: serif tip headline above truck, then parcel pass and Fee-O-Meter`,
            depot.ordered && depot.font.includes('Fraunces') && !!depot.headline?.includes(mainHeight.toLocaleString('en-US')),
            `${depot.font} ${depot.headline}`);
          check(`${width} Depot: real, differently sized parcels and a counted remainder within the mobile cap`,
            depot.boxes.length > 6 && depot.boxes.length + 1 <= 48 &&
            depot.boxes.every((b) => b.area > 0 && mainTxs.some((tx) => b.href === `#/tx/${tx.txid}`)) &&
            new Set(depot.boxes.map((b) => Math.round(b.area))).size > 2 &&
            !!depot.bundle?.includes((mainBlock.tx_count - depot.boxes.length).toLocaleString('en-US')),
            `${depot.boxes.length} boxes, ${depot.bundle}`);
          check(`${width} Depot: featured parcel opens its own transaction`,
            !!depot.selected && depot.selected === depot.inspect, `${depot.selected} ${depot.inspect}`);

          // Settings sheet on phone: full width and stacked rows.
          await page.locator('header .icon-btn').click();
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

          const searchBox = page.locator('#site-search');
          await searchBox.focus();
          const samples = await page.locator('header .jumps a').evaluateAll((links) => links.map((link) => {
            const r = link.getBoundingClientRect();
            return { href: link.getAttribute('href'), fits: r.width > 0 && r.left >= 0 && r.right <= innerWidth };
          }));
          check(`${width} Depot: search reveals four usable sample links`,
            samples.length === 4 && samples.every((sample) => sample.fits) &&
            samples[0].href === `#/truck/${mainHeight}` && samples[1].href === '#/truck/57043' &&
            !!samples[2].href?.startsWith('#/tx/') && !!samples[3].href?.startsWith('#/wallet/'),
            JSON.stringify(samples));
          await searchBox.press('Escape');
          await searchBox.blur();
        }

        if (route.name === 'Truck') {
          const truck = await page.evaluate(() => {
            const svg = document.querySelector('.truck-svg');
            if (!svg) return null;
            const r = svg.getBoundingClientRect();
            const rows = Array.from(document.querySelectorAll('.parcel-row')).map((el) => el.getBoundingClientRect().height);
            const parcels = svg.querySelectorAll('.parcel-rect, .hatch-pile').length;
            return { width: r.width, ratio: r.width / r.height, rows, parcels };
          });
          check(
            `${width} Truck: horizontal truck with real parcels and >= 56 px rows`,
            !!truck &&
              truck.width >= 339.5 &&
              Math.abs(truck.ratio - 560 / 236) < 0.01 &&
              truck.parcels > 6 && truck.parcels <= 48 &&
              truck.rows.length > 0 &&
              truck.rows.every((h) => h >= 56 - 0.5),
            JSON.stringify(truck),
          );
        }

        if (route.name === 'Parcel' || route.name === 'Depot') {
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
          check(`${width} ${route.name}: four tiles in a 2 by 2 grid`, twoByTwo, JSON.stringify({ cols: tiles.cols, t: t.map((x) => [Math.round(x.left), Math.round(x.top), Math.round(x.width)]) }));
          check(`${width} ${route.name}: horizontal tear line below the specs`,
            await page.locator('.parcel-pass .stub').evaluate((el, bottom) =>
              getComputedStyle(el).borderTopStyle === 'dashed' && el.getBoundingClientRect().top >= bottom - 1, t[3].bottom));
        }

        if (route.name === 'Parcel') {
          const stops = await page.locator('.rail li').evaluateAll((items) => items.map((item) => {
            const r = item.getBoundingClientRect();
            return {
              text: (item as HTMLElement).innerText.trim(), left: r.left, right: r.right, top: r.top,
              current: item.getAttribute('aria-current') === 'step' && !!item.querySelector('svg'),
            };
          }));
          check(`${width} Parcel: Depot plus six stops fit in one row with the truck at one confirmation`,
            stops.length === 7 && stops.every((s, i) =>
              s.text.toLowerCase() === (i === 0 ? 'depot' : String(i)) && s.current === (i === 1) &&
              s.left >= 0 && s.right <= width && Math.abs(s.top - stops[0].top) < 1 &&
              (i === 0 || s.left >= stops[i - 1].right - 1)), JSON.stringify(stops));
        }

        if (route.name === 'Depot') {
          await page.getByRole('button', { name: 'List view', exact: true }).click();
          const biggest = await page.locator('main tbody tr').evaluateAll((rows) => rows.slice(0, 5).map((row) => ({
            id: row.querySelector('button')?.title,
            size: Number(row.children[1].textContent?.replace(/,/g, '')),
            fee: Number(row.children[2].textContent?.replace(/,/g, '')),
            height: row.getBoundingClientRect().height,
          })));
          const expected = [...mainTxs].sort((a, b) => Math.ceil(b.weight / 4) - Math.ceil(a.weight / 4));
          check(`${width} Depot: list shows the five largest real parcels with their sizes and fees`,
            biggest.length === 5 && biggest.every((row, i) => row.id === expected[i].txid &&
              row.size === Math.ceil(expected[i].weight / 4) && row.fee === expected[i].fee && row.height >= 39.5),
            JSON.stringify(biggest));
          check(`${width} Depot: parcel table does not widen the page`,
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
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
            const cards = Array.from(document.querySelectorAll('.gantry, .story-card')).map((el) => {
              const r = el.getBoundingClientRect();
              return { left: r.left, top: r.top, bottom: r.bottom };
            });
            const links = document.querySelectorAll('.story-card .post a[href^="#/truck/"]').length;
            const halving = document.querySelector('.gantry h2')?.textContent;
            return { links, cards, halving };
          });
          const stacked = story.cards.every((c, idx) => idx === 0 || c.top >= story.cards[idx - 1].bottom - 1);
          check(`${width} Story: halving gantry and 10 linked signposts stack in one column`,
            story.links === 10 && story.cards.length === 11 && !!story.halving?.includes('1,050,000') && stacked,
            JSON.stringify(story));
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

      // Resize one mounted Depot through the stub, workspace and spec breakpoints.
      if (width === 390) {
        await page.locator('header .brand').click();
        await page.waitForSelector('.parcel-pass .stub');
        const origin = await page.evaluate(() => performance.timeOrigin);
        for (const size of [767, 768, 1023, 1024, 1199, 1200, 1280, 1440, 390]) {
          await page.setViewportSize({ width: size, height: size === 390 ? 844 : 900 });
          const layout = await page.evaluate(() => {
            const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
            const pass = rect('.parcel-pass');
            const meter = rect('[aria-labelledby="meter-title"]');
            const stub = document.querySelector('.parcel-pass .stub')!;
            return {
              origin: performance.timeOrigin,
              fits: document.documentElement.scrollWidth <= innerWidth + 1,
              header: ['header .brand', '#site-search', 'header nav.desktop-nav', '.price-chip'].every((s) => rect(s).width > 0),
              truck: rect('.truck-svg').width,
              seam: getComputedStyle(stub).borderLeftStyle === 'dashed' ? 'vertical' : getComputedStyle(stub).borderTopStyle === 'dashed' ? 'horizontal' : 'none',
              columns: getComputedStyle(document.querySelector('.parcel-pass .tile-grid')!).gridTemplateColumns.split(' ').length,
              stacked: meter.top >= pass.bottom - 1,
              sideBySide: meter.left >= pass.right && Math.abs(pass.top - meter.top) <= 1,
            };
          });
          check(`390 -> ${size}: responsive header, highway and pass without reloading`,
            layout.origin === origin && layout.fits && layout.header && layout.truck >= 339.5 &&
            layout.seam === (size < 768 ? 'horizontal' : 'vertical') && layout.columns === (size < 1200 ? 2 : 4) &&
            (size < 1024 ? layout.stacked : layout.sideBySide), JSON.stringify(layout));
        }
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
