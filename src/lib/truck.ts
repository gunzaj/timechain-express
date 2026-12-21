import { squarify } from './squarify';

export interface TruckParcel {
  txid: string;
  vsize: number;
  rate: number;
  kind?: string;
}

export function packTruck(parcels: TruckParcel[], nTx: number, blockVSize: number, limit: number) {
  if (nTx <= 1 || limit < 2) return [];
  const sorted = parcels.filter(p => p.txid && Number.isFinite(p.vsize) && p.vsize > 0)
    .sort((a, b) => b.vsize - a.vsize);
  if (!sorted.length) return [];

  const total = Math.max(nTx, sorted.length);
  let shown = sorted.slice(0, total > limit ? limit - 1 : limit);
  const known = sorted.reduce((sum, p) => sum + p.vsize, 0);
  for (;;) {
    const bytes = shown.reduce((sum, p) => sum + p.vsize, 0);
    const remainder = total - shown.length;
    const bundledBytes = Math.max(known, blockVSize || 0, bytes + remainder) - bytes;
    const values = shown.map(p => p.vsize);
    // Keep the individual boxes proportional to each other, even with partial
    // feeds. Bound the aggregate tile so it can't crowd them out or lose its label.
    if (remainder) values.push(Math.min(bytes * .7, Math.max(bytes * .15, bundledBytes)));
    const tiles = squarify(values, 14, 14, 386, 156);
    const minimum = limit <= 48 ? 11 : 9;
    if (shown.length > 1 && tiles.some(r => Math.min(r.w, r.h) < minimum)) {
      shown = shown.slice(0, Math.floor(shown.length * .8));
      continue;
    }
    return tiles.map((rect, i) => ({
      ...rect,
      parcel: shown[i] ?? null,
      count: shown[i] ? 1 : remainder,
      vsize: shown[i]?.vsize ?? bundledBytes,
    }));
  }
}
