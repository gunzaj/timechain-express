export type LookupKind = 'tx' | 'blockHeight' | 'blockHash' | 'address' | 'wallet';

export type LookupResult =
  | { ok: true; kind: LookupKind; hash: string; label: string }
  | { ok: false; error: 'empty' | 'invalid' | 'privateKey' | 'testnet' };

const TXID_RE = /^[0-9a-f]{64}$/;
const HEIGHT_RE = /^\d{1,8}$/;
const BASE58 = '[1-9A-HJ-NP-Za-km-z]';
const ADDRESS_RE = new RegExp(`^(?:[13]${BASE58}{24,61}|bc1[ac-hj-np-z02-9]{11,87})$`, 'i');
const XPUB_RE = new RegExp(`^[xyz]pub${BASE58}{79,120}$`, 'i');
const XPRV_RE = new RegExp(`^[xyz]prv${BASE58}{79,120}$`, 'i');

function stripDecorations(raw: string): string {
  return raw.trim().replace(/^bitcoin:/i, '').split('?')[0]?.trim() ?? '';
}

function fromUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    const parts = url.pathname.split('/').filter(Boolean);
    const markers = ['tx', 'address', 'block', 'xpub', 'wallet'];
    for (let i = 0; i < parts.length - 1; i++) {
      if (markers.includes(parts[i].toLowerCase())) return decodeURIComponent(parts[i + 1]);
    }
    if (url.hash) {
      const hash = url.hash.replace(/^#\/?/, '');
      const segs = hash.split('?')[0]?.split('/').filter(Boolean) ?? [];
      if (segs.length >= 2 && markers.includes(segs[0])) return decodeURIComponent(segs[1]);
    }
  } catch {
    return null;
  }
  return null;
}

export function lookupHash(kind: LookupKind, value: string): string {
  if (kind === 'tx') return `#/tx/${value}`;
  if (kind === 'blockHeight' || kind === 'blockHash') return `#/truck/${value}`;
  if (kind === 'address') return `#/address/${value}`;
  return `#/wallet/${encodeURIComponent(value)}`;
}

function looksLikeTestnet(value: string): boolean {
  if (/^(tb1|bcrt1)/i.test(value)) return true;
  if (/^(tpub|upub|vpub|tprv|uprv|vprv)/i.test(value)) return true;
  return /^[mn2][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(value);
}

/** Classify a pasted parcel id, truck number, truck hash, address, or XPUB. */
export function classifyLookup(raw: string): LookupResult {
  const original = raw.trim();
  if (!original) return { ok: false, error: 'empty' };

  const extracted = fromUrl(original);
  const compact = stripDecorations(extracted ?? original).replace(/,/g, '').replace(/^#/, '').trim();

  if (XPRV_RE.test(compact)) return { ok: false, error: 'privateKey' };
  if (looksLikeTestnet(compact)) return { ok: false, error: 'testnet' };

  if (XPUB_RE.test(compact)) {
    return { ok: true, kind: 'wallet', hash: lookupHash('wallet', compact), label: compact };
  }

  if (ADDRESS_RE.test(compact)) {
    const address = compact.toLowerCase().startsWith('bc1') ? compact.toLowerCase() : compact;
    return { ok: true, kind: 'address', hash: lookupHash('address', address), label: address };
  }

  const lower = compact.toLowerCase();
  if (TXID_RE.test(lower)) {
    // Block hashes are also 64 hex digits. The parcel page falls back to a truck lookup.
    return { ok: true, kind: 'tx', hash: lookupHash('tx', lower), label: lower };
  }

  const heightText = compact.replace(/\s+/g, '');
  if (HEIGHT_RE.test(heightText)) {
    const height = Number(heightText);
    if (Number.isSafeInteger(height) && height >= 0) {
      return { ok: true, kind: 'blockHeight', hash: lookupHash('blockHeight', String(height)), label: String(height) };
    }
  }

  return { ok: false, error: 'invalid' };
}
