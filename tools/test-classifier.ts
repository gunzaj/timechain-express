// Classifier fixture tests (spec section 7A): every real type has a verified example
// and the bundled fixtures classify to the expected type and key details.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { classifyTx, segmentsToText } from '../src/lib/classify';
import { TYPES, TYPES_BY_ID, BADGES } from '../src/lib/typesTable';
import { isTokenKind } from '../src/lib/view';
import type { Tx } from '../src/lib/types';

const fixtures = JSON.parse(readFileSync(resolve(import.meta.dirname, '../src/lib/fixtures.json'), 'utf8'));
const txs: Tx[] = Object.values(fixtures.txs);

const EXPECTED: Record<string, string> = {
  '034077c9': 'consolidation',
  '083ea26e': 'note',
  '09ffecd5': 'single',
  '0efcf3b0': 'ln-force-close',
  '1cfc2ed9': 'ln-sweep',
  '2aa0a3ac': 'ln-coop',
  '47a00368': 'brc20',
  '56519aa5': 'data-multisig',
  '5c6067dc': 'batch',
  '68384709': 'anchor-bump',
  '6c3cb587': 'split',
  '782ccb45': 'single',
  '7b15e938': 'payment',
  '98d5de3a': 'runes',
  'b61bb7fc': 'coinbase',
  'c1e2b13f': 'inscription',
  'e57c6283': 'dust-spray',
  'e87a9ab9': 'payment',
  'ea8a364a': 'coinjoin',
  'ee1d6bea': 'single',
  'f0d7e7a8': 'tiny',
  'f29d1794': 'consolidation',
  'f944b465': 'self-transfer',
};

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) console.log(`  ok   ${name}`);
  else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

console.log('type table');
check('20 types in fixed order', TYPES.length === 20, String(TYPES.length));
const ids = TYPES.map((t) => t.id);
check('order starts coinbase and ends unknown', ids[0] === 'coinbase' && ids[19] === 'unknown', ids.join(','));
check('7 badges', BADGES.length === 7, BADGES.map((b) => b.id).join(','));
check('token kinds include data-multisig', isTokenKind('data-multisig') && isTokenKind('runes') && isTokenKind('inscription') && !isTokenKind('payment'));

console.log('fixtures');
const seenKinds = new Set<string>();
for (const tx of txs) {
  const c = classifyTx(tx, { units: 'btc', price: 90000 });
  const prefix = tx.txid.slice(0, 8);
  const expected = EXPECTED[prefix];
  check(`${prefix} is ${expected}`, expected != null && c.kind === expected, `got ${c.kind}`);
  seenKinds.add(c.kind);
  const def = TYPES_BY_ID[c.kind];
  check(`${prefix} confidence matches table (${c.typeConf})`, def != null && c.typeConf === def.confidence, c.typeConf);
  if (expected === c.kind) {
    // Sentences carry coloured chips for key meanings.
    const kinds = new Set(c.segments.map((s) => s.t));
    const noAmount = ['note', 'brc20', 'data-multisig', 'anchor-bump', 'split', 'inscription', 'dust-spray'].includes(c.kind);
    if (!noAmount) check(`${prefix} has amount chip`, kinds.has('amount'), [...kinds].join(','));
    if (!['coinbase', 'consolidation', 'unknown'].includes(c.kind) || true) {
      check(`${prefix} mentions a fee`, kinds.has('fee') || /fee/i.test(segmentsToText(c.segments)), segmentsToText(c.segments));
    }
  }
}

const realTypes = TYPES.filter((t) => t.id !== 'unknown');
const missing = realTypes.filter((t) => !seenKinds.has(t.id)).map((t) => t.id);
check('all 19 real types are represented by fixtures', missing.length === 0, missing.join(','));

console.log('specific details');
{
  const tx = (p: string) => txs.find((t) => t.txid.startsWith(p))!;
  const coinbase = classifyTx(tx('b61bb7fc'), { units: 'btc' });
  check('coinbase type is sure', coinbase.typeConf === 'sure');
  check('coinbase has no change', coinbase.change.confidence === 'none');

  const cj = classifyTx(tx('ea8a364a'), { units: 'btc' });
  check('coinjoin reports equal-amount recipients', (cj.details.recipients ?? 0) >= 3 && cj.change.index === null, JSON.stringify(cj.details).slice(0, 120));

  const batch = classifyTx(tx('5c6067dc'), { units: 'btc' });
  check('batch has >=10 recipients and first-5 list', batch.details.recipients >= 10 && (batch.details.batchRecipients?.length ?? 0) === 5, `${batch.details.recipients}/${batch.details.batchRecipients?.length}`);
  check('batch sentence points to first 5 recipients', /first 5 recipients/i.test(segmentsToText(batch.segments)));

  const runes = classifyTx(tx('98d5de3a'), { units: 'btc' });
  check('runes creation decoded', runes.details.runes?.action === 'create', JSON.stringify(runes.details.runes));
  check('runes with no name field uses the no-name sentence', /created a new Runes token/i.test(segmentsToText(runes.segments)) && !/called/.test(segmentsToText(runes.segments)), segmentsToText(runes.segments));
  // Synthetic runestone with a Rune field (tag 4, value 128049 = GGJZ) and flags=1.
  const runeNameTx = structuredClone(tx('98d5de3a'));
  const runeOut = runeNameTx.vout.find((o) => (o.scriptpubkey ?? '').startsWith('6a5d'))!;
  // payload: 02 01 (flags etching), 04 b1 e8 07 (rune 128049), 16 01 (pointer)
  runeOut.scriptpubkey = '6a5d' + '0b' + '020104b1e8071601';
  const named = classifyTx(runeNameTx, { units: 'btc' });
  check('runes name decoded as GGJZ', named.kind === 'runes' && named.details.runes?.name === 'GGJZ', JSON.stringify(named.details.runes));
  check('runes named sentence mentions GGJZ', /called GGJZ/.test(segmentsToText(named.segments)), segmentsToText(named.segments));

  const brc = classifyTx(tx('47a00368'), { units: 'btc' });
  check('brc20 decoded', brc.details.brc20?.op === 'transfer' && brc.details.brc20?.ticker === 'fifa', JSON.stringify(brc.details.brc20));

  const ins = classifyTx(tx('c1e2b13f'), { units: 'btc' });
  check('inscription has a content type and body', !!ins.details.inscription?.contentType && (ins.details.inscription?.body.length ?? 0) > 0, JSON.stringify(ins.details.inscription?.contentType));

  const tiny = classifyTx(tx('f0d7e7a8'), { units: 'btc' });
  check('tiny payment carries fee-over badge', tiny.badges.includes('fee-over'), tiny.badges.join(','));

  const cons = classifyTx(tx('034077c9'), { units: 'btc' });
  check('consolidation carries big badge', cons.badges.includes('big'), cons.badges.join(','));

  const note = classifyTx(tx('083ea26e'), { units: 'btc' });
  check('public note is classified with a valid noteText or null', note.kind === 'note' && (note.details.noteText === null || typeof note.details.noteText === 'string'), JSON.stringify(note.details.noteText));

  const multi = classifyTx(tx('ee1d6bea'), { units: 'btc' });
  check('multisig + timelock badges on the shared-wallet parcel', multi.badges.includes('multisig') && multi.badges.includes('timelock'), multi.badges.join(','));

  const sample = tx('09ffecd5');
  const edited = structuredClone(sample);
  const blockCtx = new Map([
    ['c'.repeat(64), { txid: 'c'.repeat(64), fee: 50, vsize: 2500, rate: 0.02, position: 0 }],
  ]);
  edited.vin[0].txid = 'c'.repeat(64);
  const pushed = classifyTx(edited, { units: 'btc', block: blockCtx });
  check('gave-a-push badge from a low-fee parent in the same truck', pushed.badges.includes('cpfp'), pushed.badges.join(','));

  // Sats mode switches units without NaN.
  const sats = classifyTx(tx('5c6067dc'), { units: 'sats', price: 90000 });
  const satsText = segmentsToText(sats.segments);
  check('sats mode sentence mentions sats', /sats/.test(satsText), satsText);
  check('sats mode sentence keeps BTC out of amounts', !/\bBTC\b/.test(satsText.replace(/fee fallback[^.]*/g, '')), satsText);
}

console.log(`fixtures checked: ${txs.length}`);
if (failures > 0) {
  console.error(`\n${failures} classifier check(s) failed`);
  process.exit(1);
}
console.log('\nAll classifier checks passed.');
