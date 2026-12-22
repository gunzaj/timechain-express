import {
  API_BASE,
  COINGECKO_BASE,
  type Currency,
  ESPLORA_BASE,
  RATE_LIMIT_BASE_MS,
  RATE_LIMIT_MAX_MS,
  WS_URL,
} from './config';
import { activeCurrency } from './currency';
import { parseApiTimestamp, type BlockAtOrBefore, type FindDataSource } from './find';
import { idbGetEntry, idbSet } from './idb';
import type {
  AddressChainStats,
  AddressInfo,
  AddressStats,
  AddressUtxo,
  AddressUtxoResult,
  Block,
  BlockSummaryRow,
  DifficultyAdjustment,
  FeesRecommended,
  MempoolBlock,
  Outspend,
  RbfInfo,
  Tip,
  Tx,
  TxStatus,
  TxSummary,
} from './types';

export type PriceSource = 'mempool' | 'coingecko';

export class NotFoundError extends Error {
  constructor(message = 'not found') {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class HttpError extends Error {
  status: number;
  constructor(status: number, message = `HTTP ${status}`) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export class RateLimitedError extends Error {
  remainingMs: number;
  constructor(remainingMs: number) {
    super('Rate limited by mempool.space');
    this.name = 'RateLimitedError';
    this.remainingMs = remainingMs;
  }
}

// ---------------------------------------------------------------------------
// Global 429 gate (section 10)
// ---------------------------------------------------------------------------

export interface RateGateSnapshot {
  paused: boolean;
  pausedUntil: number;
  pauseMs: number;
  repeats: number;
}

export function parseRetryAfter(value: string | null, nowMs = Date.now()): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) return Number(trimmed);
  const at = Date.parse(trimmed);
  if (!Number.isNaN(at)) return Math.max(0, Math.ceil((at - nowMs) / 1000));
  return null;
}

/**
 * One gate for mempool.space requests. On a 429 every request stops until the
 * pause ends: first pause is max(60 s, Retry-After) capped at 300 s; another
 * 429 before a success doubles it (60, 120, 240, 300). A success resets it.
 */
export class RateGate {
  pausedUntil = 0;
  pauseMs = 0;
  repeats = 0;
  lastPauseStart = 0;
  private listeners = new Set<(snap: RateGateSnapshot) => void>();
  private readonly baseMs: number;
  private readonly maxMs: number;
  private readonly now: () => number;

  constructor(opts: { baseMs?: number; maxMs?: number; now?: () => number } = {}) {
    this.baseMs = opts.baseMs ?? RATE_LIMIT_BASE_MS;
    this.maxMs = opts.maxMs ?? RATE_LIMIT_MAX_MS;
    this.now = opts.now ?? (() => Date.now());
  }

  isPaused(now = this.now()): boolean {
    return now < this.pausedUntil;
  }

  remainingMs(now = this.now()): number {
    return Math.max(0, this.pausedUntil - now);
  }

  snapshot(now = this.now()): RateGateSnapshot {
    return {
      paused: now < this.pausedUntil,
      pausedUntil: this.pausedUntil,
      pauseMs: this.pauseMs,
      repeats: this.repeats,
    };
  }

  /** Record a 429 and start (or extend) the global pause. Returns pause length in ms. */
  note429(retryAfterSec?: number | null): number {
    const now = this.now();
    const serverMs =
      retryAfterSec != null && Number.isFinite(retryAfterSec) && retryAfterSec > 0 ? retryAfterSec * 1000 : 0;
    // Parallel requests that were already in flight when the first 429 arrived
    // belong to the same pause wave: keep the pause length and do not double it.
    if (this.isPaused(now)) {
      if (serverMs > 0) {
        const wantedUntil = now + Math.min(this.maxMs, serverMs);
        if (wantedUntil > this.pausedUntil) {
          this.pausedUntil = wantedUntil;
          this.pauseMs = this.pausedUntil - this.lastPauseStart;
          this.emit();
        }
      }
      return this.remainingMs(now);
    }
    this.repeats += 1;
    const doubled = this.baseMs * Math.pow(2, this.repeats - 1);
    let ms = Math.min(this.maxMs, doubled);
    if (serverMs > 0) {
      // Retry-After can only make the pause longer, up to the 5 minute ceiling.
      ms = Math.min(this.maxMs, Math.max(ms, serverMs));
    }
    this.pauseMs = ms;
    this.lastPauseStart = now;
    this.pausedUntil = now + ms;
    this.emit();
    return ms;
  }

  /** Record a successful request: clears any pause and resets the doubling. */
  noteSuccess(): void {
    const changed = this.repeats > 0 || this.pauseMs > 0 || this.pausedUntil > 0;
    this.repeats = 0;
    this.pauseMs = 0;
    this.pausedUntil = 0;
    if (changed) this.emit();
  }

  subscribe(fn: (snap: RateGateSnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.snapshot());
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const snap = this.snapshot();
    for (const fn of this.listeners) fn(snap);
  }
}

function readBaseOverride(): number | undefined {
  try {
    const g = globalThis as unknown as { __tcRateLimitBaseMs?: number };
    if (typeof g.__tcRateLimitBaseMs === 'number' && g.__tcRateLimitBaseMs > 0) return g.__tcRateLimitBaseMs;
  } catch {
    // ignore
  }
  return undefined;
}

export const mempoolGate = new RateGate({ baseMs: readBaseOverride() });

// ---------------------------------------------------------------------------
// DataSource interface
// ---------------------------------------------------------------------------

export interface DataSource extends FindDataSource {
  name: string;
  lastPriceSource: PriceSource | null;
  lastPriceSourceAt: PriceSource | null;
  getTip(): Promise<Tip>;
  getRecentBlocks(endHeight?: number): Promise<Block[]>;
  getBlockSummary(hash: string): Promise<BlockSummaryRow[]>;
  getBlockTxs(hash: string, start: number): Promise<Tx[]>;
  getTx(txid: string): Promise<Tx>;
  getOutspends(txid: string): Promise<Outspend[]>;
  getAddressStats(addr: string): Promise<AddressStats>;
  getAddress(addr: string): Promise<AddressInfo>;
  getAddressTxs(addr: string, afterTxid?: string): Promise<Tx[]>;
  getAddressUtxos(addr: string): Promise<AddressUtxoResult>;
  getBlock(hash: string): Promise<Block>;
  getRbfInfo?(txid: string): Promise<RbfInfo | null>;
  getPriceNow(currency?: Currency): Promise<number>;
  getPriceAt(ts: number, currency?: Currency): Promise<number | null>;
  getDifficultyAdjustment(): Promise<DifficultyAdjustment>;
  blockAtOrBefore(ts: number): Promise<BlockAtOrBefore | null>;
  // Live depot extras (queue forecast, waiting count, recent parcels, fee estimates).
  getProjectedBlocks(): Promise<MempoolBlock[]>;
  getRecentTxs(): Promise<TxSummary[]>;
  getMempoolInfo(): Promise<{ count: number; vsize: number }>;
  getFeesRecommended(): Promise<FeesRecommended>;
}

export type WsEvent =
  | { type: 'open' }
  | { type: 'close' }
  | { type: 'error' }
  | {
      type: 'data';
      blocks?: Block[];
      newBlock?: Block;
      mempoolBlocks?: MempoolBlock[];
      fees?: FeesRecommended;
      difficulty?: DifficultyAdjustment;
      transactions?: TxSummary[];
      projectedTxUpdate?: {
        index: number;
        sequence?: number;
        blockTransactions?: unknown[];
        delta?: { added?: unknown[]; removed?: string[]; changed?: unknown[] };
      };
      mempoolInfo?: { size?: number; bytes?: number };
    };

export interface HttpClientOptions {
  fetchImpl?: typeof fetch;
  gate?: RateGate | null;
  timeoutMs?: number;
  onSuccess?: () => void;
}

export class HttpClient {
  private fetchImpl: typeof fetch;
  gate: RateGate | null;
  timeoutMs: number;
  private onSuccess?: () => void;

  constructor(opts: HttpClientOptions = {}) {
    this.fetchImpl = opts.fetchImpl ?? ((...args) => fetch(...args));
    this.gate = opts.gate ?? null;
    this.timeoutMs = opts.timeoutMs ?? 20_000;
    this.onSuccess = opts.onSuccess;
  }

  async raw(url: string, init: RequestInit = {}, timeoutMs = this.timeoutMs): Promise<Response> {
    if (this.gate && this.gate.isPaused()) {
      throw new RateLimitedError(this.gate.remainingMs());
    }
    const ctrl = new AbortController();
    const abort = () => ctrl.abort();
    if (init.signal?.aborted) abort();
    else init.signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(url, { ...init, signal: ctrl.signal });
    } catch (err) {
      throw new HttpError(0, `Network error: ${(err as Error)?.message ?? 'failed'}`);
    } finally {
      clearTimeout(timer);
      init.signal?.removeEventListener('abort', abort);
    }
    if (res.status === 429) {
      const retryAfter = parseRetryAfter(res.headers.get('retry-after'));
      if (this.gate) {
        const ms = this.gate.note429(retryAfter);
        throw new RateLimitedError(ms);
      }
      throw new HttpError(429, 'Too many requests');
    }
    if (res.status === 404) throw new NotFoundError(`Not found: ${url}`);
    if (!res.ok) throw new HttpError(res.status, `HTTP ${res.status} for ${url}`);
    this.onSuccess?.();
    // A success resets the doubling only outside an active pause. Responses to
    // requests that were already in flight when a 429 arrived must not cancel
    // the pause (the whole point is that no request runs until it ends).
    if (this.gate && this.gate.repeats > 0 && !this.gate.isPaused()) this.gate.noteSuccess();
    return res;
  }

  async json<T>(url: string, timeoutMs = this.timeoutMs): Promise<T> {
    const res = await this.raw(url, { headers: { Accept: 'application/json' } }, timeoutMs);
    return (await res.json()) as T;
  }

  async text(url: string, timeoutMs = this.timeoutMs): Promise<string> {
    const res = await this.raw(url, {}, timeoutMs);
    return await res.text();
  }
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

export function normalizeBlock(raw: Record<string, unknown>): Block {
  const b = raw as unknown as Block;
  return {
    id: String(b.id ?? ''),
    height: Number(b.height ?? 0),
    version: b.version,
    timestamp: Number(b.timestamp ?? 0),
    tx_count: Number(b.tx_count ?? 0),
    size: b.size != null ? Number(b.size) : undefined,
    weight: b.weight != null ? Number(b.weight) : undefined,
    mediantime: b.mediantime != null ? Number(b.mediantime) : undefined,
    previousblockhash: b.previousblockhash,
    bits: b.bits,
    difficulty: b.difficulty,
    extras: expandExtras(b.extras),
  };
}

function expandExtras(extras: Block['extras'] | string | undefined): Block['extras'] {
  if (!extras) return undefined;
  if (typeof extras === 'string') {
    try {
      return JSON.parse(extras) as Block['extras'];
    } catch {
      return undefined;
    }
  }
  return extras;
}

export function normalizeSummaryRow(raw: Record<string, unknown>, index: number): BlockSummaryRow & { position: number } {
  const fee = Number(raw.fee ?? 0);
  const vsize = Number(raw.vsize ?? 0);
  let rate = Number(raw.rate ?? NaN);
  if (!Number.isFinite(rate) || rate <= 0) rate = vsize > 0 ? fee / vsize : 0;
  return {
    txid: String(raw.txid ?? ''),
    fee,
    vsize,
    rate,
    value: raw.value != null ? Number(raw.value) : undefined,
    position: index,
  };
}

const TX_PAGE = 25;
const TX_PAGE_CAP = 20_000;

async function allBlockTxs(getPage: (start: number) => Promise<Tx[]>): Promise<Tx[]> {
  const all: Tx[] = [];
  const seen = new Set<string>();
  for (let start = 0; start < TX_PAGE_CAP; start += TX_PAGE) {
    const page = await getPage(start);
    if (!page.length) break;
    for (const tx of page) {
      if (!tx?.txid || seen.has(tx.txid)) continue;
      seen.add(tx.txid);
      all.push(tx);
    }
    if (page.length < TX_PAGE) break;
  }
  return all;
}

const EMPTY_CHAIN_STATS: AddressChainStats = {
  fundedTxoCount: 0,
  fundedTxoSum: 0,
  spentTxoCount: 0,
  spentTxoSum: 0,
  txCount: 0,
};

export function normalizeAddressInfo(addr: string, raw: Record<string, unknown> | null | undefined): AddressInfo {
  const read = (value: unknown): AddressChainStats => {
    const row = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
    return {
      fundedTxoCount: Number(row.funded_txo_count ?? 0),
      fundedTxoSum: Number(row.funded_txo_sum ?? 0),
      spentTxoCount: Number(row.spent_txo_count ?? 0),
      spentTxoSum: Number(row.spent_txo_sum ?? 0),
      txCount: Number(row.tx_count ?? 0),
    };
  };
  return {
    address: String(raw?.address ?? addr),
    chain: raw ? read(raw.chain_stats) : { ...EMPTY_CHAIN_STATS },
    mempool: raw ? read(raw.mempool_stats) : { ...EMPTY_CHAIN_STATS },
  };
}

export function addressStatsFromInfo(info: AddressInfo): AddressStats {
  return {
    txCount: info.chain.txCount + info.mempool.txCount,
    fundedTxoCount: info.chain.fundedTxoCount + info.mempool.fundedTxoCount,
  };
}

function summaryFromTxs(txs: Tx[]): BlockSummaryRow[] {
  return txs.map((tx, i) => {
    const vsize = Math.max(1, Math.ceil((tx.weight ?? 0) / 4));
    const fee = tx.fee ?? 0;
    return {
      txid: tx.txid,
      fee,
      vsize,
      rate: fee / vsize,
      value: tx.vout.reduce((s, o) => s + (o.value ?? 0), 0),
      position: i,
    } as BlockSummaryRow & { position: number };
  });
}

export function normalizeWsBlock(raw: Record<string, unknown>): Block {
  return normalizeBlock(raw);
}

// ---------------------------------------------------------------------------
// mempool.space source (primary)
// ---------------------------------------------------------------------------

export interface MempoolSourceOptions {
  baseUrl?: string;
  esploraBaseUrl?: string;
  coingeckoBaseUrl?: string;
  wsUrl?: string;
  gate?: RateGate;
  fetchImpl?: typeof fetch;
  WebSocketImpl?: typeof WebSocket;
  timeoutMs?: number;
}

export class MempoolSource implements DataSource {
  name = 'mempool';
  lastPriceSource: PriceSource | null = null;
  lastPriceSourceAt: PriceSource | null = null;
  gate: RateGate;
  private base: string;
  private esploraBase: string;
  private coingeckoBase: string;
  private wsUrl: string;
  private http: HttpClient;
  private cgHttp: HttpClient;
  private esploraHttp: HttpClient;
  private fetchImpl: typeof fetch;
  private WebSocketImpl: typeof WebSocket | undefined;
  /** After mempool.space refuses an address lookup, keep using Esplora for later ones. */
  private addressFallback = false;

  constructor(opts: MempoolSourceOptions = {}) {
    this.base = opts.baseUrl ?? API_BASE;
    this.esploraBase = opts.esploraBaseUrl ?? ESPLORA_BASE;
    this.coingeckoBase = opts.coingeckoBaseUrl ?? COINGECKO_BASE;
    this.wsUrl = opts.wsUrl ?? WS_URL;
    this.gate = opts.gate ?? new RateGate();
    this.fetchImpl = opts.fetchImpl ?? ((...args) => fetch(...args));
    this.WebSocketImpl = opts.WebSocketImpl ?? (typeof WebSocket !== 'undefined' ? WebSocket : undefined);
    this.http = new HttpClient({ fetchImpl: this.fetchImpl, gate: this.gate, timeoutMs: opts.timeoutMs });
    // CoinGecko is a separate host: its 429s must not pause mempool.space, and a
    // mempool pause must not block the named price fallback.
    this.cgHttp = new HttpClient({ fetchImpl: this.fetchImpl, gate: null, timeoutMs: opts.timeoutMs });
    // Address scans can trip mempool.space rate limits. A browser often sees that
    // 429 as a CORS failure, so Esplora lookups must ignore the mempool pause.
    this.esploraHttp = new HttpClient({ fetchImpl: this.fetchImpl, gate: null, timeoutMs: opts.timeoutMs });
  }

  /**
   * Address APIs share the same shape on mempool.space and Blockstream Esplora.
   * Prefer mempool, then fall back when it errors, times out, or rate-limits.
   */
  private async addressJson<T>(path: string): Promise<T> {
    const fromMempool = () => this.http.json<T>(`${this.base}${path}`);
    const fromEsplora = () => this.esploraHttp.json<T>(`${this.esploraBase}${path}`);
    if (!this.addressFallback && !this.gate.isPaused()) {
      try {
        return await fromMempool();
      } catch {
        this.addressFallback = true;
      }
    }
    try {
      return await fromEsplora();
    } catch (fallbackErr) {
      if (!this.gate.isPaused()) {
        try {
          const raw = await fromMempool();
          this.addressFallback = false;
          return raw;
        } catch {
          this.addressFallback = true;
        }
      }
      throw fallbackErr;
    }
  }

  async getTip(): Promise<Tip> {
    const blocks = await this.getRecentBlocks();
    const b = blocks[0];
    if (!b) throw new HttpError(0, 'No blocks returned');
    return { height: b.height, hash: b.id, timestamp: b.timestamp };
  }

  async getRecentBlocks(endHeight?: number): Promise<Block[]> {
    const url = endHeight != null ? `${this.base}/v1/blocks/${Math.max(0, Math.floor(endHeight))}` : `${this.base}/v1/blocks`;
    const raw = await this.http.json<Array<Record<string, unknown>>>(url);
    if (!Array.isArray(raw)) throw new HttpError(0, 'Unexpected blocks response');
    const blocks = raw.map(normalizeBlock).filter((b) => b.id && Number.isFinite(b.height));
    const seen = new Set<number>();
    const unique = blocks.filter((b) => {
      if (seen.has(b.height)) return false;
      seen.add(b.height);
      return true;
    });
    unique.sort((a, b) => b.height - a.height);
    return unique;
  }

  async getBlockSummary(hash: string): Promise<BlockSummaryRow[]> {
    try {
      const raw = await this.http.json<Array<Record<string, unknown>>>(`${this.base}/v1/block/${hash}/summary`);
      if (!Array.isArray(raw)) throw new HttpError(0, 'Unexpected summary response');
      return raw.map(normalizeSummaryRow);
    } catch (err) {
      if (err instanceof RateLimitedError || err instanceof NotFoundError) throw err;
      // Fallback: page every /txs/{start} so the truck is not drawn from 25 parcels.
      const txs = await allBlockTxs((start) => this.getBlockTxs(hash, start));
      if (txs.length === 0) throw err;
      return summaryFromTxs(txs);
    }
  }

  async getBlockTxs(hash: string, start: number): Promise<Tx[]> {
    const raw = await this.http.json<Tx[]>(`${this.base}/block/${hash}/txs/${Math.max(0, Math.floor(start))}`);
    if (!Array.isArray(raw)) throw new HttpError(0, 'Unexpected transactions response');
    return raw;
  }

  async getTx(txid: string): Promise<Tx> {
    return await this.http.json<Tx>(`${this.base}/tx/${encodeURIComponent(txid)}`);
  }

  async getBlock(hash: string): Promise<Block> {
    const raw = await this.http.json<Record<string, unknown>>(`${this.base}/v1/block/${encodeURIComponent(hash)}`);
    const block = normalizeBlock(raw);
    if (!block.id) throw new NotFoundError('Block not found');
    return block;
  }

  async getTxStatus(txid: string, signal?: AbortSignal): Promise<TxStatus> {
    const response = await this.http.raw(`${this.base}/tx/${encodeURIComponent(txid)}/status`, {
      cache: 'no-store', signal,
    });
    const status: TxStatus = await response.json();
    if (typeof status?.confirmed !== 'boolean' ||
        (status.confirmed && (!Number.isSafeInteger(status.block_height) || status.block_height! < 0))) {
      throw new HttpError(0, 'Invalid transaction status');
    }
    return status;
  }

  async getOutspends(txid: string): Promise<Outspend[]> {
    return await this.http.json<Outspend[]>(`${this.base}/tx/${encodeURIComponent(txid)}/outspends`);
  }

  async getAddress(addr: string): Promise<AddressInfo> {
    const raw = await this.addressJson<Record<string, unknown>>(`/address/${encodeURIComponent(addr)}`);
    return normalizeAddressInfo(addr, raw);
  }

  async getAddressStats(addr: string): Promise<AddressStats> {
    return addressStatsFromInfo(await this.getAddress(addr));
  }

  async getAddressTxs(addr: string, afterTxid?: string): Promise<Tx[]> {
    const path = afterTxid
      ? `/address/${encodeURIComponent(addr)}/txs/chain/${encodeURIComponent(afterTxid)}`
      : `/address/${encodeURIComponent(addr)}/txs`;
    const raw = await this.addressJson<Tx[]>(path);
    if (!Array.isArray(raw)) throw new HttpError(0, 'Unexpected address transactions response');
    return raw;
  }

  async getAddressUtxos(addr: string): Promise<AddressUtxoResult> {
    try {
      const raw = await this.addressJson<AddressUtxo[]>(`/address/${encodeURIComponent(addr)}/utxo`);
      if (!Array.isArray(raw)) return { utxos: [], unavailable: true };
      return { utxos: raw, unavailable: false };
    } catch (err) {
      if (err instanceof RateLimitedError || err instanceof NotFoundError) throw err;
      return { utxos: [], unavailable: true };
    }
  }

  async getRbfInfo(txid: string): Promise<RbfInfo | null> {
    try {
      return await this.http.json<RbfInfo>(`${this.base}/v1/tx/${encodeURIComponent(txid)}/rbf`);
    } catch (err) {
      if (err instanceof RateLimitedError) throw err;
      return null;
    }
  }

  async getPriceNow(currency = activeCurrency): Promise<number> {
    const code = currency.toLowerCase();
    try {
      const raw = await this.http.json<Partial<Record<Currency, number>>>(`${this.base}/v1/prices`, 10_000);
      const price = Number(raw?.[currency]);
      if (Number.isFinite(price) && price > 0) {
        this.lastPriceSource = 'mempool';
        return price;
      }
      throw new HttpError(0, `No ${currency} price`);
    } catch (err) {
      if (err instanceof RateLimitedError) throw err;
      // Named fallback: CoinGecko.
      const raw = await this.cgHttp.json<{ bitcoin?: Record<string, number> }>(
        `${this.coingeckoBase}/simple/price?ids=bitcoin&vs_currencies=${code}`,
        10_000,
      );
      const price = Number(raw?.bitcoin?.[code]);
      if (!Number.isFinite(price) || price <= 0) throw new HttpError(0, 'No price available');
      this.lastPriceSource = 'coingecko';
      return price;
    }
  }

  async getPriceAt(ts: number, currency = activeCurrency): Promise<number | null> {
    const stamp = Math.max(0, Math.floor(ts));
    try {
      const raw = await this.http.json<{ prices?: Array<Array<number | string>> }>(
        `${this.base}/v1/historical-price?currency=${currency}&timestamp=${stamp}`,
        15_000,
      );
      const first = raw?.prices?.[0] as unknown;
      let price = 0;
      if (Array.isArray(first)) price = Number(first[1] ?? 0);
      else if (first && typeof first === 'object') price = Number((first as Record<string, unknown>)[currency] ?? 0);
      this.lastPriceSourceAt = 'mempool';
      return Number.isFinite(price) && price > 0 ? price : 0;
    } catch (err) {
      if (err instanceof RateLimitedError) throw err;
      // Named fallback: CoinGecko daily history, only when mempool's lookup failed.
      try {
        const d = new Date(stamp * 1000);
        const dd = String(d.getUTCDate()).padStart(2, '0');
        const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
        const yyyy = d.getUTCFullYear();
        const raw = await this.cgHttp.json<{ market_data?: { current_price?: Record<string, number> } }>(
          `${this.coingeckoBase}/coins/bitcoin/history?date=${dd}-${mm}-${yyyy}&localization=false`,
          15_000,
        );
        const price = Number(raw?.market_data?.current_price?.[currency.toLowerCase()] ?? 0);
        if (Number.isFinite(price) && price > 0) {
          this.lastPriceSourceAt = 'coingecko';
          return price;
        }
        return 0;
      } catch {
        throw err;
      }
    }
  }

  async getDifficultyAdjustment(): Promise<DifficultyAdjustment> {
    return await this.http.json<DifficultyAdjustment>(`${this.base}/v1/difficulty-adjustment`, 10_000);
  }

  async blockAtOrBefore(ts: number): Promise<BlockAtOrBefore | null> {
    try {
      const raw = await this.http.json<{ height?: number; hash?: string; timestamp?: string | number }>(
        `${this.base}/v1/mining/blocks/timestamp/${Math.floor(ts)}`,
      );
      if (!raw || raw.height == null || !raw.hash) return null;
      return {
        height: Number(raw.height),
        hash: String(raw.hash),
        timestamp: parseApiTimestamp(raw.timestamp ?? 0),
      };
    } catch (err) {
      if (err instanceof NotFoundError) return null;
      throw err;
    }
  }

  async getRbf(txid: string): Promise<RbfInfo | null> {
    return await this.getRbfInfo(txid);
  }

  async getProjectedBlocks(): Promise<MempoolBlock[]> {
    const raw = await this.http.json<Array<Record<string, unknown>>>(`${this.base}/v1/fees/mempool-blocks`, 15_000);
    if (!Array.isArray(raw)) throw new HttpError(0, 'Unexpected projected blocks response');
    return raw.map((b) => ({
      blockSize: Number(b.blockSize ?? 0),
      blockVSize: Number(b.blockVSize ?? 0),
      nTx: Number(b.nTx ?? 0),
      totalFees: Number(b.totalFees ?? 0),
      medianFee: Number(b.medianFee ?? 0),
      feeRange: Array.isArray(b.feeRange) ? (b.feeRange as number[]) : undefined,
      transactions: Array.isArray(b.transactions) ? (b.transactions as TxSummary[]) : undefined,
    }));
  }

  async getRecentTxs(): Promise<TxSummary[]> {
    const raw = await this.http.json<Array<Record<string, unknown>>>(`${this.base}/mempool/recent`, 10_000);
    if (!Array.isArray(raw)) return [];
    return raw.map((t) => {
      const fee = Number(t.fee ?? 0);
      const vsize = Number(t.vsize ?? 0);
      return {
        txid: String(t.txid ?? ''),
        fee,
        vsize,
        value: t.value != null ? Number(t.value) : undefined,
        rate: t.rate != null ? Number(t.rate) : vsize > 0 ? fee / vsize : undefined,
        time: t.time != null ? Number(t.time) : undefined,
      };
    });
  }

  async getMempoolInfo(): Promise<{ count: number; vsize: number }> {
    const raw = await this.http.json<{ count?: number; vsize?: number }>(`${this.base}/mempool`, 10_000);
    return { count: Number(raw?.count ?? 0), vsize: Number(raw?.vsize ?? 0) };
  }

  async getFeesRecommended(signal?: AbortSignal): Promise<FeesRecommended> {
    const response = await this.http.raw(`${this.base}/v1/fees/recommended`, {
      headers: { Accept: 'application/json' }, cache: 'no-store', signal,
    }, 10_000);
    return response.json();
  }

  subscribeLive(cb: (ev: WsEvent) => void): () => void {
    const WS = this.WebSocketImpl;
    if (!WS) {
      const t = setTimeout(() => cb({ type: 'error' }), 0);
      return () => clearTimeout(t);
    }
    let closed = false;
    let ws: WebSocket;
    try {
      ws = new WS(this.wsUrl);
    } catch {
      const t = setTimeout(() => cb({ type: 'error' }), 0);
      return () => clearTimeout(t);
    }
    ws.onopen = () => {
      if (closed) return;
      try {
        ws.send(JSON.stringify({ action: 'want', data: ['blocks', 'mempool-blocks', 'stats', 'projected-block-transactions'] }));
        ws.send(JSON.stringify({ 'track-mempool-block': 0 }));
      } catch {
        // ignore send errors; the socket will close if unusable
      }
      cb({ type: 'open' });
    };
    ws.onmessage = (e: MessageEvent) => {
      if (closed) return;
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(e.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      const ev: Extract<WsEvent, { type: 'data' }> = { type: 'data' };
      let any = false;
      if (msg.block && typeof msg.block === 'object') {
        ev.newBlock = normalizeWsBlock(msg.block as Record<string, unknown>);
        any = true;
      }
      if (Array.isArray(msg.blocks)) {
        ev.blocks = (msg.blocks as Array<Record<string, unknown>>).map(normalizeWsBlock);
        any = true;
      }
      if (Array.isArray(msg['mempool-blocks'])) {
        ev.mempoolBlocks = msg['mempool-blocks'] as MempoolBlock[];
        any = true;
      }
      if (msg.fees && typeof msg.fees === 'object') {
        ev.fees = msg.fees as FeesRecommended;
        any = true;
      }
      if (msg.da && typeof msg.da === 'object') {
        ev.difficulty = msg.da as DifficultyAdjustment;
        any = true;
      }
      if (Array.isArray(msg.transactions)) {
        ev.transactions = msg.transactions as TxSummary[];
        any = true;
      }
      const pbt = msg['projected-block-transactions'];
      if (pbt && typeof pbt === 'object' && !Array.isArray(pbt)) {
        const p = pbt as Record<string, unknown>;
        ev.projectedTxUpdate = {
          index: Number(p.index ?? 0),
          sequence: typeof p.sequence === 'number' ? p.sequence : undefined,
          blockTransactions: Array.isArray(p.blockTransactions) ? (p.blockTransactions as unknown[]) : undefined,
          delta:
            p.delta && typeof p.delta === 'object'
              ? (p.delta as { added?: unknown[]; removed?: string[]; changed?: unknown[] })
              : undefined,
        };
        any = true;
      }
      if (msg.mempoolInfo && typeof msg.mempoolInfo === 'object') {
        const mi = msg.mempoolInfo as { size?: number; bytes?: number };
        ev.mempoolInfo = { size: mi.size, bytes: mi.bytes };
        any = true;
      }
      if (any) cb(ev);
    };
    ws.onerror = () => {
      if (!closed) cb({ type: 'error' });
    };
    ws.onclose = () => {
      if (!closed) cb({ type: 'close' });
    };
    return () => {
      closed = true;
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      } catch {
        // ignore
      }
    };
  }
}

// ---------------------------------------------------------------------------
// Blockstream Esplora source (fallback, mostly for Find my block)
// ---------------------------------------------------------------------------

export class EsploraSource implements DataSource {
  name = 'esplora';
  lastPriceSource: PriceSource | null = null;
  lastPriceSourceAt: PriceSource | null = null;
  private base: string;
  private http: HttpClient;

  constructor(opts: { baseUrl?: string; fetchImpl?: typeof fetch; timeoutMs?: number } = {}) {
    this.base = opts.baseUrl ?? ESPLORA_BASE;
    this.http = new HttpClient({ fetchImpl: opts.fetchImpl ?? ((...args) => fetch(...args)), gate: null, timeoutMs: opts.timeoutMs });
  }

  async getTip(): Promise<Tip> {
    const blocks = await this.getRecentBlocks();
    const b = blocks[0];
    if (!b) throw new HttpError(0, 'No blocks returned');
    return { height: b.height, hash: b.id, timestamp: b.timestamp };
  }

  async getRecentBlocks(endHeight?: number): Promise<Block[]> {
    const url = endHeight != null ? `${this.base}/blocks/${Math.max(0, Math.floor(endHeight))}` : `${this.base}/blocks`;
    const raw = await this.http.json<Array<Record<string, unknown>>>(url);
    if (!Array.isArray(raw)) throw new HttpError(0, 'Unexpected blocks response');
    return raw
      .map(normalizeBlock)
      .filter((b) => b.id && Number.isFinite(b.height))
      .sort((a, b) => b.height - a.height);
  }

  async getBlockSummary(hash: string): Promise<BlockSummaryRow[]> {
    const txs = await allBlockTxs((start) => this.getBlockTxs(hash, start));
    return summaryFromTxs(txs);
  }

  async getBlockTxs(hash: string, start: number): Promise<Tx[]> {
    return await this.http.json<Tx[]>(`${this.base}/block/${hash}/txs/${Math.max(0, Math.floor(start))}`);
  }

  async getTx(txid: string): Promise<Tx> {
    return await this.http.json<Tx>(`${this.base}/tx/${encodeURIComponent(txid)}`);
  }

  async getBlock(hash: string): Promise<Block> {
    const raw = await this.http.json<Record<string, unknown>>(`${this.base}/block/${encodeURIComponent(hash)}`);
    const block = normalizeBlock(raw);
    if (!block.id) throw new NotFoundError('Block not found');
    return block;
  }

  async getOutspends(txid: string): Promise<Outspend[]> {
    return await this.http.json<Outspend[]>(`${this.base}/tx/${encodeURIComponent(txid)}/outspends`);
  }

  async getAddress(addr: string): Promise<AddressInfo> {
    const raw = await this.http.json<Record<string, unknown>>(`${this.base}/address/${encodeURIComponent(addr)}`);
    return normalizeAddressInfo(addr, raw);
  }

  async getAddressStats(addr: string): Promise<AddressStats> {
    return addressStatsFromInfo(await this.getAddress(addr));
  }

  async getAddressTxs(addr: string, afterTxid?: string): Promise<Tx[]> {
    const path = afterTxid
      ? `${this.base}/address/${encodeURIComponent(addr)}/txs/chain/${encodeURIComponent(afterTxid)}`
      : `${this.base}/address/${encodeURIComponent(addr)}/txs`;
    const raw = await this.http.json<Tx[]>(path);
    if (!Array.isArray(raw)) throw new HttpError(0, 'Unexpected address transactions response');
    return raw;
  }

  async getAddressUtxos(addr: string): Promise<AddressUtxoResult> {
    try {
      const raw = await this.http.json<AddressUtxo[]>(`${this.base}/address/${encodeURIComponent(addr)}/utxo`);
      if (!Array.isArray(raw)) return { utxos: [], unavailable: true };
      return { utxos: raw, unavailable: false };
    } catch (err) {
      if (err instanceof RateLimitedError || err instanceof NotFoundError) throw err;
      return { utxos: [], unavailable: true };
    }
  }

  async getPriceNow(): Promise<number> {
    throw new HttpError(0, 'No price source on Esplora');
  }

  async getPriceAt(_ts: number): Promise<number | null> {
    throw new HttpError(0, 'No price source on Esplora');
  }

  async getDifficultyAdjustment(): Promise<DifficultyAdjustment> {
    throw new HttpError(0, 'No difficulty data on Esplora');
  }

  async getProjectedBlocks(): Promise<MempoolBlock[]> {
    throw new HttpError(0, 'No projected blocks on Esplora');
  }

  async getRecentTxs(): Promise<TxSummary[]> {
    const raw = await this.http.json<Array<Record<string, unknown>>>(`${this.base}/mempool/recent`, 10_000);
    if (!Array.isArray(raw)) return [];
    return raw.map((t) => {
      const fee = Number(t.fee ?? 0);
      const vsize = Number(t.vsize ?? 0);
      return {
        txid: String(t.txid ?? ''),
        fee,
        vsize,
        value: t.value != null ? Number(t.value) : undefined,
        rate: vsize > 0 ? fee / vsize : undefined,
      };
    });
  }

  async getMempoolInfo(): Promise<{ count: number; vsize: number }> {
    const raw = await this.http.json<{ count?: number; vsize?: number }>(`${this.base}/mempool`, 10_000);
    return { count: Number(raw?.count ?? 0), vsize: Number(raw?.vsize ?? 0) };
  }

  async getFeesRecommended(): Promise<FeesRecommended> {
    throw new HttpError(0, 'No fee estimates on Esplora');
  }

  private async blockAtHeight(height: number): Promise<BlockAtOrBefore | null> {
    const hash = (await this.http.text(`${this.base}/block-height/${height}`)).trim();
    if (!hash) return null;
    const raw = await this.http.json<Record<string, unknown>>(`${this.base}/block/${hash}`);
    return {
      height: Number(raw.height ?? height),
      hash: String(raw.id ?? hash),
      timestamp: Number(raw.timestamp ?? 0),
    };
  }

  /**
   * Binary search over block heights. About 20 steps, each reading one block.
   * Returns the highest block whose timestamp is at or before ts.
   */
  async blockAtOrBefore(ts: number): Promise<BlockAtOrBefore | null> {
    const tip = await this.getTip();
    if (tip.timestamp <= ts) return tip;
    let lo = 0;
    let hi = tip.height;
    const genesis = await this.blockAtHeight(0);
    if (!genesis) return null;
    if (genesis.timestamp > ts) return null;
    let loBlock: BlockAtOrBefore = genesis;
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      const b = await this.blockAtHeight(mid);
      if (!b) break;
      if (b.timestamp <= ts) {
        lo = mid;
        loBlock = b;
      } else {
        hi = mid;
      }
    }
    return loBlock;
  }
}

// ---------------------------------------------------------------------------
// Cached source wrapper
// ---------------------------------------------------------------------------

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface CachedSourceOptions {
  now?: () => number;
  persist?: boolean;
  maxMemoryEntries?: number;
}

const NEVER = 0;
const MINUTE = 60_000;
const HOUR = 3_600_000;

/**
 * Applies the caching rules from section 10:
 * - confirmed blocks and transactions with 6+ confirmations: no expiry (memory + IndexedDB)
 * - anything with fewer confirmations: at most one minute
 * - prices: 60 s; historical prices: per hour, no expiry; difficulty: 5 minutes
 * - tip and queue: not cached
 */
export class CachedSource implements DataSource {
  name: string;
  private inner: DataSource;
  lastPriceSource: PriceSource | null = null;
  lastPriceSourceAt: PriceSource | null = null;
  private now: () => number;
  private persist: boolean;
  private maxEntries: number;
  private memory = new Map<string, CacheEntry<unknown>>();
  private knownBlocks = new Map<string, { timestamp: number; height: number }>();

  constructor(inner: DataSource, opts: CachedSourceOptions = {}) {
    this.inner = inner;
    this.name = inner.name;
    this.now = opts.now ?? (() => Date.now());
    this.persist = opts.persist ?? true;
    this.maxEntries = opts.maxMemoryEntries ?? 120;
  }

  /** True when a block or transaction is safely 6+ confirmations old. */
  private isOld(timestampSec: number | undefined | null): boolean {
    if (!timestampSec) return false;
    return this.now() / 1000 - timestampSec > 3 * 3600;
  }

  private blockTtl(hash: string): number {
    const known = this.knownBlocks.get(hash);
    if (!known) return MINUTE;
    if (this.isOld(known.timestamp)) return NEVER;
    return MINUTE;
  }

  private async read<T>(key: string): Promise<{ hit: true; value: T } | { hit: false }> {
    const mem = this.memory.get(key);
    if (mem) {
      if (mem.expiresAt === NEVER || this.now() < mem.expiresAt) return { hit: true, value: mem.value as T };
      this.memory.delete(key);
    }
    if (this.persist) {
      const stored = await idbGetEntry<T>(key);
      if (stored != null) {
        const ttl = stored.expiresAt === 0 ? NEVER : Math.max(1, stored.expiresAt - this.now());
        this.writeMemory(key, stored.value, ttl);
        return { hit: true, value: stored.value };
      }
    }
    return { hit: false };
  }

  private writeMemory(key: string, value: unknown, ttl: number): void {
    const expiresAt = ttl === NEVER ? NEVER : this.now() + ttl;
    if (this.memory.has(key)) this.memory.delete(key);
    this.memory.set(key, { value, expiresAt });
    while (this.memory.size > this.maxEntries) {
      const oldest = this.memory.keys().next().value as string | undefined;
      if (oldest == null) break;
      this.memory.delete(oldest);
    }
  }

  private async write(key: string, value: unknown, ttl: number): Promise<void> {
    this.writeMemory(key, value, ttl);
    if (this.persist) {
      try {
        const expiresAt = ttl === NEVER ? NEVER : this.now() + ttl;
        await idbSet(key, value, expiresAt);
      } catch {
        // ignore cache write failures
      }
    }
  }

  async getTip(): Promise<Tip> {
    const tip = await this.inner.getTip();
    return tip;
  }

  async getRecentBlocks(endHeight?: number): Promise<Block[]> {
    const blocks = await this.inner.getRecentBlocks(endHeight);
    for (const b of blocks) {
      this.knownBlocks.set(b.id, { timestamp: b.timestamp, height: b.height });
    }
    return blocks;
  }

  async getBlockSummary(hash: string): Promise<BlockSummaryRow[]> {
    const key = `summary:v2:${hash}`;
    const cached = await this.read<BlockSummaryRow[]>(key);
    if (cached.hit) return cached.value;
    const rows = await this.inner.getBlockSummary(hash);
    await this.write(key, rows, this.blockTtl(hash));
    return rows;
  }

  async getBlockTxs(hash: string, start: number): Promise<Tx[]> {
    const key = `btx:${hash}:${start}`;
    const cached = await this.read<Tx[]>(key);
    if (cached.hit) return cached.value;
    const txs = await this.inner.getBlockTxs(hash, start);
    for (const tx of txs) {
      if (tx.status?.block_hash) {
        const known = this.knownBlocks.get(tx.status.block_hash);
        if (!known && tx.status.block_time) {
          this.knownBlocks.set(tx.status.block_hash, {
            timestamp: tx.status.block_time,
            height: tx.status.block_height ?? 0,
          });
        }
      }
    }
    await this.write(key, txs, this.blockTtl(hash));
    return txs;
  }

  async getTx(txid: string): Promise<Tx> {
    const key = `tx:${txid}`;
    const cached = await this.read<Tx>(key);
    if (cached.hit) return cached.value;
    const tx = await this.inner.getTx(txid);
    let ttl: number;
    if (tx.status?.confirmed) {
      ttl = this.isOld(tx.status.block_time) ? NEVER : MINUTE;
    } else {
      // Unconfirmed parcels are never cached for more than one minute.
      ttl = 15_000;
    }
    await this.write(key, tx, ttl);
    return tx;
  }

  async getBlock(hash: string): Promise<Block> {
    const key = `block:${hash}`;
    const cached = await this.read<Block>(key);
    if (cached.hit) return cached.value;
    const block = await this.inner.getBlock(hash);
    this.knownBlocks.set(block.id, { timestamp: block.timestamp, height: block.height });
    await this.write(key, block, this.blockTtl(hash));
    return block;
  }

  async getOutspends(txid: string): Promise<Outspend[]> {
    return await this.inner.getOutspends(txid);
  }

  async getAddress(addr: string): Promise<AddressInfo> {
    const key = `addr:${addr}`;
    const cached = await this.read<AddressInfo>(key);
    if (cached.hit) return cached.value;
    const info = await this.inner.getAddress(addr);
    await this.write(key, info, 15_000);
    return info;
  }

  async getAddressStats(addr: string): Promise<AddressStats> {
    return addressStatsFromInfo(await this.getAddress(addr));
  }

  async getAddressTxs(addr: string, afterTxid?: string): Promise<Tx[]> {
    return await this.inner.getAddressTxs(addr, afterTxid);
  }

  async getAddressUtxos(addr: string): Promise<AddressUtxoResult> {
    return await this.inner.getAddressUtxos(addr);
  }

  async getRbfInfo(txid: string): Promise<RbfInfo | null> {
    if (!this.inner.getRbfInfo) return null;
    return await this.inner.getRbfInfo(txid);
  }

  async getPriceNow(currency = activeCurrency): Promise<number> {
    interface PriceCache {
      price: number;
      source: PriceSource | null;
    }
    const key = `price:now:${currency}`;
    const cached = await this.read<PriceCache>(key);
    if (cached.hit) {
      this.lastPriceSource = cached.value.source;
      return cached.value.price;
    }
    const price = await this.inner.getPriceNow(currency);
    this.lastPriceSource = this.inner.lastPriceSource;
    await this.write(key, { price, source: this.lastPriceSource }, MINUTE);
    return price;
  }

  async getPriceAt(ts: number, currency = activeCurrency): Promise<number | null> {
    interface PriceCache {
      price: number | null;
      source: PriceSource | null;
    }
    const hour = Math.floor(ts / 3600) * 3600;
    const key = `price:h:${currency}:${hour}`;
    const cached = await this.read<PriceCache>(key);
    if (cached.hit) {
      const cachedPrice = cached.value.price;
      if (cachedPrice != null && Number.isFinite(cachedPrice) && cachedPrice > 0) {
        this.lastPriceSourceAt = cached.value.source;
        return cachedPrice;
      }
    }
    const price = await this.inner.getPriceAt(ts, currency);
    this.lastPriceSourceAt = this.inner.lastPriceSourceAt;
    const ttl = price != null && Number.isFinite(price) && price > 0 ? NEVER : MINUTE;
    await this.write(key, { price, source: this.lastPriceSourceAt }, ttl);
    return price;
  }

  async getDifficultyAdjustment(): Promise<DifficultyAdjustment> {
    const key = 'difficulty';
    const cached = await this.read<DifficultyAdjustment>(key);
    if (cached.hit) return cached.value;
    const d = await this.inner.getDifficultyAdjustment();
    await this.write(key, d, 5 * MINUTE);
    return d;
  }

  async blockAtOrBefore(ts: number): Promise<BlockAtOrBefore | null> {
    return await this.inner.blockAtOrBefore(ts);
  }

  // Tip, queue and recent parcels are never cached.
  async getProjectedBlocks(): Promise<MempoolBlock[]> {
    return await this.inner.getProjectedBlocks();
  }

  async getRecentTxs(): Promise<TxSummary[]> {
    return await this.inner.getRecentTxs();
  }

  async getMempoolInfo(): Promise<{ count: number; vsize: number }> {
    return await this.inner.getMempoolInfo();
  }

  async getFeesRecommended(): Promise<FeesRecommended> {
    return await this.inner.getFeesRecommended();
  }
}

// ---------------------------------------------------------------------------
// Default shared instances
// ---------------------------------------------------------------------------

export const mempoolSource = new MempoolSource({ gate: mempoolGate });
export const esploraSource = new EsploraSource();
export const cachedMempoolSource = new CachedSource(mempoolSource);

export function isRateLimited(err: unknown): err is RateLimitedError {
  return err instanceof RateLimitedError;
}

export function isNotFound(err: unknown): err is NotFoundError {
  return err instanceof NotFoundError;
}

/** Sleep helper used by screens/tests. */
export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export { HOUR };
