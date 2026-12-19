import { COPY, fillCopy } from './copy';
import { FEE_CARD_VB, type Tier } from './config';
import type { Block, BlockSummaryRow, Tx } from './types';
import type { BlockCtx, BlockRow } from './classify';
import { formatAmount, formatFiat, formatInt, formatRate, satsToFiat } from './format';
import { oldMarketTierRate, tierLines } from './market';
import { TYPES_BY_ID } from './typesTable';

export function isTokenKind(kind: string): boolean {
  if (kind === 'data-multisig') return true;
  return TYPES_BY_ID[kind]?.group === 'token';
}

export function tierName(tier: Tier): string {
  return COPY.depot.tierNames[tier];
}

/** "Rushed shipping, about €19.60 fee" (or the under-a-cent / no-price versions). */
export function tierFeeLine(sats: number, price: number | null | undefined, units: 'btc' | 'sats', tier: Tier): string {
  const name = tierName(tier);
  const value = satsToFiat(sats, price);
  if (value == null) {
    return fillCopy(COPY.depot.biggestRowFeeNoPrice, { tier: name, amount: formatAmount(sats, units) });
  }
  if (value < 0.01) return fillCopy(COPY.depot.biggestRowFeeUnder, { tier: name, minimum: formatFiat(0.01) });
  return fillCopy(COPY.depot.biggestRowFee, { tier: name, euro: formatFiat(value) });
}

/** The usual-price rung M for a truck: its own market when older than 24 h, today's otherwise. */
export function truckMarketM(old: boolean, medianFee: number | undefined | null, todayM: number): number {
  return old ? oldMarketTierRate(medianFee) : todayM;
}

export function blockVSizeOf(block: Block | null | undefined): number {
  if (!block) return 0;
  if (block.extras?.virtualSize) return block.extras.virtualSize;
  if (block.weight) return block.weight / 4;
  if (block.size) return block.size;
  return 0;
}

export function blockDriver(block: Block | null | undefined): string | null {
  const raw = block?.extras?.pool?.name?.trim();
  if (!raw) return null;
  if (raw.toLowerCase() === 'unknown') return COPY.truck.driverUnknown;
  return raw;
}

export function summaryToCtx(rows: Array<BlockSummaryRow & { position?: number }>): Map<string, BlockRow> {
  const map = new Map<string, BlockRow>();
  rows.forEach((r, i) => {
    map.set(r.txid, {
      txid: r.txid,
      fee: r.fee,
      vsize: r.vsize,
      rate: r.rate ?? (r.vsize > 0 ? r.fee / r.vsize : 0),
      position: r.position ?? i,
    });
  });
  return map;
}

export function blockCtxFromMap(map: Map<string, BlockRow>): BlockCtx {
  return map;
}

/** "usual price" euro for a 140 vB payment at rate `rate` (used on the depot fee card). */
export function feeCardEuro(rate: number, price: number | null | undefined): number | null {
  return satsToFiat(rate * FEE_CARD_VB, price);
}

export function feeCardLike(eur: number, anchors: readonly { max: number; phrase: string }[]): string {
  for (const a of anchors) if (eur <= a.max) return a.phrase;
  return anchors[anchors.length - 1]?.phrase ?? '';
}

export function tierRangeLines(M: number): { cheap: string; normal: string; rushed: string } {
  const l = tierLines(M);
  return {
    cheap: fillCopy(COPY.depot.legendNerdCheap, { x: formatRate(l.cheapBelow) }),
    normal: fillCopy(COPY.depot.legendNerdNormal, { x: formatRate(l.normalFrom), y: formatRate(l.rushedFrom) }),
    rushed: fillCopy(COPY.depot.legendNerdRushed, { x: formatRate(l.rushedFrom) }),
  };
}

export function txVSize(tx: Tx): number {
  return Math.max(1, Math.ceil((tx.weight ?? 0) / 4));
}

export function txRate(tx: Tx): number {
  return (tx.fee ?? 0) / txVSize(tx);
}

export function formatBlockCount(n: number): string {
  return formatInt(n);
}
