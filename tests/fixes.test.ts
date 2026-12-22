import { describe, expect, it } from 'vitest';
import { classifyTx } from '../src/lib/classify';
import { CachedSource, MempoolSource, RateGate } from '../src/lib/data';
import type { Tx } from '../src/lib/types';

function lockTx(locktime: number): Tx {
  return {
    txid: 'c'.repeat(64),
    version: 2,
    locktime,
    size: 120,
    weight: 400,
    fee: 200,
    vin: [
      {
        txid: 'd'.repeat(64),
        vout: 0,
        sequence: 0xfffffffe,
        prevout: { scriptpubkey_address: 'bc1qexample', value: 1000, scriptpubkey_type: 'v0_p2wpkh' },
      },
    ],
    vout: [{ value: 800, scriptpubkey_address: 'bc1qdest', scriptpubkey_type: 'v0_p2wpkh' }],
    status: { confirmed: false },
  };
}

describe('timelock now is Unix seconds', () => {
  it('does not badge a future nLockTime when now is passed in milliseconds', () => {
    const nowSec = 1_800_000_000;
    const tx = lockTx(nowSec + 40 * 86400);
    const seconds = classifyTx(tx, { now: nowSec });
    const millis = classifyTx(tx, { now: nowSec * 1000 });
    expect(seconds.badges).not.toContain('timelock');
    expect(millis.badges).not.toContain('timelock');
  });

  it('still badges a lock time that is far in the past', () => {
    const nowSec = 1_800_000_000;
    const tx = lockTx(nowSec - 40 * 86400);
    expect(classifyTx(tx, { now: nowSec }).badges).toContain('timelock');
    expect(classifyTx(tx, { now: nowSec * 1000 }).badges).toContain('timelock');
  });
});

describe('CoinGecko uses its own HTTP client', () => {
  it('does not pause the mempool gate when CoinGecko returns 429', async () => {
    const gate = new RateGate({ now: () => 1_000 });
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('mempool.space') && url.includes('/v1/prices')) {
        return new Response('nope', { status: 500 });
      }
      if (url.includes('coingecko')) {
        return new Response('slow down', { status: 429, headers: { 'retry-after': '60' } });
      }
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const source = new MempoolSource({
      gate,
      fetchImpl,
      baseUrl: 'https://mempool.space/api',
      coingeckoBaseUrl: 'https://api.coingecko.com/api/v3',
    });
    await expect(source.getPriceNow('USD')).rejects.toBeTruthy();
    expect(gate.isPaused(1_000)).toBe(false);
  });
});

describe('historical price cache', () => {
  it('retries a missing quote instead of caching zero forever', async () => {
    let calls = 0;
    const inner = {
      name: 'fake',
      lastPriceSource: null,
      lastPriceSourceAt: null,
      async getPriceAt() {
        calls += 1;
        return calls === 1 ? 0 : 42_000;
      },
    };
    const cached = new CachedSource(inner as never, { persist: false });
    expect(await cached.getPriceAt(1_700_000_000, 'USD')).toBe(0);
    expect(calls).toBe(1);
    expect(await cached.getPriceAt(1_700_000_000, 'USD')).toBe(42_000);
    expect(calls).toBe(2);
    expect(await cached.getPriceAt(1_700_000_000, 'USD')).toBe(42_000);
    expect(calls).toBe(2);
  });
});

describe('address lookup fallback', () => {
  const addr = 'bc1qm5x7w3cqz7whsq95wzq5ngmtvg2cvd2pfetuln';
  const info = {
    address: addr,
    chain_stats: { funded_txo_count: 1, funded_txo_sum: 2238, spent_txo_count: 1, spent_txo_sum: 2238, tx_count: 2 },
    mempool_stats: { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 },
  };

  it('uses Esplora when mempool.space fails the way a CORS-blocked 429 does', async () => {
    const seen: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      seen.push(url);
      if (url.includes('mempool.space')) throw new TypeError('Failed to fetch');
      if (url.includes('blockstream.info')) {
        return new Response(JSON.stringify(info), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('no', { status: 500 });
    };
    const source = new MempoolSource({
      fetchImpl,
      gate: new RateGate(),
      baseUrl: 'https://mempool.space/api',
      esploraBaseUrl: 'https://blockstream.info/api',
    });
    const first = await source.getAddress(addr);
    expect(first.chain.txCount).toBe(2);
    const second = await source.getAddress(addr);
    expect(second.chain.fundedTxoSum).toBe(2238);
    expect(seen.filter((url) => url.includes('mempool.space'))).toHaveLength(1);
    expect(seen.filter((url) => url.includes('blockstream.info'))).toHaveLength(2);
  });

  it('keeps looking up addresses on Esplora while the mempool gate is paused', async () => {
    const gate = new RateGate({ now: () => 1_000 });
    gate.note429(null);
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('mempool.space')) throw new Error('mempool should stay paused');
      return new Response(JSON.stringify(info), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const source = new MempoolSource({
      fetchImpl,
      gate,
      baseUrl: 'https://mempool.space/api',
      esploraBaseUrl: 'https://blockstream.info/api',
    });
    const result = await source.getAddress(addr);
    expect(result.address).toBe(addr);
    expect(gate.isPaused(1_000)).toBe(true);
  });
});

describe('block summary fallback', () => {
  it('pages every transaction offset when /summary fails', async () => {
    const hash = 'ab'.repeat(32);
    const page = (start: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        txid: `${start + i}`.padStart(64, '0'),
        fee: 100,
        weight: 400,
        vout: [{ value: 1000 }],
      }));
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes('/summary')) return new Response('no', { status: 500 });
      if (url.endsWith('/txs/0')) {
        return new Response(JSON.stringify(page(0, 25)), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.endsWith('/txs/25')) {
        return new Response(JSON.stringify(page(25, 10)), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    };
    const source = new MempoolSource({
      fetchImpl,
      gate: new RateGate(),
      baseUrl: 'https://mempool.space/api',
    });
    const rows = await source.getBlockSummary(hash);
    expect(rows).toHaveLength(35);
  });
});
