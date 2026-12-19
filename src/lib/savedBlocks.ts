import { idbDelete, idbGet, idbSet } from './idb';
import type { Block, BlockSummaryRow, Tx } from './types';

export interface SavedBlock {
  block: Block;
  savedAt: number;
}

const indexKey = 'saved-blocks:v1';
const limit = 12;

export async function savedBlocks(): Promise<SavedBlock[]> {
  const entries = await idbGet<SavedBlock[]>(indexKey);
  return Array.isArray(entries) ? entries.filter((entry) =>
    Number.isSafeInteger(entry?.block?.height) && Number.isFinite(entry.savedAt) &&
    /^[0-9a-f]{64}$/i.test(entry.block.id),
  ) : [];
}

// Serialize index changes even if the user moves quickly between trucks.
let pending = Promise.resolve();
export function rememberBlock(block: Block, savedAt: number) {
  pending = pending.then(async () => {
    const previous = await savedBlocks();
    const entries = [{ block, savedAt }, ...previous.filter((e) => e.block.height !== block.height)].slice(0, limit);
    await idbSet(indexKey, entries, 0);
    for (const { block: old } of previous) {
      if (entries.some((e) => e.block.id === old.id)) continue;
      await idbDelete(`saved-summary:${old.id}`);
      await idbDelete(`saved-page:${old.id}`);
    }
  });
  return pending;
}

// Normal data-source entries may expire in one minute or exceed the IDB size
// cap. Keep a small, hash-specific preview, only ever used in the saved view.
export function rememberPreview(hash: string, kind: 'summary' | 'page', rows: BlockSummaryRow[] | Tx[]) {
  pending = pending.then(async () => {
    if (!(await savedBlocks()).some((e) => e.block.id === hash)) return;
    await idbSet(`saved-${kind}:${hash}`, rows.slice(0, kind === 'summary' ? 110 : 25), 0);
  });
}

export async function savedSummary(hash: string) {
  return await idbGet<BlockSummaryRow[]>(`summary:v2:${hash}`) ??
    await idbGet<BlockSummaryRow[]>(`summary:${hash}`) ??
    await idbGet<BlockSummaryRow[]>(`saved-summary:${hash}`) ?? [];
}

export async function savedPage(hash: string, start: number) {
  return await idbGet<Tx[]>(`btx:${hash}:${start}`) ??
    (start === 0 ? await idbGet<Tx[]>(`saved-page:${hash}`) : null);
}
