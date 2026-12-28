import { stampCount } from './tracking';
import type { FeesRecommended, MempoolBlock, TxStatus } from './types';

export type QueueDiagnosisKind = 'next' | 'waiting' | 'far' | 'unknown';

export interface QueueDiagnosis {
  /** 0 = next projected truck, 1 = 2nd truck, etc., or null when no projection is available. */
  truckIndex: number | null;
  /** True when the fee rate falls behind all visible projected trucks. */
  behindQueue: boolean;
  /** Total number of visible projected trucks used for the estimate. */
  visibleTrucks: number;
  /** Approximate number of parcels ahead paying a higher fee rate. */
  parcelsAhead: number | null;
  /** Minimum fee rate (sat/vB) to board the very next truck. */
  nextTruckFloor: number | null;
  /** Minimum fee rate (sat/vB) of the projected truck this parcel would board. */
  targetTruckFloor: number | null;
  kind: QueueDiagnosisKind;
}

export function blockFloorRate(block: MempoolBlock | undefined | null): number | null {
  if (!block) return null;
  const min = block.feeRange?.[0];
  if (typeof min === 'number' && Number.isFinite(min) && min > 0) return min;
  if (typeof block.medianFee === 'number' && Number.isFinite(block.medianFee) && block.medianFee > 0) {
    return block.medianFee;
  }
  return null;
}

function blockCeilingRate(block: MempoolBlock): number | null {
  const range = block.feeRange;
  if (range && range.length > 0) {
    const max = range[range.length - 1];
    if (typeof max === 'number' && Number.isFinite(max) && max > 0) return max;
  }
  return blockFloorRate(block);
}

/**
 * Diagnose an unconfirmed parcel's place in the mempool queue using projected
 * trucks from mempool.space (/api/v1/fees/mempool-blocks) and recommended fees.
 */
export function diagnoseQueue(
  txRate: number,
  projected: MempoolBlock[],
  fees: FeesRecommended | null,
): QueueDiagnosis {
  const validRate = Number.isFinite(txRate) && txRate >= 0 ? txRate : null;
  const firstFloor = blockFloorRate(projected[0]) ?? (fees && fees.fastestFee > 0 ? fees.fastestFee : null);

  if (validRate == null) {
    return {
      truckIndex: null,
      behindQueue: false,
      visibleTrucks: projected.length,
      parcelsAhead: null,
      nextTruckFloor: firstFloor,
      targetTruckFloor: null,
      kind: 'unknown',
    };
  }

  if (projected.length > 0) {
    let ahead = 0;
    for (let i = 0; i < projected.length; i += 1) {
      const b = projected[i];
      const floor = blockFloorRate(b);
      if (floor != null && validRate >= floor) {
        const ceil = blockCeilingRate(b);
        let inBlockAhead = 0;
        if (b.nTx > 0) {
          if (ceil != null && ceil > floor) {
            const frac = Math.max(0, Math.min(1, (ceil - validRate) / (ceil - floor)));
            inBlockAhead = Math.round(b.nTx * frac);
          } else if (validRate < (ceil ?? floor)) {
            inBlockAhead = Math.round(b.nTx * 0.5);
          }
        }
        return {
          truckIndex: i,
          behindQueue: false,
          visibleTrucks: projected.length,
          parcelsAhead: ahead + inBlockAhead,
          nextTruckFloor: firstFloor,
          targetTruckFloor: floor,
          kind: i === 0 ? 'next' : 'waiting',
        };
      }
      ahead += Math.max(0, b.nTx || 0);
    }

    return {
      truckIndex: projected.length,
      behindQueue: true,
      visibleTrucks: projected.length,
      parcelsAhead: ahead,
      nextTruckFloor: firstFloor,
      targetTruckFloor: null,
      kind: 'far',
    };
  }

  // Fallback when projected blocks are unavailable: use recommended fees.
  if (firstFloor != null) {
    if (validRate >= firstFloor) {
      return {
        truckIndex: 0,
        behindQueue: false,
        visibleTrucks: 0,
        parcelsAhead: null,
        nextTruckFloor: firstFloor,
        targetTruckFloor: firstFloor,
        kind: 'next',
      };
    }
    return {
      truckIndex: 1,
      behindQueue: false,
      visibleTrucks: 0,
      parcelsAhead: null,
      nextTruckFloor: firstFloor,
      targetTruckFloor: null,
      kind: 'waiting',
    };
  }

  return {
    truckIndex: null,
    behindQueue: false,
    visibleTrucks: 0,
    parcelsAhead: null,
    nextTruckFloor: null,
    targetTruckFloor: null,
    kind: 'unknown',
  };
}

export const DEFAULT_TAB_TITLE = 'Timechain Express';

/**
 * Compute live browser tab title for pinned parcels that are waiting or confirming (< 6 stamps).
 * Restores the default title once all pinned parcels are settled or unpinned.
 */
export function tabTitleForPins(
  pinIds: string[],
  readings: Record<string, { status?: TxStatus }>,
  tipHeight: number | null,
): string {
  if (!pinIds.length) return DEFAULT_TAB_TITLE;
  let hasWaiting = false;
  let lowestConfirming: number | null = null;

  for (const id of pinIds) {
    const status = readings[id]?.status;
    if (!status) continue;
    if (!status.confirmed) {
      hasWaiting = true;
    } else if (tipHeight != null && status.block_height != null) {
      const count = stampCount(status, tipHeight);
      if (count < 6) {
        lowestConfirming = lowestConfirming == null ? count : Math.min(lowestConfirming, count);
      }
    }
  }

  if (hasWaiting) return `Waiting · ${DEFAULT_TAB_TITLE}`;
  if (lowestConfirming != null) return `${lowestConfirming}/6 · ${DEFAULT_TAB_TITLE}`;
  return DEFAULT_TAB_TITLE;
}
