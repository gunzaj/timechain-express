// Find my block logic tests (spec sections 8 and 15). Offline: uses a fake data source.
import {
  zonedToUnix,
  pickClosest,
  findBlockForTs,
  findBlockWithFallback,
  parseApiTimestamp,
  type FindDataSource,
  type BlockAtOrBefore,
} from '../src/lib/find';
import { GENESIS_TIMESTAMP } from '../src/lib/config';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

console.log('zonedToUnix reference moments');
{
  const nicosia = zonedToUnix('2017-08-01', '15:00', 'Europe/Nicosia');
  check('Nicosia 2017-08-01 15:00 = 1501588800', nicosia.ok && nicosia.ts === 1501588800, JSON.stringify(nicosia));
  const nicosia2 = zonedToUnix('2020-05-11', '22:23:20', 'Europe/Nicosia');
  check('Nicosia 2020-05-11 22:23:20 = 1589225000', nicosia2.ok && nicosia2.ts === 1589225000, JSON.stringify(nicosia2));
  const ny = zonedToUnix('2024-04-20', '08:00', 'America/New_York');
  check('New York 2024-04-20 08:00 = 1713614400', ny.ok && ny.ts === 1713614400, JSON.stringify(ny));
  const utc = zonedToUnix('2024-04-20', '12:00', 'UTC');
  check('UTC 2024-04-20 12:00 = 1713614400', utc.ok && utc.ts === 1713614400, JSON.stringify(utc));
  const gap = zonedToUnix('2024-03-31', '02:30', 'Europe/Prague');
  check('Prague 2024-03-31 02:30 is a gap', !gap.ok, JSON.stringify(gap));
  const amb = zonedToUnix('2024-10-27', '02:30', 'Europe/Prague');
  check('Prague 2024-10-27 02:30 is ambiguous', amb.ok && amb.ambiguous === true, JSON.stringify(amb));
  const genesis = zonedToUnix('2009-01-03', '18:15:05', 'UTC');
  check('Genesis moment = 1231006505', genesis.ok && genesis.ts === 1231006505, JSON.stringify(genesis));
}

console.log('range checks');
{
  const before = 1230724800;
  check('2008-12-31 12:00 is before the first truck', before < GENESIS_TIMESTAMP);
}

console.log('pickClosest');
{
  // Row 1: floor 478551 at -1451 s, closest 478552 at +969 s.
  const rows = [
    { height: 478549, timestamp: 1501588800 - 1451 - 600 },
    { height: 478551, timestamp: 1501588800 - 1451 },
    { height: 478552, timestamp: 1501588800 + 969 },
    { height: 478553, timestamp: 1501588800 + 2500 },
  ];
  const winner = pickClosest(1501588800, rows)?.winner ?? null;
  check('Nicosia birthday picks 478552', winner?.height === 478552, JSON.stringify(winner));
  const tie = pickClosest(1000, [
    { height: 10, timestamp: 1000 - 100 },
    { height: 11, timestamp: 1000 + 100 },
  ]);
  check('tie goes to the earlier block', tie?.winner.height === 10);
}

function fakeSource(blocks: Array<{ height: number; timestamp: number }>): FindDataSource {
  const sorted = [...blocks].sort((a, b) => a.height - b.height);
  return {
    async getTip() {
      const top = sorted[sorted.length - 1];
      return { height: top.height, hash: `hash-${top.height}`, timestamp: top.timestamp };
    },
    async blockAtOrBefore(ts: number): Promise<BlockAtOrBefore | null> {
      let best: BlockAtOrBefore | null = null;
      for (const b of sorted) {
        if (b.timestamp <= ts) best = { height: b.height, hash: `hash-${b.height}`, timestamp: b.timestamp };
      }
      return best;
    },
    async getRecentBlocks(endHeight?: number) {
      const end = endHeight ?? sorted[sorted.length - 1]?.height ?? 0;
      return sorted
        .filter((b) => b.height <= end)
        .slice(-10)
        .reverse()
        .map((b) => ({ id: `hash-${b.height}`, height: b.height, timestamp: b.timestamp, tx_count: 1 }));
    },
  } as unknown as FindDataSource;
}

const sampleBlocks = Array.from({ length: 30 }, (_, i) => ({
  height: 100 + i,
  timestamp: 1_700_000_000 + i * 600 + (i % 3 === 0 ? 120 : -60),
}));

async function asyncChecks() {
  const source = fakeSource(sampleBlocks);
  const ts = 1_700_000_000 + 12 * 600 + 30;
  const res = await findBlockForTs(ts, source);
  check('findBlockForTs returns a winner inside h-3..h+3', 'winner' in res && Math.abs(res.winner.height - (100 + 12)) <= 3, JSON.stringify(res));
  if ('winner' in res) {
    const expected = pickClosest(ts, sampleBlocks.filter((b) => Math.abs(b.height - (100 + 12)) <= 3));
    check('winner equals pickClosest over the window', res.winner.height === expected?.winner.height);
    check('compared count is the window size', res.compared === 7, `compared=${res.compared}`);
  }

  // Fallback: primary throws, Esplora returns the same blocks.
  const primary = {
    ...fakeSource(sampleBlocks),
    async blockAtOrBefore(): Promise<BlockAtOrBefore | null> {
      throw new Error('down');
    },
  } as unknown as FindDataSource;
  const fb = await findBlockWithFallback(ts, primary, fakeSource(sampleBlocks));
  check('fallback returns a winner', 'winner' in fb && fb.source === 'esplora' && 'winner' in res && fb.winner.height === res.winner.height, JSON.stringify(fb));

  // Before genesis / future are rejected before any call.
  let called = 0;
  const spy = {
    async getTip() {
      called += 1;
      return { height: 1, hash: 'x', timestamp: 1231006505 };
    },
    async blockAtOrBefore() {
      called += 1;
      return null;
    },
    async getRecentBlocks() {
      called += 1;
      return [];
    },
  } as unknown as FindDataSource;
  const early = await findBlockForTs(1230724800, spy);
  check('before first truck error, no data call', 'error' in early && early.error === 'beforeFirst' && called === 0, JSON.stringify(early));
  const future = await findBlockForTs(Math.floor(Date.now() / 1000) + 3600, spy);
  check('future error, no data call', 'error' in future && future.error === 'future' && called === 0, JSON.stringify(future));

  check('parseApiTimestamp handles ISO strings', parseApiTimestamp('2024-04-20T00:09:27Z') === 1713571767);

  // Window fetch misses the floor height; a follow-up fetch at the floor fills the real record.
  const floorTs = 1_700_000_000 + 12 * 600 + 30;
  const sparse = {
    async getTip() {
      return { height: 129, hash: 'hash-129', timestamp: 1_700_000_000 + 29 * 600 };
    },
    async blockAtOrBefore() {
      return { height: 112, hash: 'hash-112', timestamp: 1_700_000_000 + 12 * 600 };
    },
    async getRecentBlocks(endHeight?: number) {
      if (endHeight === 115) {
        return [115, 114, 113].map((height) => ({
          id: `hash-${height}`,
          height,
          timestamp: 1_700_000_000 + (height - 100) * 600,
          tx_count: 4,
          extras: { medianFee: 2 },
        }));
      }
      const end = endHeight ?? 129;
      return [end, end - 1, end - 2]
        .filter((height) => height >= 100)
        .map((height) => ({
          id: `hash-${height}`,
          height,
          timestamp: 1_700_000_000 + (height - 100) * 600,
          tx_count: 7,
          extras: { medianFee: 3 },
        }));
    },
  } as unknown as FindDataSource;
  const filled = await findBlockForTs(floorTs, sparse);
  check(
    'missing floor window is refilled with a real block record',
    'winner' in filled && filled.winner.tx_count > 0 && filled.winner.height === 112,
    JSON.stringify(filled),
  );
}

asyncChecks()
  .then(() => {
    if (failures > 0) {
      console.error(`\n${failures} find check(s) failed`);
      process.exit(1);
    }
    console.log('\nAll find checks passed.');
  })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
