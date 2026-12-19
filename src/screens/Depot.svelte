<script lang="ts">
  import { onDestroy } from 'svelte';
  import { COPY, fillCopy } from '../lib/copy';
  import { feeCopy } from '../lib/feeCopy';
  import { BLOCK_CAPACITY_VB, type Units } from '../lib/config';
  import { classifyTx } from '../lib/classify';
  import { loadFixtures } from '../lib/example';
  import { formatFullness, formatInt, formatPercent, formatRate, shortId } from '../lib/format';
  import { live } from '../lib/live';
  import { tierFor } from '../lib/market';
  import { isPhone } from '../lib/phone';
  import { navigate } from '../lib/router';
  import { currentMarket, settings } from '../lib/store';
  import type { MempoolBlock, TxSummary } from '../lib/types';
  import { tierFeeLine } from '../lib/view';

  import DepotRoad from '../components/DepotRoad.svelte';
  import FeePlanner from '../components/FeePlanner.svelte';
  import Learn from '../components/Learn.svelte';
  import SavedParcels from '../components/SavedParcels.svelte';
  import HalvingCard from '../components/HalvingCard.svelte';
  import Icon from '../components/Icon.svelte';
  import Legend from '../components/Legend.svelte';
  import ParcelIcon from '../components/ParcelIcon.svelte';
  import SentenceLegend from '../components/SentenceLegend.svelte';
  import TruckCard from '../components/TruckCard.svelte';
  import TruckSVG, { type InspectedParcel } from '../components/TruckSVG.svelte';
  import type { TruckParcel } from '../lib/truck';

  const liveState = live.state;

  type Anim = 'idle' | 'leaving' | 'entering';

  let view: 'truck' | 'list' = 'truck';
  let animation: Anim = 'idle';
  let stage: { parcels: TruckParcel[]; nTx: number; blockVSize: number; height: number | null } | null = null;
  let trackingId = '';
  let invalidId = false;
  let inspected: InspectedParcel | null = null;
  let feeSection: HTMLElement;

  function showFees() {
    feeSection.focus({ preventScroll: true });
    feeSection.scrollIntoView({ block: 'start' });
  }

  function clearTrack() {
    trackingId = '';
    invalidId = false;
  }

  function track() {
    const raw = trackingId.trim().toLowerCase();
    const urlMatch = raw.match(/(?:^|\/tx\/)([0-9a-f]{64})(?:[?#/]|$)/);
    const id = urlMatch ? urlMatch[1] : raw;
    invalidId = !/^[0-9a-f]{64}$/.test(id);
    if (!invalidId && !$liveState.exampleMode) navigate(`/tx/${id}`);
  }
  let leaveTimer: ReturnType<typeof setTimeout> | null = null;
  let enterTimer: ReturnType<typeof setTimeout> | null = null;
  let lastSeq = -1;
  let kinds = new Map<string, string>();

  $: units = $settings.units as Units;
  $: nerd = $settings.nerd;
  $: M = $currentMarket;
  $: price = $liveState.price;
  $: projected = $liveState.projected;
  $: offlineDepot = $liveState.status === 'offline' && !$liveState.exampleMode;

  // Example mode: attach real type stickers to the forecast parcels.
  $: if ($liveState.exampleMode && kinds.size === 0) void loadExampleKinds();
  async function loadExampleKinds() {
    try {
      const fixtures = await loadFixtures();
      const map = new Map<string, string>();
      for (const tx of Object.values(fixtures.txs)) {
        const c = classifyTx(tx, { units: 'btc' });
        map.set(tx.txid, c.kind);
      }
      kinds = map;
    } catch {
      // Stickers are optional decoration; the forecast still renders without them.
    }
  }

  $: forecastBlock = projected.length > 0 ? projected[0] : null;
  $: forecastTxList =
    forecastBlock?.transactions && forecastBlock.transactions.length > 0
      ? forecastBlock.transactions
      : $liveState.projectedTxs.length > 0
        ? $liveState.projectedTxs
        : $liveState.recentTxs;
  $: recentSample = !forecastBlock?.transactions?.length && !$liveState.projectedTxs.length && forecastTxList.length > 0;
  // Live updates replace transaction arrays. Ignore unrelated price, tip and connection updates.
  let previousFeed: TxSummary[] | undefined;
  let previousKinds: Map<string, string> | undefined;
  let forecastParcels: TruckParcel[] = [];
  $: if (previousFeed !== forecastTxList || previousKinds !== kinds) {
    previousFeed = forecastTxList;
    previousKinds = kinds;
    forecastParcels = toParcels(forecastTxList, kinds);
  }

  function toParcels(list: TxSummary[], kindMap: Map<string, string>): TruckParcel[] {
    const seen = new Set<string>();
    const out: TruckParcel[] = [];
    for (const t of list) {
      if (!t?.txid || seen.has(t.txid)) continue;
      seen.add(t.txid);
      const vsize = Math.max(1, Math.round(t.vsize ?? 1));
      const rate = t.rate != null ? t.rate : (t.fee ?? 0) / vsize;
      out.push({ txid: t.txid, vsize, rate, kind: kindMap.get(t.txid) });
    }
    return out;
  }

  $: nextHeight = $liveState.tip ? $liveState.tip.height + 1 : null;

  function snapshot() {
    if (!forecastBlock) return null;
    return {
      parcels: forecastParcels,
      nTx: forecastBlock.nTx,
      blockVSize: forecastBlock.blockVSize,
      height: nextHeight,
    };
  }

  $: if ($liveState.loaded) {
    if (lastSeq === -1) lastSeq = $liveState.newBlockSeq;
    else if ($liveState.newBlockSeq !== lastSeq) {
      lastSeq = $liveState.newBlockSeq;
      startAnimation(true);
    }
  }

  $: if (animation === 'idle' && forecastBlock &&
    (stage?.parcels !== forecastParcels || stage.nTx !== forecastBlock.nTx || stage.blockVSize !== forecastBlock.blockVSize || stage.height !== nextHeight)) {
    stage = snapshot();
  }
  $: if (animation === 'idle' && !forecastBlock && stage) {
    stage = null;
  }

  function clearTimers() {
    if (leaveTimer) clearTimeout(leaveTimer);
    if (enterTimer) clearTimeout(enterTimer);
    leaveTimer = null;
    enterTimer = null;
  }

  function startAnimation(force = false) {
    if ((!forecastBlock && !stage) || view !== 'truck') return;
    if (!force && animation !== 'idle') return;
    inspected = null;
    clearTimers();
    animation = 'leaving';
    leaveTimer = setTimeout(() => {
      leaveTimer = null;
      stage = snapshot();
      animation = 'entering';
      enterTimer = setTimeout(() => {
        enterTimer = null;
        animation = 'idle';
      }, 1350);
    }, 1820);
  }

  onDestroy(clearTimers);

  $: stageHeight = stage?.height ?? nextHeight;
  $: stagePlate = stageHeight != null ? fillCopy(COPY.depot.truckPlate, { height: formatInt(stageHeight) }) : '';
  $: waitingCount = $liveState.mempool?.count ?? null;
  $: fullnessRatio = stage ? stage.blockVSize / BLOCK_CAPACITY_VB : 0;
  $: stageStatus =
    animation === 'leaving'
      ? COPY.depot.statusDeparting
      : animation === 'entering'
        ? COPY.depot.statusEntering
        : fullnessRatio >= 0.99
          ? COPY.depot.statusFull
          : COPY.depot.statusLoading;
  $: fullnessText = formatFullness(fullnessRatio);
  $: truckAria = fillCopy($isPhone ? COPY.depot.verticalTruckAria : COPY.depot.truckAria, {
    count: formatInt(stage?.nTx ?? 0),
    fullness: fullnessText,
  });

  $: sortedKnown = [...forecastParcels].sort((a, b) => b.vsize - a.vsize);
  $: biggest = sortedKnown.slice(0, 5);
  $: queueBlocks = projected.slice(1, 4);
  $: moreTrucks = Math.max(0, projected.length - 4);
  $: latestBlocks = $liveState.recentBlocks.slice(0, 5);

  $: tierMix = (() => {
    const list = stage?.parcels ?? [];
    let cheap = 0;
    let normal = 0;
    let rushed = 0;
    for (const p of list) {
      const t = tierFor(p.rate, M);
      if (t === 'cheap') cheap += p.vsize;
      else if (t === 'normal') normal += p.vsize;
      else rushed += p.vsize;
    }
    const total = cheap + normal + rushed;
    if (total <= 0) return null;
    const cheapPct = Math.round((cheap / total) * 100);
    const rushedPct = Math.round((rushed / total) * 100);
    const normalPct = Math.max(0, 100 - cheapPct - rushedPct);
    return {
      cheapPct,
      normalPct,
      rushedPct,
      aria: fillCopy(COPY.depot.tierMixAria, {
        cheap: cheapPct,
        normal: normalPct,
        rushed: rushedPct,
      }),
    };
  })();

  function sharePct(vsize: number): string {
    const p = vsize / BLOCK_CAPACITY_VB;
    return formatPercent(p, p < 0.001 ? 2 : 1);
  }

  function parcelTier(p: TruckParcel) {
    return tierFor(p.rate, M);
  }

  function queueStats(b: MempoolBlock): string {
    return fillCopy(COPY.depot.queueStats, {
      count: formatInt(b.nTx),
      fullness: formatFullness(b.blockVSize / BLOCK_CAPACITY_VB),
      rate: formatRate(b.medianFee > 0 ? b.medianFee : 0.5),
    });
  }
</script>

<div class="depot">
  <section class="depot-hero">
    <div>
      <h1>{COPY.depot.headline} <span>{COPY.depot.headlineSecond}</span></h1>
      <p>{COPY.depot.paragraph}</p>
    </div>
    <form class="tracking" on:submit|preventDefault={track}>
      <label for="tracking-id"><Icon name="search" size={18} />{COPY.depot.track}</label>
      <div class="tracking-field">
        <input id="tracking-id" bind:value={trackingId} on:input={() => (invalidId = false)}
          placeholder={COPY.depot.trackPlaceholder} aria-invalid={invalidId} aria-describedby="track-note"
          autocomplete="off" autocapitalize="none" spellcheck="false" disabled={$liveState.exampleMode} />
        {#if trackingId && !$liveState.exampleMode}
          <button class="track-clear" type="button" on:click={clearTrack} aria-label={COPY.common.clear}>
            <Icon name="close" size={16} />
          </button>
        {/if}
        <button class="btn" type="submit" disabled={$liveState.exampleMode}>{COPY.depot.trackAction}</button>
      </div>
      <small id="track-note" class:invalid={invalidId} aria-live="polite">
        {$liveState.exampleMode ? COPY.depot.trackExample : invalidId ? COPY.depot.trackError : COPY.depot.trackPrivacy}
      </small>
    </form>
  </section>

  <SavedParcels />

  <div class="depot-grid">
    <div class="depot-left">
      <section class="depot-stage card" aria-labelledby="next-truck-title">
        <div class="stage-head">
          <div class="stage-title-row">
            <h2 id="next-truck-title">
              {COPY.depot.nextTruckTitle}
              {#if stagePlate}
                <span class="truck-height-badge">{stagePlate}</span>
              {/if}
            </h2>
            {#if waitingCount != null}
              <span class="waiting-line">
                <Icon name="truck" size={17} />
                {#key waitingCount}
                  <span class="num-tick">{fillCopy(COPY.depot.waitingCount, { count: formatInt(waitingCount) })}</span>
                {/key}
              </span>
            {/if}
          </div>
          <p class="forecast-note stage-status-line">
            <span class="loading-pill" class:moving={animation !== 'idle'}>
              <span class="loading-pill-dot" aria-hidden="true"></span>
              {stageStatus}
            </span>
            <span>{COPY.depot.nextTruckNote}</span>
          </p>
        </div>
        <div class="stage-title-row">
            <div class="segmented" role="group" aria-label={COPY.depot.nextTruckTitle}>
              <button
                type="button"
                aria-pressed={view === 'truck'}
                on:click={() => (view = 'truck')}
              >
                <Icon name="truck" size={15} /> {COPY.depot.truckView}
              </button>
              <button
                type="button"
                aria-pressed={view === 'list'}
                on:click={() => (view = 'list')}
              >
                <Icon name="list" size={15} /> {COPY.depot.listView}
              </button>
            </div>
            {#if stage}
              <strong class="load-label">{fillCopy(COPY.depot.load, { count: formatInt(stage.nTx), fullness: fullnessText })}</strong>
            {/if}
            <button type="button" class="fee-jump" on:click={showFees}>
              {feeCopy.title} <Icon name="chevronDown" size={14} />
            </button>
        </div>

        {#if tierMix}
          <div class="tier-mix" role="img" aria-label={tierMix.aria}>
            {#if tierMix.cheapPct > 0}
              <span class="tier-mix-seg cheap" style={`width:${tierMix.cheapPct}%`}></span>
            {/if}
            {#if tierMix.normalPct > 0}
              <span class="tier-mix-seg normal" style={`width:${tierMix.normalPct}%`}></span>
            {/if}
            {#if tierMix.rushedPct > 0}
              <span class="tier-mix-seg rushed" style={`width:${tierMix.rushedPct}%`}></span>
            {/if}
          </div>
        {/if}

        {#if view === 'truck'}
          {#if stage}
            <div class="stage-viewport" class:vertical={$isPhone} style="position:relative">
              {#if animation === 'leaving'}
                <div class="exhaust" aria-hidden="true"><span></span><span></span><span></span></div>
              {/if}
              <div class="truck-scene" class:vertical={$isPhone}>
                <TruckSVG
                  motion={animation}
                  parcels={stage.parcels}
                  nTx={stage.nTx}
                  blockVSize={stage.blockVSize}
                  marketM={M}
                  maxParcels={$isPhone ? 60 : 110}
                  vertical={$isPhone}
                  plate={stagePlate}
                  ariaLabel={truckAria}
                  oninspect={(info) => (inspected = info)}
                />
              </div>
            </div>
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
            <div class="dispatch-footer">
              <p>{recentSample ? COPY.depot.sample : COPY.depot.guide}</p>
            </div>
          {:else if $liveState.loaded}
            <p class="hint">{offlineDepot ? COPY.depot.offlineQueue : COPY.depot.emptyQueue}</p>
          {:else}
            <div class="loading-inline"><span class="spinner"></span> {COPY.common.loading}</div>
          {/if}
        {:else}
          <div>
            <h3>{recentSample ? COPY.depot.sample : COPY.depot.listTitle}</h3>
            {#if !$liveState.loaded && !sortedKnown.length}
              <div class="loading-inline"><span class="spinner"></span> {COPY.common.loading}</div>
            {:else if sortedKnown.length === 0}
              <p class="hint">{offlineDepot ? COPY.depot.offlineQueue : COPY.depot.emptyQueue}</p>
            {:else}
              <div class="parcel-list">
                {#each sortedKnown.slice(0, 30) as p (p.txid)}
                  <a class="parcel-row" href={`#/tx/${p.txid}`}>
                    <ParcelIcon kind={p.kind ?? ''} size={44} />
                    <span class="parcel-row-text">
                      <span class="parcel-row-share">{fillCopy(COPY.depot.shareOfTruck, { pct: sharePct(p.vsize) })}</span>
                      <span class="parcel-row-fee">{tierFeeLine(p.rate * p.vsize, price, units, parcelTier(p))}</span>
                    </span>
                    <span class="row-open">{COPY.depot.open} <Icon name="chevronRight" size={15} /></span>
                  </a>
                {/each}
              </div>
            {/if}
          </div>
        {/if}
        <Learn fullness={stage ? fullnessText : null} target={$liveState.feesRecommended?.halfHourFee ?? null} />
      </section>

      <div class="depot-road">
        <DepotRoad />
      </div>

      <section class="biggest-section card" aria-labelledby="biggest-title">
        <h2 id="biggest-title" style="font-size:21px">{COPY.depot.biggestParcelsTitle}</h2>
        {#if biggest.length > 0}
          <div class="biggest-list">
            {#each biggest as p (p.txid)}
              <a class="biggest-row" href={`#/tx/${p.txid}`}>
                <ParcelIcon kind={p.kind ?? ''} size={44} />
                <span class="biggest-row-text">
                  <span class="biggest-row-share">{fillCopy(COPY.depot.biggestRowShare, { pct: sharePct(p.vsize) })}</span>
                  <span class="biggest-row-fee">{tierFeeLine(p.rate * p.vsize, price, units, parcelTier(p))}</span>
                </span>
                <span class="row-open">{COPY.depot.open} <Icon name="chevronRight" size={15} /></span>
              </a>
            {/each}
          </div>
        {:else if $liveState.loaded}
          <p class="hint">{offlineDepot ? COPY.depot.offlineQueue : COPY.depot.emptyQueue}</p>
        {:else}
          <div class="loading-inline"><span class="spinner"></span> {COPY.common.loading}</div>
        {/if}
      </section>

      <section class="queue-section" aria-labelledby="queue-title">
        <div class="section-title-row">
          <h2 id="queue-title">{COPY.depot.queueTitle}</h2>
        </div>
        {#if queueBlocks.length > 0}
          <div class="queue-list">
            {#each queueBlocks as b, i (i)}
              <div class="queue-card-static">
                <span class="truck-card-icon" aria-hidden="true"><Icon name="truck" size={22} /></span>
                <div class="queue-card-body">
                  <div class="queue-card-title">
                    {nextHeight != null
                      ? fillCopy(COPY.depot.queueCardHeight, { height: formatInt(nextHeight + i + 1) })
                      : fillCopy(COPY.depot.queueCard, { n: i + 2 })}
                  </div>
                  <div class="queue-card-stats">{queueStats(b)}</div>
                  <div class="truck-card-bar" aria-hidden="true" style="margin-top:6px">
                    <span style="width:{Math.min(100, (b.blockVSize / BLOCK_CAPACITY_VB) * 100)}%"></span>
                  </div>
                </div>
              </div>
            {/each}
          </div>
          {#if moreTrucks > 0}
            <p class="queue-more">{fillCopy(COPY.depot.queueMore, { count: moreTrucks })}</p>
          {/if}
        {:else if $liveState.loaded}
          <p class="hint">{offlineDepot ? COPY.depot.offlineQueue : COPY.depot.emptyQueue}</p>
        {:else}
          <div class="loading-inline"><span class="spinner"></span> {COPY.common.loading}</div>
        {/if}
      </section>

      <section class="latest-section" aria-labelledby="latest-title">
        <div class="section-title-row">
          <h2 id="latest-title">{COPY.depot.latestTitle}</h2>
          <a class="btn ghost small" href="#/convoy">{COPY.nav.convoy} <Icon name="chevronRight" size={15} /></a>
        </div>
        {#if latestBlocks.length > 0}
          <div class="latest-grid">
            {#each latestBlocks as b (b.id)}
              <TruckCard block={b} price={price} />
            {/each}
          </div>
        {:else}
          <p class="hint">{COPY.depot.latestEmpty}</p>
        {/if}
      </section>
    </div>

    <div class="depot-right">
      <section class="legend-card card" aria-labelledby="legend-title">
        <div class="card-head">
          <h2 id="legend-title" style="font-size:21px">{COPY.depot.colourLegendTitle}</h2>
        </div>
        <Legend marketM={M} old={false} nerd={nerd} price={price} />
      </section>

      <section class="price-section card" bind:this={feeSection} tabindex="-1" aria-labelledby="price-title">
        <FeePlanner />
      </section>

      <section class="halving-section">
        <HalvingCard tip={$liveState.tip?.height ?? null} difficulty={$liveState.difficulty} />
      </section>

      <section class="sentence-legend-card card" aria-labelledby="sentence-legend-title">
        <h2 id="sentence-legend-title" style="font-size:21px">{COPY.depot.sentenceColoursTitle}</h2>
        <SentenceLegend />
      </section>
    </div>
  </div>
</div>
