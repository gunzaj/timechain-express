// Relative fee-tier tests (spec section 6A).
import { MarketTracker, FeeReadingGate, nearestRung, tierFor, oldMarketTierRate } from '../src/lib/market';

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

console.log('market: dead band');
{
  const t = new MarketTracker({ rung: 2 });
  let changes = 0;
  for (let i = 0; i < 100; i++) {
    const est = 2 * (1 + (i % 2 === 0 ? 0.25 : -0.25));
    if (t.poll(est).changed) changes += 1;
  }
  check('±25% noise around 2 gives 0 changes in 100 polls', changes === 0 && t.rung === 2, `changes=${changes} rung=${t.rung}`);
}

console.log('market: alternating readings');
{
  const t = new MarketTracker({ rung: 2 });
  let changes = 0;
  for (let i = 0; i < 50; i++) {
    if (t.poll(i % 2 === 0 ? 2 : 4).changed) changes += 1;
  }
  check('alternating 2 and 4 each poll gives no change', changes === 0 && t.rung === 2, `changes=${changes} rung=${t.rung}`);
}

console.log('market: 3-poll confirmation');
{
  const t = new MarketTracker({ rung: 2 });
  const a = t.poll(4);
  const b = t.poll(4);
  const rungAfterTwo = t.rung;
  const c = t.poll(4);
  check('2x step held for 2 polls gives no change', !a.changed && !b.changed && rungAfterTwo === 2, JSON.stringify({ a, b, rungAfterTwo }));
  check('3rd poll gives exactly one change to 4', c.changed && t.rung === 4, JSON.stringify({ a, b, c, rung: t.rung }));
  const after = t.poll(4);
  check('a further same poll does not change again', !after.changed);
}

console.log('market: 2.5x jump is immediate');
{
  const t = new MarketTracker({ rung: 2 });
  const r = t.poll(8);
  check('4x jump changes at once to 8', r.changed && t.rung === 8, JSON.stringify(r));
  const t2 = new MarketTracker({ rung: 2 });
  const r2 = t2.poll(5);
  check('2.5x jump changes at once to 6 (nearest rung to 5)', r2.changed && t2.rung === 6, JSON.stringify({ r2, rung: t2.rung }));
  const t3 = new MarketTracker({ rung: 8 });
  const r3 = t3.poll(2);
  check('4x drop changes at once to 2', r3.changed && t3.rung === 2, JSON.stringify({ r3, rung: t3.rung }));
}

console.log('market: 20% drop never moves');
{
  const t = new MarketTracker({ rung: 2 });
  let changes = 0;
  for (let i = 0; i < 40; i++) if (t.poll(1.6).changed) changes += 1;
  check('20% drop gives 0 changes', changes === 0 && t.rung === 2, `changes=${changes}`);
}

console.log('market: 3-poll reading gate (25 s)');
{
  const gate = new FeeReadingGate(new MarketTracker({ rung: 2 }), 25000);
  check('first reading counts (jump to 8)', gate.feed(8, 1_000_000)?.changed === true && gate.tracker.rung === 8);
  check('reading 20 s later is ignored', gate.feed(2, 1_020_000) === null && gate.tracker.rung === 8);
  check('reading 30 s later counts (jump back to 2)', gate.feed(2, 1_030_000)?.changed === true && gate.tracker.rung === 2);
}

console.log('market: ladder and tiers');
{
  const ladder = [0.5, 1, 1.5, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384, 512, 768, 1024];
  for (const r of ladder) check(`nearestRung(${r}) = ${r}`, nearestRung(r) === r);
  check('M=2: 1.49 cheap', tierFor(1.49, 2) === 'cheap');
  check('M=2: 1.5 normal', tierFor(1.5, 2) === 'normal');
  check('M=2: 4.99 normal', tierFor(4.99, 2) === 'normal');
  check('M=2: 5 rushed', tierFor(5, 2) === 'rushed');
  check('M=32: 23.9 cheap', tierFor(23.9, 32) === 'cheap');
  check('M=32: 24 normal', tierFor(24, 32) === 'normal');
  check('M=32: 63.9 normal', tierFor(63.9, 32) === 'normal');
  check('M=32: 64 rushed', tierFor(64, 32) === 'rushed');
  check('M=1: M+3 guard makes 4 the rushed line', tierFor(3.9, 1) === 'normal' && tierFor(4, 1) === 'rushed');
  check('old truck median 2.2 snaps to 2', oldMarketTierRate(2.2) === 2);
  check('old truck missing median defaults to 0.5', oldMarketTierRate(undefined) === 0.5);
}

if (failures > 0) {
  console.error(`\n${failures} market check(s) failed`);
  process.exit(1);
}
console.log('\nAll market checks passed.');
