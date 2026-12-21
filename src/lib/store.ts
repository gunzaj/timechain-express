import { derived, get, writable } from 'svelte/store';
import { CURRENCIES, DEFAULT_CURRENCY, STORAGE_KEYS, THEMES, type Currency, type Theme, type TokensSetting, type Units } from './config';
import { setCurrency } from './currency';
import {
  FeeReadingGate,
  MarketTracker,
  loadSavedRung,
  nearestRung,
  saveRung,
  type MarketPollResult,
} from './market';
import { mempoolGate, cachedMempoolSource, mempoolSource, type DataSource, type RateGate } from './data';
import { ExampleSource, exampleFeesRecommended, exampleProjected, exampleRecentTxs, loadFixtures } from './example';

// ---------------------------------------------------------------------------
// Settings (section 12A)
// ---------------------------------------------------------------------------

export interface Settings {
  currency: Currency;
  learn: boolean;
  nerd: boolean;
  units: Units;
  tokens: TokensSetting;
  sound: boolean;
  theme: Theme;
}

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // localStorage blocked (private mode): settings live for this tab only.
  }
}

export function defaultSettings(): Settings {
  return { currency: DEFAULT_CURRENCY, learn: false, nerd: false, units: 'btc', tokens: 'collapse', sound: false, theme: 'paper' };
}

export function loadSettings(): Settings {
  const s = defaultSettings();
  s.currency = CURRENCIES.find(code => code === safeGet(STORAGE_KEYS.currency)) ?? DEFAULT_CURRENCY;
  s.learn = safeGet(STORAGE_KEYS.learn) === '1';
  const nerd = safeGet(STORAGE_KEYS.nerd);
  if (nerd === '1' || nerd === 'true') s.nerd = true;
  const units = safeGet(STORAGE_KEYS.units);
  if (units === 'sats' || units === 'btc') s.units = units;
  const tokens = safeGet(STORAGE_KEYS.tokens);
  if (tokens === 'show' || tokens === 'collapse' || tokens === 'hide') s.tokens = tokens;
  const sound = safeGet(STORAGE_KEYS.sound);
  if (sound === '1' || sound === 'true') s.sound = true;
  const theme = safeGet(STORAGE_KEYS.theme);
  s.theme = THEMES.find(t => t === theme) ?? 'paper';
  return s;
}

// Current inspection stays local to this tab and is never persisted.
export const selectedParcel = writable('');
export const settings = writable<Settings>(loadSettings());

settings.subscribe((s) => {
  setCurrency(s.currency);
  safeSet(STORAGE_KEYS.currency, s.currency);
  safeSet(STORAGE_KEYS.learn, s.learn ? '1' : '0');
  safeSet(STORAGE_KEYS.nerd, s.nerd ? '1' : '0');
  safeSet(STORAGE_KEYS.units, s.units);
  safeSet(STORAGE_KEYS.tokens, s.tokens);
  safeSet(STORAGE_KEYS.sound, s.sound ? '1' : '0');
  safeSet(STORAGE_KEYS.theme, s.theme);
});

export function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]): void {
  settings.update((s) => ({ ...s, [key]: value }));
}

const surprises = ['wave', 'cat', 'shades', 'horn'] as const;
export type Surprise = typeof surprises[number];
const found = new Set((safeGet(STORAGE_KEYS.discoveries) ?? '').split(',').filter(Boolean));
const completed = () => surprises.every(kind => found.has(kind));
export const goldUnlocked = writable(completed());
export const goldPaint = writable(completed() && safeGet(STORAGE_KEYS.paint) !== 'orange');

export function discover(kind: Surprise) {
  if (found.has(kind)) return;
  found.add(kind);
  safeSet(STORAGE_KEYS.discoveries, [...found].join(','));
  if (completed()) {
    goldUnlocked.set(true);
    goldPaint.set(true);
  }
}

export function togglePaint() {
  goldPaint.update(gold => {
    safeSet(STORAGE_KEYS.paint, gold ? 'orange' : 'gold');
    return !gold;
  });
}

// ---------------------------------------------------------------------------
// Relative fee market (section 6A)
// ---------------------------------------------------------------------------

export const marketRung = writable<number>(loadSavedRung() ?? nearestRung(2));

export class MarketSession {
  tracker: MarketTracker;
  gate: FeeReadingGate;
  hasSaved: boolean;

  constructor() {
    const saved = loadSavedRung();
    this.hasSaved = saved != null;
    this.tracker = new MarketTracker({
      rung: saved ?? nearestRung(2),
      onSave: (rung) => {
        saveRung(rung);
        marketRung.set(rung);
      },
    });
    this.gate = new FeeReadingGate(this.tracker);
    marketRung.set(this.tracker.rung);
  }

  /**
   * Feed one halfHourFee reading. The first reading after a reload initialises
   * the rung when nothing was saved; later readings go through the dead band,
   * the 3-poll confirmation and the 2.5x jump (never closer than 25 s apart).
   */
  feed(estimate: number, now = Date.now()): MarketPollResult {
    if (!Number.isFinite(estimate) || estimate <= 0) {
      return { rung: this.tracker.rung, changed: false };
    }
    if (!this.hasSaved) {
      this.hasSaved = true;
      this.gate.init(estimate);
      saveRung(this.tracker.rung);
      marketRung.set(this.tracker.rung);
      return { rung: this.tracker.rung, changed: true };
    }
    const result = this.gate.feed(estimate, now);
    if (result) {
      marketRung.set(result.rung);
      return result;
    }
    return { rung: this.tracker.rung, changed: false };
  }
}

export const marketSession = new MarketSession();

// ---------------------------------------------------------------------------
// 429 gate view for the banner
// ---------------------------------------------------------------------------

export interface GateInfo {
  paused: boolean;
  pausedUntil: number;
  pauseMs: number;
  repeats: number;
  resumeSeq: number;
  tick: number;
}

export const gateInfo = writable<GateInfo>({
  paused: false,
  pausedUntil: 0,
  pauseMs: 0,
  repeats: 0,
  resumeSeq: 0,
  tick: Date.now(),
});

let gateTimer: ReturnType<typeof setTimeout> | null = null;
let wasPaused = false;

export function watchGate(gate: RateGate = mempoolGate): () => void {
  const sync = () => {
    const now = Date.now();
    const remaining = gate.remainingMs(now);
    const paused = remaining > 0;
    const justResumed = wasPaused && !paused;
    wasPaused = paused;
    gateInfo.update((g) => ({
      paused,
      pausedUntil: gate.pausedUntil,
      pauseMs: gate.pauseMs,
      repeats: gate.repeats,
      resumeSeq: g.resumeSeq + (justResumed ? 1 : 0),
      tick: now,
    }));
    if (gateTimer) clearTimeout(gateTimer);
    gateTimer = null;
    if (paused) {
      gateTimer = setTimeout(sync, remaining + 30);
    }
  };
  const unsub = gate.subscribe(() => sync());
  return () => {
    unsub();
    if (gateTimer) clearTimeout(gateTimer);
    gateTimer = null;
  };
}

// ---------------------------------------------------------------------------
// Example mode, toast, live state shell
// ---------------------------------------------------------------------------

export const exampleMode = writable<boolean>(false);

export interface ToastData {
  height: number;
  txCount: number;
  driver?: string | null;
  seq: number;
}

export const toastData = writable<ToastData | null>(null);

export function showToast(height: number, txCount: number, driver?: string | null): void {
  toastData.update((old) => ({ height, txCount, driver: driver ?? null, seq: (old?.seq ?? 0) + 1 }));
}

// ---------------------------------------------------------------------------
// Source selection (never calls fetch directly from a screen)
// ---------------------------------------------------------------------------

let exampleSource: ExampleSource | null = null;

export async function getSource(): Promise<DataSource> {
  if (get(exampleMode)) {
    if (!exampleSource) {
      const fixtures = await loadFixtures();
      exampleSource = new ExampleSource(fixtures);
    }
    return exampleSource;
  }
  return cachedMempoolSource;
}

/** Raw source used by the live engine (no cache for tip and queue). */
export function rawSource(): typeof mempoolSource {
  return mempoolSource;
}

/** Build the initial example-mode live payload once fixtures are loaded. */
export async function buildExampleLive() {
  const fixtures = await loadFixtures();
  const source = exampleSource ?? new ExampleSource(fixtures);
  exampleSource = source;
  const blocks = await source.getRecentBlocks();
  const tip = await source.getTip();
  const projected = exampleProjected(fixtures);
  const mempool = { count: projected[0]?.nTx ?? 0, vsize: projected[0]?.blockVSize ?? 0 };
  return {
    tipBlock: blocks[0] ?? null,
    tip,
    blocks,
    projected,
    mempool,
    price: await source.getPriceNow(),
    fees: exampleFeesRecommended(),
    difficulty: await source.getDifficultyAdjustment(),
    recentTxs: exampleRecentTxs(fixtures),
  };
}

export const exampleFeeds = { exampleFeesRecommended, exampleProjected, exampleRecentTxs };

// Re-export for screens that only need the market rung value.
export const marketRungValue = derived(marketRung, (r) => r);

/** The usual-price rung used for painting parcels. Example mode shows example shades. */
export const currentMarket = derived([marketRung, exampleMode], ([r, ex]) => (ex ? 2 : r));
