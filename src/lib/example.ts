import type {
  AddressInfo,
  AddressStats,
  AddressUtxoResult,
  Block,
  BlockSummaryRow,
  DifficultyAdjustment,
  FeesRecommended,
  MempoolBlock,
  Outspend,
  Tip,
  Tx,
  TxSummary,
} from './types';
import { addressStatsFromInfo, normalizeAddressInfo } from './data';
import type { DataSource } from './data';
import { NotFoundError, type PriceSource, type WsEvent } from './data';
import { examplePrice } from './currency';
import type { BlockAtOrBefore } from './find';

export interface Fixtures {
  generatedFrom: string;
  txs: Record<string, Tx>;
  blocks: Block[];
  exampleSummary: Array<BlockSummaryRow & { position?: number }>;
  exampleSummaryTotal: number;
}

let fixturesPromise: Promise<Fixtures> | null = null;

export function loadFixtures(): Promise<Fixtures> {
  if (!fixturesPromise) {
    fixturesPromise = import('./fixtures.json').then((m) => (m.default ?? m) as unknown as Fixtures);
  }
  return fixturesPromise;
}

export function fixtureList(f: Fixtures): Tx[] {
  return Object.values(f.txs);
}

/** Small deterministic PRNG so example mode looks the same on every load. */
function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function exampleSummaryForBlock(block: Block, fixtures: Fixtures): BlockSummaryRow[] {
  const own = Object.values(fixtures.txs)
    .filter((tx) => tx.status?.block_hash === block.id)
    .sort((a, b) => (a.status?.block_time ?? 0) - (b.status?.block_time ?? 0));
  if (own.length > 0) {
    return own.map((tx, i) => {
      const vsize = Math.max(1, Math.ceil((tx.weight ?? 0) / 4));
      return { txid: tx.txid, fee: tx.fee ?? 0, vsize, rate: (tx.fee ?? 0) / vsize, position: i } as BlockSummaryRow;
    });
  }
  // Other example blocks: derive a compact parcel set from the real example
  // summary, scaled to this block's virtual size. Example mode only.
  const rand = seeded(block.height);
  const target = Math.max(1, Math.round((block.weight ?? 4_000_000) / 4));
  const rows: BlockSummaryRow[] = [];
  const base = fixtures.exampleSummary;
  const count = 24;
  let remaining = target;
  for (let i = 0; i < count && i < base.length; i++) {
    const src = base[(i * 7 + block.height) % base.length];
    const frac = i === count - 1 ? remaining / target : 0.01 + rand() * 0.08;
    const share = i === count - 1 ? 1 : Math.min(0.5, frac);
    let vsize = i === count - 1 ? Math.max(100, remaining) : Math.max(110, Math.round(target * share));
    if (vsize > remaining) vsize = Math.max(100, remaining);
    remaining -= vsize;
    const mult = 0.5 + rand() * 6;
    const rate = i === 0 ? 0 : Math.max(0.2, +(src.rate ?? 1) * mult);
    rows.push({
      txid: src.txid,
      fee: Math.round(vsize * rate),
      vsize,
      rate,
      value: src.value,
    });
    if (remaining <= 100) break;
  }
  return rows;
}

export class ExampleSource implements DataSource {
  name = 'example';
  lastPriceSource: PriceSource | null = 'mempool';
  lastPriceSourceAt: PriceSource | null = 'mempool';
  private fixtures: Fixtures;
  private blocks: Block[];
  private summaryCache = new Map<string, BlockSummaryRow[]>();

  constructor(fixtures: Fixtures) {
    this.fixtures = fixtures;
    this.blocks = [...fixtures.blocks].sort((a, b) => b.height - a.height);
  }

  private get mainBlock(): Block {
    return this.blocks[0];
  }

  async getTip(): Promise<Tip> {
    const b = this.mainBlock;
    return { height: b.height, hash: b.id, timestamp: b.timestamp };
  }

  async getRecentBlocks(endHeight?: number): Promise<Block[]> {
    const list = endHeight != null ? this.blocks.filter((b) => b.height <= endHeight) : this.blocks;
    return list.slice(0, 10);
  }

  async blockAtOrBefore(ts: number): Promise<BlockAtOrBefore | null> {
    const sorted = [...this.blocks].sort((a, b) => a.height - b.height);
    let best: Block | null = null;
    for (const b of sorted) {
      if (b.timestamp <= ts) best = b;
    }
    return best ? { height: best.height, hash: best.id, timestamp: best.timestamp } : null;
  }

  async getBlockSummary(hash: string): Promise<BlockSummaryRow[]> {
    const hit = this.summaryCache.get(hash);
    if (hit) return hit;
    const block = this.blocks.find((b) => b.id === hash);
    if (!block) throw new NotFoundError('Example block not found');
    const rows = exampleSummaryForBlock(block, this.fixtures);
    this.summaryCache.set(hash, rows);
    return rows;
  }

  async getBlockTxs(hash: string, start: number): Promise<Tx[]> {
    const block = this.blocks.find((b) => b.id === hash);
    if (!block) throw new NotFoundError('Example block not found');
    const own = Object.values(this.fixtures.txs).filter((tx) => tx.status?.block_hash === hash);
    const summary = (await this.getBlockSummary(hash)) as Array<BlockSummaryRow & { position?: number }>;
    const pos = new Map(summary.map((r, i) => [r.txid, r.position ?? i]));
    own.sort((a, b) => (pos.get(a.txid) ?? 0) - (pos.get(b.txid) ?? 0));
    const pageSize = 25;
    return own.slice(start, start + pageSize);
  }

  async getTx(txid: string): Promise<Tx> {
    const tx = this.fixtures.txs[txid];
    if (!tx) throw new NotFoundError('Example parcel not found');
    return tx;
  }

  async getBlock(hash: string): Promise<Block> {
    const block = this.blocks.find((b) => b.id === hash);
    if (!block) throw new NotFoundError('Example block not found');
    return block;
  }

  async getOutspends(txid: string): Promise<Outspend[]> {
    const tx = await this.getTx(txid);
    const spends: Array<{ txid: string; vin: number } | undefined> = tx.vout.map(() => undefined);
    for (const other of Object.values(this.fixtures.txs)) {
      other.vin.forEach((vin, vi) => {
        if (vin.txid === txid && vin.vout >= 0 && vin.vout < spends.length && !spends[vin.vout]) {
          spends[vin.vout] = { txid: other.txid, vin: vi };
        }
      });
    }
    return tx.vout.map((_o, i) => {
      const s = spends[i];
      return s ? { spent: true, txid: s.txid, vin: s.vin } : { spent: false };
    });
  }

  private addressTxs(addr: string): Tx[] {
    return Object.values(this.fixtures.txs).filter((tx) => {
      if (tx.vout.some((o) => o.scriptpubkey_address === addr)) return true;
      return tx.vin.some((v) => v.prevout?.scriptpubkey_address === addr);
    });
  }

  async getAddress(addr: string): Promise<AddressInfo> {
    let fundedCount = 0;
    let fundedSum = 0;
    let spentCount = 0;
    let spentSum = 0;
    const seen = new Set<string>();
    for (const tx of Object.values(this.fixtures.txs)) {
      let touched = false;
      for (const o of tx.vout) {
        if (o.scriptpubkey_address === addr) {
          fundedCount += 1;
          fundedSum += o.value ?? 0;
          touched = true;
        }
      }
      for (const v of tx.vin) {
        if (v.prevout?.scriptpubkey_address === addr) {
          spentCount += 1;
          spentSum += v.prevout.value ?? 0;
          touched = true;
        }
      }
      if (touched) seen.add(tx.txid);
    }
    return normalizeAddressInfo(addr, {
      address: addr,
      chain_stats: {
        funded_txo_count: fundedCount,
        funded_txo_sum: fundedSum,
        spent_txo_count: spentCount,
        spent_txo_sum: spentSum,
        tx_count: seen.size,
      },
      mempool_stats: {},
    });
  }

  async getAddressStats(addr: string): Promise<AddressStats> {
    return addressStatsFromInfo(await this.getAddress(addr));
  }

  async getAddressTxs(addr: string, afterTxid?: string): Promise<Tx[]> {
    const list = this.addressTxs(addr).sort((a, b) => (b.status?.block_height ?? 0) - (a.status?.block_height ?? 0));
    if (!afterTxid) return list.slice(0, 25);
    const idx = list.findIndex((tx) => tx.txid === afterTxid);
    return idx >= 0 ? list.slice(idx + 1, idx + 26) : [];
  }

  async getAddressUtxos(addr: string): Promise<AddressUtxoResult> {
    const spent = new Set<string>();
    for (const tx of Object.values(this.fixtures.txs)) {
      for (const vin of tx.vin) {
        if (vin.txid) spent.add(`${vin.txid}:${vin.vout}`);
      }
    }
    const utxos: Array<{ txid: string; vout: number; value: number; status?: Tx['status'] }> = [];
    for (const tx of Object.values(this.fixtures.txs)) {
      tx.vout.forEach((out, vout) => {
        if (out.scriptpubkey_address === addr && !spent.has(`${tx.txid}:${vout}`)) {
          utxos.push({ txid: tx.txid, vout, value: out.value, status: tx.status });
        }
      });
    }
    return { utxos, unavailable: false };
  }

  async getRbfInfo(_txid: string): Promise<null> {
    return null;
  }

  async getPriceNow(): Promise<number> {
    return examplePrice();
  }

  async getPriceAt(ts: number): Promise<number | null> {
    // Before about 2013 there is no price on record, same as the live source.
    if (ts < 1_350_000_000) return 0;
    return examplePrice();
  }

  async getDifficultyAdjustment(): Promise<DifficultyAdjustment> {
    return {
      progressPercent: 12.3,
      difficultyChange: 0.5,
      estimatedRetargetDate: this.mainBlock.timestamp * 1000 + 3 * 86400 * 1000,
      remainingBlocks: 1500,
      remainingTime: 1500 * 571_000,
      previousRetarget: 0.1,
      nextRetargetHeight: this.mainBlock.height + 1500,
      timeAvg: 571_000,
    };
  }

  async getProjectedBlocks(): Promise<MempoolBlock[]> {
    return exampleProjected(this.fixtures);
  }

  async getRecentTxs(): Promise<TxSummary[]> {
    return exampleRecentTxs(this.fixtures);
  }

  async getMempoolInfo(): Promise<{ count: number; vsize: number }> {
    const p = exampleProjected(this.fixtures)[0];
    return { count: p?.nTx ?? 0, vsize: p?.blockVSize ?? 0 };
  }

  async getFeesRecommended(): Promise<FeesRecommended> {
    return exampleFeesRecommended();
  }

  subscribeLive(cb: (ev: WsEvent) => void): () => void {
    return () => {};
  }
}

export function exampleFeesRecommended(): FeesRecommended {
  return { fastestFee: 5, halfHourFee: 2, hourFee: 1, economyFee: 0.5, minimumFee: 0.2 };
}

export function exampleProjected(fixtures: Fixtures): MempoolBlock[] {
  const main = fixtures.blocks[0];
  const blockVSize = Math.max(1, main.extras?.virtualSize ?? Math.round((main.weight ?? 4_000_000) / 4));
  const txs = Object.values(fixtures.txs).filter((tx) => tx.status?.block_hash === main.id);
  const txsSorted = txs
    .map((tx) => {
      const vsize = Math.max(1, Math.ceil((tx.weight ?? 0) / 4));
      return { txid: tx.txid, fee: tx.fee ?? 0, vsize, value: tx.vout.reduce((s, o) => s + o.value, 0), rate: (tx.fee ?? 0) / vsize };
    })
    .sort((a, b) => b.vsize - a.vsize);
  const drawnSum = txsSorted.reduce((s, t) => s + t.vsize, 0);
  const restCount = Math.max(0, main.tx_count - txsSorted.length);
  const blocks: MempoolBlock[] = [
    {
      blockVSize: Math.max(blockVSize, drawnSum + 1000),
      blockSize: (main.size ?? blockVSize) + drawnSum,
      nTx: main.tx_count,
      totalFees: main.extras?.totalFees ?? 0,
      medianFee: main.extras?.medianFee ?? 1,
      feeRange: [1, 2, 3, 5, 8, 12, 30],
      transactions: txsSorted as TxSummary[],
    },
  ];
  void restCount;
  const specs = [
    { blockVSize: 780_000, nTx: 2410, totalFees: 3_400_000, medianFee: 3, feeRange: [1, 2, 3, 4, 6, 9, 20] },
    { blockVSize: 610_000, nTx: 1880, totalFees: 1_900_000, medianFee: 2, feeRange: [0.5, 1, 2, 3, 4, 6, 12] },
    { blockVSize: 420_000, nTx: 1270, totalFees: 620_000, medianFee: 1, feeRange: [0.5, 1, 1, 2, 2, 3, 6] },
    { blockVSize: 260_000, nTx: 840, totalFees: 180_000, medianFee: 0.5, feeRange: [0.5, 0.5, 1, 1, 1, 2, 3] },
    { blockVSize: 140_000, nTx: 430, totalFees: 55_000, medianFee: 0.5, feeRange: [0.5, 0.5, 0.5, 1, 1, 1, 2] },
  ];
  for (const [i, s] of specs.entries()) {
    blocks.push({ ...s, blockSize: s.blockVSize * 1.6, feeRange: s.feeRange });
    if (i === 0) blocks[blocks.length - 1].transactions = txsSorted.slice(0, 5) as TxSummary[];
  }
  return blocks;
}

export function exampleRecentTxs(fixtures: Fixtures): TxSummary[] {
  const main = fixtures.blocks[0];
  return Object.values(fixtures.txs)
    .filter((tx) => tx.status?.block_height === main.height)
    .map((tx) => {
      const vsize = Math.max(1, Math.ceil((tx.weight ?? 0) / 4));
      return {
        txid: tx.txid,
        fee: tx.fee ?? 0,
        vsize,
        value: tx.vout.reduce((s, o) => s + o.value, 0),
        rate: (tx.fee ?? 0) / vsize,
        time: tx.status?.block_time,
      };
    })
    .sort((a, b) => b.rate - a.rate)
    .slice(0, 12);
}
