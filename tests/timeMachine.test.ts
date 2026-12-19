import { describe, expect, it, vi } from 'vitest';
import { drawCard } from '../src/lib/card';
import { historicalPrice, lookupMoment, snapshot, subsidyLabel } from '../src/lib/timeMachine';

const ts = Date.UTC(2024, 3, 20, 0, 0) / 1000;
const block = { height: 840000, timestamp: ts + 60, tx_count: 3050, size: 1500000, id: 'a'.repeat(64) };

describe('historical moments', () => {
  it('uses the successful provider’s tip without counting the selected block', async () => {
    const provider = {
      blockAtOrBefore: async () => ({ height: 839999, timestamp: ts - 90, hash: 'b'.repeat(64) }),
      getTip: async () => ({ height: 840010, hash: 'c'.repeat(64), timestamp: ts + 6000 }),
      getRecentBlocks: async () => [block],
    };
    const result = await lookupMoment(ts, {
      ...provider,
      getRecentBlocks: async () => { throw new Error('offline'); },
      getTip: async () => ({ height: 840011, hash: 'd'.repeat(64), timestamp: ts + 7000 }),
    }, provider);
    if ('error' in result) throw new Error(result.error);
    expect(result.source).toBe('esplora');
    expect(snapshot(result.winner, result.tipHeight)).toEqual({
      since: 10, transactions: 3050, bytes: 1500000, difficulty: null,
    });
    expect(snapshot(result.prior!, result.tipHeight).transactions).toBeNull();
    expect(snapshot(block, block.height).since).toBe(0);
    expect(snapshot(block, block.height - 1).since).toBeNull();
  });

  it('switches subsidy at the halving', () => {
    expect(subsidyLabel(0)).toBe('50 BTC');
    expect(subsidyLabel(839999)).toBe('6.25 BTC');
    expect(subsidyLabel(840000)).toBe('3.125 BTC');
  });

  it('never substitutes a current price for a missing historical quote', async () => {
    const getPriceAt = vi.fn().mockResolvedValueOnce(0).mockResolvedValueOnce(Infinity)
      .mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(60000);
    expect(await historicalPrice({ getPriceAt }, 1231006505)).toBeNull();
    expect(getPriceAt).not.toHaveBeenCalled();
    for (let i = 0; i < 3; i++) expect(await historicalPrice({ getPriceAt }, ts)).toBeNull();
    expect(await historicalPrice({ getPriceAt }, ts, 'GBP')).toBe(60000);
    expect(getPriceAt).toHaveBeenCalledWith(ts, 'GBP');
  });

  it('prints the selected local moment separately from the UTC block stamp', () => {
    const lines: string[] = [];
    const ctx = new Proxy({
      fillText: (text: string) => lines.push(text),
      measureText: () => ({ width: 50 }),
      createLinearGradient: () => ({ addColorStop() {} }),
    }, { get: (target, key) => Reflect.get(target, key) ?? (() => {}) });
    const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement;
    drawCard(canvas, {
      name: 'Midnight', height: block.height, hash: block.id, tz: 'Europe/Berlin',
      blockTs: block.timestamp, gapSeconds: 60, priceEur: 60000,
    });
    expect(lines).toContainEqual(expect.stringContaining('02:00:00 (Europe/Berlin)'));
    expect(lines).toContainEqual(expect.stringContaining('00:01:00 UTC'));
    expect(lines).toContain('3.125 BTC');
    expect(lines).toContain('≈ $60,000');
    expect(lines).toContain(block.id);
  });
});
