import { STORAGE_KEYS } from './config';
import type { Moment } from './types';

function isMoment(v: unknown): v is Moment {
  if (!v || typeof v !== 'object') return false;
  const m = v as Record<string, unknown>;
  return (
    typeof m.name === 'string' &&
    typeof m.ts === 'number' &&
    Number.isFinite(m.ts) &&
    typeof m.tz === 'string' &&
    typeof m.height === 'number' &&
    typeof m.hash === 'string'
  );
}

export function loadMoments(): Moment[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(STORAGE_KEYS.moments);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isMoment).slice(0, 200);
  } catch {
    return [];
  }
}

export function saveMoments(list: Moment[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_KEYS.moments, JSON.stringify(list));
  } catch {
    // localStorage may be blocked in private mode; saved moments stay in memory only.
  }
}

/** Duplicates (same ts and tz) replace the old one. */
export function addMoment(list: Moment[], moment: Moment): Moment[] {
  const rest = list.filter((m) => !(m.ts === moment.ts && m.tz === moment.tz));
  return [moment, ...rest];
}

export function removeMoment(list: Moment[], ts: number, tz: string): Moment[] {
  return list.filter((m) => !(m.ts === ts && m.tz === tz));
}
