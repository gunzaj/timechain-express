import { get, writable } from 'svelte/store';

export type SavedAddressKind = 'address' | 'wallet';

export interface SavedAddress {
  id: string;
  kind: SavedAddressKind;
  label: string;
  addedAt: number;
}

const STORAGE_KEY = 'pp.addresses';
export const SAVED_ADDRESS_LIMIT = 24;
export const MAX_LABEL_LENGTH = 48;

export const addressStorageFailed = writable(false);

export function sanitizeLabel(label: string): string {
  return label.replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_LENGTH);
}

export function normalizeSavedId(id: string, kind?: SavedAddressKind): string {
  const clean = id.trim();
  if (!clean) return '';
  if ((kind === 'address' || kind == null) && /^bc1/i.test(clean)) {
    return clean.toLowerCase();
  }
  return clean;
}

export function parseSavedAddresses(raw: string | null): SavedAddress[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: SavedAddress[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const o = item as Record<string, unknown>;
      const kind = o.kind === 'address' || o.kind === 'wallet' ? o.kind : null;
      const id = typeof o.id === 'string' && kind ? normalizeSavedId(o.id, kind) : '';
      const label = typeof o.label === 'string' ? sanitizeLabel(o.label) : '';
      const addedAt = typeof o.addedAt === 'number' && Number.isFinite(o.addedAt) ? o.addedAt : 0;
      if (!id || !kind || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, kind, label, addedAt });
      if (out.length >= SAVED_ADDRESS_LIMIT) break;
    }
    return out;
  } catch {
    return [];
  }
}

function readSaved(): SavedAddress[] {
  try {
    return parseSavedAddresses(localStorage.getItem(STORAGE_KEY));
  } catch {
    addressStorageFailed.set(true);
    return [];
  }
}

function persist(items: SavedAddress[]): void {
  savedAddresses.set(items);
  try {
    if (items.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    else localStorage.removeItem(STORAGE_KEY);
    addressStorageFailed.set(false);
  } catch {
    addressStorageFailed.set(true);
  }
}

export const savedAddresses = writable<SavedAddress[]>(readSaved(), (set) => {
  if (typeof window === 'undefined') return;
  if (!get(addressStorageFailed)) set(readSaved());
  const sync = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) {
      set(parseSavedAddresses(event.newValue));
    }
  };
  window.addEventListener('storage', sync);
  return () => window.removeEventListener('storage', sync);
});

export function saveAddress(id: string, kind: SavedAddressKind, label: string): boolean {
  const cleanId = normalizeSavedId(id, kind);
  if (!cleanId) return false;
  const cleanLabel = sanitizeLabel(label);
  const existing = get(savedAddresses);
  const found = existing.find((item) => item.id === cleanId);
  if (found) {
    const updated = existing.map((item) =>
      item.id === cleanId ? { ...item, label: cleanLabel || item.label } : item,
    );
    persist(updated);
    return true;
  }
  if (existing.length >= SAVED_ADDRESS_LIMIT) return false;
  const next: SavedAddress[] = [
    { id: cleanId, kind, label: cleanLabel, addedAt: Date.now() },
    ...existing,
  ];
  persist(next);
  return true;
}

export function renameAddress(id: string, label: string): void {
  const cleanId = normalizeSavedId(id);
  const cleanLabel = sanitizeLabel(label);
  const updated = get(savedAddresses).map((item) =>
    item.id === cleanId ? { ...item, label: cleanLabel } : item,
  );
  persist(updated);
}

export function removeAddress(id: string): void {
  const cleanId = normalizeSavedId(id);
  const updated = get(savedAddresses).filter((item) => item.id !== cleanId);
  persist(updated);
}

export interface StatementRow {
  date: string;
  status: string;
  direction: string;
  amountBtc: string;
  amountSats: number;
  valueThen: string;
  valueToday: string;
  txid: string;
}

function csvCell(value: string | number): string {
  const raw = String(value);
  // Prevent spreadsheet formula injection while keeping valid negative numbers intact.
  const isFormulaStart =
    /^[=+@\t\r]/.test(raw) ||
    (raw.startsWith('-') && !/^-\d+(\.\d+)?$/.test(raw));
  const safe = isFormulaStart ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export function buildStatementCsv(rows: StatementRow[]): string {
  const header = [
    'Date (UTC)',
    'Status',
    'Direction',
    'Amount (BTC)',
    'Amount (sats)',
    'Value when received',
    'Value today',
    'Transaction ID',
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const r of rows) {
    lines.push([
      r.date,
      r.status,
      r.direction,
      r.amountBtc,
      r.amountSats,
      r.valueThen,
      r.valueToday,
      r.txid,
    ].map(csvCell).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}
