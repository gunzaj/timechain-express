import { GENESIS_TIMESTAMP } from './config';
import type { Block, Tip } from './types';

export interface ZonedResult {
  ok: boolean;
  ts: number | null;
  ambiguous: boolean;
  gap: boolean;
}

function getTzParts(utcMs: number, tz: string): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = dtf.formatToParts(new Date(utcMs));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour') % 24,
    minute: get('minute'),
    second: get('second'),
  };
}

function offsetAt(utcMs: number, tz: string): number {
  const p = getTzParts(utcMs, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/**
 * Convert a local date/time in an IANA timezone to Unix seconds, DST-safe.
 * Tries offsets around the date and keeps only those that round-trip.
 */
export function zonedToUnix(dateStr: string, timeStr: string, tz: string): ZonedResult {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const tm = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim());
  if (!dm || !tm) return { ok: false, ts: null, ambiguous: false, gap: true };
  const year = Number(dm[1]);
  const month = Number(dm[2]);
  const day = Number(dm[3]);
  const hour = Number(tm[1]);
  const minute = Number(tm[2]);
  const second = Number(tm[3] ?? 0);
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return { ok: false, ts: null, ambiguous: false, gap: true };
  }
  const localMs = Date.UTC(year, month - 1, day, hour, minute, second);
  const base = Date.UTC(year, month - 1, day, hour, minute, second);

  const probeOffsets: number[] = [];
  for (const h of [-48, -24, -12, 0, 12, 24, 48]) {
    const off = offsetAt(base + h * 3600_000, tz);
    if (!probeOffsets.includes(off)) probeOffsets.push(off);
  }

  const candidates = new Set<number>();
  for (const off of probeOffsets) {
    const candMs = localMs - off;
    const p = getTzParts(candMs, tz);
    if (
      p.year === year &&
      p.month === month &&
      p.day === day &&
      p.hour === hour &&
      p.minute === minute &&
      p.second === second
    ) {
      candidates.add(Math.floor(candMs / 1000));
    }
  }

  const sorted = [...candidates].sort((a, b) => a - b);
  if (sorted.length === 0) {
    return { ok: false, ts: null, ambiguous: false, gap: true };
  }
  return { ok: true, ts: sorted[0], ambiguous: sorted.length > 1, gap: false };
}

export interface LocalParts {
  date: string;
  time: string;
}

export function unixToLocalParts(ts: number, tz: string): LocalParts {
  const p = getTzParts(ts * 1000, tz);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    date: `${p.year}-${pad(p.month)}-${pad(p.day)}`,
    time: `${pad(p.hour)}:${pad(p.minute)}`,
  };
}

export function pickClosest<T extends { height: number; timestamp: number }>(
  momentTs: number,
  blocks: T[],
): { winner: T; winnerIndex: number; prior: T | null; next: T | null; compared: number } | null {
  if (!blocks.length) return null;
  const sortedByHeight = [...blocks].sort((a, b) => a.height - b.height);
  let winner = sortedByHeight[0];
  let winnerIndex = 0;
  let bestAbs = Math.abs(winner.timestamp - momentTs);
  for (let i = 1; i < sortedByHeight.length; i++) {
    const b = sortedByHeight[i];
    const abs = Math.abs(b.timestamp - momentTs);
    if (abs < bestAbs) {
      bestAbs = abs;
      winner = b;
      winnerIndex = i;
    } else if (abs === bestAbs) {
      // Ties go to the earlier block (lower timestamp, then lower height).
      if (
        b.timestamp < winner.timestamp ||
        (b.timestamp === winner.timestamp && b.height < winner.height)
      ) {
        winner = b;
        winnerIndex = i;
      }
    }
  }
  return {
    winner,
    winnerIndex,
    prior: winnerIndex > 0 ? sortedByHeight[winnerIndex - 1] : null,
    next: winnerIndex < sortedByHeight.length - 1 ? sortedByHeight[winnerIndex + 1] : null,
    compared: sortedByHeight.length,
  };
}

export interface BlockAtOrBefore {
  height: number;
  hash: string;
  timestamp: number;
}

export interface FindDataSource {
  getTip(): Promise<Tip>;
  getRecentBlocks(endHeight?: number): Promise<Block[]>;
  blockAtOrBefore(ts: number): Promise<BlockAtOrBefore | null>;
}

export interface FindResult {
  winner: Block;
  prior: Block | null;
  next: Block | null;
  compared: number;
  floorHeight: number;
  gapSeconds: number;
}

export interface FindError {
  error: 'beforeFirst' | 'future' | 'notFound';
}

export async function findBlockForTs(
  momentTs: number,
  source: FindDataSource,
  opts: { nowSec?: number } = {},
): Promise<FindResult | FindError> {
  const nowSec = opts.nowSec ?? Math.floor(Date.now() / 1000);
  if (momentTs < GENESIS_TIMESTAMP) return { error: 'beforeFirst' };
  if (momentTs > nowSec) return { error: 'future' };

  const floor = await source.blockAtOrBefore(momentTs);
  if (!floor) return { error: 'beforeFirst' };
  const tip = await source.getTip();
  const start = Math.max(0, Math.min(tip.height, floor.height + 3));
  const fetched = await source.getRecentBlocks(start);
  const minH = Math.max(0, floor.height - 3);
  const maxH = floor.height + 3;
  const window = new Map<number, Block>();
  for (const b of fetched) {
    if (b.height >= minH && b.height <= maxH) window.set(b.height, b);
  }
  if (!window.has(floor.height)) {
    const around = await source.getRecentBlocks(floor.height);
    for (const b of around) {
      if (b.height >= minH && b.height <= maxH) window.set(b.height, b);
    }
  }
  if (!window.has(floor.height)) {
    window.set(floor.height, {
      id: floor.hash,
      height: floor.height,
      timestamp: floor.timestamp,
      tx_count: 0,
      extras: {},
    });
  }
  const blocks = [...window.values()];
  const picked = pickClosest(momentTs, blocks);
  if (!picked) return { error: 'notFound' };
  let winner = picked.winner;
  if (!winner.tx_count) {
    const full = (await source.getRecentBlocks(winner.height)).find((b) => b.height === winner.height);
    if (full) winner = full;
  }
  return {
    winner,
    prior: picked.prior,
    next: picked.next,
    compared: picked.compared,
    floorHeight: floor.height,
    gapSeconds: winner.timestamp - momentTs,
  };
}

export async function findBlockWithFallback(
  momentTs: number,
  primary: FindDataSource,
  fallback: FindDataSource,
  opts: { nowSec?: number } = {},
): Promise<(FindResult & { source: 'mempool' | 'esplora' }) | FindError> {
  try {
    const res = await findBlockForTs(momentTs, primary, opts);
    if ('error' in res) return res;
    return { ...res, source: 'mempool' };
  } catch {
    try {
      const res = await findBlockForTs(momentTs, fallback, opts);
      if ('error' in res) return res;
      return { ...res, source: 'esplora' };
    } catch {
      throw new Error('find failed');
    }
  }
}

/** Validate ISO timestamp or numeric timestamp into Unix seconds. */
export function parseApiTimestamp(value: string | number): number {
  if (typeof value === 'number') return Math.floor(value);
  const ms = Date.parse(value);
  if (!Number.isNaN(ms)) return Math.floor(ms / 1000);
  const n = Number(value);
  return Number.isFinite(n) ? Math.floor(n) : 0;
}
