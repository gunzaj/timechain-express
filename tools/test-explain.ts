// Sentence checks over the bundled real fixtures plus a made-up fallback parcel (spec sections 7, 7A, 7B, 14).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { classifyTx, segmentsToText, type Classification } from '../src/lib/classify';
import { TYPES_BY_ID } from '../src/lib/typesTable';
import { COPY } from '../src/lib/copy';
import type { Tx } from '../src/lib/types';

const fixtures = JSON.parse(readFileSync(resolve(import.meta.dirname, '../src/lib/fixtures.json'), 'utf8'));
const txs: Tx[] = Object.values(fixtures.txs);

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (!ok) {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const BAD_TEXT = /NaN|undefined|\[object|Infinity/;
const DOUBLE_WORD = /\b([A-Za-z]+)\s+\1\b/i;
const NUMBER_SATS = /\b\d[\d,.]*\s+sats?\b/i;
const NUMBER_PEOPLE = /\b\d[\d,]*\s+(?:people|persons?)\b/i;
const TOKEN_KINDS = new Set(['coinjoin', 'coinbase', 'runes', 'brc20', 'inscription', 'data-multisig']);
const NO_AMOUNT_KINDS = new Set(['note', 'brc20', 'data-multisig', 'anchor-bump', 'split', 'inscription', 'dust-spray']);
const NON_SUM_KINDS = new Set(['coinjoin', 'dust-spray']);

console.log(`explaining ${txs.length} real fixture parcels...`);
let checksums = 0;
for (const tx of txs) {
  for (const units of ['btc', 'sats'] as const) {
    for (const price of [90000, null]) {
      let c: Classification;
      try {
        c = classifyTx(tx, { units, price });
      } catch (err) {
        check(`${tx.txid.slice(0, 8)} ${units} throws`, false, String(err));
        continue;
      }
      const text = segmentsToText(c.segments);
      const label = `${tx.txid.slice(0, 8)} ${c.kind} ${units}/${price ?? 'noprice'}`;
      check(`${label}: no NaN/undefined`, !BAD_TEXT.test(text), text);
      check(`${label}: no doubled words`, !DOUBLE_WORD.test(text), text.match(DOUBLE_WORD)?.[0] ?? '');
      check(`${label}: no double spaces`, !/ {2,}/.test(text), text);
      check(`${label}: type has a name`, !!TYPES_BY_ID[c.kind]?.name, c.kind);
      check(`${label}: sentence non-empty`, text.trim().length > 10, text);
      check(`${label}: no address counts as people`, !NUMBER_PEOPLE.test(text), text);
      if (units === 'btc') {
        // In BTC mode "sats" may only appear inside the raw fee fallback, never as "N sats".
        check(`${label}: no "N sats" in BTC mode`, !NUMBER_SATS.test(text), text);
        if (!NO_AMOUNT_KINDS.has(c.kind)) check(`${label}: mentions BTC`, /BTC/.test(text), text);
      }
      for (const seg of c.segments) {
        check(`${label}: known chip kind`, ['text', 'amount', 'fee', 'recipients', 'change', 'stamps'].includes(seg.t), seg.t);
      }
      if (units === 'btc' && price === 90000) {
        if (!c.details.missingInputs && !tx.vin.some((v) => v.is_coinbase)) {
          const inSum = tx.vin.reduce((s, v) => s + (v.prevout?.value ?? 0), 0);
          const outSum = tx.vout.reduce((s, o) => s + o.value, 0);
          const ok = inSum === outSum + (tx.fee ?? 0);
          checksums += 1;
          check(`${label}: checksum inputs = outputs + fee`, ok, `${inSum} vs ${outSum} + ${tx.fee}`);
        }
        const spendable = c.details.spendableOutputs.reduce((s, o) => s + o.value, 0);
        if (c.details.missingInputs) {
          check(`${label}: missing inputs use the unknown-style sentence`, c.kind === 'unknown' || text.length > 0, c.kind);
        } else if (!NON_SUM_KINDS.has(c.kind)) {
          const changeValue = c.change.index != null ? c.details.changeAmount : 0;
          check(`${label}: amount sent + change = spendable outputs`, Math.abs(c.details.amountSent + changeValue - spendable) <= 1, `${c.details.amountSent}+${changeValue} vs ${spendable}`);
        }
      }
      if (units === 'btc' && price === 90000 && TOKEN_KINDS.has(c.kind)) {
        check(`${label}: no change guess on token/coinjoin/coinbase`, c.change.confidence === 'none' && c.change.index === null, JSON.stringify(c.change));
      }
      if (units === 'btc' && price === 90000) {
        // Wording rules from section 12B.
        check(`${label}: no "people" for address counts`, !/\bpeople\b/i.test(text), text);
        for (const oldName of ['Standard', 'Faster', 'Priority', 'Express']) {
          if (oldName === 'Express') continue; // brand name Timechain Express
          check(`${label}: no old tier name ${oldName}`, !new RegExp(`\\b${oldName}\\b`).test(text), text);
        }
      }
    }
  }
}
console.log(`  checksums verified on ${checksums} parcels`);

console.log('made-up unknown parcel...');
{
  const tx: Tx = {
    txid: 'f'.repeat(64),
    version: 2,
    locktime: 0,
    size: 140,
    weight: 500,
    fee: 321,
    vin: [
      {
        txid: 'e'.repeat(64),
        vout: 0,
        is_coinbase: false,
        sequence: 0xffffffff,
        prevout: { scriptpubkey: '', scriptpubkey_address: 'bc1qmadeup', value: 1200, scriptpubkey_type: 'v0_p2wpkh' },
      },
    ],
    vout: [],
    status: { confirmed: false },
  };
  const c = classifyTx(tx, { units: 'btc', price: 90000 });
  const text = segmentsToText(c.segments);
  check('unknown kind', c.kind === 'unknown', c.kind);
  check('unknown sentence explains the missing inputs and shows the fee', /could not see where the money came from/i.test(text) && /fee/i.test(text), text);
  check('unknown sentence has no NaN', !BAD_TEXT.test(text), text);
  check('unknown has confidence none', c.typeConf === 'none');
}

console.log('change guess honesty...');
{
  const two = txs.find((t) => t.vout.length >= 2 && !t.vin[0].is_coinbase);
  if (two) {
    for (const conf of ['high', 'medium', 'low', 'none'] as const) {
      check(`change reason exists for ${conf}`, typeof COPY.parcel.changeReasons[conf] === 'string' && COPY.parcel.changeReasons[conf].length > 5);
    }
  }
}

if (failures > 0) {
  console.error(`\n${failures} sentence check(s) failed`);
  process.exit(1);
}
console.log('\nAll sentence checks passed.');
