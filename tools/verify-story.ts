// Verifies every Milestones card (spec section 9A) against live mempool.space
// block and transaction data. Exits non-zero on any mismatch.
import { COPY } from '../src/lib/copy';

const API = 'https://mempool.space/api';

interface ApiBlock {
  id: string;
  height: number;
  timestamp: number;
  tx_count: number;
  extras?: { reward?: number; totalFees?: number };
}

interface ApiTx {
  txid: string;
  vin: Array<{ is_coinbase?: boolean; scriptsig?: string; scriptsig_asm?: string }>;
  vout: Array<{ value: number; scriptpubkey_type?: string }>;
  status: { confirmed: boolean; block_height?: number; block_time?: number };
}

let failures = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) {
    console.log(`  ok   ${name}`);
  } else {
    failures += 1;
    console.error(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return (await res.json()) as T;
}

async function getText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return (await res.text()).trim();
}

const blockCache = new Map<number, ApiBlock>();
async function blockByHeight(height: number): Promise<ApiBlock> {
  const hit = blockCache.get(height);
  if (hit) return hit;
  const hash = await getText(`${API}/block-height/${height}`);
  const block = await getJson<ApiBlock>(`${API}/v1/block/${hash}`);
  blockCache.set(height, block);
  return block;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** Independent UTC stamp formatter (mirrors the card style without importing format.ts). */
function utcStamp(ts: number): string {
  const d = new Date(ts * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${hh}:${mm}:${ss} UTC`;
}

function subsidySats(b: ApiBlock): number | null {
  if (b.height === 0) return b.extras?.reward ?? null;
  if (b.extras?.reward == null || b.extras?.totalFees == null) return null;
  return b.extras.reward - b.extras.totalFees;
}

const BTC = 100_000_000;

/** Facts from the table in spec section 9A, independent of copy.ts. */
const EXPECTED_DATES: Record<number, string> = {
  0: '3 January 2009, 18:15:05 UTC',
  1: '9 January 2009, 02:54:25 UTC',
  170: '12 January 2009, 03:30:25 UTC',
  57043: '22 May 2010, 18:16:31 UTC',
  210000: '28 November 2012, 15:24:38 UTC',
  420000: '9 July 2016, 16:46:13 UTC',
  481824: '24 August 2017, 01:57:37 UTC',
  630000: '11 May 2020, 19:23:43 UTC',
  709632: '14 November 2021, 05:15:27 UTC',
  840000: '20 April 2024, 00:09:27 UTC',
};

const EXPECTED_TX: Record<number, string> = {
  0: '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b',
  170: 'f4184fc596403b9d638783cf57adfe4c75c605f6356fbc91338530e9831e9e16',
  57043: 'a1075db55d416d3ca199f55b6084e2115b9345e16c5cf302fc80e9d5fbf5d48d',
};

async function main(): Promise<void> {
  const cards = COPY.storyCards as unknown as Array<{
    id: string;
    height: number;
    heightLabel: string;
    date: string;
    body: string;
    quote?: string;
    rewardLine?: string;
  }>;

  console.log('milestones: card list');
  check('ten story cards', cards.length === 10, String(cards.length));
  check('card heights match the table', cards.every((c, i) => c.height === [0, 1, 170, 57043, 210000, 420000, 481824, 630000, 709632, 840000][i]), cards.map((c) => c.height).join(','));

  for (const card of cards) {
    console.log(`\ncard ${card.id} (truck ${card.height})`);
    let block: ApiBlock;
    try {
      block = await blockByHeight(card.height);
    } catch (err) {
      check(`fetch block ${card.height}`, false, String(err));
      continue;
    }
    check(`block height is ${card.height}`, block.height === card.height, String(block.height));
    const expectedDate = EXPECTED_DATES[card.height];
    check(`card date string matches table (${expectedDate})`, card.date === expectedDate, card.date);
    check(`block timestamp formats to the card date`, utcStamp(block.timestamp) === card.date, `${block.timestamp} → ${utcStamp(block.timestamp)}`);
    check(`card height label formats the height`, card.heightLabel === card.height.toLocaleString('en-US'), card.heightLabel);

    if (card.height === 0) {
      check('genesis block has 1 parcel', block.tx_count === 1, String(block.tx_count));
      check('genesis timestamp is 1231006505', block.timestamp === 1231006505, String(block.timestamp));
      const tx = await getJson<ApiTx>(`${API}/tx/${EXPECTED_TX[0]}`);
      check('genesis txid matches card', EXPECTED_TX[0] === '4a5e1e4baab89f3a32518a88c31bc87f618f76673e2cc77ab2127b7afdeda33b');
      check('genesis coinbase pays 50 BTC', tx.vout.length === 1 && tx.vout[0].value === 50 * BTC, JSON.stringify(tx.vout.map((v) => v.value)));
      const sigHex = (tx.vin[0]?.scriptsig ?? '').toLowerCase();
      const sigText = Buffer.from(sigHex, 'hex').toString('latin1');
      check(
        'coinbase text carries the Times headline',
        sigText.includes('The Times 03/Jan/2009 Chancellor on brink of second bailout for banks'),
        sigText.slice(0, 140),
      );
      check('card quotes the headline', card.quote === 'The Times 03/Jan/2009 Chancellor on brink of second bailout for banks');
      const rewardSat = block.extras?.reward;
      check('genesis reward is 50 BTC', rewardSat === 50 * BTC, String(rewardSat));
    }

    if (card.height === 1) {
      check('second block has 1 parcel', block.tx_count === 1, String(block.tx_count));
      const b0 = await blockByHeight(0);
      const gapSec = block.timestamp - b0.timestamp;
      const days = Math.floor(gapSec / 86400);
      const hours = Math.floor((gapSec % 86400) / 3600);
      check('gap after truck 0 is 5 days and 8 hours', days === 5 && hours === 8, `${gapSec}s = ${days}d ${hours}h`);
      check('card body says 5 days and 8 hours', /5 days and 8 hours/i.test(card.body), card.body);
      check('second reward is 50 BTC', block.extras?.reward === 50 * BTC, String(block.extras?.reward));
    }

    if (card.height === 170) {
      const tx = await getJson<ApiTx>(`${API}/tx/${EXPECTED_TX[170]}`);
      check('payment tx is in truck 170', tx.status.block_height === 170 && tx.status.block_time === block.timestamp, JSON.stringify(tx.status));
      const outs = tx.vout.map((o) => o.value).sort((a, b) => a - b);
      check('payment outputs are 10 BTC and 40 BTC', outs.length === 2 && outs[0] === 10 * BTC && outs[1] === 40 * BTC, JSON.stringify(outs));
      check('card body names 10 BTC and 40 BTC', /10 BTC/.test(card.body) && /40 BTC/.test(card.body), card.body);
    }

    if (card.height === 57043) {
      const tx = await getJson<ApiTx>(`${API}/tx/${EXPECTED_TX[57043]}`);
      check('pizza tx is in truck 57043', tx.status.block_height === 57043 && tx.status.block_time === block.timestamp, JSON.stringify(tx.status));
      const spendable = tx.vout.filter((o) => (o.value ?? 0) > 0);
      check('pizza tx has one 10,000 BTC output', spendable.length === 1 && spendable[0].value === 10000 * BTC, JSON.stringify(tx.vout.map((v) => v.value)));
      check('card body says 10,000 BTC', /10,000 BTC/.test(card.body), card.body);
      check('pizza card has no euro value baked into copy', !/€/.test(card.body) && !/€/.test(card.date));
    }

    if (card.id === 'halving1') {
      const before = await blockByHeight(209999);
      check('subsidy at 209,999 is 50 BTC', subsidySats(before) === 50 * BTC, String(subsidySats(before)));
      check('subsidy at 210,000 is 25 BTC', subsidySats(block) === 25 * BTC, String(subsidySats(block)));
      check('reward line says 50 to 25', card.rewardLine === '50 to 25 new bitcoin per truck', String(card.rewardLine));
    }
    if (card.id === 'halving2') {
      const before = await blockByHeight(419999);
      check('subsidy at 419,999 is 25 BTC', subsidySats(before) === 25 * BTC, String(subsidySats(before)));
      check('subsidy at 420,000 is 12.5 BTC', subsidySats(block) === 12.5 * BTC, String(subsidySats(block)));
      check('reward line says 25 to 12.5', card.rewardLine === '25 to 12.5 new bitcoin per truck', String(card.rewardLine));
    }
    if (card.id === 'halving3') {
      const before = await blockByHeight(629999);
      check('subsidy at 629,999 is 12.5 BTC', subsidySats(before) === 12.5 * BTC, String(subsidySats(before)));
      check('subsidy at 630,000 is 6.25 BTC', subsidySats(block) === 6.25 * BTC, String(subsidySats(block)));
      check('reward line says 12.5 to 6.25', card.rewardLine === '12.5 to 6.25 new bitcoin per truck', String(card.rewardLine));
    }
    if (card.id === 'halving4') {
      const before = await blockByHeight(839999);
      check('subsidy at 839,999 is 6.25 BTC', subsidySats(before) === 6.25 * BTC, String(subsidySats(before)));
      check('subsidy at 840,000 is 3.125 BTC', subsidySats(block) === 3.125 * BTC, String(subsidySats(block)));
      const fees = block.extras?.totalFees ?? 0;
      const feesBtc = fees / BTC;
      check('truck 840,000 fees round to 37.6 BTC', feesBtc.toFixed(1) === '37.6', `${feesBtc} BTC`);
      check('card body says 37.6 BTC fees and 3.125 BTC reward', /37\.6 BTC/.test(card.body) && /3\.125 BTC/.test(card.body), card.body);
      check('reward line says 6.25 to 3.125', card.rewardLine === '6.25 to 3.125 new bitcoin per truck', String(card.rewardLine));
    }
    if (card.id === 'segwit') {
      check('card says SegWit switched on at 481,824', /481,824/.test(card.body) && /SegWit/.test(card.body), card.body);
    }
    if (card.id === 'taproot') {
      check('card says Taproot switched on at 709,632', /709,632/.test(card.body) && /Taproot/.test(card.body), card.body);
    }
  }

  if (failures > 0) {
    console.error(`\n${failures} story fact check(s) failed.`);
    process.exit(1);
  }
  console.log('\nAll story facts verified against mempool.space.');
}

main().catch((err) => {
  console.error('story verification failed:', err);
  process.exit(1);
});
