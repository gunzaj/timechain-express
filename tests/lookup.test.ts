import { describe, expect, it } from 'vitest';
import { parseAddress } from '../src/lib/address';
import { classifyLookup } from '../src/lib/lookup';
import { parseHash } from '../src/lib/router';
import { deriveAddress, parseExtendedPublicKey, scanWallet } from '../src/lib/xpub';
import type { AddressInfo } from '../src/lib/types';

const XPUB = 'xpub661MyMwAqRbcFtXgS5sYJABqqG9YLmC4Q1Rdap9gSE8NqtwybGhePY2gZ29ESFjqJoCu1Rupje8YtGqsefD265TMg7usUDFdp6W1EGMcet8';
const ZPUB = 'zpub6qxBaV9WeHUPGLQrod7af9QxuHstFSB7dy64dfXkW1zkxyCCt4YdBWY8irScCMLXRNDFUYAokZT2ZCK1aXM8GAvgLBaAGQYgr4wwkb3svyc';

function emptyInfo(address: string): AddressInfo {
  return {
    address,
    chain: { fundedTxoCount: 0, fundedTxoSum: 0, spentTxoCount: 0, spentTxoSum: 0, txCount: 0 },
    mempool: { fundedTxoCount: 0, fundedTxoSum: 0, spentTxoCount: 0, spentTxoSum: 0, txCount: 0 },
  };
}

describe('address parsing', () => {
  it('accepts mainnet legacy, segwit and taproot addresses', () => {
    expect(parseAddress('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')?.kind).toBe('p2pkh');
    expect(parseAddress('bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4')?.kind).toBe('p2wpkh');
    expect(parseAddress('bc1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vqzk5jj0')?.kind).toBe('p2tr');
  });

  it('rejects bad checksums and testnet addresses', () => {
    expect(parseAddress('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb')).toBeNull();
    expect(parseAddress('tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx')).toBeNull();
  });
});

describe('lookup classification', () => {
  it('routes parcel ids, heights, addresses and xpubs', () => {
    expect(classifyLookup('a'.repeat(64))).toMatchObject({ ok: true, kind: 'tx' });
    expect(classifyLookup('840,000')).toMatchObject({ ok: true, kind: 'blockHeight', hash: '#/truck/840000' });
    expect(classifyLookup('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toMatchObject({
      ok: true,
      kind: 'address',
      hash: '#/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
    });
    expect(classifyLookup(XPUB)).toMatchObject({ ok: true, kind: 'wallet' });
    expect(classifyLookup('https://mempool.space/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toMatchObject({
      ok: true,
      kind: 'address',
    });
  });

  it('refuses private keys and unknown text', () => {
    expect(classifyLookup('xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi')).toEqual({
      ok: false,
      error: 'privateKey',
    });
    expect(classifyLookup('not a lookup')).toEqual({ ok: false, error: 'invalid' });
    expect(classifyLookup('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNb')).toMatchObject({ ok: true, kind: 'address' });
  });
});

describe('wallet derivation', () => {
  it('derives the first receiving addresses from a known xpub', () => {
    const parsed = parseExtendedPublicKey(XPUB);
    expect(parsed?.prefix).toBe('xpub');
    expect(deriveAddress(parsed!, 'p2pkh', 0, 0).address).toBe('12CL4K2eVqj7hQTix7dM7CVHCkpP17Pry3');
    expect(deriveAddress(parsed!, 'p2wpkh', 0, 0).address).toBe('bc1qp5wfcq48h6d63wyy9qz0awtpfqwwv4sma86mhz');
  });

  it('scans a ZPUB as native SegWit only', () => {
    const parsed = parseExtendedPublicKey(ZPUB);
    expect(parsed?.prefix).toBe('zpub');
    expect(parsed?.scripts).toEqual(['p2wpkh']);
    expect(deriveAddress(parsed!, 'p2wpkh', 0, 0).address).toBe('bc1qm5x7w3cqz7whsq95wzq5ngmtvg2cvd2pfetuln');
    expect(deriveAddress(parsed!, 'p2wpkh', 1, 0).address).toBe('bc1q8l79md7v9h22w69hk3h0f4ezp56k9qe8cs6wwt');
  });

  it('stops after the gap limit and totals used addresses', async () => {
    const parsed = parseExtendedPublicKey(XPUB)!;
    const used = deriveAddress(parsed, 'p2wpkh', 0, 0).address;
    const result = await scanWallet(XPUB, async (address) => {
      if (address !== used) return emptyInfo(address);
      return {
        address,
        chain: { fundedTxoCount: 1, fundedTxoSum: 1500, spentTxoCount: 0, spentTxoSum: 0, txCount: 1 },
        mempool: { fundedTxoCount: 0, fundedTxoSum: 0, spentTxoCount: 0, spentTxoSum: 0, txCount: 0 },
      };
    }, { gapLimit: 2, maxIndex: 6 });
    expect(result.used.map((row) => row.address)).toEqual([used]);
    expect(result.confirmedSats).toBe(1500);
  });
});

describe('holdings routes', () => {
  it('parses address and wallet hashes', () => {
    expect(parseHash('#/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')).toEqual({
      name: 'address',
      address: '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa',
    });
    expect(parseHash(`#/wallet/${XPUB}`)).toEqual({ name: 'wallet', key: XPUB });
  });
});
