import { get, readable, writable } from 'svelte/store';
import { POLL_MS } from './config';
import { isNotFound, mempoolGate } from './data';
import { live } from './live';
import { markUserGesture, playChime } from './sound';
import { exampleMode, rawSource } from './store';
import { trackingCopy } from './trackingCopy';
import type { FeesRecommended, TxStatus } from './types';

const key = 'pp.parcels';
export const pinLimit = 10;
export const storageFailed = writable(false);

export function parsePins(raw: string | null): string[] {
  try {
    const values: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(values)) return [];
    return [...new Set(values.filter(id => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)))].slice(0, pinLimit);
  } catch {
    return [];
  }
}

function readPins() {
  try {
    return parsePins(localStorage.getItem(key));
  } catch {
    storageFailed.set(true);
    return [];
  }
}

export const pins = writable<string[]>(readPins(), set => {
  if (typeof window === 'undefined') return;
  if (!get(storageFailed)) set(readPins());
  const sync = (event: StorageEvent) => {
    if (event.key === key || event.key === null) set(parsePins(event.newValue));
  };
  window.addEventListener('storage', sync);
  return () => window.removeEventListener('storage', sync);
});

export function setPinned(id: string, pin: boolean) {
  if (!/^[a-f0-9]{64}$/.test(id)) return;
  const ids = get(pins).filter(item => item !== id);
  if (pin && ids.length >= pinLimit) return;
  if (pin) ids.unshift(id);
  pins.set(ids);
  try {
    if (ids.length) localStorage.setItem(key, JSON.stringify(ids));
    else localStorage.removeItem(key);
    storageFailed.set(false);
  } catch {
    storageFailed.set(true);
  }
}

export function estimateInclusion(rate: number, fees: FeesRecommended | null): keyof typeof trackingCopy.estimate | null {
  if (!fees || !Number.isFinite(rate) || rate < 0) return null;
  const { fastestFee, halfHourFee, hourFee } = fees;
  if (![fastestFee, halfHourFee, hourFee].every(n => Number.isFinite(n) && n > 0)) return null;
  if (rate >= fastestFee) return 'next';
  if (rate >= halfHourFee) return 'halfHour';
  if (rate >= hourFee) return 'hour';
  return 'later';
}

export function stampCount(status?: TxStatus, tip?: number | null) {
  if (!status?.confirmed) return 0;
  if (tip == null || status.block_height == null) return 1;
  return Math.max(1, tip - status.block_height + 1);
}

export const confirmationSound = writable(false);
export const notifications = writable(false);
export const notificationError = writable('');
export const canNotify = typeof Notification !== 'undefined' && typeof Notification.requestPermission === 'function';

export function toggleSound() {
  if (!get(confirmationSound)) markUserGesture();
  confirmationSound.update(enabled => !enabled);
}

export async function toggleNotifications() {
  notificationError.set('');
  if (get(notifications)) return notifications.set(false);
  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') notifications.set(true);
    else if (permission === 'denied') notificationError.set(trackingCopy.denied);
  } catch {
    notificationError.set(trackingCopy.unavailable);
  }
}

function alertConfirmation() {
  if (get(confirmationSound)) playChime();
  if (!get(notifications)) return;
  try {
    // No IDs, values or addresses on the lock screen.
    new Notification(trackingCopy.notification, { silent: true });
  } catch {
    notifications.set(false);
    notificationError.set(trackingCopy.unavailable);
  }
}

interface Reading {
  status?: TxStatus;
  error?: 'missing' | 'stale';
}

export const focusedParcel = writable<{ id: string; status?: TxStatus } | null>(null);
interface Tracking {
  readings: Record<string, Reading>;
  fees: FeesRecommended | null;
  offline: boolean;
}

// One poller for pinned parcels and the open transaction. Only IDs persist.
export const tracking = readable<Tracking>({ readings: {}, fees: null, offline: false }, set => {
  if (typeof window === 'undefined') return;
  const readings: Record<string, Reading> = {};
  const requests = new Map<string, AbortController>();
  let fees: FeesRecommended | null = null;
  let feeRequest: AbortController | null = null;
  let offline = navigator.onLine === false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let lastTip = get(live.state).tip?.id;
  const publish = () => set({ readings: { ...readings }, fees, offline });

  async function check(id: string) {
    if (requests.has(id)) return;
    const controller = new AbortController();
    requests.set(id, controller);
    try {
      const status = await rawSource().getTxStatus(id, controller.signal);
      if (controller.signal.aborted) return;
      const firstStamp = readings[id]?.status?.confirmed === false && status.confirmed;
      readings[id] = { status };
      if (firstStamp) alertConfirmation();
    } catch (error) {
      if (controller.signal.aborted) return;
      readings[id] = { status: readings[id]?.status, error: isNotFound(error) ? 'missing' : 'stale' };
    } finally {
      if (requests.get(id) === controller) requests.delete(id);
    }
    publish();
  }

  async function refreshFees() {
    const request = feeRequest = new AbortController();
    const result = await rawSource().getFeesRecommended(request.signal).catch(() => null);
    if (request.signal.aborted) return;
    feeRequest = null;
    fees = result;
    publish();
  }

  function poll(onlyNew = false) {
    if (offline || get(exampleMode) || mempoolGate.isPaused()) return;
    if (typeof document !== 'undefined' && document.hidden && !get(notifications) && !get(confirmationSound)) return;
    const tip = get(live.state).tip?.height;
    for (const [id, reading] of Object.entries(readings)) {
      if (onlyNew && (reading.status || reading.error)) continue;
      if (reading.error || stampCount(reading.status, tip) < 6) void check(id);
    }
    const focus = get(focusedParcel);
    if (focus && !readings[focus.id]?.status?.confirmed && !feeRequest && !(onlyNew && fees)) void refreshFees();
  }

  function sync(onlyNew = false) {
    const saved = get(pins);
    const focus = get(focusedParcel);
    const ids = new Set(saved);
    if (focus) ids.add(focus.id);
    offline = navigator.onLine === false;
    const paused = offline || get(exampleMode);
    for (const id of Object.keys(readings)) {
      if (paused || !ids.has(id)) {
        requests.get(id)?.abort();
        requests.delete(id);
      }
      if (!ids.has(id)) delete readings[id];
    }
    for (const id of ids) {
      readings[id] ??= {};
      if (focus?.id === id && !readings[id].status && focus.status) readings[id] = { status: focus.status };
    }
    if (paused || !ids.size) {
      clearInterval(timer);
      timer = undefined;
    }
    if (paused || !focus) {
      feeRequest?.abort();
      feeRequest = null;
      fees = null;
    }
    publish();
    if (!paused && ids.size) {
      poll(onlyNew);
      timer ??= setInterval(poll, POLL_MS);
    }
  }

  // Svelte subscriptions run immediately; initialise once after all are attached.
  let ready = false;
  const changed = () => { if (ready) sync(); };
  const unsubscribers = [
    pins.subscribe(() => { if (ready) sync(true); }),
    focusedParcel.subscribe(focus => { if (ready) sync(!focus); }), exampleMode.subscribe(changed),
    live.state.subscribe(({ tip }) => {
      if (tip?.id === lastTip) return;
      lastTip = tip?.id;
      if (ready) poll();
    }),
  ];
  ready = true;
  const resume = () => { if (!document.hidden) poll(); };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  sync();
  return () => {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', changed);
    window.removeEventListener('offline', changed);
    unsubscribers.forEach(unsubscribe => unsubscribe());
    if (timer) clearInterval(timer);
    for (const controller of requests.values()) controller.abort();
    feeRequest?.abort();
  };
});
