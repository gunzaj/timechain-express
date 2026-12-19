import { satsToFiat } from './format';
import type { FeesRecommended } from './types';

export const MAX_VSIZE = 100_000;

export function validSize(size: number | undefined): size is number {
  return size != null && Number.isInteger(size) && size > 0 && size <= MAX_VSIZE;
}

// Use the three time-targeted rates. The API's economyFee has no one-hour target.
const targets = ['fastestFee', 'halfHourFee', 'hourFee'] as const;

export function planFees(fees: FeesRecommended | null, size: number, price: number | null) {
  if (!fees || !validSize(size)) return null;
  const fiat = (sats: number) => Number.isFinite(price) ? satsToFiat(sats, price) : null;
  const quotes = targets.map(target => {
    const rate = fees[target];
    if (!Number.isFinite(rate) || rate <= 0) return null;
    const total = rate * size;
    // Avoid charging an extra sat for floating point noise (e.g. 1.1 × 100).
    const sats = Math.max(1, Math.ceil(total - Number.EPSILON * total));
    if (!Number.isSafeInteger(sats)) return null;
    return { target, rate, sats, fiat: fiat(sats) };
  });
  if (!quotes.some(Boolean)) return null;
  const express = quotes[0];
  const cheapest = quotes.reduce((best, quote) =>
    quote && (!best || quote.sats < best.sats) ? quote : best, express);
  const difference = express && cheapest ? express.sats - cheapest.sats : 0;
  const savings = cheapest && difference > 0
    ? { target: cheapest.target, sats: difference, fiat: fiat(difference) }
    : null;
  return { quotes, savings, targets };
}
