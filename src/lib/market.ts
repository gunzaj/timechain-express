import { RATE_MIN_GAP_MS, STORAGE_KEYS, type Tier } from './config';

export const LADDER = [
  0.5, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384, 512, 768, 1024,
] as const;

export function nearestRung(value: number): number {
  const v = Math.max(0.5, value);
  let best: number = LADDER[0];
  let bestDist = Infinity;
  for (const r of LADDER) {
    const d = Math.abs(Math.log(v / r));
    if (d < bestDist - 1e-12) {
      bestDist = d;
      best = r;
    }
  }
  return best;
}

export interface MarketTrackerOptions {
  rung?: number;
  onSave?: (rung: number) => void;
}

export interface MarketPollResult {
  rung: number;
  changed: boolean;
  pending?: number | null;
}

/** Relative tiers with dead band, 3-poll confirmation and instant jump (section 6A). */
export class MarketTracker {
  rung: number;
  pendingRung: number | null = null;
  pendingCount = 0;
  private onSave?: (rung: number) => void;

  constructor(opts: MarketTrackerOptions = {}) {
    this.rung = opts.rung ?? LADDER[1];
    this.onSave = opts.onSave;
  }

  poll(estimateRaw: number): MarketPollResult {
    const estimate = Math.max(0.5, Number.isFinite(estimateRaw) ? estimateRaw : 0.5);
    const ratio = estimate / this.rung;
    // 1. Dead band within 30% of the current rung; cancels any pending move.
    if (ratio >= 1 / 1.3 && ratio <= 1.3) {
      this.pendingRung = null;
      this.pendingCount = 0;
      return { rung: this.rung, changed: false, pending: null };
    }
    // 3. Jump 2.5x or more at once.
    if (ratio >= 2.5 || ratio <= 1 / 2.5) {
      const next = nearestRung(estimate);
      this.pendingRung = null;
      this.pendingCount = 0;
      return this.setRung(next);
    }
    // 2. Otherwise, require 3 polls in a row aiming at the same new rung.
    const candidate = nearestRung(estimate);
    if (candidate === this.rung) {
      this.pendingRung = null;
      this.pendingCount = 0;
      return { rung: this.rung, changed: false, pending: null };
    }
    if (this.pendingRung === candidate) {
      this.pendingCount += 1;
    } else {
      this.pendingRung = candidate;
      this.pendingCount = 1;
    }
    if (this.pendingCount >= 3) {
      this.pendingRung = null;
      this.pendingCount = 0;
      return this.setRung(candidate);
    }
    return { rung: this.rung, changed: false, pending: candidate };
  }

  private setRung(next: number): MarketPollResult {
    const changed = next !== this.rung;
    this.rung = next;
    if (changed) this.onSave?.(next);
    return { rung: this.rung, changed };
  }
}

export function tierFor(rate: number, marketM: number): Tier {
  const M = Math.max(0.5, marketM);
  const rushedLine = Math.max(2 * M, M + 3);
  if (rate >= rushedLine) return 'rushed';
  if (rate < 0.75 * M) return 'cheap';
  return 'normal';
}

export function tierLines(M: number): {
  cheap: string;
  normal: string;
  rushed: string;
  cheapBelow: number;
  normalFrom: number;
  rushedFrom: number;
} {
  const rushedFrom = Math.max(2 * M, M + 3);
  const cheapBelow = 0.75 * M;
  return {
    cheap: `under ${cheapBelow} sat/vB`,
    normal: `${cheapBelow} to ${rushedFrom} sat/vB`,
    rushed: `${rushedFrom} sat/vB and up`,
    cheapBelow,
    normalFrom: cheapBelow,
    rushedFrom,
  };
}

export function oldMarketTierRate(medianFee: number | undefined | null): number {
  const rung = nearestRung(medianFee && medianFee > 0 ? medianFee : 0.5);
  return rung;
}

export function loadSavedRung(): number | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.market);
    if (!raw) return null;
    const v = Number(raw);
    if (!Number.isFinite(v)) return null;
    // Snap to ladder in case an old value is stored.
    return nearestRung(v);
  } catch {
    return null;
  }
}

export function saveRung(rung: number): void {
  try {
    localStorage.setItem(STORAGE_KEYS.market, String(rung));
  } catch {
    // localStorage blocked: keep in memory only.
  }
}

/**
 * Wraps a tracker with the fee-reading rule: readings less than 25 seconds apart
 * are ignored, so "3 polls" is always about 90 seconds.
 */
export class FeeReadingGate {
  lastTs = 0;
  constructor(readonly tracker: MarketTracker, private minGapMs = RATE_MIN_GAP_MS) {}

  feed(estimate: number, now: number): MarketPollResult | null {
    if (this.lastTs && now - this.lastTs < this.minGapMs) return null;
    this.lastTs = now;
    return this.tracker.poll(estimate);
  }

  init(estimate: number): void {
    this.tracker.rung = nearestRung(estimate);
    this.tracker.pendingRung = null;
    this.tracker.pendingCount = 0;
    this.lastTs = Date.now();
  }
}
