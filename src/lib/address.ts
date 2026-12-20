import { Address } from '@scure/btc-signer';
import type { AddressInfo, Tx } from './types';

const MAINNET = Address();

export type AddressKind = 'p2pkh' | 'p2sh' | 'p2wpkh' | 'p2wsh' | 'p2tr' | 'other';

export interface ParsedAddress {
  address: string;
  kind: AddressKind;
}

function kindFromType(type: string): AddressKind {
  if (type === 'pkh') return 'p2pkh';
  if (type === 'sh') return 'p2sh';
  if (type === 'wpkh') return 'p2wpkh';
  if (type === 'wsh') return 'p2wsh';
  if (type === 'tr') return 'p2tr';
  return 'other';
}

/** True when the string looks like a testnet or signet address. */
export function looksLikeTestnetAddress(raw: string): boolean {
  const value = raw.trim();
  if (/^(tb1|bcrt1)/i.test(value)) return true;
  return /^[mn2][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(value);
}

/**
 * Validate a mainnet Bitcoin address and return a canonical form.
 * Bech32 addresses are lowercased. Returns null when the checksum or encoding fails.
 */
export function parseAddress(raw: string): ParsedAddress | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^(bc1)/i.test(trimmed) ? trimmed.toLowerCase() : trimmed;
  try {
    const decoded = MAINNET.decode(candidate);
    return { address: candidate, kind: kindFromType(decoded.type) };
  } catch {
    return null;
  }
}

export function isMainnetAddress(raw: string): boolean {
  return parseAddress(raw) != null;
}

export function confirmedBalance(info: AddressInfo): number {
  return info.chain.fundedTxoSum - info.chain.spentTxoSum;
}

export function mempoolBalance(info: AddressInfo): number {
  return info.mempool.fundedTxoSum - info.mempool.spentTxoSum;
}

export function totalBalance(info: AddressInfo): number {
  return confirmedBalance(info) + mempoolBalance(info);
}

export function addressFlow(tx: Tx, address: string): { received: number; sent: number; net: number } {
  let received = 0;
  let sent = 0;
  for (const out of tx.vout) {
    if (out.scriptpubkey_address === address) received += out.value ?? 0;
  }
  for (const vin of tx.vin) {
    if (vin.prevout?.scriptpubkey_address === address) sent += vin.prevout.value ?? 0;
  }
  return { received, sent, net: received - sent };
}
