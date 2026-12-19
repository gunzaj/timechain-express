import type { DataSource } from './data';
import { findBlockWithFallback, type FindDataSource, type FindError, type FindResult } from './find';
import { fillCopy } from './copy';
import { capitalize, formatFiat, formatGapWords, formatRewardBtc, rewardForHeight } from './format';
import type { Currency } from './config';
import { TIME } from './timeCopy';
import type { Block } from './types';

// Keep the tip used to bound the search, even when the primary request fails.
export async function lookupMoment(
  ts: number, primary: FindDataSource, fallback: FindDataSource,
): Promise<FindError | (FindResult & { source: 'mempool' | 'esplora'; tipHeight: number })> {
  let tipHeight = 0;
  const capture = (source: FindDataSource): FindDataSource => ({
    blockAtOrBefore: (time) => source.blockAtOrBefore(time),
    getRecentBlocks: (height) => source.getRecentBlocks(height),
    async getTip() {
      const tip = await source.getTip();
      tipHeight = tip.height;
      return tip;
    },
  });
  const result = await findBlockWithFallback(ts, capture(primary), capture(fallback));
  if ('error' in result) return result;
  const block = result.winner;
  if (!Number.isSafeInteger(block.height) || block.height < 0 ||
      !Number.isSafeInteger(block.timestamp) || block.timestamp <= 0 || !block.id) {
    return { error: 'notFound' } as const;
  }
  return { ...result, tipHeight };
}

export function snapshot(block: Block, tip: number) {
  const positiveInt = (n?: number) => n != null && Number.isSafeInteger(n) && n > 0 ? n : null;
  return {
    since: Number.isSafeInteger(tip) && tip >= block.height ? tip - block.height : null,
    transactions: positiveInt(block.tx_count),
    bytes: positiveInt(block.size),
    difficulty: block.difficulty && Number.isFinite(block.difficulty) && block.difficulty > 0
      ? block.difficulty.toLocaleString('en-GB', { maximumSignificantDigits: 5, notation: 'compact' })
      : null,
  };
}

// Conservative coverage boundary: avoid sparse early market data.
export const PRICE_START = Date.UTC(2013, 0, 1) / 1000;

export async function historicalPrice(source: Pick<DataSource, 'getPriceAt'>, ts: number, currency?: Currency) {
  if (ts < PRICE_START) return null;
  try {
    const quote = await source.getPriceAt(ts, currency);
    return quote != null && Number.isFinite(quote) && quote >= 0.01 ? quote : null;
  } catch {
    return null;
  }
}

export function priceLabel(price: number | null) {
  return price == null ? TIME.unavailable : fillCopy(TIME.approximate, { value: formatFiat(price) });
}

export function gapLabel(seconds: number) {
  const gap = formatGapWords(seconds);
  return Math.abs(seconds) < 60 ? capitalize(gap) : fillCopy(TIME.roundedGap, { gap });
}

export function subsidyLabel(height: number) {
  const btc = Math.floor(rewardForHeight(height) * 1e8) / 1e8;
  return fillCopy(TIME.btc, { value: formatRewardBtc(btc) });
}

export function momentStamp(ts: number, timeZone: string) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone, dateStyle: 'medium', timeStyle: 'medium', hourCycle: 'h23',
  }).format(ts * 1000);
}
