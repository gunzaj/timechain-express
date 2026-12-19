import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { classifyTx, segmentsToText, type BlockCtx, type BlockRow } from '../src/lib/classify';
import { zonedToUnix, pickClosest, unixToLocalParts } from '../src/lib/find';
import { squarify } from '../src/lib/squarify';
import { MarketTracker, nearestRung, tierFor, oldMarketTierRate, FeeReadingGate, LADDER } from '../src/lib/market';
import { computeHalving } from '../src/lib/halving';
import { parseHash } from '../src/lib/router';
import type { Tx } from '../src/lib/types';

const fixtures = JSON.parse(readFileSync(resolve(__dirname, '../src/lib/fixtures.json'), 'utf8'));
const txs: Tx[] = Object.values(fixtures.txs);

describe('zonedToUnix', () => {
  it('converts reference moments', () => {
    expect(zonedToUnix('2017-08-01', '15:00', 'Europe/Nicosia')).toMatchObject({ ok: true, ts: 1501588800, ambiguous: false });
    expect(zonedToUnix('2020-05-11', '22:23:20', 'Europe/Nicosia')).toMatchObject({ ok: true, ts: 1589225000 });
    expect(zonedToUnix('2024-04-20', '08:00', 'America/New_York')).toMatchObject({ ok: true, ts: 1713614400 });
    expect(zonedToUnix('2024-04-20', '12:00', 'UTC')).toMatchObject({ ok: true, ts: 1713614400 });
    expect(zonedToUnix('2009-01-03', '18:15:05', 'UTC')).toMatchObject({ ok: true, ts: 1231006505 });
  });
  it('detects a spring-forward gap and an autumn ambiguity', () => {
    expect(zonedToUnix('2024-03-31', '02:30', 'Europe/Prague').ok).toBe(false);
    const amb = zonedToUnix('2024-10-27', '02:30', 'Europe/Prague');
    expect(amb.ok).toBe(true);
    expect(amb.ambiguous).toBe(true);
  });
  it('round-trips local parts', () => {
    const p = unixToLocalParts(1501588800, 'Europe/Nicosia');
    expect(p.date).toBe('2017-08-01');
    expect(p.time.startsWith('15:00')).toBe(true);
  });
});

describe('pickClosest', () => {
  it('picks the smallest gap and ties go earlier', () => {
    const rows = [
      { height: 478551, timestamp: 1000 },
      { height: 478552, timestamp: 1200 },
      { height: 478553, timestamp: 900 },
    ];
    expect(pickClosest(1100, rows)?.winner.height).toBe(478551);
    const tie = [
      { height: 10, timestamp: 900 },
      { height: 11, timestamp: 1100 },
    ];
    expect(pickClosest(1000, tie)?.winner.height).toBe(10);
  });
});

describe('squarify', () => {
  it('keeps areas proportional and inside the bounds', () => {
    const values = [500, 300, 200, 120, 80, 40];
    const rects = squarify(values, 10, 20, 400, 300);
    expect(rects.length).toBe(values.length);
    const total = values.reduce((a, b) => a + b, 0);
    for (let i = 0; i < values.length; i++) {
      const r = rects[i];
      expect(r.index).toBe(i);
      expect(r.x).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(r.y).toBeGreaterThanOrEqual(20 - 1e-6);
      expect(r.x + r.w).toBeLessThanOrEqual(410 + 1e-6);
      expect(r.y + r.h).toBeLessThanOrEqual(320 + 1e-6);
      expect(r.w * r.h).toBeCloseTo((values[i] / total) * 400 * 300, 3);
    }
  });
});

describe('classifier', () => {
  it('classifies every fixture without errors and preserves value checksums', () => {
    expect(txs.length).toBeGreaterThanOrEqual(20);
    for (const tx of txs) {
      const c = classifyTx(tx, { units: 'btc', price: 90000 });
      const body = segmentsToText(c.segments);
      expect(body).not.toMatch(/NaN|undefined|\[object/);
      expect(body).not.toMatch(/\b(\w+) \1\b/);
      if (!c.details.missingInputs && !tx.vin.some((v) => v.is_coinbase)) {
        const inSum = tx.vin.reduce((s, v) => s + (v.prevout?.value ?? 0), 0);
        const outSum = tx.vout.reduce((s, o) => s + o.value, 0);
        expect(inSum).toBe(outSum + (tx.fee ?? 0));
      }
    }
  });

  it('handles the made-up unknown parcel', () => {
    const tx: Tx = {
      txid: 'a'.repeat(64),
      version: 2,
      locktime: 0,
      size: 120,
      weight: 400,
      fee: 200,
      vin: [
        {
          txid: 'b'.repeat(64),
          vout: 0,
          is_coinbase: false,
          prevout: { scriptpubkey_address: 'bc1qexample', value: 1000, scriptpubkey_type: 'v0_p2wpkh' },
        },
      ],
      vout: [],
      status: { confirmed: false },
    };
    const c = classifyTx(tx, { units: 'btc' });
    expect(c.kind).toBe('unknown');
    expect(segmentsToText(c.segments)).not.toMatch(/NaN|undefined/);
  });

  it('uses block context for "gave a push"', () => {
    const tx = structuredClone(txs.find((t) => t.txid.startsWith('09ffecd5'))!);
    const blockCtx: BlockCtx = new Map<string, BlockRow>([
      ['c'.repeat(64), { txid: 'c'.repeat(64), fee: 100, vsize: 2000, rate: 0.05, position: 0 }],
    ]);
    tx.vin[0].txid = 'c'.repeat(64);
    const c = classifyTx(tx, { units: 'btc', block: blockCtx });
    expect(c.badges).toContain('cpfp');
  });
});

describe('market tiers', () => {
  it('matches the reference rungs', () => {
    for (const r of [0.5, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384, 512, 768, 1024]) {
      expect(LADDER).toContain(r);
      expect(nearestRung(r)).toBe(r);
    }
  });
  it('tier boundaries for M = 2 and M = 32', () => {
    expect(tierFor(1.49, 2)).toBe('cheap');
    expect(tierFor(1.5, 2)).toBe('normal');
    expect(tierFor(4.99, 2)).toBe('normal');
    expect(tierFor(5, 2)).toBe('rushed');
    expect(tierFor(23.9, 32)).toBe('cheap');
    expect(tierFor(24, 32)).toBe('normal');
    expect(tierFor(63.9, 32)).toBe('normal');
    expect(tierFor(64, 32)).toBe('rushed');
  });
  it('hysteresis: noise, confirmation and jump', () => {
    const t = new MarketTracker({ rung: 2 });
    for (let i = 0; i < 100; i++) {
      const est = 2 * (1 + (i % 2 === 0 ? 0.25 : -0.25));
      expect(t.poll(est).changed).toBe(false);
    }
    const alt = new MarketTracker({ rung: 2 });
    for (let i = 0; i < 20; i++) expect(alt.poll(i % 2 === 0 ? 2 : 4).changed).toBe(false);
    expect(alt.poll(2).rung).toBe(2);
    const step = new MarketTracker({ rung: 2 });
    expect(step.poll(4).changed).toBe(false);
    expect(step.poll(4).changed).toBe(false);
    const third = step.poll(4);
    expect(third.changed).toBe(true);
    expect(step.rung).toBe(4);
    const jump = new MarketTracker({ rung: 2 });
    expect(jump.poll(8).changed).toBe(true);
    expect(jump.rung).toBe(8);
    const drop = new MarketTracker({ rung: 2 });
    for (let i = 0; i < 20; i++) expect(drop.poll(1.6).changed).toBe(false);
  });
  it('ignores readings less than 25 seconds apart', () => {
    const gate = new FeeReadingGate(new MarketTracker({ rung: 2 }), 25000);
    expect(gate.feed(8, 1000)?.changed).toBe(true);
    expect(gate.feed(2, 10000)).toBeNull();
    expect(gate.feed(2, 30000)?.changed).toBe(true);
    expect(gate.tracker.rung).toBe(2);
  });
  it('old trucks use the rung nearest their median fee', () => {
    expect(oldMarketTierRate(2.2)).toBe(2);
    expect(oldMarketTierRate(undefined)).toBe(0.5);
  });
});

describe('halving', () => {
  it('matches the worked example', () => {
    const info = computeHalving(980377, { timeAvg: 570950, progressPercent: 0 }, Date.UTC(2026, 11, 16, 12, 0, 0));
    expect(info.nextHeight).toBe(1050000);
    expect(info.left).toBe(69623);
    expect(info.paceSec).toBeCloseTo(570.95, 1);
    expect(info.paceFallback).toBe(false);
    expect(info.rewardNowText).toBe('3.125');
    expect(info.rewardAfterText).toBe('1.5625');
    expect(info.monthYear).toBe('March 2028');
  });
  it('falls back to 600 s when timeAvg is missing or unusual', () => {
    const info = computeHalving(980377, { timeAvg: 1000 }, Date.UTC(2026, 11, 16));
    expect(info.paceSec).toBe(600);
    expect(info.paceFallback).toBe(true);
    const info2 = computeHalving(980377, null, Date.UTC(2026, 11, 16));
    expect(info2.paceFallback).toBe(true);
  });
});

describe('router', () => {
  it('parses routes', () => {
    expect(parseHash('#/').name).toBe('depot');
    expect(parseHash('#/truck/57043')).toMatchObject({ name: 'truck', height: 57043 });
    expect(parseHash('#/tx/' + 'a'.repeat(64))).toMatchObject({ name: 'tx', txid: 'a'.repeat(64) });
    expect(parseHash('#/find?ts=1501588800&tz=Europe%2FNicosia&name=Mia')).toMatchObject({
      name: 'find',
      query: { ts: 1501588800, tz: 'Europe/Nicosia', name: 'Mia' },
    });
  });
});
