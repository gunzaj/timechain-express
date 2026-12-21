<script lang="ts">
  import { onDestroy } from 'svelte';
  import { COPY, fillCopy } from '../lib/copy';
  import { BLOCK_CAPACITY_VB, type Units } from '../lib/config';
  import { classifyTx, nerdSentenceLine, type BlockCtx, type Classification } from '../lib/classify';
  import { formatFiat, formatDateLong, formatFullness, formatInt, formatRate, shortId } from '../lib/format';
  import { live } from '../lib/live';
  import { OFFLINE } from '../lib/offlineCopy';
  import { rememberBlock, rememberPreview, savedBlocks, savedPage, savedSummary } from '../lib/savedBlocks';
  import { oldMarketTierRate } from '../lib/market';
  import { isPhone } from '../lib/phone';
  import { resolvePrice, type PriceContext } from '../lib/price';
  import { navigate } from '../lib/router';
  import { currentMarket, exampleMode, getSource, settings } from '../lib/store';
  import type { Block, BlockSummaryRow, Tx } from '../lib/types';
  import { blockDriver, blockVSizeOf, isTokenKind, summaryToCtx, truckMarketM } from '../lib/view';
  import { TYPES_BY_ID } from '../lib/typesTable';

  import BadgePills from '../components/BadgePills.svelte';
  import GenesisNewspaper from '../components/GenesisNewspaper.svelte';
  import Icon from '../components/Icon.svelte';
  import Legend from '../components/Legend.svelte';
  import ParcelIcon from '../components/ParcelIcon.svelte';
  import Sentence from '../components/Sentence.svelte';
  import SentenceLegend from '../components/SentenceLegend.svelte';
  import Sticker from '../components/Sticker.svelte';
  import TruckSVG, { type InspectedParcel } from '../components/TruckSVG.svelte';
  import type { TruckParcel } from '../lib/truck';

  export let height: number | null;
  export let lookup = '';

  const liveState = live.state;

  let block: Block | null = null;
  let savedAt = 0;
  let loading = true;
  let error = '';
  let notFound = false;
  let priceCtx: PriceContext | null = null;
  let summaryRows: BlockSummaryRow[] = [];
  let summaryCtx: BlockCtx = [];
  let loadingSummary = false;

  let txs: Tx[] = [];
  let classified: Classification[] = [];
  let loadedCount = 0;
  let hasMore = true;
  let loadingTxs = false;
  let txError = '';
  let revealed = new Set<string>();
  let activeKind: string | null = null;
  let inspected: InspectedParcel | null = null;

  let loadKey = '';
  let loadSeq = 0;
  let pageStart = 0;
  let reclassKey = '';

  $: units = $settings.units as Units;
  $: nerd = $settings.nerd;
  $: tokensSetting = $settings.tokens;
  $: typeName = (kind: string): string => TYPES_BY_ID[kind]?.name ?? COPY.types.unknown.name;

  $: offline = !$exampleMode && $liveState.status === 'offline';
  $: hashLookup = height === null && /^[0-9a-fA-F]{64}$/.test(lookup) ? lookup.toLowerCase() : '';
  $: if (height !== null) {
    const k = `${height}|${$exampleMode}|${offline}|${$settings.currency}`;
    if (k !== loadKey) {
      loadKey = k;
      void loadTruck();
    }
  } else if (hashLookup) {
    const k = `hash|${hashLookup}|${$exampleMode}`;
    if (k !== loadKey) {
      loadKey = k;
      void resolveHash(hashLookup);
    }
  } else {
    loading = false;
    notFound = false;
    error = '';
  }

  async function resolveHash(hash: string) {
    const seq = ++loadSeq;
    loading = true;
    error = '';
    notFound = false;
    try {
      const source = await getSource();
      const found = await source.getBlock(hash);
      if (seq !== loadSeq) return;
      navigate(`/truck/${found.height}`);
    } catch {
      if (seq !== loadSeq) return;
      notFound = true;
      loading = false;
    }
  }

  async function loadTruck() {
    if (height === null) return;
    const seq = ++loadSeq;
    loading = true;
    error = '';
    notFound = false;
    block = null;
    savedAt = 0;
    priceCtx = null;
    loadingTxs = false;
    loadingSummary = false;
    txs = [];
    classified = [];
    revealed = new Set();
    activeKind = null;
    inspected = null;
    summaryRows = [];
    summaryCtx = [];
    loadedCount = 0;
    hasMore = true;
    txError = '';
    pageStart = 0;
    reclassKey = '';
    try {
      const example = $exampleMode;
      const source = await getSource();
      if (seq !== loadSeq || example !== $exampleMode) return;
      let found = $liveState.recentBlocks.find((b) => b.height === height) ?? null;
      if (!example && (offline || !navigator.onLine)) {
        const saved = (await savedBlocks()).find((e) => e.block.height === height);
        if (seq !== loadSeq) return;
        found = saved?.block ?? found;
        savedAt = saved?.savedAt ?? $liveState.lastUpdated;
        if (!found) {
          error = OFFLINE.missing;
          loading = false;
          return;
        }
      } else if (!found) {
        try {
          const list = await source.getRecentBlocks(height);
          if (seq !== loadSeq) return;
          found = list.find((b) => b.height === height) ?? null;
        } catch (err) {
          if (example) throw err;
          const saved = (await savedBlocks()).find((e) => e.block.height === height);
          if (seq !== loadSeq) return;
          if (!saved) throw err;
          found = saved.block;
          savedAt = saved.savedAt;
        }
      }
      if (!found) {
        notFound = true;
        loading = false;
        return;
      }
      block = found;
      if (!savedAt) {
        if (!example) void rememberBlock(found, Date.now());
      }
      const price = await resolvePrice(source, found.timestamp, Date.now(), $liveState.price);
      if (seq !== loadSeq) return;
      priceCtx = price;
      loading = false;
      void loadSummary(found, seq);
      void loadPage(true, seq);
    } catch {
      if (seq !== loadSeq) return;
      error = COPY.truck.error;
      loading = false;
    }
  }

  async function loadSummary(b: Block, seq: number) {
    loadingSummary = true;
    try {
      const rows = savedAt ? await savedSummary(b.id) : await (await getSource()).getBlockSummary(b.id);
      if (seq !== loadSeq) return;
      if (!savedAt && !$exampleMode) rememberPreview(b.id, 'summary', rows);
      summaryRows = rows;
      summaryCtx = summaryToCtx(rows);
    } catch {
      if (seq !== loadSeq) return;
      summaryRows = [];
    } finally {
      if (seq === loadSeq) loadingSummary = false;
    }
  }

  async function loadPage(reset: boolean, seq = loadSeq) {
    if (!block || loadingTxs) return;
    loadingTxs = true;
    txError = '';
    const start = reset ? 0 : pageStart;
    try {
      const page = savedAt ? await savedPage(block.id, start) : await (await getSource()).getBlockTxs(block.id, start);
      if (seq !== loadSeq) return;
      if (!page) {
        hasMore = false;
        txError = OFFLINE.partial;
        return;
      }
      if (reset && !savedAt && !$exampleMode) rememberPreview(block.id, 'page', page);
      const ctxBlock: BlockCtx = summaryCtx;
      const priceForRows = priceCtx?.price ?? null;
      const fresh = page.map((tx) => classifyTx(tx, { units, price: priceForRows, block: ctxBlock, now: Math.floor(Date.now() / 1000) }));
      if (reset) {
        txs = page;
        classified = fresh;
        loadedCount = page.length;
        pageStart = page.length;
      } else {
        txs = [...txs, ...page];
        classified = [...classified, ...fresh];
        loadedCount = txs.length;
        pageStart = start + page.length;
      }
      hasMore = page.length >= 25 && pageStart < block.tx_count;
    } catch {
      if (seq !== loadSeq) return;
      txError = COPY.truck.error;
    } finally {
      if (seq === loadSeq) loadingTxs = false;
    }
  }

  // Re-classify when units, price or the truck fee list arrive after load.
  $: if (block && !loading) {
    const key = `${units}|${priceCtx?.price ?? 'x'}|${summaryRows.length}`;
    if (key !== reclassKey) {
      reclassKey = key;
      if (txs.length > 0) {
        classified = txs.map((tx) =>
          classifyTx(tx, { units, price: priceCtx?.price ?? null, block: summaryCtx, now: Math.floor(Date.now() / 1000) }),
        );
      }
    }
  }

  $: old = block ? Date.now() / 1000 - block.timestamp > 24 * 60 * 60 : false;
  $: todayM = $currentMarket;
  $: M = block ? truckMarketM(old, block.extras?.medianFee, todayM) : todayM;
  $: vsize = blockVSizeOf(block);
  $: driver = blockDriver(block);
  $: plate = block ? fillCopy(COPY.depot.truckPlate, { height: formatInt(block.height) }) : '';
  $: usualRate = block?.extras?.medianFee && block.extras.medianFee > 0 ? block.extras.medianFee : 0.5;
  $: fullness = formatFullness(vsize / BLOCK_CAPACITY_VB);
  $: dateText = block ? formatDateLong(block.timestamp, 'UTC') : '';
  $: summaryText = block
    ? fillCopy(savedAt ? OFFLINE.summary : old ? COPY.truck.summary : COPY.truck.summaryRecent, {
        height: formatInt(block.height),
        date: dateText,
        count: formatInt(block.tx_count),
        fullness,
        rate: formatRate(usualRate),
      })
    : '';
  $: priceLine =
    priceCtx?.historical && priceCtx.price != null
      ? fillCopy(COPY.truck.priceLine, { price: formatFiat(priceCtx.price), date: priceCtx.dateText })
      : '';
  $: noPriceLine = priceCtx?.noPrice ? fillCopy(COPY.truck.noPriceLine, { date: priceCtx.dateText }) : '';

  $: truckParcels = summaryRows.map((r) => ({
    txid: r.txid,
    vsize: r.vsize,
    rate: r.rate ?? (r.vsize > 0 ? r.fee / r.vsize : 0),
  }));
  $: truckAria = fillCopy(COPY.depot.truckAria, {
    count: formatInt(block?.tx_count ?? 0),
    fullness,
  });

  $: tally = (() => {
    const counts = new Map<string, number>();
    for (const c of classified) counts.set(c.kind, (counts.get(c.kind) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  })();

  $: hiddenTokenCount = tokensSetting === 'hide' ? classified.filter((c) => isTokenKind(c.kind)).length : 0;

  function toggleReveal(txid: string) {
    const next = new Set(revealed);
    if (next.has(txid)) next.delete(txid);
    else next.add(txid);
    revealed = next;
  }
  function onLoadMore() {
    if (loadingTxs) return;
    void loadPage(false);
  }
  function retry() {
    void loadTruck();
  }

  onDestroy(() => {
    loadSeq += 1;
  });
</script>

<div>
  <div class="truck-page-head">
    <div class="truck-nav">
      <a class="back-link" href="#/convoy"><Icon name="chevronLeft" size={16} /> {COPY.truck.back}</a>
      {#if block}
        <div class="truck-step-links">
          {#if block.height > 0}
            <a class="btn secondary small" href={`#/truck/${block.height - 1}`}>
              <Icon name="chevronLeft" size={15} /> {fillCopy(COPY.truck.prevTruck, { height: formatInt(block.height - 1) })}
            </a>
          {/if}
          {#if $liveState.tip == null || block.height < $liveState.tip.height}
            <a class="btn secondary small" href={`#/truck/${block.height + 1}`}>
              {fillCopy(COPY.truck.nextTruck, { height: formatInt(block.height + 1) })} <Icon name="chevronRight" size={15} />
            </a>
          {/if}
        </div>
      {/if}
    </div>
  </div>

  {#if height === 0}
    <GenesisNewspaper />
  {/if}

  {#if height === null && !hashLookup}
    <div class="state-panel">
      <h1>{COPY.truck.invalidHeight}</h1>
      <a class="btn" href="#/convoy">{COPY.truck.back}</a>
    </div>
  {:else if loading}
    <div class="state-panel">
      <span class="spinner"></span>
      <p>{COPY.common.loading}</p>
    </div>
  {:else if error}
    <div class="state-panel">
      <h2>{error}</h2>
      <button class="btn" type="button" on:click={retry}>{COPY.common.retry}</button>
    </div>
  {:else if notFound || !block}
    <div class="state-panel">
      <h2>{COPY.truck.notFound}</h2>
      <div class="btn-row">
        <button class="btn" type="button" on:click={retry}>{COPY.common.retry}</button>
        <a class="btn secondary" href="#/convoy">{COPY.truck.back}</a>
      </div>
    </div>
  {:else}
    <div class="stack">
      <div class="truck-page-head" style="margin-bottom:0">
        <div class="truck-title-row">
          <h1>{fillCopy(COPY.truck.title, { height: formatInt(block.height) })}</h1>
          {#if driver}
            <span class="driver-badge">{fillCopy(COPY.truck.driverBadge, { driver })}</span>
          {/if}
        </div>
        {#if savedAt}
          <p role="status">{fillCopy(OFFLINE.snapshot, { date: new Date(savedAt).toLocaleString() })}</p>
        {/if}
        <p class="truck-summary">{summaryText}</p>
        {#if priceLine}
          <p class="price-note">{priceLine} {COPY.truck.priceLineNoHour}</p>
        {:else if noPriceLine}
          <p class="price-note">{noPriceLine}</p>
        {/if}
        {#if nerd}
          <p class="nerd-line">
            {fillCopy(COPY.truck.nerdSummary, {
              vsize: formatInt(vsize),
              rate: formatRate(block.extras?.avgFeeRate ?? usualRate),
              hash: block.id,
            })}
          </p>
        {/if}
      </div>

      <section class="card" aria-label={fillCopy(COPY.truck.title, { height: formatInt(block.height) })}>
        <div class="truck-scene" class:vertical={$isPhone} style={$isPhone ? '' : 'max-width:920px;margin:0 auto'}>
          {#if summaryRows.length > 0}
            <TruckSVG
              parcels={truckParcels}
              nTx={block.tx_count}
              blockVSize={vsize}
              marketM={M}
              maxParcels={$isPhone ? 60 : 110}
              vertical={$isPhone}
              {plate}
              ariaLabel={truckAria}
              oninspect={(info) => (inspected = info)}
            />
          {:else}
            <div class="loading-inline" style="justify-content:center;padding:30px 0">
              {#if loadingSummary}
                <span class="spinner"></span> {COPY.common.loading}
              {:else}
                <TruckSVG
                  parcels={[]}
                  nTx={block.tx_count}
                  blockVSize={vsize}
                  marketM={M}
                  maxParcels={$isPhone ? 60 : 110}
                  vertical={$isPhone}
                  {plate}
                  ariaLabel={truckAria}
                  interactive={false}
                />
              {/if}
            </div>
          {/if}
        </div>
        {#if !$isPhone && summaryRows.length > 0}
          <div class="inspect-bar" class:active={inspected !== null} aria-live="polite">
            {#if inspected?.hatch}
              <span class="inspect-dot pile"></span>
              <span class="inspect-text">
                {fillCopy(COPY.depot.inspectPile, {
                  count: formatInt(inspected.restCount ?? 0),
                  pct: inspected.pctText,
                })}
              </span>
            {:else if inspected?.txid && inspected.tier}
              <span class={`inspect-dot ${inspected.tier}`}></span>
              <span class="inspect-text">
                {fillCopy(COPY.depot.inspectParcel, {
                  tier: COPY.depot.tierNames[inspected.tier],
                  pct: inspected.pctText,
                  rate: formatRate(inspected.rate ?? 0),
                })}
              </span>
              <code class="inspect-id">{shortId(inspected.txid, 6, 4)}</code>
            {:else}
              <span class="inspect-prompt">{COPY.depot.inspectPrompt}</span>
            {/if}
          </div>
        {/if}
      </section>

      {#if !savedAt}
      <section class="card" aria-labelledby="truck-legend-title">
        <div class="card-head">
          <h2 id="truck-legend-title" style="font-size:21px">{COPY.depot.colourLegendTitle}</h2>
        </div>
        <Legend marketM={M} {old} {nerd} price={old ? priceCtx?.price ?? null : $liveState.price} />
      </section>
      {/if}

      <section class="card">
        <h2 style="font-size:20px">{COPY.depot.sentenceColoursTitle}</h2>
        <SentenceLegend />
      </section>

      <section aria-labelledby="truck-parcels-title">
        <div class="section-title-row">
          <h2 id="truck-parcels-title">{COPY.truck.parcelsTitle}</h2>
          <span class="hint">{fillCopy(COPY.truck.title, { height: formatInt(block.height) })} · {fillCopy(COPY.common.parcelMany, { count: formatInt(block.tx_count) })}</span>
        </div>

        {#if tally.length > 0}
          <div style="margin-bottom:14px">
            <h3 style="font-size:16px">{COPY.truck.tallyTitle}</h3>
            <div class="tally-strip" role="group" aria-label={COPY.truck.tallyTitle}>
              <button
                type="button"
                class="tally-item tally-btn"
                aria-pressed={activeKind === null}
                on:click={() => (activeKind = null)}
              >
                <span>{COPY.truck.filterAll}</span>
                <span class="tally-count">{formatInt(classified.length)}</span>
              </button>
              {#each tally as [kind, count] (kind)}
                <button
                  type="button"
                  class="tally-item tally-btn"
                  aria-pressed={activeKind === kind}
                  on:click={() => (activeKind = activeKind === kind ? null : kind)}
                >
                  <Sticker {kind} size={16} />
                  <span>{typeName(kind)}</span>
                  <span class="tally-count">{formatInt(count)}</span>
                </button>
              {/each}
            </div>
          </div>
        {:else if !loadingTxs}
          <p class="hint" style="margin-bottom:12px">{COPY.truck.tallyEmpty}</p>
        {/if}

        {#if hiddenTokenCount > 0}
          <p class="hidden-line" style="margin-bottom:10px">
            {fillCopy(COPY.truck.hiddenLine, { count: hiddenTokenCount })}
          </p>
        {/if}

        {#if txError}
          <div class="state-panel" style="margin-bottom:10px">
            <p>{txError}</p>
            <button class="btn secondary small" type="button" on:click={() => loadPage(false)}>{COPY.common.retry}</button>
          </div>
        {/if}

        {#if txs.length === 0 && !loadingTxs && !txError}
          <p class="hint">{COPY.truck.noParcels}</p>
        {:else}
          <div class="parcel-list">
            {#each txs as tx, i (tx.txid)}
              {@const c = classified[i]}
              {#if c && (activeKind === null || c.kind === activeKind)}
                {#if isTokenKind(c.kind) && tokensSetting === 'collapse' && !revealed.has(tx.txid)}
                  <div class="token-collapsed">
                    <ParcelIcon kind={c.kind} size={40} />
                    <span class="token-collapsed-text">
                      {fillCopy(COPY.truck.tokenRow, { name: typeName(c.kind) })}
                    </span>
                    <button class="btn secondary small" type="button" on:click={() => toggleReveal(tx.txid)}>
                      {COPY.settings.tokensShow}
                    </button>
                  </div>
                {:else if !(isTokenKind(c.kind) && tokensSetting === 'hide')}
                  {@const nerdLine = nerd ? nerdSentenceLine(c, tx) : ''}
                  <a class="parcel-row" href={`#/tx/${tx.txid}`}>
                    <ParcelIcon kind={c.kind} size={46} />
                    <span class="parcel-row-text">
                      <Sentence segments={c.segments} compact {nerd} {nerdLine} />
                      <span class="parcel-row-meta">
                        <strong>{typeName(c.kind)}</strong>
                        <span>{COPY.parcel.confidence[c.typeConf]}</span>
                        {#if nerd && c.details.rate != null}
                          <span>{formatRate(c.details.rate)} {COPY.common.satPerVb}</span>
                        {/if}
                      </span>
                      {#if c.badges.length > 0}
                        <span style="display:block;margin-top:6px"><BadgePills badges={c.badges} /></span>
                      {/if}
                    </span>
                    <span class="row-open">{COPY.depot.open} <Icon name="chevronRight" size={15} /></span>
                  </a>
                {/if}
              {/if}
            {/each}
          </div>
        {/if}

        {#if loadingTxs && txs.length === 0}
          <div class="loading-inline" style="margin-top:10px"><span class="spinner"></span> {COPY.truck.loadingParcels}</div>
        {/if}

        {#if hasMore && txs.length > 0}
          <div class="btn-row" style="margin-top:14px;justify-content:center">
            <button class="btn kraft" type="button" on:click={onLoadMore} disabled={loadingTxs}>
              {#if loadingTxs}
                <span class="spinner" style="width:18px;height:18px;border-width:3px"></span> {COPY.truck.loadingParcels}
              {:else}
                {COPY.truck.loadMore}
              {/if}
            </button>
          </div>
        {/if}
      </section>
    </div>
  {/if}
</div>

