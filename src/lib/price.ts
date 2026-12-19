import type { DataSource, PriceSource } from './data';
import { formatDateLong } from './format';

export interface PriceContext {
  /** EUR per bitcoin, or null when there is no price on record / no price available. */
  price: number | null;
  historical: boolean;
  noPrice: boolean;
  dateText: string;
  source: PriceSource | null;
}

export const OLD_THRESHOLD_SEC = 24 * 60 * 60;

export function isOldTimestamp(tsSec: number, nowMs = Date.now()): boolean {
  return nowMs / 1000 - tsSec > OLD_THRESHOLD_SEC;
}

export async function currentPrice(source: DataSource, livePrice: number | null | undefined): Promise<number | null> {
  if (livePrice != null && Number.isFinite(livePrice) && livePrice > 0) return livePrice;
  try {
    const p = await source.getPriceNow();
    return Number.isFinite(p) && p > 0 ? p : null;
  } catch {
    return null;
  }
}

/**
 * Price used for euro values (section 7):
 * - confirmed parcels and trucks older than 24 hours use the historical price at
 *   the block time; 0 means there is no price on record (before about 2013);
 * - if the lookup fails, today's price is used and no "at the time" line appears;
 * - newer ones use the current price.
 */
export async function resolvePrice(
  source: DataSource,
  blockTimeSec: number | null | undefined,
  nowMs: number,
  fallbackCurrent: number | null | undefined,
  historicalAllowed = true,
): Promise<PriceContext> {
  if (historicalAllowed && blockTimeSec != null && isOldTimestamp(blockTimeSec, nowMs)) {
    const dateText = formatDateLong(blockTimeSec, 'UTC');
    try {
      const p = await source.getPriceAt(blockTimeSec);
      if (p === 0 || p == null) {
        return { price: null, historical: false, noPrice: p === 0, dateText, source: null };
      }
      if (Number.isFinite(p) && p > 0) {
        return { price: p, historical: true, noPrice: false, dateText, source: source.lastPriceSourceAt };
      }
    } catch {
      // fall through to today's price, with no "at the time" line
    }
  }
  const price = await currentPrice(source, fallbackCurrent);
  return {
    price,
    historical: false,
    noPrice: false,
    dateText: blockTimeSec != null ? formatDateLong(blockTimeSec, 'UTC') : '',
    source: source.lastPriceSource,
  };
}
