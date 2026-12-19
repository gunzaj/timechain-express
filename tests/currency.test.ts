import { describe, expect, it, vi } from 'vitest';
import { CachedSource, MempoolSource } from '../src/lib/data';

describe('Bitcoin quote currency', () => {
  it('isolates both current and historical quotes in the cache', async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => Response.json(
      String(url).includes('historical-price')
        ? { prices: [{ USD: 60000, EUR: 55000 }] }
        : { USD: 100000, EUR: 90000 },
    ));
    const source = new CachedSource(new MempoolSource({ fetchImpl }), { persist: false });
    for (const [currency, now, then] of [['USD', 100000, 60000], ['EUR', 90000, 55000], ['USD', 100000, 60000]] as const) {
      expect(await source.getPriceNow(currency)).toBe(now);
      expect(await source.getPriceAt(1700000000, currency)).toBe(then);
    }
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(String(fetchImpl.mock.calls[3][0])).toContain('currency=EUR');
  });

  it('asks the fallback for the selected currency when the primary omits it', async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => Response.json(
      String(url).includes('vs_currencies=gbp') ? { bitcoin: { gbp: 80000 } } : { USD: 100000 },
    ));
    const source = new MempoolSource({ fetchImpl });
    expect(await source.getPriceNow('GBP')).toBe(80000);
    expect(source.lastPriceSource).toBe('coingecko');
  });
});
