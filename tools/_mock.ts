// Deterministic mempool.space / Esplora / CoinGecko responses for browser
// tests, built from the bundled real fixtures (src/lib/fixtures.json).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { BrowserContext, Route } from 'playwright-core';
import { ROOT } from './_preview';

const HEADERS = {
  'content-type': 'application/json',
  'access-control-allow-origin': '*',
  'cache-control': 'no-store',
};

export async function loadFixtureData(): Promise<any> {
  return JSON.parse(readFileSync(resolve(ROOT, 'src/lib/fixtures.json'), 'utf8'));
}

function json(route: Route, body: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return route.fulfill({
    status,
    headers: { ...HEADERS, ...extraHeaders },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

export interface MockHooks {
  /** Return true when the hook has fulfilled the route itself. */
  before?: (route: Route, url: URL) => Promise<boolean> | boolean;
  onRequest?: (url: URL) => void;
}

/** Install external API mocks for the page context. */
export async function installFixtureRoutes(context: BrowserContext, hooks: MockHooks = {}): Promise<{ unhandled: string[] }> {
  const f = await loadFixtureData();
  const blocks: any[] = f.blocks;
  const txs: any[] = Object.values(f.txs);
  const txById = new Map<string, any>(txs.map((t) => [t.txid, t]));
  const mainBlock = blocks[0];
  const txsForBlock = (hash: string) => txs.filter((t) => t.status?.block_hash === hash);

  const mainTxs = txsForBlock(mainBlock.id)
    .map((tx) => {
      const vsize = Math.max(1, Math.ceil((tx.weight ?? 0) / 4));
      return {
        txid: tx.txid,
        fee: tx.fee ?? 0,
        vsize,
        value: (tx.vout ?? []).reduce((s: number, o: any) => s + (o.value ?? 0), 0),
        rate: (tx.fee ?? 0) / vsize,
      };
    })
    .sort((a, b) => b.vsize - a.vsize);

  const projected = [
    {
      blockSize: mainBlock.size ?? 1_200_000,
      blockVSize: Math.round((mainBlock.weight ?? 4_000_000) / 4),
      nTx: mainBlock.tx_count,
      totalFees: mainBlock.extras?.totalFees ?? 0,
      medianFee: mainBlock.extras?.medianFee ?? 1,
      feeRange: [0.5, 1, 2, 3, 5, 8],
      transactions: mainTxs,
    },
    {
      blockSize: 1_100_000,
      blockVSize: 880_000,
      nTx: 1400,
      totalFees: 20_000_000,
      medianFee: 1,
      feeRange: [0.5, 1, 2, 3],
    },
  ];

  const blockByHash = new Map<string, any>(blocks.map((b) => [b.id, b]));
  const unhandled: string[] = [];

  const txsForAddress = (addr: string) =>
    txs.filter((tx) =>
      (tx.vout ?? []).some((o: any) => o.scriptpubkey_address === addr) ||
      (tx.vin ?? []).some((v: any) => v.prevout?.scriptpubkey_address === addr),
    );

  const addressInfo = (addr: string) => {
    let fundedCount = 0;
    let fundedSum = 0;
    let spentCount = 0;
    let spentSum = 0;
    const seen = new Set<string>();
    for (const tx of txs) {
      let touched = false;
      for (const o of tx.vout ?? []) {
        if (o.scriptpubkey_address === addr) {
          fundedCount += 1;
          fundedSum += o.value ?? 0;
          touched = true;
        }
      }
      for (const v of tx.vin ?? []) {
        if (v.prevout?.scriptpubkey_address === addr) {
          spentCount += 1;
          spentSum += v.prevout.value ?? 0;
          touched = true;
        }
      }
      if (touched) seen.add(tx.txid);
    }
    return {
      address: addr,
      chain_stats: {
        funded_txo_count: fundedCount,
        funded_txo_sum: fundedSum,
        spent_txo_count: spentCount,
        spent_txo_sum: spentSum,
        tx_count: seen.size,
      },
      mempool_stats: {
        funded_txo_count: 0,
        funded_txo_sum: 0,
        spent_txo_count: 0,
        spent_txo_sum: 0,
        tx_count: 0,
      },
    };
  };

  const utxosForAddress = (addr: string) => {
    const spent = new Set<string>();
    for (const tx of txs) {
      for (const vin of tx.vin ?? []) {
        if (vin.txid) spent.add(`${vin.txid}:${vin.vout}`);
      }
    }
    const utxos: any[] = [];
    for (const tx of txs) {
      (tx.vout ?? []).forEach((out: any, vout: number) => {
        if (out.scriptpubkey_address === addr && !spent.has(`${tx.txid}:${vout}`)) {
          utxos.push({ txid: tx.txid, vout, value: out.value, status: tx.status });
        }
      });
    }
    return utxos;
  };

  const handler = async (route: Route) => {
    const reqUrl = route.request().url();
    let url: URL;
    try {
      url = new URL(reqUrl);
    } catch {
      return route.abort();
    }
    hooks.onRequest?.(url);
    if (hooks.before && (await hooks.before(route, url))) return;
    if (route.request().method() !== 'GET') return json(route, { error: 'method' }, 405);

    const path = url.pathname;
    try {
      // /api is the mempool.space base; Esplora paths for blockstream live under /api too in this app.
      if (path === '/api/v1/blocks') return json(route, blocks);
      let m = /^\/api\/v1\/blocks\/(\d+)$/.exec(path);
      if (m) {
        const h = Number(m[1]);
        return json(route, blocks.filter((b) => b.height <= h).slice(0, 10));
      }
      if (path === '/api/v1/fees/mempool-blocks') return json(route, projected);
      if (path === '/api/v1/fees/recommended') {
        return json(route, { fastestFee: 4, halfHourFee: 2, hourFee: 1, economyFee: 0.5, minimumFee: 0.1 });
      }
      if (path === '/api/mempool') return json(route, { count: 2046, vsize: 998449, total_fee: 12_345_678 });
      if (path === '/api/mempool/recent') return json(route, mainTxs.slice(0, 10));
      if (path === '/api/v1/prices') return json(route, { EUR: 90000, USD: 100000, GBP: 80000, time: Math.floor(Date.now() / 1000) });
      if (path === '/api/v1/difficulty-adjustment') {
        return json(route, {
          progressPercent: 42.5,
          difficultyChange: 1.25,
          estimatedRetargetDate: Date.now() + 9 * 86400 * 1000,
          remainingBlocks: 1150,
          remainingTime: 1150 * 571_000,
          previousRetarget: 2.1,
          nextRetargetHeight: mainBlock.height + 1150,
          timeAvg: 571_000,
        });
      }
      if (path === '/api/v1/historical-price') {
        const ts = Number(url.searchParams.get('timestamp') ?? Math.floor(Date.now() / 1000));
        return json(route, { prices: [{ time: ts, USD: 60000, EUR: 55000, GBP: 50000 }] });
      }
      m = /^\/api\/v1\/block\/([0-9a-f]{64})\/summary$/.exec(path);
      if (m) {
        const list = txsForBlock(m[1]);
        const rows = list.map((tx, i) => {
          const vsize = Math.max(1, Math.ceil((tx.weight ?? 0) / 4));
          return {
            txid: tx.txid,
            fee: tx.fee ?? 0,
            vsize,
            rate: (tx.fee ?? 0) / vsize,
            value: (tx.vout ?? []).reduce((s: number, o: any) => s + (o.value ?? 0), 0),
            position: i,
          };
        });
        return json(route, rows);
      }
      m = /^\/api\/v1\/block\/([0-9a-f]{64})$/.exec(path);
      if (m) {
        const b = blockByHash.get(m[1]);
        if (!b) return json(route, { error: 'not found' }, 404);
        return json(route, b);
      }
      m = /^\/api\/block\/([0-9a-f]{64})\/txs\/(\d+)$/.exec(path);
      if (m) {
        const list = txsForBlock(m[1]);
        const start = Number(m[2]);
        return json(route, list.slice(start, start + 25));
      }
      m = /^\/api\/block-height\/(\d+)$/.exec(path);
      if (m) {
        const h = Number(m[1]);
        const b = blocks.find((x) => x.height === h);
        if (!b) {
          return route.fulfill({ status: 404, headers: { ...HEADERS, 'content-type': 'text/plain' }, body: 'not found' });
        }
        return route.fulfill({ status: 200, headers: { ...HEADERS, 'content-type': 'text/plain' }, body: b.id });
      }
      m = /^\/api\/tx\/([0-9a-f]{64})$/.exec(path);
      if (m) {
        const tx = txById.get(m[1]);
        if (!tx) return json(route, { error: 'not found' }, 404);
        return json(route, tx);
      }
      m = /^\/api\/tx\/([0-9a-f]{64})\/status$/.exec(path);
      if (m) {
        const tx = txById.get(m[1]);
        return tx ? json(route, tx.status) : json(route, { error: 'not found' }, 404);
      }
      m = /^\/api\/block\/([0-9a-f]{64})$/.exec(path);
      if (m) {
        const b = blockByHash.get(m[1]);
        if (!b) return json(route, { error: 'not found' }, 404);
        return json(route, b);
      }
      m = /^\/api\/address\/([^/]+)$/.exec(path);
      if (m) {
        const addr = decodeURIComponent(m[1]);
        return json(route, addressInfo(addr));
      }
      m = /^\/api\/address\/([^/]+)\/txs(?:\/chain\/([0-9a-f]{64}))?$/.exec(path);
      if (m) {
        const addr = decodeURIComponent(m[1]);
        const list = txsForAddress(addr);
        const after = m[2];
        if (!after) return json(route, list.slice(0, 25));
        const idx = list.findIndex((tx) => tx.txid === after);
        return json(route, idx >= 0 ? list.slice(idx + 1, idx + 26) : []);
      }
      m = /^\/api\/address\/([^/]+)\/utxo$/.exec(path);
      if (m) {
        const addr = decodeURIComponent(m[1]);
        return json(route, utxosForAddress(addr));
      }
      m = /^\/api\/tx\/([0-9a-f]{64})\/outspends$/.exec(path);
      if (m) {
        const tx = txById.get(m[1]);
        if (!tx) return json(route, [], 200);
        return json(route, (tx.vout ?? []).map(() => ({ spent: false })));
      }
      m = /^\/api\/tx\/([0-9a-f]{64})\/rbf$/.exec(path);
      if (m) return json(route, { error: 'not found' }, 404);
      m = /^\/api\/v1\/tx\/([0-9a-f]{64})\/rbf$/.exec(path);
      if (m) return json(route, { error: 'not found' }, 404);
      m = /^\/api\/v1\/mining\/blocks\/timestamp\/(\d+)$/.exec(path);
      if (m) {
        const ts = Number(m[1]);
        const b = [...blocks].sort((a, b) => b.timestamp - a.timestamp).find((x) => x.timestamp <= ts);
        if (b) return json(route, { height: b.height, hash: b.id, timestamp: b.timestamp });
        return json(route, { error: 'not found' }, 404);
      }
      // Blockstream Esplora fallback paths (no /api prefix)
      m = /^\/block-height\/(\d+)$/.exec(path);
      if (m) {
        const h = Number(m[1]);
        const b = blocks.find((x) => x.height === h) ?? blocks[blocks.length - 1];
        return route.fulfill({ status: 200, headers: { ...HEADERS, 'content-type': 'text/plain' }, body: b.id });
      }
      m = /^\/block\/([0-9a-f]{64})\/txs\/(\d+)$/.exec(path);
      if (m) {
        const list = txsForBlock(m[1]);
        const start = Number(m[2]);
        return json(route, list.slice(start, start + 25));
      }
      m = /^\/block\/height\/(\d+)$/.exec(path);
      if (m) {
        const h = Number(m[1]);
        const b = blocks.find((x) => x.height === h) ?? blocks[blocks.length - 1];
        return json(route, b);
      }
      // CoinGecko fallback
      if (path.startsWith('/api/v3/simple/price')) return json(route, { bitcoin: { eur: 90000 } });
      if (path.startsWith('/api/v3/coins/bitcoin/history')) {
        return json(route, { market_data: { current_price: { eur: 90000 } } });
      }
    } catch (err) {
      return json(route, { error: String(err) }, 500);
    }
    unhandled.push(reqUrl);
    return json(route, { error: 'not mocked', path }, 404);
  };

  await context.route(/^https:\/\/(mempool\.space|blockstream\.info|api\.coingecko\.com)\//, handler);
  await context.addInitScript({
    content: `(() => {
      // tsx/esbuild can emit a __name() helper inside functions evaluated in the page.
      if (typeof window.__name !== 'function') window.__name = (fn) => fn;
      class FakeWebSocket {
        constructor(url) {
          this.url = url;
          this.readyState = 0;
          this.onopen = null;
          this.onmessage = null;
          this.onerror = null;
          this.onclose = null;
          setTimeout(() => {
            if (this.readyState !== 0) return;
            this.readyState = 1;
            if (typeof this.onopen === 'function') this.onopen({});
          }, 10);
        }
        send(_data) {}
        close() {
          if (this.readyState === 3) return;
          this.readyState = 3;
          if (typeof this.onclose === 'function') this.onclose({});
        }
        addEventListener() {}
        removeEventListener() {}
      }
      FakeWebSocket.CONNECTING = 0;
      FakeWebSocket.OPEN = 1;
      FakeWebSocket.CLOSING = 2;
      FakeWebSocket.CLOSED = 3;
      window.WebSocket = FakeWebSocket;
    })();`,
  });
  return { unhandled };
}
