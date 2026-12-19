import { get, writable } from 'svelte/store';
import { activeCurrency, examplePrice } from './currency';
import { POLL_MS, RATE_POLL_MS, OLD_TRUCK_MS, PRICE_TTL_MS } from './config';
import {
  cachedMempoolSource,
  isRateLimited,
  mempoolGate,
  mempoolSource,
  type WsEvent,
} from './data';
import {
  buildExampleLive,
  exampleMode,
  marketSession,
  settings,
  showToast,
} from './store';
import { audioUnlocked, playChime } from './sound';
import { savedBlocks } from './savedBlocks';
import { blockDriver } from './view';
import type { Block, DifficultyAdjustment, FeesRecommended, LiveState, MempoolBlock, TxSummary } from './types';

export function initialLiveState(): LiveState {
  return {
    status: 'connecting',
    exampleMode: false,
    loaded: false,
    tip: null,
    recentBlocks: [],
    projected: [],
    recentTxs: [],
    projectedTxs: [],
    mempool: null,
    price: null,
    priceSource: null,
    feesRecommended: null,
    difficulty: null,
    lastUpdated: 0,
    newBlockSeq: 0,
    lastNewBlock: null,
    error: null,
  };
}

function sortBlocksDesc(blocks: Block[]): Block[] {
  const seen = new Set<number>();
  return [...blocks]
    .filter((b) => {
      if (!b || !b.id || seen.has(b.height)) return false;
      seen.add(b.height);
      return true;
    })
    .sort((a, b) => b.height - a.height);
}

function mergeTxFeed(existing: TxSummary[], incoming: TxSummary[], max = 14): TxSummary[] {
  const seen = new Set<string>();
  const out: TxSummary[] = [];
  for (const t of [...incoming, ...existing]) {
    if (!t?.txid || seen.has(t.txid)) continue;
    seen.add(t.txid);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** Parse one projected-block transaction tuple from the WebSocket feed. */
function tupleToTxSummary(raw: unknown): TxSummary | null {
  if (Array.isArray(raw)) {
    const txid = typeof raw[0] === 'string' ? raw[0] : '';
    if (!/^[0-9a-f]{64}$/i.test(txid)) return null;
    const fee = Number(raw[1]);
    const vsize = Number(raw[2]);
    const value = Number(raw[3]);
    const rate = Number(raw[4]);
    const time = raw.length > 6 ? Number(raw[6]) : undefined;
    if (!Number.isFinite(vsize) || vsize <= 0) return null;
    const safeFee = Number.isFinite(fee) && fee >= 0 ? fee : 0;
    return {
      txid,
      fee: safeFee,
      vsize,
      value: Number.isFinite(value) ? value : 0,
      rate: Number.isFinite(rate) && rate >= 0 ? rate : safeFee / vsize,
      time: Number.isFinite(time) ? time : undefined,
    };
  }
  if (raw && typeof raw === 'object') {
    const o = raw as Record<string, unknown>;
    const txid = typeof o.txid === 'string' ? o.txid : '';
    const vsize = Number(o.vsize);
    if (!/^[0-9a-f]{64}$/i.test(txid) || !Number.isFinite(vsize) || vsize <= 0) return null;
    const fee = Number(o.fee ?? 0);
    const rate = Number(o.rate);
    return {
      txid,
      fee: Number.isFinite(fee) ? fee : 0,
      vsize,
      value: Number(o.value ?? 0),
      rate: Number.isFinite(rate) ? rate : (Number.isFinite(fee) ? fee : 0) / vsize,
      time: typeof o.time === 'number' ? o.time : undefined,
    };
  }
  return null;
}

function topProjectedTxs(map: Map<string, TxSummary>, max = 160): TxSummary[] {
  return [...map.values()].sort((a, b) => b.vsize - a.vsize).slice(0, max);
}

/**
 * Live engine: one WebSocket on the Depot with exponential backoff, 30 s
 * polling fallback, visibility-aware timers, a global 429 pause and example
 * fallback when nothing can be loaded at all.
 */
export class LiveEngine {
  state = writable<LiveState>(initialLiveState());

  private routeName = 'depot';
  private started = false;
  private visible = typeof document !== 'undefined' ? !document.hidden : true;
  private inExample = false;

  private wsUnsub: (() => void) | null = null;
  private wsConnected = false;
  private wsBackoff = 2000;
  private wsRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private wsDownHandled = false;

  private depPollTimer: ReturnType<typeof setInterval> | null = null;
  private priceTimer: ReturnType<typeof setInterval> | null = null;
  private stopCurrency: (() => void) | null = null;
  private lightTimer: ReturnType<typeof setInterval> | null = null;
  private diffTimer: ReturnType<typeof setInterval> | null = null;

  private gateUnsub: (() => void) | null = null;
  private gateWakeTimer: ReturnType<typeof setTimeout> | null = null;
  private gateProbeInFlight = false;

  private lastTip: { height: number; hash: string } | null = null;
  private initialPromise: Promise<void> | null = null;
  private initialDone = false;
  private pollInFlight = false;
  private visibilityHandler: (() => void) | null = null;
  private projectedTxMap = new Map<string, TxSummary>();
  private projectedTxSeq: number | null = null;
  private offline = () => {
    if (this.inExample) return;
    this.stopWs();
    this.state.update((s) => ({ ...s, status: 'offline' }));
  };
  private online = () => {
    if (this.inExample) this.retryLive();
    else if (this.routeName === 'depot') this.startDepot();
    else this.startLight();
  };

  // -------------------------------------------------------------------------
  // lifecycle
  // -------------------------------------------------------------------------

  init(): void {
    if (this.started) return;
    this.started = true;
    let previous = activeCurrency;
    this.stopCurrency = settings.subscribe(({ currency }) => {
      if (previous === currency) return;
      previous = currency;
      this.state.update(s => ({ ...s, price: s.exampleMode ? examplePrice() : null, priceSource: null }));
      if (!this.inExample) void this.refreshPrice();
    });
    if (typeof window !== 'undefined') {
      window.addEventListener('offline', this.offline);
      window.addEventListener('online', this.online);
    }
    if (typeof document !== 'undefined') {
      this.visibilityHandler = () => this.setVisible(!document.hidden);
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
    let wasPaused = mempoolGate.isPaused();
    this.gateUnsub = mempoolGate.subscribe(() => {
      const paused = mempoolGate.isPaused();
      if (paused) this.armGateWake();
      if (wasPaused && !paused) this.onGateResumed();
      wasPaused = paused;
    });
    if (mempoolGate.isPaused()) this.armGateWake();
    if (this.routeName === 'depot') this.startDepot();
    else this.startLight();
  }

  destroy(): void {
    this.started = false;
    this.stopCurrency?.();
    this.stopCurrency = null;
    if (typeof window !== 'undefined') {
      window.removeEventListener('offline', this.offline);
      window.removeEventListener('online', this.online);
    }
    this.stopWs();
    this.clearTimers();
    if (this.gateWakeTimer) clearTimeout(this.gateWakeTimer);
    this.gateWakeTimer = null;
    if (this.gateUnsub) this.gateUnsub();
    this.gateUnsub = null;
    if (this.visibilityHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    this.visibilityHandler = null;
  }

  setRoute(name: string): void {
    const isDepot = name === 'depot';
    const prev = this.routeName;
    this.routeName = name;
    if (!this.started) return;
    if ((prev === 'depot') === isDepot) return;
    if (isDepot) {
      this.stopLightTimers();
      this.startDepot();
    } else {
      this.stopDepotNet();
      this.startLight();
    }
  }

  private setVisible(v: boolean): void {
    if (this.visible === v) return;
    this.visible = v;
    if (this.inExample || !this.started) return;
    if (!v) {
      this.clearTimers();
      return;
    }
    if (this.routeName === 'depot') {
      if (!this.wsConnected) {
        void this.refreshDepotOnce();
        this.startDepotPolling();
      }
      void this.refreshPrice();
      void this.refreshDifficulty();
      this.startDepotSideTimers();
      if (!get(this.state).loaded) void this.initialDepotLoad();
    } else {
      void this.refreshLight();
      this.startLightTimers();
    }
  }

  // -------------------------------------------------------------------------
  // Depot live: WebSocket + polling fallback
  // -------------------------------------------------------------------------

  private startDepot(): void {
    if (this.inExample) return;
    const st = get(this.state);
    if (!st.loaded) void this.initialDepotLoad();
    else if (!this.wsConnected) void this.refreshDepotOnce();
    this.connectWs();
    this.startDepotSideTimers();
    if (!this.wsConnected) this.startDepotPolling();
  }

  private startDepotSideTimers(): void {
    this.stopDepotSideTimers();
    if (!this.started || this.inExample) return;
    this.priceTimer = setInterval(() => {
      if (this.visible) void this.refreshPrice();
    }, PRICE_TTL_MS);
    this.diffTimer = setInterval(() => {
      if (this.visible) void this.refreshDifficulty();
    }, 5 * 60_000);
  }

  private stopDepotSideTimers(): void {
    if (this.priceTimer) clearInterval(this.priceTimer);
    this.priceTimer = null;
    if (this.diffTimer) clearInterval(this.diffTimer);
    this.diffTimer = null;
  }

  private startDepotPolling(): void {
    if (this.depPollTimer) clearInterval(this.depPollTimer);
    this.depPollTimer = setInterval(() => {
      if (this.visible && !this.wsConnected && !this.inExample) void this.refreshDepotOnce();
    }, POLL_MS);
  }

  private stopDepotPolling(): void {
    if (this.depPollTimer) clearInterval(this.depPollTimer);
    this.depPollTimer = null;
  }

  private stopDepotNet(): void {
    this.stopWs();
    this.stopDepotPolling();
    this.stopDepotSideTimers();
  }

  private stopWs(): void {
    if (this.wsRetryTimer) clearTimeout(this.wsRetryTimer);
    this.wsRetryTimer = null;
    if (this.wsUnsub) {
      const unsub = this.wsUnsub;
      this.wsUnsub = null;
      try {
        unsub();
      } catch {
        // ignore
      }
    }
    this.wsConnected = false;
  }

  private connectWs(): void {
    if (this.inExample || !this.started || this.routeName !== 'depot') return;
    if (this.wsUnsub) return; // already connected or connecting
    if (this.wsRetryTimer) {
      clearTimeout(this.wsRetryTimer);
      this.wsRetryTimer = null;
    }
    this.wsDownHandled = false;
    try {
      this.wsUnsub = mempoolSource.subscribeLive((ev) => this.onWsEvent(ev));
    } catch {
      this.wsUnsub = null;
      this.handleWsDown();
    }
  }

  private onWsEvent(ev: WsEvent): void {
    if (this.inExample) return;
    if (ev.type === 'open') {
      this.wsConnected = true;
      this.wsBackoff = 2000;
      this.stopDepotPolling();
      this.state.update((s) => ({ ...s, status: 'live', lastUpdated: Date.now() }));
      return;
    }
    if (ev.type === 'data') {
      if (!this.wsConnected) {
        this.wsConnected = true;
        this.wsBackoff = 2000;
        this.stopDepotPolling();
      }
      this.applyWsData(ev);
      return;
    }
    // error or close
    this.handleWsDown();
  }

  private handleWsDown(): void {
    if (this.wsDownHandled) return;
    this.wsDownHandled = true;
    const wasConnected = this.wsConnected;
    this.wsConnected = false;
    if (this.wsUnsub) {
      const unsub = this.wsUnsub;
      this.wsUnsub = null;
      try {
        unsub();
      } catch {
        // ignore
      }
    }
    if (this.inExample || !this.started || this.routeName !== 'depot') return;
    const st = get(this.state);
    if (st.loaded) {
      this.state.update((s) => ({ ...s, status: s.status === 'live' || wasConnected ? 'polling' : s.status }));
    }
    // Polling fallback starts right away.
    void this.refreshDepotOnce();
    this.startDepotPolling();
    // Reconnect with exponential backoff: 2 s, 4 s, 8 s ... up to 60 s.
    if (!this.visible) {
      // Do not run reconnect timers while hidden; visibility handler restarts.
      return;
    }
    const delay = this.wsBackoff;
    this.wsBackoff = Math.min(60_000, this.wsBackoff * 2);
    this.wsRetryTimer = setTimeout(() => {
      this.wsRetryTimer = null;
      if (this.started && this.visible && this.routeName === 'depot' && !this.inExample) this.connectWs();
    }, delay);
  }

  private applyWsData(ev: Extract<WsEvent, { type: 'data' }>): void {
    const now = Date.now();
    if (ev.blocks && ev.blocks.length > 0) {
      this.applyBlocksSnapshot(ev.blocks);
    } else if (ev.newBlock) {
      this.applySingleBlock(ev.newBlock);
    }
    this.state.update((s) => {
      const next: LiveState = { ...s, status: 'live', lastUpdated: now, loaded: s.loaded || !!s.tip };
      if (ev.mempoolBlocks && ev.mempoolBlocks.length > 0) next.projected = ev.mempoolBlocks;
      if (ev.fees) {
        next.feesRecommended = ev.fees;
        if (Number.isFinite(ev.fees.halfHourFee)) marketSession.feed(Number(ev.fees.halfHourFee), now);
      }
      if (ev.difficulty && ev.difficulty.timeAvg != null) next.difficulty = ev.difficulty;
      if (ev.transactions && ev.transactions.length > 0) next.recentTxs = mergeTxFeed(s.recentTxs, ev.transactions);
      const ptx = ev.projectedTxUpdate;
      if (ptx && ptx.index === 0) {
        if (ptx.blockTransactions) {
          this.projectedTxMap = new Map();
          for (const raw of ptx.blockTransactions) {
            const t = tupleToTxSummary(raw);
            if (t) this.projectedTxMap.set(t.txid, t);
          }
          this.projectedTxSeq = ptx.sequence ?? null;
          next.projectedTxs = topProjectedTxs(this.projectedTxMap);
        } else if (ptx.delta) {
          let changed = false;
          if (Array.isArray(ptx.delta.added)) {
            for (const raw of ptx.delta.added) {
              const t = tupleToTxSummary(raw);
              if (t) {
                this.projectedTxMap.set(t.txid, t);
                changed = true;
              }
            }
          }
          // "changed" entries are short updates: [txid, newFeeRate, ...]; keep the rest.
          if (Array.isArray(ptx.delta.changed)) {
            for (const raw of ptx.delta.changed) {
              if (!Array.isArray(raw)) continue;
              const txid = typeof raw[0] === 'string' ? raw[0] : '';
              const existing = this.projectedTxMap.get(txid);
              const rate = Number(raw[1]);
              if (existing && Number.isFinite(rate) && rate >= 0) {
                this.projectedTxMap.set(txid, { ...existing, rate });
                changed = true;
              }
            }
          }
          if (Array.isArray(ptx.delta.removed)) {
            for (const txid of ptx.delta.removed) {
              if (typeof txid === 'string' && this.projectedTxMap.delete(txid)) changed = true;
            }
          }
          this.projectedTxSeq = ptx.sequence ?? this.projectedTxSeq;
          if (changed) next.projectedTxs = topProjectedTxs(this.projectedTxMap);
        }
      }
      if (ev.mempoolInfo && (ev.mempoolInfo.size != null || ev.mempoolInfo.bytes != null)) {
        const prevCount = s.mempool?.count ?? 0;
        const prevVsize = s.mempool?.vsize ?? 0;
        next.mempool = {
          count: ev.mempoolInfo.size != null ? Number(ev.mempoolInfo.size) : prevCount,
          vsize: ev.mempoolInfo.bytes != null ? Number(ev.mempoolInfo.bytes) : prevVsize,
        };
      }
      return next;
    });
  }

  private async initialDepotLoad(): Promise<void> {
    if (this.initialPromise) return this.initialPromise;
    this.initialPromise = this.doInitialDepotLoad().finally(() => {
      this.initialPromise = null;
    });
    return this.initialPromise;
  }

  private async doInitialDepotLoad(): Promise<void> {
    if (this.inExample) return;
    const core = await Promise.allSettled([
      mempoolSource.getRecentBlocks(),
      mempoolSource.getProjectedBlocks(),
    ]);
    if (this.inExample) return;
    const blocksR = core[0];
    const projR = core[1];
    const blocksOk = blocksR.status === 'fulfilled';
    const projOk = projR.status === 'fulfilled';
    const rateLimited =
      (blocksR.status === 'rejected' && isRateLimited(blocksR.reason)) ||
      (projR.status === 'rejected' && isRateLimited(projR.reason));

    if (!blocksOk && !projOk) {
      if (rateLimited || mempoolGate.isPaused()) {
        // Busy, not broken: keep waiting; the banner explains and the gate wake retries.
        return;
      }
      if (!this.lastTip) {
        await this.fallback();
      }
      return;
    }

    if (blocksOk) this.applyBlocksSnapshot(blocksR.value);
    if (projOk) {
      const projected = projR.value;
      this.state.update((s) => ({
        ...s,
        projected,
        loaded: true,
        mempool: s.mempool ?? {
          count: projected.reduce((sum, b) => sum + (b.nTx ?? 0), 0),
          vsize: projected[0]?.blockVSize ?? 0,
        },
        lastUpdated: Date.now(),
      }));
    }

    this.initialDone = true;
    const st = get(this.state);
    if (st.loaded && st.status === 'connecting') {
      this.state.update((s) => ({ ...s, status: this.wsConnected ? 'live' : 'polling' }));
    }

    // The rest loads in parallel and never blocks the first render.
    const currency = activeCurrency;
    const extras = await Promise.allSettled([
      mempoolSource.getFeesRecommended(),
      mempoolSource.getMempoolInfo(),
      mempoolSource.getRecentTxs(),
      cachedMempoolSource.getPriceNow(),
      cachedMempoolSource.getDifficultyAdjustment(),
    ]);
    if (this.inExample) return;
    const [feesR, memR, recentR, priceR, diffR] = extras;
    this.state.update((s) => {
      const next = { ...s, lastUpdated: Date.now() };
      if (feesR.status === 'fulfilled') {
        next.feesRecommended = feesR.value;
        if (Number.isFinite(feesR.value.halfHourFee)) marketSession.feed(Number(feesR.value.halfHourFee));
      }
      if (memR.status === 'fulfilled') next.mempool = memR.value;
      if (recentR.status === 'fulfilled' && recentR.value.length > 0) {
        next.recentTxs = mergeTxFeed(s.recentTxs, recentR.value);
      }
      if (priceR.status === 'fulfilled' && currency === activeCurrency) {
        next.price = priceR.value;
        next.priceSource = cachedMempoolSource.lastPriceSource;
      }
      if (diffR.status === 'fulfilled') next.difficulty = diffR.value;
      return next;
    });
    // If the core failed because of the network after WS had already delivered
    // data, we keep going with what we have.
  }

  private async refreshDepotOnce(): Promise<void> {
    if (this.inExample || this.pollInFlight || !this.started) return;
    this.pollInFlight = true;
    try {
      const results = await Promise.allSettled([
        mempoolSource.getRecentBlocks(),
        mempoolSource.getProjectedBlocks(),
        mempoolSource.getMempoolInfo(),
        mempoolSource.getRecentTxs(),
        mempoolSource.getFeesRecommended(),
      ]);
      if (this.inExample) return;
      const [blocksR, projR, memR, recentR, feesR] = results;
      const rateLimited = results.some((r) => r.status === 'rejected' && isRateLimited(r.reason));
      let anyOk = false;
      const now = Date.now();
      const patch: Partial<LiveState> = {};
      if (blocksR.status === 'fulfilled') {
        anyOk = true;
        this.applyBlocksSnapshot(blocksR.value);
      }
      if (projR.status === 'fulfilled') {
        anyOk = true;
        patch.projected = projR.value;
      }
      if (memR.status === 'fulfilled') {
        anyOk = true;
        patch.mempool = memR.value;
      }
      if (recentR.status === 'fulfilled') {
        anyOk = true;
        const st = get(this.state);
        if (recentR.value.length > 0) patch.recentTxs = mergeTxFeed(st.recentTxs, recentR.value);
      }
      if (feesR.status === 'fulfilled') {
        anyOk = true;
        patch.feesRecommended = feesR.value;
        if (Number.isFinite(feesR.value.halfHourFee)) marketSession.feed(Number(feesR.value.halfHourFee), now);
      }
      this.state.update((s) => {
        const next = { ...s, ...patch };
        if (patch.projected && !patch.mempool && !s.mempool) {
          next.mempool = {
            count: patch.projected.reduce((sum, b) => sum + (b.nTx ?? 0), 0),
            vsize: patch.projected[0]?.blockVSize ?? 0,
          };
        }
        if (anyOk) {
          next.lastUpdated = now;
          next.loaded = true;
          next.status = this.wsConnected ? 'live' : 'polling';
        } else if (!this.wsConnected && !rateLimited) {
          next.status = s.loaded ? 'offline' : s.status;
        }
        return next;
      });
      if (anyOk) {
        // First successful live response after nothing loaded: make sure we are not in example mode.
        void this.refreshPrice();
      }
    } finally {
      this.pollInFlight = false;
    }
  }

  private async refreshAfterBlock(): Promise<void> {
    const currency = activeCurrency;
    try {
      const [feesR, memR, diffR, priceR, blocksR] = await Promise.allSettled([
        mempoolSource.getFeesRecommended(),
        mempoolSource.getMempoolInfo(),
        cachedMempoolSource.getDifficultyAdjustment(),
        cachedMempoolSource.getPriceNow(),
        mempoolSource.getRecentBlocks(),
      ]);
      if (this.inExample) return;
      if (blocksR.status === 'fulfilled') this.applyBlocksSnapshot(blocksR.value);
      this.state.update((s) => {
        const next = { ...s, lastUpdated: Date.now() };
        if (feesR.status === 'fulfilled') {
          next.feesRecommended = feesR.value;
          if (Number.isFinite(feesR.value.halfHourFee)) marketSession.feed(Number(feesR.value.halfHourFee));
        }
        if (memR.status === 'fulfilled') next.mempool = memR.value;
        if (diffR.status === 'fulfilled') next.difficulty = diffR.value;
        if (priceR.status === 'fulfilled' && currency === activeCurrency) {
          next.price = priceR.value;
          next.priceSource = cachedMempoolSource.lastPriceSource;
        }
        return next;
      });
    } catch {
      // A failed refresh after a block leaves the existing screen content in place.
    }
  }

  private async refreshPrice(): Promise<void> {
    const currency = activeCurrency;
    try {
      const price = await cachedMempoolSource.getPriceNow();
      if (currency !== activeCurrency || this.inExample) return;
      this.state.update((s) => ({ ...s, price, priceSource: cachedMempoolSource.lastPriceSource }));
    } catch {
      // keep the old price
    }
  }

  private async refreshDifficulty(): Promise<void> {
    try {
      const difficulty = await cachedMempoolSource.getDifficultyAdjustment();
      this.state.update((s) => ({ ...s, difficulty }));
    } catch {
      // keep the old difficulty; the halving card falls back to 10 minutes per truck
    }
  }

  // -------------------------------------------------------------------------
  // Tip and block tracking
  // -------------------------------------------------------------------------

  private applyBlocksSnapshot(blocks: Block[]): void {
    const sorted = sortBlocksDesc(blocks);
    const top = sorted[0];
    if (!top) return;
    const prev = this.lastTip;
    const current = get(this.state);
    let announced = false;
    if (!prev) {
      // First data: no toast, no animation.
      this.lastTip = { height: top.height, hash: top.id };
      this.state.update((s) => ({ ...s, tip: top, recentBlocks: sorted, loaded: true, lastUpdated: Date.now() }));
      return;
    }
    if (top.height > prev.height) {
      announced = true;
    } else if (top.height === prev.height && top.id !== prev.hash) {
      // Reorg at the same height: recompute stamps and tip.
      announced = false;
    } else if (top.height < prev.height) {
      // Tip height dropped (reorg): accept the new snapshot, recompute.
      announced = false;
    }
    this.lastTip = { height: top.height, hash: top.id };
    // Merge with known older blocks so "load older" in Convoy still has context.
    const known = new Map<number, Block>();
    for (const b of current.recentBlocks) known.set(b.height, b);
    for (const b of sorted) known.set(b.height, b);
    const merged = [...known.values()].sort((a, b) => b.height - a.height).slice(0, 20);
    this.state.update((s) => ({ ...s, tip: top, recentBlocks: merged, loaded: true, lastUpdated: Date.now() }));
    if (announced) this.announceBlock(top);
  }

  private applySingleBlock(block: Block): void {
    const prev = this.lastTip;
    const current = get(this.state);
    if (!prev) {
      this.applyBlocksSnapshot([block]);
      return;
    }
    if (block.height > prev.height) {
      this.lastTip = { height: block.height, hash: block.id };
      const merged = sortBlocksDesc([block, ...current.recentBlocks]).slice(0, 20);
      this.state.update((s) => ({ ...s, tip: block, recentBlocks: merged, loaded: true, lastUpdated: Date.now() }));
      this.announceBlock(block);
    } else if (block.height === prev.height && block.id !== prev.hash) {
      this.applyBlocksSnapshot([block, ...current.recentBlocks.filter((b) => b.height < block.height)]);
    }
    // Lower block: ignore; the next snapshot or reconnect will fix it.
  }

  private announceBlock(block: Block): void {
    showToast(block.height, block.tx_count, blockDriver(block));
    this.state.update((s) => ({
      ...s,
      newBlockSeq: s.newBlockSeq + 1,
      lastNewBlock: { height: block.height, txCount: block.tx_count },
    }));
    if (get(settings).sound && audioUnlocked()) {
      playChime();
    }
    // Fee estimate and the queue are refreshed when a new block arrives.
    void this.refreshAfterBlock();
  }

  // -------------------------------------------------------------------------
  // Light live: other pages (tip for stamps, price chip, halving pace)
  // -------------------------------------------------------------------------

  private startLight(): void {
    if (this.inExample) return;
    void this.refreshLight();
    this.startLightTimers();
  }

  private startLightTimers(): void {
    this.stopLightTimers();
    if (!this.started || this.inExample) return;
    this.lightTimer = setInterval(() => {
      if (this.visible) void this.refreshLight();
    }, POLL_MS);
    this.diffTimer = setInterval(() => {
      if (this.visible) void this.refreshDifficulty();
    }, 5 * 60_000);
  }

  private stopLightTimers(): void {
    if (this.lightTimer) clearInterval(this.lightTimer);
    this.lightTimer = null;
    if (this.diffTimer) clearInterval(this.diffTimer);
    this.diffTimer = null;
  }

  private async refreshLight(): Promise<void> {
    if (this.inExample || !this.started) return;
    const currency = activeCurrency;
    const [blocksR, priceR, diffR] = await Promise.allSettled([
      mempoolSource.getRecentBlocks(),
      cachedMempoolSource.getPriceNow(),
      cachedMempoolSource.getDifficultyAdjustment(),
    ]);
    if (this.inExample) return;
    if (blocksR.status === 'fulfilled') this.applyBlocksSnapshot(blocksR.value);
    // Prices and difficulty can both come from IDB; neither proves connectivity.
    const ok = blocksR.status === 'fulfilled' && blocksR.value.length > 0;
    const rateLimited =
      (blocksR.status === 'rejected' && isRateLimited(blocksR.reason)) ||
      (priceR.status === 'rejected' && isRateLimited(priceR.reason));
    this.state.update((s) => {
      const next = { ...s };
      if (priceR.status === 'fulfilled' && currency === activeCurrency) {
        next.price = priceR.value;
        next.priceSource = cachedMempoolSource.lastPriceSource;
      }
      if (diffR.status === 'fulfilled') next.difficulty = diffR.value;
      if (ok) {
        next.status = 'polling';
        next.lastUpdated = Date.now();
      } else if (!rateLimited && s.loaded) {
        next.status = 'offline';
      }
      return next;
    });
    if (!ok && !rateLimited && !get(this.state).loaded) {
      if (!mempoolGate.isPaused()) await this.fallback();
    }
  }

  // -------------------------------------------------------------------------
  // 429 pause: after the pause, make one request
  // -------------------------------------------------------------------------

  private armGateWake(): void {
    if (this.gateWakeTimer) clearTimeout(this.gateWakeTimer);
    this.gateWakeTimer = null;
    const remaining = mempoolGate.remainingMs();
    if (remaining <= 0) return;
    this.gateWakeTimer = setTimeout(() => {
      this.gateWakeTimer = null;
      void this.probeAfterPause();
    }, remaining + 60);
  }

  private onGateResumed(): void {
    if (this.inExample) return;
    // noteSuccess already happened for the probe; refresh the current view.
  }

  private async probeAfterPause(): Promise<void> {
    if (this.inExample || !this.started || this.gateProbeInFlight) return;
    if (mempoolGate.isPaused()) {
      this.armGateWake();
      return;
    }
    this.gateProbeInFlight = true;
    try {
      // Exactly one request. If it succeeds the gate clears and we refresh.
      const blocks = await mempoolSource.getRecentBlocks();
      this.applyBlocksSnapshot(blocks);
      if (mempoolGate.isPaused()) {
        this.armGateWake();
        return;
      }
      if (this.routeName === 'depot') {
        if (!get(this.state).loaded) await this.initialDepotLoad();
        else await this.refreshDepotOnce();
        void this.refreshPrice();
        void this.refreshDifficulty();
        if (!this.wsConnected && !this.wsUnsub) this.connectWs();
      } else {
        await this.refreshLight();
      }
    } catch (err) {
      if (isRateLimited(err) || mempoolGate.isPaused()) {
        this.armGateWake();
      }
    } finally {
      this.gateProbeInFlight = false;
    }
  }

  // -------------------------------------------------------------------------
  // Example mode
  // -------------------------------------------------------------------------

  private async fallback(): Promise<void> {
    const saved = await savedBlocks();
    if (!this.started || this.inExample || this.lastTip || get(this.state).loaded) return;
    if (!saved.length) return this.enterExampleMode();
    // A viewed height is not the chain tip. Keep polling without inventing
    // confirmations or mixing live block records with example fixtures.
    const recentBlocks = saved
      .map((entry) => entry.block)
      .sort((a, b) => b.height - a.height);
    this.state.update((s) => ({
      ...s, status: 'offline', loaded: true, lastUpdated: saved[0].savedAt,
      recentBlocks, price: null, priceSource: null, difficulty: null,
    }));
  }

  async enterExampleMode(): Promise<void> {
    if (this.inExample) return;
    this.inExample = true;
    this.stopDepotNet();
    this.stopLightTimers();
    this.initialDone = false;
    let ex: Awaited<ReturnType<typeof buildExampleLive>>;
    try {
      ex = await buildExampleLive();
    } catch {
      this.state.update((s) => ({ ...s, status: 'offline', error: 'example-unavailable' }));
      return;
    }
    if (!this.inExample) return;
    this.lastTip = ex.tipBlock ? { height: ex.tipBlock.height, hash: ex.tipBlock.id } : null;
    exampleMode.set(true);
    this.state.update((s) => ({
      ...s,
      status: 'offline',
      exampleMode: true,
      loaded: true,
      tip: ex.tipBlock,
      recentBlocks: ex.blocks,
      projected: ex.projected,
      recentTxs: ex.recentTxs,
      projectedTxs: ex.projected[0]?.transactions ?? [],
      mempool: ex.mempool,
      price: examplePrice(),
      priceSource: 'mempool',
      feesRecommended: ex.fees,
      difficulty: ex.difficulty,
      lastUpdated: 0,
      error: null,
    }));
  }

  /** "Try live data again" from the example banner. */
  retryLive(): void {
    this.inExample = false;
    exampleMode.set(false);
    this.lastTip = null;
    this.wsBackoff = 2000;
    this.initialDone = false;
    this.projectedTxMap = new Map();
    this.projectedTxSeq = null;
    this.state.set(initialLiveState());
    if (!this.started) return;
    if (this.routeName === 'depot') this.startDepot();
    else this.startLight();
  }

  // -------------------------------------------------------------------------
  // helpers
  // -------------------------------------------------------------------------

  private clearTimers(): void {
    this.stopDepotPolling();
    this.stopDepotSideTimers();
    this.stopLightTimers();
  }
}

export const live = new LiveEngine();

export { OLD_TRUCK_MS, RATE_POLL_MS };
