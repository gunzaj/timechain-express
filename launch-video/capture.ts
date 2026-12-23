// Captures the real app (built dist/ + bundled real fixtures) for the launch video.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { installFixtureRoutes, loadFixtureData } from '../tools/_mock';
import { startPreview, chromePath, ROOT } from '../tools/_preview';
const OUT = resolve(ROOT, 'launch-video/shots');
mkdirSync(OUT, { recursive: true });
const pv = await startPreview();
const browser = await chromium.launch({ executablePath: chromePath() ?? '/opt/pw-browsers/chromium', args: ['--hide-scrollbars', '--lang=en-GB'], env: { ...process.env, LANG: 'en_GB.UTF-8', LANGUAGE: 'en_GB' } });
const f = await loadFixtureData();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, timezoneId: 'Europe/Prague', locale: 'en-GB', reducedMotion: 'reduce' });
// The mock prices are invented, so the film never shows a fiat price.
await installFixtureRoutes(ctx, { before: async (r, u) => {
  if (/price|coins\/bitcoin/.test(u.pathname)) { await r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: 'none' }); return true; }
  return false;
} });
const page = await ctx.newPage();
const go = async (h: string, ms = 900) => { await page.goto(pv.url + h); await page.waitForTimeout(ms); };
const shot = (n: string, o: any = {}) => page.screenshot({ path: `${OUT}/${n}.png`, ...o });
const only = process.argv[2];
if (!only || only === 'survey') {
  await go('#/', 1800); await shot('depot', { fullPage: true });
  const sent: any = {};
  for (const id of Object.keys(f.txs)) { await go('#/tx/' + id, 500); sent[id] = await page.locator('.sentence').first().innerText().catch(() => '?'); }
  writeFileSync(`${OUT}/sentences.json`, JSON.stringify(sent, null, 1));
  await go('#/types', 700); await shot('types', { fullPage: true });
  await go('#/story', 700); await shot('story', { fullPage: true });
  await go('#/truck/979516', 900); await shot('truck', { fullPage: true });
  await go('#/find', 700); await shot('find0');
  const ts = Date.UTC(2026, 11, 10, 5, 50, 0) / 1000;
  await go(`#/find?ts=${ts}&tz=Europe/Prague&name=${encodeURIComponent("Mia's birth")}`, 2500); await shot('find1', { fullPage: true });
}

if (only === 'film') {
  const p2 = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 2.6667, timezoneId: 'Europe/Prague', locale: 'en-GB', reducedMotion: 'reduce' });
  await installFixtureRoutes(p2, { before: async (r, u) => {
    if (/price|coins\/bitcoin/.test(u.pathname)) { await r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: 'none' }); return true; }
    return false;
  } });
  const p = await p2.newPage();
  const calm = () => p.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); document.head.insertAdjacentHTML('beforeend', '<style>*{caret-color:transparent!important}:focus,:focus-visible{outline:none!important}</style>'); });
  const S = (n: string, o: any = {}) => p.screenshot({ path: `${OUT}/${n}.jpg`, type: 'jpeg', quality: 90, ...o });
  const E = (sel: string, n: string) => p.locator(sel).first().screenshot({ path: `${OUT}/${n}.png` });
  const box = (sel: string) => p.locator(sel).first().boundingBox();
  const boxes: any = {};
  await p.goto(pv.url + '#/'); await p.waitForTimeout(1800); await calm();
  // raw artwork for the illustrated scenes
  const art = await p.evaluate(() => {
    const g = (s: string) => document.querySelector(s)?.outerHTML ?? '';
    return { truck: g('.main svg.truck-svg'), station: g('.station svg'), next: g('.next svg'), rig: g('.convoy svg'), logo: g('header svg'), parcel: g('.mini-parcel svg'), clock: '' } as any;
  });
  await S('d_all');
  boxes.sub = await box('.main p'); boxes.cargo = await box('.main svg.truck-svg'); boxes.h1 = await box('.main h1');
  await p.getByRole('button', { name: /^Rushed/ }).click(); await calm(); await S('d_rushed');
  boxes.rushed = await box('button:has-text("Rushed")');
  await p.getByRole('button', { name: /^All/ }).first().click();
  const big = p.locator('.main a.parcel-link[href*="034077c9"]'); boxes.big = await big.boundingBox();
  await big.click(); await p.waitForTimeout(500); await calm(); await p.mouse.move(700, 790); await p.waitForTimeout(200);
  await S('d_tidy', { fullPage: true });
  boxes.sentence = await box('.sentence'); boxes.chips = await p.locator('.sentence .chip').evaluateAll(e => e.map(x => { const r = x.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }));
  // Fee-O-Meter sweep
  const slider = p.locator('input[type=range]').first();
  const card = slider.locator('xpath=ancestor::*[contains(@class,"card") or self::section][1]');
  boxes.range = await slider.evaluate((e: any) => [e.min, e.max, e.step, e.value]);
  for (let i = 0; i <= 24; i++) {
    await slider.evaluate((e: any, k: number) => { e.value = String(Number(e.min) + (Number(e.max) - Number(e.min)) * k); e.dispatchEvent(new Event('input', { bubbles: true })); }, i / 24);
    await p.waitForTimeout(60); await calm(); await card.screenshot({ path: `${OUT}/fee_${String(i).padStart(2, '0')}.png` });
  }
  // stickers + real sentences
  await p.goto(pv.url + '#/types'); await p.waitForTimeout(700);
  await p.getByRole('button', { name: 'Show all' }).click().catch(() => {}); await p.waitForTimeout(300);
  art.stickers = await p.locator('.sticker').evaluateAll(els => els.map(e => { const c = getComputedStyle(e); return { svg: e.querySelector('svg')!.outerHTML, bg: c.backgroundColor, ink: c.color, name: e.parentElement!.textContent!.trim().slice(0, 60) }; }));
  // Time Machine: typing, then result
  await p.goto(pv.url + '#/find'); await p.waitForTimeout(800); await calm();
  const nm = "Mia's birth";
  await p.locator('#find-date').fill('2026-12-10'); await p.locator('#find-time').fill('12:00'); await p.locator('#find-tz').selectOption('Europe/Prague');
  boxes.form = await box('form.find-form');
  boxes.name = await box('#find-name'); boxes.date = await box('#find-date'); boxes.time = await box('#find-time');
  for (let i = 0; i <= nm.length; i++) { await p.locator('#find-name').fill(nm.slice(0, i)); await calm(); await E('form.find-form', `form_${String(i).padStart(2, '0')}`); }
  await p.locator('#find-time').fill('06:50'); await calm(); await E('form.find-form', 'form_12');
  boxes.btn = await box('form.find-form button[type=submit]');
  art.clock = await p.evaluate(() => document.querySelector('svg.clock')!.outerHTML);
  await p.locator('form.find-form button[type=submit]').click(); await p.waitForTimeout(2200); await calm();
  await E('section.match', 'match');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: /Portrait/ }).click()]);
  await dl.saveAs(`${OUT}/keepsake.png`);
  writeFileSync(`${OUT}/art.json`, JSON.stringify(art)); writeFileSync(`${OUT}/boxes.json`, JSON.stringify(boxes, null, 1));
  console.log(JSON.stringify(boxes)); console.log(art.stickers.map((s: any) => s.name)); console.log(Object.entries(art).map(([k, v]: any) => [k, v.length]));
}
await browser.close(); pv.stop(); process.exit(0);
