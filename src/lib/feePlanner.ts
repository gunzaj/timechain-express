import { satsToFiat } from './format';
import { exampleFeesRecommended } from './example';
import { diagnoseQueue } from './queue';
import type { FeesRecommended, MempoolBlock } from './types';

export const MAX_VSIZE = 100_000;

export type ParcelSizePreset = 'simple' | 'typical' | 'many';

export interface ParcelSizeOption {
  id: ParcelSizePreset;
  inputs: number;
  vbytes: number;
}

export const PARCEL_SIZES: readonly ParcelSizeOption[] = [
  { id: 'simple', inputs: 1, vbytes: 140 },
  { id: 'typical', inputs: 2, vbytes: 220 },
  { id: 'many', inputs: 8, vbytes: 620 },
];

export function totalFeeSats(rate: number, vbytes: number): number {
  if (!Number.isFinite(rate) || rate <= 0 || !Number.isFinite(vbytes) || vbytes <= 0) return 0;
  const raw = rate * vbytes;
  return Math.max(1, Math.ceil(raw - Number.EPSILON * raw));
}

export interface TestParcelProjection {
  truckIndex: number | null;
  behindQueue: boolean;
  visibleTrucks: number;
  totalSats: number;
}

export function projectTestParcel(
  rate: number,
  vbytes: number,
  projected: MempoolBlock[],
  fees: FeesRecommended | null,
): TestParcelProjection {
  const diag = diagnoseQueue(rate, projected, fees);
  return {
    truckIndex: diag.truckIndex,
    behindQueue: diag.behindQueue,
    visibleTrucks: diag.visibleTrucks,
    totalSats: totalFeeSats(rate, vbytes),
  };
}

export function meterScale(live: FeesRecommended | null, cached: FeesRecommended | null = null) {
  const fees = live ?? cached ?? exampleFeesRecommended();
  const maxRate = Math.max(20, Math.ceil((fees.fastestFee || 10) * 1.5));
  const quiet = fees.fastestFee <= fees.hourFee;
  const ticks = [...new Set([1, fees.economyFee ?? 1, fees.hourFee, fees.halfHourFee, fees.fastestFee, maxRate]
    .map(rate => Math.max(1, Math.ceil(rate))))].sort((a, b) => a - b);
  return { fees, maxRate, quiet, ticks, estimated: live == null };
}

export function rateAt(position: number, maxRate: number) {
  const t = Math.max(0, Math.min(100, position)) / 100;
  return Math.round(maxRate > 40 ? Math.exp(t * Math.log(maxRate)) : 1 + t * (maxRate - 1));
}

export function positionFor(rate: number, maxRate: number) {
  const value = Math.max(1, Math.min(rate, maxRate));
  const t = maxRate > 40 ? Math.log(value) / Math.log(maxRate) : (value - 1) / (maxRate - 1);
  return Math.round(100 * t);
}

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
