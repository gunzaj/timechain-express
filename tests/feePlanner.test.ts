import { describe, expect, it } from 'vitest';
import { MAX_VSIZE, meterScale, planFees, positionFor, rateAt, validSize } from '../src/lib/feePlanner';

const fees = { fastestFee: 5, halfHourFee: 3, hourFee: 2, economyFee: 1 };

describe('Fee-O-Meter', () => {
  it('collapses identical rates on a quiet highway', () => {
    const scale = meterScale({ fastestFee: 1, halfHourFee: 1, hourFee: 1, economyFee: 1 });
    expect(scale).toMatchObject({ quiet: true, ticks: [1, 20], maxRate: 20 });
    expect(positionFor(scale.fees.halfHourFee, scale.maxRate)).toBe(0);
  });

  it('keeps low fees precise during a congestion spike', () => {
    const { maxRate } = meterScale({ ...fees, fastestFee: 250 });
    expect(maxRate).toBe(375);
    expect(rateAt(50, maxRate)).toBe(19);
    expect(rateAt(100, maxRate)).toBe(375);
    for (let rate = 1; rate <= 15; rate++) {
      expect(rateAt(positionFor(rate, maxRate), maxRate)).toBe(rate);
    }
  });

  it('uses linear interpolation through a ceiling of 40', () => {
    expect(rateAt(50, 40)).toBe(21);
    expect(rateAt(50, 41)).toBe(6);
  });

  it('prefers cached data, falling back to example rates before the first quote', () => {
    expect(meterScale(null, fees)).toMatchObject({ fees, estimated: true });
    expect(meterScale(null)).toMatchObject({ estimated: true, fees: { fastestFee: 5, halfHourFee: 2 } });
    expect(meterScale(fees)).toMatchObject({ estimated: false });
  });
});

describe('fee planner', () => {
  it('uses the three time targets and compares the cheapest total to Express', () => {
    const plan = planFees(fees, 140, 100_000);
    expect(plan?.quotes.map(q => q?.sats)).toEqual([700, 420, 280]);
    expect(plan?.quotes[0]?.fiat).toBeCloseTo(0.70);
    expect(plan?.savings).toMatchObject({ target: 'hourFee', sats: 420 });
    expect(plan?.savings?.fiat).toBeCloseTo(0.42);
  });

  it('rounds up fractional sats before calculating savings', () => {
    const plan = planFees({ fastestFee: 1.1, halfHourFee: 0.505, hourFee: 0.504 }, 100, null);
    expect(plan?.quotes.map(q => q?.sats)).toEqual([110, 51, 51]);
    expect(plan?.savings?.sats).toBe(59);
  });

  it.each([null, 0, -1, Infinity, NaN])('retains sats without a valid price (%s)', price => {
    const plan = planFees(fees, 200, price);
    expect(plan?.quotes[0]).toMatchObject({ sats: 1000, fiat: null });
    expect(plan?.savings).toMatchObject({ sats: 600, fiat: null });
  });

  it('rejects invalid sizes, missing rates and empty estimates', () => {
    for (const size of [undefined, 0, -1, 1.2, NaN, Infinity, MAX_VSIZE + 1]) {
      expect(validSize(size)).toBe(false);
    }
    expect(validSize(MAX_VSIZE)).toBe(true);
    expect(planFees(fees, 0, null)).toBeNull();
    expect(planFees(null, 140, null)).toBeNull();
    expect(planFees({ fastestFee: NaN, halfHourFee: -1, hourFee: 0 }, 140, null)).toBeNull();
  });

  it('keeps usable tiers and avoids unsupported savings claims', () => {
    const partial = planFees({ ...fees, fastestFee: Infinity }, 140, null);
    expect(partial?.quotes.map(q => q?.sats)).toEqual([undefined, 420, 280]);
    expect(partial?.savings).toBeNull();
    expect(planFees({ ...fees, fastestFee: 2 }, 140, null)?.savings).toBeNull();
    expect(planFees({ ...fees, hourFee: 4 }, 140, null)?.savings?.target).toBe('halfHourFee');
  });
});
