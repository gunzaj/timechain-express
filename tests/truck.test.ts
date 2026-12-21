import { describe, expect, it } from 'vitest';
import { packTruck } from '../src/lib/truck';

const parcel = (id: number, vsize = 200) => ({ txid: String(id), vsize, rate: 1 });

describe('truck cutaway', () => {
  it('does not fabricate cargo when empty or coinbase only', () => {
    expect(packTruck([], 200, 50000, 110)).toEqual([]);
    expect(packTruck([parcel(1)], 1, 200, 110)).toEqual([]);
    expect(packTruck([parcel(1, NaN)], 2, 0, 110)).toEqual([]);
  });

  it.each([48, 110])('includes the bundled tile in the %i rectangle budget', limit => {
    const feed = Array.from({ length: 4500 }, (_, index) => parcel(index));
    const tiles = packTruck(feed, 4500, 900000, limit);
    expect(tiles).toHaveLength(limit);
    expect(tiles.at(-1)).toMatchObject({ parcel: null, count: 4501 - limit, vsize: 200 * (4501 - limit) });
    expect(tiles.every(t => t.w > 0 && t.h > 0)).toBe(true);
  });

  it('keeps real parcel areas proportional and counts omitted rows from a partial feed', () => {
    const [big, small, bundle] = packTruck([parcel(1, 200), parcel(2, 800)], 2500, 950000, 48);
    expect(big.parcel?.txid).toBe('2');
    expect(big.w * big.h).toBeCloseTo(4 * small.w * small.h);
    expect(bundle).toMatchObject({ parcel: null, count: 2498, vsize: 949000 });
  });
});
