import { get } from 'svelte/store';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POLL_MS } from '../src/lib/config';
import { MempoolSource, NotFoundError } from '../src/lib/data';
import { exampleMode, rawSource } from '../src/lib/store';
import {
  estimateInclusion, focusedParcel, notifications, parsePins, pinLimit, pins, setPinned,
  stampCount, storageFailed, toggleNotifications, tracking,
} from '../src/lib/tracking';

const id = 'a'.repeat(64);
const other = 'b'.repeat(64);
const pending = { confirmed: false };
const loaded = { confirmed: true, block_height: 100 };
const fees = { fastestFee: 8, halfHourFee: 4, hourFee: 2 };
let stop: (() => void) | undefined;

afterEach(() => {
  stop?.();
  stop = undefined;
  focusedParcel.set(null);
  exampleMode.set(false);
  notifications.set(false);
  pins.set([]);
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('parcel tracking', () => {
  it('uses inclusive fee thresholds and avoids guesses without valid fees', () => {
    expect([8, 4, 2, 1].map(rate => estimateInclusion(rate, fees))).toEqual(['next', 'halfHour', 'hour', 'later']);
    expect(estimateInclusion(10, null)).toBeNull();
    expect(estimateInclusion(10, { ...fees, hourFee: NaN })).toBeNull();
    expect(estimateInclusion(NaN, fees)).toBeNull();
  });

  it('counts the first stamp even before the tip catches up', () => {
    expect(stampCount(pending, 105)).toBe(0);
    expect(stampCount(loaded)).toBe(1);
    expect(stampCount(loaded, 99)).toBe(1);
    expect(stampCount(loaded, 105)).toBe(6);
  });

  it('saves only distinct valid IDs and keeps working if storage is blocked', () => {
    expect(parsePins('not JSON')).toEqual([]);
    expect(parsePins(JSON.stringify([null, {}, 'hello', id, id, other]))).toEqual([id, other]);
    expect(parsePins(JSON.stringify(Array.from({ length: 20 }, (_, i) => i.toString(16).padStart(64, '0'))))).toHaveLength(pinLimit);
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    setPinned(id, true);
    setPinned(other, true);
    expect(setItem).toHaveBeenLastCalledWith('pp.parcels', JSON.stringify([other, id]));
    setItem.mockImplementation(() => { throw Error(); });
    setPinned(other, false);
    expect(get(pins)).toEqual([id]);
    expect(get(storageFailed)).toBe(true);
  });

  it('queries the lightweight status endpoint without the browser cache', async () => {
    const fetchImpl = vi.fn(async () => Response.json(loaded));
    const source = new MempoolSource({ fetchImpl });
    expect(await source.getTxStatus(id)).toEqual(loaded);
    expect(fetchImpl).toHaveBeenCalledWith(expect.stringContaining(`/tx/${id}/status`), expect.objectContaining({ cache: 'no-store' }));
  });

  it('recovers from missing, offline and example states, alerts once, and cleans up', async () => {
    vi.useFakeTimers();
    const browser = new EventTarget();
    const network = { onLine: true };
    const notify = vi.fn();
    const permission = vi.fn(async () => 'granted');
    vi.stubGlobal('window', browser);
    vi.stubGlobal('navigator', network);
    vi.stubGlobal('Notification', Object.assign(notify, { requestPermission: permission }));
    vi.spyOn(rawSource(), 'getFeesRecommended').mockResolvedValue(fees);
    const check = vi.spyOn(rawSource(), 'getTxStatus')
      .mockResolvedValueOnce(pending).mockRejectedValueOnce(new NotFoundError()).mockResolvedValue(loaded);
    focusedParcel.set({ id, status: pending });
    stop = tracking.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(get(tracking).readings[id]).toEqual({ status: pending, error: 'missing' });
    expect(get(tracking).fees).toEqual(fees);
    expect(permission).not.toHaveBeenCalled();
    await toggleNotifications();
    network.onLine = false;
    browser.dispatchEvent(new Event('offline'));
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(get(tracking).offline).toBe(true);
    exampleMode.set(true);
    network.onLine = true;
    browser.dispatchEvent(new Event('online'));
    expect(check).toHaveBeenCalledTimes(2);
    exampleMode.set(false);
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(get(tracking).readings[id].status).toEqual(loaded);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(notify.mock.calls)).not.toContain(id);
    stop();
    stop = undefined;
    browser.dispatchEvent(new Event('online'));
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(check).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(0);
  });
});
