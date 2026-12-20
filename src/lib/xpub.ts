import { HDKey } from '@scure/bip32';
import { base58check } from '@scure/base';
import { sha256 } from '@noble/hashes/sha2.js';
import { p2pkh, p2sh, p2tr, p2wpkh } from '@scure/btc-signer';
import type { AddressInfo } from './types';

const b58 = base58check(sha256);

const XPUB = 0x0488b21e;
const YPUB = 0x049d7cb2;
const ZPUB = 0x04b24746;
const TPUB = 0x043587cf;
const UPUB = 0x044a5262;
const VPUB = 0x045f1cf6;

export const GAP_LIMIT = 20;
export const MAX_INDEX = 80;

export type WalletScript = 'p2pkh' | 'p2sh-p2wpkh' | 'p2wpkh' | 'p2tr';

export interface ParsedXpub {
  key: string;
  xpub: string;
  scripts: WalletScript[];
  prefix: 'xpub' | 'ypub' | 'zpub';
}

export interface DerivedAddress {
  address: string;
  script: WalletScript;
  chain: 0 | 1;
  index: number;
  path: string;
}

export interface ScannedAddress extends DerivedAddress {
  info: AddressInfo;
  used: boolean;
}

export interface WalletScanProgress {
  checked: number;
  used: number;
  current: string;
}

export interface WalletScanResult {
  key: string;
  scripts: WalletScript[];
  addresses: ScannedAddress[];
  used: ScannedAddress[];
  confirmedSats: number;
  mempoolSats: number;
  receivedSats: number;
  txCount: number;
  stoppedEarly: boolean;
}

const XPUB_BODY = /^[xyzXYZ]pub[1-9A-HJ-NP-Za-km-z]{79,120}$/;
const XPRV_BODY = /^[xyzXYZ]prv[1-9A-HJ-NP-Za-km-z]{79,120}$/;

export function looksLikeExtendedPublicKey(raw: string): boolean {
  return XPUB_BODY.test(raw.trim());
}

export function looksLikeExtendedPrivateKey(raw: string): boolean {
  return XPRV_BODY.test(raw.trim());
}

function readVersion(payload: Uint8Array): number {
  return ((payload[0] << 24) | (payload[1] << 16) | (payload[2] << 8) | payload[3]) >>> 0;
}

function writeVersion(payload: Uint8Array, version: number): Uint8Array {
  const next = payload.slice();
  next[0] = (version >>> 24) & 0xff;
  next[1] = (version >>> 16) & 0xff;
  next[2] = (version >>> 8) & 0xff;
  next[3] = version & 0xff;
  return next;
}

function scriptsForPrefix(prefix: ParsedXpub['prefix']): WalletScript[] {
  if (prefix === 'ypub') return ['p2sh-p2wpkh'];
  if (prefix === 'zpub') return ['p2wpkh'];
  // A plain xpub does not name the script type, so scan the common account types.
  return ['p2wpkh', 'p2tr', 'p2sh-p2wpkh', 'p2pkh'];
}

export function parseExtendedPublicKey(raw: string): ParsedXpub | null {
  const key = raw.trim();
  if (!looksLikeExtendedPublicKey(key)) return null;
  try {
    const payload = b58.decode(key);
    if (payload.length < 78) return null;
    const version = readVersion(payload);
    if (version === TPUB || version === UPUB || version === VPUB) return null;
    let prefix: ParsedXpub['prefix'] | null = null;
    if (version === XPUB || key.startsWith('xpub')) prefix = 'xpub';
    else if (version === YPUB || key.startsWith('ypub')) prefix = 'ypub';
    else if (version === ZPUB || key.startsWith('zpub')) prefix = 'zpub';
    if (!prefix) return null;
    const xpub = prefix === 'xpub' ? key : b58.encode(writeVersion(payload, XPUB));
    HDKey.fromExtendedKey(xpub);
    return { key, xpub, scripts: scriptsForPrefix(prefix), prefix };
  } catch {
    return null;
  }
}

function addressFor(script: WalletScript, publicKey: Uint8Array): string {
  if (script === 'p2pkh') return p2pkh(publicKey).address;
  if (script === 'p2wpkh') return p2wpkh(publicKey).address;
  if (script === 'p2sh-p2wpkh') return p2sh(p2wpkh(publicKey)).address;
  const xonly = publicKey.length === 33 ? publicKey.slice(1) : publicKey;
  return p2tr(xonly).address;
}

export function deriveAddress(parsed: ParsedXpub, script: WalletScript, chain: 0 | 1, index: number): DerivedAddress {
  const node = HDKey.fromExtendedKey(parsed.xpub).derive(`m/${chain}/${index}`);
  if (!node.publicKey) throw new Error('missing public key');
  return {
    address: addressFor(script, node.publicKey),
    script,
    chain,
    index,
    path: `m/${chain}/${index}`,
  };
}

export function addressConfirmedSats(info: AddressInfo): number {
  return info.chain.fundedTxoSum - info.chain.spentTxoSum;
}

export function addressMempoolSats(info: AddressInfo): number {
  return info.mempool.fundedTxoSum - info.mempool.spentTxoSum;
}

export function addressUsed(info: AddressInfo): boolean {
  return info.chain.txCount + info.mempool.txCount > 0;
}

export async function scanWallet(
  raw: string,
  getAddress: (addr: string) => Promise<AddressInfo>,
  opts: {
    gapLimit?: number;
    maxIndex?: number;
    onProgress?: (progress: WalletScanProgress) => void;
    shouldStop?: () => boolean;
  } = {},
): Promise<WalletScanResult> {
  const parsed = parseExtendedPublicKey(raw);
  if (!parsed) throw new Error('invalid xpub');
  const gapLimit = opts.gapLimit ?? GAP_LIMIT;
  const maxIndex = opts.maxIndex ?? MAX_INDEX;
  const addresses: ScannedAddress[] = [];
  let checked = 0;
  let stoppedEarly = false;

  for (const script of parsed.scripts) {
    for (const chain of [0, 1] as const) {
      let gap = 0;
      for (let index = 0; index < maxIndex; index++) {
        if (opts.shouldStop?.()) {
          stoppedEarly = true;
          break;
        }
        const derived = deriveAddress(parsed, script, chain, index);
        opts.onProgress?.({ checked, used: addresses.filter((a) => a.used).length, current: derived.address });
        const info = await getAddress(derived.address);
        const used = addressUsed(info);
        const row: ScannedAddress = { ...derived, info, used };
        addresses.push(row);
        checked += 1;
        if (used) gap = 0;
        else {
          gap += 1;
          if (gap >= gapLimit) break;
        }
        if (index === maxIndex - 1 && used) stoppedEarly = true;
      }
      if (opts.shouldStop?.()) {
        stoppedEarly = true;
        break;
      }
    }
    if (opts.shouldStop?.()) break;
  }

  const used = addresses.filter((a) => a.used);
  return {
    key: parsed.key,
    scripts: parsed.scripts,
    addresses,
    used,
    confirmedSats: used.reduce((sum, row) => sum + addressConfirmedSats(row.info), 0),
    mempoolSats: used.reduce((sum, row) => sum + addressMempoolSats(row.info), 0),
    receivedSats: used.reduce((sum, row) => sum + row.info.chain.fundedTxoSum + row.info.mempool.fundedTxoSum, 0),
    txCount: used.reduce((sum, row) => sum + row.info.chain.txCount + row.info.mempool.txCount, 0),
    stoppedEarly,
  };
}
