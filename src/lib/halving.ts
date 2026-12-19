import { HALVING_INTERVAL } from './config';
import { formatMonthYear, formatRewardBtc, formatYears, rewardForHeight } from './format';

export interface HalvingInfo {
  tip: number;
  nextHeight: number;
  left: number;
  rewardNow: number;
  rewardAfter: number;
  rewardNowText: string;
  rewardAfterText: string;
  paceSec: number;
  paceFallback: boolean;
  etaMs: number;
  monthYear: string;
  progress: number;
  yearsText: string;
}

export const FALLBACK_PACE_SEC = 600;
export const MIN_PACE_MS = 5 * 60 * 1000;
export const MAX_PACE_MS = 25 * 60 * 1000;

/**
 * Halving countdown arithmetic (section 9A).
 * next = (floor(tip / 210000) + 1) * 210000, reward = 50 / 2^floor(tip / 210000).
 * Pace comes from difficulty-adjustment timeAvg in milliseconds, valid from 5 to
 * 25 minutes; otherwise 10 minutes and the fallback is called out.
 */
export function computeHalving(
  tip: number,
  difficulty: { timeAvg?: number } | null | undefined,
  nowMs = Date.now(),
): HalvingInfo {
  const t = Math.max(0, Math.floor(tip));
  const era = Math.floor(t / HALVING_INTERVAL);
  const nextHeight = (era + 1) * HALVING_INTERVAL;
  const left = nextHeight - t;
  const rewardNow = rewardForHeight(t);
  const rewardAfter = rewardNow / 2;
  const rawAvg = difficulty?.timeAvg;
  const paceValid =
    rawAvg != null && Number.isFinite(rawAvg) && rawAvg >= MIN_PACE_MS && rawAvg <= MAX_PACE_MS;
  const paceSec = paceValid ? (rawAvg as number) / 1000 : FALLBACK_PACE_SEC;
  const etaMs = nowMs + left * paceSec * 1000;
  return {
    tip: t,
    nextHeight,
    left,
    rewardNow,
    rewardAfter,
    rewardNowText: formatRewardBtc(rewardNow),
    rewardAfterText: formatRewardBtc(rewardAfter),
    paceSec,
    paceFallback: !paceValid,
    etaMs,
    monthYear: formatMonthYear(etaMs),
    progress: (t % HALVING_INTERVAL) / HALVING_INTERVAL,
    yearsText: formatYears(left * paceSec),
  };
}
