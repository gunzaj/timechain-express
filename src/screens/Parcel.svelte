<script lang="ts">
  import { onDestroy } from 'svelte';
  import { COPY, fillCopy, parcelPassCopy as c } from '../lib/copy';
  import type { Units } from '../lib/config';
  import { classifyTx, nerdSentenceLine, type BlockCtx, type Classification } from '../lib/classify';
  import { isNotFound } from '../lib/data';
  import {
    formatAmount,
    formatBytes,
    formatFiat,
    formatInt,
    formatRate,
    shortId,
  } from '../lib/format';
  import { live } from '../lib/live';
  import { resolvePrice, type PriceContext } from '../lib/price';
  import { is2of2P2WSH, isReplaceable, scriptTypeOf } from '../lib/script';
  import { exampleMode, getSource, settings } from '../lib/store';
  import type { AddressStats, RbfInfo, Tx, TxStatus } from '../lib/types';
  import {
    estimateInclusion, focusedParcel, stampCount, tracking,
  } from '../lib/tracking';
  import { trackingCopy as t } from '../lib/trackingCopy';
  import { isTokenKind, summaryToCtx } from '../lib/view';
  import { diagnoseQueue } from '../lib/queue';
  import { feeFiat, formatDateTimeLocal, formatSats, rateUnit, satsToFiat } from '../lib/format';
  import { defaultTimezone } from '../lib/router';
  import { pinLimit, pins, setPinned } from '../lib/tracking';
  import { PARCEL_CARD_COPY, QUEUE_COPY, RECIPIENT_COPY } from '../lib/upgradesCopy';

  import BadgePills from '../components/BadgePills.svelte';
  import Learn from '../components/Learn.svelte';
  import ParcelPass from '../components/ParcelPass.svelte';
  import ParcelRoute from '../components/ParcelRoute.svelte';
  import TrackingAlerts from '../components/TrackingAlerts.svelte';
  import ParcelCardModal from '../components/ParcelCardModal.svelte';
  import PostalMark from '../components/PostalMark.svelte';
  import { prefersReducedMotion } from '../lib/motionClock';

  export let txid: string;
  export let recipient = false;

  const zone = defaultTimezone();
  let recipientBadgeEl: HTMLDivElement;
  let recipientNod = 0;
  let lastRecipientTxid = '';
  let stopRecipientBurst: (() => void) | null = null;

  $: if (recipient && tx && tx.txid !== lastRecipientTxid) {
    lastRecipientTxid = tx.txid;
    recipientNod += 1;
  }

  $: if (recipient && tx && deliveredStepDone && recipientBadgeEl && !prefersReducedMotion()) {
    const id = tx.txid;
    const el = recipientBadgeEl;
    setTimeout(() => {
      if (!tx || tx.txid !== id || !el) return;
      void import('../lib/confettiBurst').then(({ fireDeliveryBurst }) => {
        if (!tx || tx.txid !== id || !el) return;
        stopRecipientBurst = fireDeliveryBurst(el, `rec:${id}`);
      });
    }, 260);
  }
  let cardModalOpen = false;

  const liveState = live.state;

  const TXID_RE = /^[0-9a-f]{64}$/;
  const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
  const TEXT_TYPES = ['text/plain', 'application/json'];
  const IMAGE_MAX = 400 * 1024;
  const TEXT_MAX = 300 * 1024;
  const TEXT_PREVIEW_CHARS = 600;

  let loading = true;
  let error = false;
  let notFound = false;
  let notFoundId = false;
  let tx: Tx | null = null;
  let blockCtx: BlockCtx = [];
  let priceCtx: PriceContext | null = null;
  let tipHeight: number | null = null;
  let classification: Classification | null = null;
  let rbfInfo: RbfInfo | null = null;
  let loadKey = '';
  let loadSeq = 0;
  let reclassKey = '';

  // Inscription / note reveal state
  let showPicture = false;
  let showInscriptionText = false;
  let showNote = false;
  let imageUrl: string | null = null;
  let showBatchRecipients = false;

  // Optional checks
  let lightningState: 'idle' | 'loading' | 'done' | 'error' = 'idle';
  let lightningFound = false;
  let lightningForceClose = false;
  let reuseState: 'idle' | 'loading' | 'done' | 'error' = 'idle';
  let reuseHits: AddressStats[] = [];
  let reuseChecked = 0;

  $: units = $settings.units as Units;
  $: nerd = $settings.nerd;
  $: if (txid !== undefined) {
    const k = `${txid}|${$exampleMode}|${$settings.currency}`;
    if (k !== loadKey) {
      loadKey = k;
      void load();
    }
  }

  async function load() {
    const seq = ++loadSeq;
    focusedParcel.set(null);
    loading = true;
    error = false;
    notFound = false;
    notFoundId = false;
    tx = null;
    classification = null;
    priceCtx = null;
    rbfInfo = null;
    tipHeight = null;
    resetChecks();
    reclassKey = '';
    if (!TXID_RE.test(txid)) {
      loading = false;
      notFound = true;
      notFoundId = true;
      return;
    }
    try {
      const source = await getSource();
      if (seq !== loadSeq) return;
      let fetched: Tx;
      try {
        fetched = await source.getTx(txid);
      } catch (err) {
        if (seq !== loadSeq) return;
        if (isNotFound(err)) {
          try {
            const asBlock = await source.getBlock(txid);
            if (seq !== loadSeq) return;
            window.location.hash = `#/truck/${asBlock.height}`;
            return;
          } catch {
            // Not a truck hash either.
          }
          notFound = true;
          loading = false;
          return;
        }
        throw err;
      }
      if (seq !== loadSeq) return;
      tx = fetched;

      // Tip for confirmations.
      if ($liveState.tip?.height != null) tipHeight = $liveState.tip.height;
      else {
        try {
          const tip = await source.getTip();
          if (seq !== loadSeq) return;
          tipHeight = tip.height;
        } catch {
          if (seq !== loadSeq) return;
          tipHeight = null;
        }
      }
      if (seq !== loadSeq) return;

      // Truck fee list for the "gave a push" badge.
      blockCtx = [];
      if (fetched.status?.confirmed && fetched.status.block_hash) {
        try {
          const rows = await source.getBlockSummary(fetched.status.block_hash);
          if (seq === loadSeq) blockCtx = summaryToCtx(rows);
        } catch {
          if (seq === loadSeq) blockCtx = [];
        }
      }
      if (seq !== loadSeq) return;

      // Price: historical for confirmed parcels older than 24 hours.
      const priceResult = await resolvePrice(source, fetched.status?.block_time, Date.now(), $liveState.price);
      if (seq !== loadSeq) return;
      priceCtx = priceResult;

      classification = classifyTx(fetched, {
        units,
        price: priceCtx.price,
        block: blockCtx,
        now: Math.floor(Date.now() / 1000),
      });
      loading = false;
      if (!$exampleMode) focusedParcel.set({ id: txid, status: fetched.status });

      if (!fetched.status?.confirmed && source.getRbfInfo) {
        try {
          const info = await source.getRbfInfo(txid);
          if (seq === loadSeq && !tx?.status?.confirmed) rbfInfo = info;
        } catch {
          // Optional metadata; tracking continues independently.
        }
      }
    } catch {
      if (seq !== loadSeq) return;
      error = true;
      loading = false;
    }
  }

  function retry() {
    void load();
  }

  // Keep the open parcel and its optional checks in place as it joins a block.
  async function applyStatus(current: Tx, status: TxStatus) {
    const seq = loadSeq;
    const updated = { ...current, status };
    tx = updated;
    blockCtx = [];
    rbfInfo = null;
    reclassKey = '';
    const source = await getSource();
    if (seq !== loadSeq || tx !== updated) return;
    const [rows, priceResult] = await Promise.all([
      status.block_hash ? source.getBlockSummary(status.block_hash).catch(() => []) : [],
      resolvePrice(source, status.block_time, Date.now(), $liveState.price),
    ]);
    if (seq !== loadSeq || tx !== updated) return;
    blockCtx = summaryToCtx(rows);
    priceCtx = priceResult;
    reclassKey = '';
  }

  $: reading = !$exampleMode && tx?.txid === txid ? $tracking.readings[txid] : undefined;
  $: if (!loading && tx && reading?.status && (
    tx.status?.confirmed !== reading.status.confirmed ||
    tx.status?.block_hash !== reading.status.block_hash ||
    tx.status?.block_height !== reading.status.block_height
  )) {
    void applyStatus(tx, reading.status);
  }

  $: if (tx && priceCtx && !loading) {
    const ctxCount = Array.isArray(blockCtx)
      ? blockCtx.length
      : blockCtx instanceof Map
        ? blockCtx.size
        : Object.keys(blockCtx).length;
    const key = `${units}|${priceCtx.price ?? 'x'}|${$settings.nerd ? 1 : 0}|${ctxCount}|${tx.status?.block_hash ?? ''}`;
    if (key !== reclassKey) {
      reclassKey = key;
      classification = classifyTx(tx, {
        units,
        price: priceCtx.price,
        block: blockCtx,
        now: Math.floor(Date.now() / 1000),
      });
    }
  }

  function resetChecks() {
    lightningState = 'idle';
    lightningFound = false;
    lightningForceClose = false;
    reuseState = 'idle';
    reuseHits = [];
    reuseChecked = 0;
    showPicture = false;
    showInscriptionText = false;
    showNote = false;
    showBatchRecipients = false;
    cardModalOpen = false;
    if (imageUrl) {
      URL.revokeObjectURL(imageUrl);
      imageUrl = null;
    }
  }

  onDestroy(() => {
    stopRecipientBurst?.();
    loadSeq += 1;
    focusedParcel.set(null);
    if (imageUrl) URL.revokeObjectURL(imageUrl);
  });

  // -------------------------------------------------------------------------
  // derived display values
  // -------------------------------------------------------------------------

  $: confirmed = !!tx?.status?.confirmed;
  $: blockHeight = tx?.status?.block_height ?? null;
  $: blockHash = tx?.status?.block_hash ?? '';
  $: price = priceCtx?.price ?? null;
  $: nerdLine = classification && tx && nerd ? nerdSentenceLine(classification, tx) : '';

  $: liveTip = $liveState.tip?.height ?? null;
  $: effectiveTip = liveTip != null && (tipHeight == null || liveTip > tipHeight) ? liveTip : tipHeight;
  $: stamps = stampCount(tx?.status, effectiveTip);
  $: leftForDelivery = Math.max(0, 6 - stamps);

  $: deliveredStepDone = confirmed && stamps >= 6;

  $: details = classification?.details;
  $: estimate = details && !$exampleMode && !$tracking.offline && !reading?.error
    ? estimateInclusion(details.rate, $tracking.fees) : null;
  $: historicalLine =
    priceCtx?.historical && priceCtx.price != null
      ? fillCopy(COPY.parcel.historicalLine, { price: formatFiat(priceCtx.price), date: priceCtx.dateText })
      : '';
  $: noPriceLine = priceCtx?.noPrice ? fillCopy(COPY.parcel.noPriceLine, { date: priceCtx.dateText }) : '';

  $: rbfLocal = tx ? isReplaceable(tx) : false;
  $: rbfReplaces = rbfInfo?.replaces ?? [];
  $: rbfReplacements = rbfInfo?.replacements ?? [];
  $: hasSpendableOutput = tx ? tx.vout.some((o) => o.value > 0 && o.scriptpubkey_type !== 'op_return') : false;
  $: queueDiag = !confirmed && details
    ? diagnoseQueue(details.rate, $liveState.projected, $tracking.fees ?? $liveState.feesRecommended)
    : null;
  $: queueSlotLabel = (() => {
    if (!queueDiag || queueDiag.truckIndex == null) return '';
    if (queueDiag.behindQueue) {
      return fillCopy(QUEUE_COPY.behindQueueBadge, { count: queueDiag.visibleTrucks });
    }
    if (queueDiag.truckIndex === 0) return QUEUE_COPY.nextTruckBadge;
    return fillCopy(QUEUE_COPY.truckSlotBadge, { slot: queueDiag.truckIndex + 1 });
  })();
  $: queueDiagnosisText = (() => {
    if (!queueDiag || !details) return '';
    const rate = formatRate(details.rate);
    const floor = queueDiag.nextTruckFloor != null ? formatRate(queueDiag.nextTruckFloor) : '';
    if (queueDiag.kind === 'next' && floor) return fillCopy(QUEUE_COPY.diagnosisNext, { rate, floor });
    if (queueDiag.kind === 'waiting' && floor) return fillCopy(QUEUE_COPY.diagnosisWaiting, { rate, floor });
    if (queueDiag.kind === 'far' && floor) return fillCopy(QUEUE_COPY.diagnosisFar, { rate, floor });
    return QUEUE_COPY.diagnosisUnknown;
  })();
  $: recipientAmount = details ? formatAmount(details.amountSent, units) : '';
  $: recipientFiatVal = details ? satsToFiat(details.amountSent, price) : null;
  $: recipientFiatText = recipientFiatVal != null ? feeFiat(recipientFiatVal) : null;
  $: recipientSummary = !confirmed
    ? fillCopy(RECIPIENT_COPY.summaryWaiting, { amount: recipientAmount })
    : deliveredStepDone
      ? fillCopy(RECIPIENT_COPY.summaryDelivered, { amount: recipientAmount, stamps })
      : fillCopy(RECIPIENT_COPY.summaryMoving, { amount: recipientAmount, stamps });
  $: recipientBadge = !confirmed
    ? RECIPIENT_COPY.badgeWaiting
    : deliveredStepDone
      ? RECIPIENT_COPY.badgeDelivered
      : RECIPIENT_COPY.badgeMoving;
  $: pinned = tx ? $pins.includes(tx.txid) : false;
  $: pinFull = !pinned && $pins.length >= pinLimit;
  $: cardDateText = tx?.status?.block_time != null
    ? formatDateTimeLocal(tx.status.block_time, zone)
    : PARCEL_CARD_COPY.depotLabel;

  // Inscription preview classification
  $: explanation = (() => {
    const ins = details?.inscription;
    if (!ins) return null;
    const rawType = (ins.contentType ?? '').trim().toLowerCase();
    const baseType = rawType.split(';')[0].trim();
    const size = ins.body.length;
    const shownType = rawType.split(';')[0].trim() || COPY.parcel.inscriptionUnknownType;
    if (size === 0) return { mode: 'none' as const, baseType, shownType, size, text: COPY.parcel.inscriptionNoBody };
    if (IMAGE_TYPES.includes(baseType)) {
      if (size > IMAGE_MAX) {
        return {
          mode: 'none' as const,
          baseType,
          shownType,
          size,
          text: fillCopy(COPY.parcel.inscriptionTooBig, { type: shownType }),
        };
      }
      return { mode: 'image' as const, baseType, shownType, size, text: '' };
    }
    if (TEXT_TYPES.includes(baseType)) {
      if (size > TEXT_MAX) {
        return {
          mode: 'none' as const,
          baseType,
          shownType,
          size,
          text: fillCopy(COPY.parcel.inscriptionTooBig, { type: shownType }),
        };
      }
      return { mode: 'text' as const, baseType, shownType, size, text: '' };
    }
    return {
      mode: 'none' as const,
      baseType,
      shownType,
      size,
      text: fillCopy(COPY.parcel.inscriptionNotRendered, { type: shownType || COPY.parcel.inscriptionUnknownType }),
    };
  })();

  $: textPreview = (() => {
    const ins = details?.inscription;
    if (!ins || explanation?.mode !== 'text') return '';
    try {
      return new TextDecoder('utf-8', { fatal: false }).decode(ins.body).slice(0, TEXT_PREVIEW_CHARS);
    } catch {
      return '';
    }
  })();

  function togglePicture() {
    const ins = details?.inscription;
    if (!ins) return;
    if (showPicture) {
      showPicture = false;
      if (imageUrl) {
        URL.revokeObjectURL(imageUrl);
        imageUrl = null;
      }
      return;
    }
    try {
      const bytes = ins.body;
      const copy = new Uint8Array(bytes.length);
      copy.set(bytes);
      const blob = new Blob([copy], { type: explanation?.baseType ?? 'application/octet-stream' });
      imageUrl = URL.createObjectURL(blob);
      showPicture = true;
    } catch {
      showPicture = false;
    }
  }

  // Lightning open check (opt-in)
  $: showLightningCheck = classification?.kind === 'payment' && (tx?.vout.length ?? 0) <= 3;

  async function runLightningCheck() {
    if (!tx || lightningState === 'loading') return;
    lightningState = 'loading';
    lightningFound = false;
    lightningForceClose = false;
    try {
      const source = await getSource();
      const outspends = await source.getOutspends(tx.txid);
      let found = false;
      let force = false;
      for (let i = 0; i < outspends.length; i += 1) {
        const os = outspends[i];
        if (!os.spent || !os.txid) continue;
        let spendTx: Tx;
        try {
          spendTx = await source.getTx(os.txid);
        } catch {
          continue;
        }
        const matching = spendTx.vin.filter((v) => v.txid === tx?.txid && v.vout === i);
        if (matching.some((v) => is2of2P2WSH(v))) {
          found = true;
          try {
            const c = classifyTx(spendTx, { units: 'btc' });
            if (c.kind === 'ln-force-close') force = true;
          } catch {
            // force-close wording is a bonus; finding the 2-of-2 spend is enough
          }
        }
      }
      lightningFound = found;
      lightningForceClose = force;
      lightningState = 'done';
    } catch {
      lightningState = 'error';
    }
  }

  // Address reuse check (opt-in): first 4 output addresses, funded >= 5 times.
  $: reusableAddresses = details
    ? [...new Set(details.spendableOutputs.filter((o) => !o.opReturn && o.address).map((o) => o.address as string))].slice(0, 4)
    : [];
  $: showReuseCheck = reusableAddresses.length > 0;

  async function runReuseCheck() {
    if (reuseState === 'loading' || reusableAddresses.length === 0) return;
    reuseState = 'loading';
    reuseHits = [];
    reuseChecked = 0;
    try {
      const source = await getSource();
      const addrs = reusableAddresses.slice(0, 4);
      const stats = await Promise.all(addrs.map((a) => source.getAddressStats(a)));
      reuseChecked = addrs.length;
      reuseHits = stats.filter((s) => (s.fundedTxoCount ?? 0) >= 5);
      reuseState = 'done';
    } catch {
      reuseState = 'error';
    }
  }

  // Batch recipients (first 5)
  $: batchRecipients = classification?.details.batchRecipients?.slice(0, 5) ?? [];

  // Nerd
  $: nerdVsize = details?.vsize ?? 0;
  $: nerdInputCount = tx?.vin.length ?? 0;
  $: nerdOutputCount = tx?.vout.length ?? 0;
  $: nerdAddressCount = details?.outputs.filter((o) => !o.opReturn && o.address).length ?? 0;
  $: nerdSentence = tx && classification
    ? fillCopy(COPY.parcel.nerdLine, {
        sats: formatInt(details?.fee ?? 0),
        vsize: formatInt(nerdVsize),
        rate: formatRate(details?.rate ?? 0),
        ins: nerdInputCount,
        outs: nerdOutputCount,
        shortId: shortId(tx.txid),
      })
    : '';

  function brc20OpWord(op: string): string {
    return op;
  }
</script>

<div class="parcel-page">
  {#if loading}
    <div class="state-panel">
      <span class="spinner"></span>
      <p>{COPY.common.loading}</p>
    </div>
  {:else if error}
    <div class="state-panel">
      <h2>{COPY.parcel.errorTitle}</h2>
      <button class="btn" type="button" on:click={retry}>{COPY.parcel.retry}</button>
    </div>
  {:else if notFound || !tx || !classification || !details}
    <div class="state-panel">
      <h2>{COPY.parcel.txNotFoundTitle}</h2>
      <p>{notFoundId ? COPY.parcel.notFoundId : COPY.parcel.notFound}</p>
      <div class="btn-row">
        <a class="btn" href="#/">{COPY.common.backHome}</a>
        {#if !notFoundId && TXID_RE.test(txid)}
          <a class="btn secondary" href={`#/truck/${txid}`}>{COPY.parcel.lookAsTruck}</a>
        {/if}
        {#if !notFoundId}<button class="btn secondary" type="button" on:click={retry}>{COPY.parcel.retry}</button>{/if}
      </div>
    </div>
  {:else if recipient}
    <section class="recipient-hero" aria-labelledby="recipient-title">
      <div class="recipient-mark">
        <PostalMark size={84} happy={deliveredStepDone} nodTrigger={recipientNod} />
      </div>
      <div class="recipient-badge" bind:this={recipientBadgeEl} class:done={deliveredStepDone} class:waiting={!confirmed}>
        {recipientBadge}
      </div>
      <h1 id="recipient-title">{recipientSummary}</h1>
      {#if recipientFiatText}
        <p class="recipient-fiat">
          {priceCtx?.historical
            ? fillCopy(RECIPIENT_COPY.summaryFiatHistorical, { fiat: recipientFiatText, date: priceCtx.dateText })
            : fillCopy(RECIPIENT_COPY.summaryFiat, { fiat: recipientFiatText })}
        </p>
      {/if}
      <ol class="rail" aria-label={COPY.parcel.journeyTitle}>
        {#each [0, 1, 2, 3, 4, 5, 6] as stop}
          {@const current = Math.min(stamps, 6) === stop}
          <li class="journey-step" class:current class:done={stop <= stamps && confirmed} class:stamped={stop > 0 && stop <= stamps && confirmed}
            style={`--stamp-i:${stop}`}
            aria-current={current ? 'step' : undefined}>
            {#if current}
              <svg viewBox="0 0 48 30" aria-hidden="true" stroke="var(--ink)" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" fill="var(--orange)">
                <path d="M2 22V3h27v19Z" fill="var(--tier-normal-soft)"/>
                <path d="M29 22V7h8l7 9v6Z"/>
                <path d="M33 10h3l4 5h-7Z" fill="var(--sky-top)"/>
                <path d="M8 12h14m-4-4 4 4-4 4" fill="none"/>
                <circle cx="11" cy="23" r="4" fill="var(--paper-white)"/>
                <circle cx="37" cy="23" r="4" fill="var(--paper-white)"/>
              </svg>
            {/if}
            <span class="ring"><i class="stamp-ink" aria-hidden="true"></i></span>
            {#if stop === 0}
              <span>{COPY.parcel.journeyDepot}</span>
            {:else}
              <span class="wide">{String(stop).padStart(2, '0')}{stop === 6 ? ` ${c.settled}` : ''}</span>
              <span class="short">{stop}</span>
            {/if}
          </li>
        {/each}
      </ol>
      <div class="recipient-actions">
        {#if !$exampleMode}
          <button type="button" class="btn" disabled={pinFull} aria-pressed={pinned}
            on:click={() => tx && setPinned(tx.txid, !pinned)}>{pinned ? t.unpin : t.pin}</button>
        {/if}
        <button type="button" class="btn secondary" on:click={() => (cardModalOpen = true)}>
          {PARCEL_CARD_COPY.openButton}
        </button>
        <a class="btn secondary" href={`#/tx/${tx.txid}`}>{RECIPIENT_COPY.openFull}</a>
      </div>
      <p class="hint">{RECIPIENT_COPY.bannerNote}</p>
    </section>

    {#if !confirmed && queueDiag}
      <section class="queue-card" aria-labelledby="queue-title">
        <div class="queue-head">
          <h2 id="queue-title">{QUEUE_COPY.title}</h2>
          <div class="queue-pills">
            {#if queueSlotLabel}<span class="queue-pill primary">{queueSlotLabel}</span>{/if}
            {#if queueDiag.parcelsAhead != null}
              <span class="queue-pill">{fillCopy(QUEUE_COPY.parcelsAhead, { count: formatInt(queueDiag.parcelsAhead) })}</span>
            {/if}
          </div>
        </div>
        <p class="queue-line">{queueDiagnosisText}</p>

        {#if rbfReplacements.length > 0}
          <div class="queue-callout replaced" role="status">
            <strong>{QUEUE_COPY.replacedTitle}</strong>
            <p>{QUEUE_COPY.replacedBody}</p>
            <div class="queue-links">
              {#each rbfReplacements.slice(0, 3) as rid (rid)}
                <a class="btn small" href={`#/tx/${rid}?view=recipient`}>{fillCopy(QUEUE_COPY.replacedLink, { id: shortId(rid) })}</a>
              {/each}
            </div>
          </div>
        {:else if rbfLocal || hasSpendableOutput}
          <div class="queue-tips">
            {#if rbfLocal}
              <div class="queue-tip">
                <strong>{QUEUE_COPY.rbfTitle}</strong>
                <p>{QUEUE_COPY.rbfBody}</p>
              </div>
            {/if}
            {#if hasSpendableOutput}
              <div class="queue-tip">
                <strong>{QUEUE_COPY.cpfpTitle}</strong>
                <p>{QUEUE_COPY.cpfpBody}</p>
              </div>
            {/if}
          </div>
        {/if}
      </section>
    {/if}

    <details class="tech-details">
      <summary>{RECIPIENT_COPY.techDetails}</summary>
      <div class="tech-details-body">
        <ParcelPass {tx} {classification} {price} confirmations={stamps} expanded oncard={() => (cardModalOpen = true)} />
        <ParcelRoute {tx} {classification} {units} />
      </div>
    </details>
  {:else}
    <section aria-labelledby="journey-title">
      <div class="rail-title">
        <h1 id="journey-title">{fillCopy(COPY.parcel.title, { id: shortId(tx.txid) })}</h1>
        {#if deliveredStepDone}<strong>{COPY.parcel.stampsDelivered}</strong>{/if}
      </div>
      <ol class="rail" aria-label={COPY.parcel.journeyTitle}>
        {#each [0, 1, 2, 3, 4, 5, 6] as stop}
          {@const current = Math.min(stamps, 6) === stop}
          <li class="journey-step" class:current class:done={stop <= stamps && confirmed} class:stamped={stop > 0 && stop <= stamps && confirmed}
            style={`--stamp-i:${stop}`}
            aria-current={current ? 'step' : undefined}>
            {#if current}
              <svg viewBox="0 0 48 30" aria-hidden="true" stroke="var(--ink)" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" fill="var(--orange)">
                <path d="M2 22V3h27v19Z" fill="var(--tier-normal-soft)"/>
                <path d="M29 22V7h8l7 9v6Z"/>
                <path d="M33 10h3l4 5h-7Z" fill="var(--sky-top)"/>
                <path d="M8 12h14m-4-4 4 4-4 4" fill="none"/>
                <circle cx="11" cy="23" r="4" fill="var(--paper-white)"/>
                <circle cx="37" cy="23" r="4" fill="var(--paper-white)"/>
              </svg>
            {/if}
            <span class="ring"><i class="stamp-ink" aria-hidden="true"></i></span>
            {#if stop === 0}
              <span>{COPY.parcel.journeyDepot}</span>
            {:else}
              <span class="wide">{String(stop).padStart(2, '0')}{stop === 6 ? ` ${c.settled}` : ''}</span>
              <span class="short">{stop}</span>
            {/if}
          </li>
        {/each}
      </ol>
      <p class="journey-note" style="margin-top:8px">
        {#if !confirmed}
          {COPY.parcel.journeyWaiting}
          {#if estimate}
            {' '}{t.estimate[estimate]} {t.estimateNote}
          {/if}
        {:else if deliveredStepDone}
          {COPY.parcel.journeyDeliveredText}
        {:else}
          {fillCopy(COPY.parcel.journeyLoadedText, { left: leftForDelivery })}
        {/if}
      </p>
      {#if !$exampleMode && !deliveredStepDone}
        <p class="hint" role="status">
          {#if $tracking.offline}{t.offline}
          {:else if reading?.error}{t[reading.error]}
          {:else if !confirmed}{t.watching}{/if}
        </p>
        {#if !confirmed}<TrackingAlerts />{/if}
      {/if}
    </section>

    {#if !confirmed && queueDiag}
      <section class="queue-card" aria-labelledby="queue-title">
        <div class="queue-head">
          <h2 id="queue-title">{QUEUE_COPY.title}</h2>
          <div class="queue-pills">
            {#if queueSlotLabel}<span class="queue-pill primary">{queueSlotLabel}</span>{/if}
            {#if queueDiag.parcelsAhead != null}
              <span class="queue-pill">{fillCopy(QUEUE_COPY.parcelsAhead, { count: formatInt(queueDiag.parcelsAhead) })}</span>
            {/if}
          </div>
        </div>
        <p class="queue-line">{queueDiagnosisText}</p>

        {#if rbfReplacements.length > 0}
          <div class="queue-callout replaced" role="status">
            <strong>{QUEUE_COPY.replacedTitle}</strong>
            <p>{QUEUE_COPY.replacedBody}</p>
            <div class="queue-links">
              {#each rbfReplacements.slice(0, 3) as rid (rid)}
                <a class="btn small" href={`#/tx/${rid}`}>{fillCopy(QUEUE_COPY.replacedLink, { id: shortId(rid) })}</a>
              {/each}
            </div>
          </div>
        {:else if rbfLocal || hasSpendableOutput}
          <div class="queue-tips">
            {#if rbfLocal}
              <div class="queue-tip">
                <strong>{QUEUE_COPY.rbfTitle}</strong>
                <p>{QUEUE_COPY.rbfBody}</p>
              </div>
            {/if}
            {#if hasSpendableOutput}
              <div class="queue-tip">
                <strong>{QUEUE_COPY.cpfpTitle}</strong>
                <p>{QUEUE_COPY.cpfpBody}</p>
              </div>
            {/if}
          </div>
        {/if}
      </section>
    {/if}

    <ParcelPass {tx} {classification} {price} confirmations={stamps} expanded oncard={() => (cardModalOpen = true)}>
      {#if historicalLine || noPriceLine}
        <p class="price-note">{historicalLine || noPriceLine}</p>
      {/if}
      {#if classification.badges.length > 0}
        <BadgePills badges={classification.badges} />
      {/if}
      {#if isTokenKind(classification.kind)}
        <p class="parcel-fixed-line">{COPY.parcel.tokenPrivacyLine}</p>
      {/if}
      {#if classification.kind === 'batch' && batchRecipients.length > 0}
        <div style="margin-top:12px">
          <button class="btn secondary small" type="button" on:click={() => (showBatchRecipients = !showBatchRecipients)}>
            {showBatchRecipients ? COPY.parcel.batchRecipientsHide : COPY.parcel.batchRecipientsButton}
          </button>
          {#if showBatchRecipients}
            <div class="recipient-chips">
              <strong style="font-size:14px">{COPY.parcel.batchRecipientsTitle}</strong>
              {#each batchRecipients as r (r.index)}
                <div class="recipient-chip">
                  {#if r.address}
                    <a class="mono" href={`#/address/${r.address}`}>{r.address}</a>
                  {:else}
                    <code>{COPY.parcel.customOutput}</code>
                  {/if}
                  <strong>{formatAmount(r.value, units)}</strong>
                </div>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    </ParcelPass>

    <ParcelRoute {tx} {classification} {units} />
    {#if !confirmed && (rbfLocal || rbfReplaces.length > 0 || rbfReplacements.length > 0)}
      <div class="rbf-note">
        {#if rbfLocal}<p>{COPY.parcel.rbfNote}</p>{/if}
        {#if rbfReplaces.length > 0}
          <p>{COPY.parcel.rbfReplaces}
            {#each rbfReplaces.slice(0, 3) as rid (rid)}<a class="mono" href={`#/tx/${rid}`}>{shortId(rid)}</a>{' '}{/each}
          </p>
        {/if}
        {#if rbfReplacements.length > 0}
          <p>{COPY.parcel.rbfReplacements}
            {#each rbfReplacements.slice(0, 3) as rid (rid)}<a class="mono" href={`#/tx/${rid}`}>{shortId(rid)}</a>{' '}{/each}
          </p>
        {/if}
      </div>
    {/if}

    <section class="change-note" aria-labelledby="change-title">
      <h3 id="change-title">{COPY.parcel.changeTitle}</h3>
      <p>{COPY.parcel.changeWords[classification.change.confidence]}</p>
      <p>{COPY.parcel.changeReasons[classification.change.confidence]}</p>
      <p class="hint">{COPY.parcel.changeAlwaysGuess}</p>
    </section>

    <Learn {tx} target={$tracking.offline || reading?.error ? null : $tracking.fees?.halfHourFee ?? null} />

    {#if details.inscription && explanation}
      <section class="detail-panel" aria-labelledby="inscription-title">
        <h3 id="inscription-title">{COPY.parcel.inscriptionTitle}</h3>
        <dl class="kv-list">
          <dt>{COPY.parcel.inscriptionType.split(':')[0]}</dt>
          <dd>{explanation.shownType}</dd>
          <dt>{COPY.parcel.inscriptionSize.split(':')[0]}</dt>
          <dd>{formatBytes(explanation.size)}</dd>
        </dl>
        {#if explanation.mode === 'image'}
          <button class="btn secondary small" type="button" on:click={togglePicture}>
            {showPicture ? COPY.parcel.hidePicture : COPY.parcel.showPicture}
          </button>
          {#if showPicture && imageUrl}
            <div class="inscription-preview">
              <img src={imageUrl} alt={COPY.parcel.inscriptionImageAlt} width="260" height="260" />
            </div>
          {/if}
        {:else if explanation.mode === 'text'}
          <button class="btn secondary small" type="button" on:click={() => (showInscriptionText = !showInscriptionText)}>
            {showInscriptionText ? COPY.parcel.hideText : COPY.parcel.showText}
          </button>
          {#if showInscriptionText}
            <pre class="text-preview">{textPreview}</pre>
          {/if}
        {:else}
          <p class="hint">{explanation.text}</p>
        {/if}
        <p class="hint" style="margin-top:10px">{COPY.parcel.inscriptionPreviewNote}</p>
      </section>
    {/if}

    {#if details.brc20}
      <section class="detail-panel" aria-labelledby="brc20-title">
        <h3 id="brc20-title">{COPY.parcel.brc20Title}</h3>
        <dl class="kv-list">
          <dt>{COPY.parcel.brc20Op}</dt>
          <dd>{brc20OpWord(details.brc20.op)}</dd>
          <dt>{COPY.parcel.brc20Ticker}</dt>
          <dd class="mono">{details.brc20.ticker}</dd>
          {#if details.brc20.raw.amt != null}
            <dt>{COPY.parcel.brc20Amount}</dt>
            <dd class="mono">{String(details.brc20.raw.amt)}</dd>
          {/if}
        </dl>
        <p class="hint">{COPY.parcel.brc20Note}</p>
      </section>
    {/if}

    {#if details.runes}
      <section class="detail-panel" aria-labelledby="runes-title">
        <h3 id="runes-title">{COPY.parcel.runesTitle}</h3>
        <dl class="kv-list">
          <dt>{COPY.parcel.runesAction}</dt>
          <dd>
            {details.runes.action === 'create'
              ? COPY.parcel.runesActionCreate
              : details.runes.action === 'claim'
                ? COPY.parcel.runesActionClaim
                : COPY.parcel.runesActionMove}
          </dd>
          {#if details.runes.name}
            <dt>{COPY.parcel.runesNameLabel}</dt>
            <dd class="mono">{details.runes.name}</dd>
          {/if}
        </dl>
        <p class="hint">{COPY.parcel.runesNote}</p>
      </section>
    {/if}

    {#if classification.kind === 'note' || classification.badges.includes('note')}
      <section class="detail-panel" aria-labelledby="note-title">
        <h3 id="note-title">{COPY.parcel.noteTitle}</h3>
        {#if details.noteText != null}
          <button class="btn secondary small" type="button" on:click={() => (showNote = !showNote)}>
            {showNote ? COPY.parcel.hideNote : COPY.parcel.showNote}
          </button>
          {#if showNote}
            <pre class="note-text">{details.noteText}</pre>
          {/if}
        {:else}
          <p class="hint">{COPY.parcel.noteInvalid}</p>
        {/if}
      </section>
    {/if}

    {#if showLightningCheck || showReuseCheck}
      <section aria-labelledby="checks-title">
        <div class="card-head" style="margin-bottom:10px">
          <h2 id="checks-title" style="font-size:21px">{COPY.parcel.checksTitle}</h2>
        </div>
        <div class="checks-grid">
          {#if showLightningCheck}
            <div class="check-panel">
              <h3>{COPY.parcel.lightningOpenTitle}</h3>
              <p>{COPY.parcel.lightningOpenNote}</p>
              <button class="btn secondary small" type="button" on:click={runLightningCheck} disabled={lightningState === 'loading'}>
                {lightningState === 'loading' ? COPY.parcel.checking : COPY.parcel.lightningOpenButton}
              </button>
              {#if lightningState === 'done'}
                <p class="check-result">
                  {#if lightningFound}
                    {COPY.parcel.lightningOpenResult}
                    {#if lightningForceClose}{' '}{COPY.parcel.lightningOpenForceClose}{/if}
                  {:else}
                    {COPY.parcel.lightningOpenNone}
                  {/if}
                </p>
              {:else if lightningState === 'error'}
                <p class="check-result">{COPY.parcel.lightningOpenError}</p>
              {/if}
            </div>
          {/if}

          {#if showReuseCheck}
            <div class="check-panel">
              <h3>{COPY.parcel.reuseResultTitle}</h3>
              <p>{COPY.parcel.reuseNote}</p>
              <button class="btn secondary small" type="button" on:click={runReuseCheck} disabled={reuseState === 'loading'}>
                {reuseState === 'loading' ? COPY.parcel.checking : COPY.parcel.reuseButton}
              </button>
              {#if reuseState === 'done'}
                {#if reuseHits.length === 0}
                  <p class="check-result">{COPY.parcel.reuseNone}</p>
                {:else}
                  {#each reuseHits as hit, i (i)}
                    <div class="lesson-card" style="margin-top:10px">
                      <h3>{COPY.parcel.reuseLessonTitle}</h3>
                      <p>{fillCopy(COPY.parcel.reuseLessonBody, { n: hit.fundedTxoCount })}</p>
                    </div>
                  {/each}
                {/if}
                {#if reusableAddresses.length > reuseChecked || reuseChecked < 4}
                  <p class="hint" style="margin-top:8px">{fillCopy(COPY.parcel.reuseMore, { count: reuseChecked })}</p>
                {/if}
              {:else if reuseState === 'error'}
                <p class="check-result">{COPY.parcel.reuseError}</p>
              {/if}
            </div>
          {/if}
        </div>
      </section>
    {/if}

    {#key tx.txid}
      <details class="nerd-box" open={nerd}>
        <summary>{COPY.parcel.nerdTitle}</summary>
        {#if nerdLine}<p class="nerd-line">{nerdLine}</p>{/if}
        <p class="nerd-line" style="margin-top:0">{nerdSentence}</p>
        <h4>{COPY.parcel.nerdIds}</h4>
        <p class="nerd-txid">{COPY.parcel.nerdTxid}: {tx.txid}</p>
        <dl class="kv-list">
          {#if blockHash}
            <dt>{COPY.parcel.nerdBlockHash}</dt>
            <dd class="mono">{blockHash}</dd>
          {/if}
          {#if blockHeight != null}
            <dt>{COPY.parcel.nerdBlockHeight}</dt>
            <dd>{formatInt(blockHeight)}</dd>
          {/if}
          <dt>{COPY.parcel.nerdWeight}</dt>
          <dd>{formatInt(tx.weight)}</dd>
          <dt>{COPY.parcel.nerdVsize}</dt>
          <dd>{formatInt(nerdVsize)}</dd>
          <dt>{COPY.parcel.nerdFeeSats}</dt>
          <dd>{formatInt(details.fee)}</dd>
          <dt>{COPY.parcel.nerdFeeRate}</dt>
          <dd>{formatRate(details.rate)} {COPY.common.satPerVb}</dd>
          <dt>{COPY.parcel.nerdLocktime}</dt>
          <dd>{formatInt(tx.locktime)}</dd>
          <dt>{COPY.parcel.nerdVersion}</dt>
          <dd>{tx.version != null ? formatInt(tx.version) : COPY.parcel.unknownValue}</dd>
          <dt>{COPY.parcel.nerdInputCount}</dt>
          <dd>{nerdInputCount}</dd>
          <dt>{COPY.parcel.nerdOutputCount}</dt>
          <dd>{nerdOutputCount}</dd>
          <dt>{COPY.parcel.nerdAddresses}</dt>
          <dd>{nerdAddressCount}</dd>
        </dl>

        <h4>{COPY.parcel.nerdInputs}</h4>
        <ul class="nerd-io-list">
          {#each tx.vin as vin, i (i)}
            <li>
              {fillCopy(COPY.parcel.nerdInputLead, { n: i + 1 })}
              {#if vin.is_coinbase}
                {COPY.parcel.coinbaseInput}
              {:else if vin.prevout?.scriptpubkey_address}
                <a class="mono" href={`#/address/${vin.prevout.scriptpubkey_address}`}>{vin.prevout.scriptpubkey_address}</a>
              {:else}
                {COPY.parcel.customOutput}
              {/if}
              {#if vin.prevout}
                · {scriptTypeOf(vin.prevout)} · {formatAmount(vin.prevout.value, units)}
              {/if}
            </li>
          {/each}
        </ul>

        <h4>{COPY.parcel.nerdOutputs}</h4>
        <ul class="nerd-io-list">
          {#each tx.vout as out, i (i)}
            <li>
              {fillCopy(COPY.parcel.nerdOutputLead, { n: i + 1 })}
              {#if out.scriptpubkey_address}
                <a class="mono" href={`#/address/${out.scriptpubkey_address}`}>{out.scriptpubkey_address}</a>
              {:else}
                {COPY.parcel.customOutput}
              {/if}
              · {scriptTypeOf(out)} · {formatAmount(out.value, units)}
            </li>
          {/each}
        </ul>
      </details>
    {/key}
  {/if}

  {#if cardModalOpen && tx && details}
    <ParcelCardModal
      amountText={formatAmount(details.amountSent, units)}
      fiatText={recipientFiatText}
      feeText={formatSats(details.fee)}
      rateText={rateUnit(details.rate)}
      truckHeight={blockHeight}
      dateText={cardDateText}
      {stamps}
      txid={tx.txid}
      onclose={() => (cardModalOpen = false)}
    />
  {/if}
</div>

<style>
  .parcel-page { display: flex; flex-direction: column; gap: 22px; max-width: 1100px; margin: 0 auto; }
  .price-note { background: none; border: 0; padding: 0; box-shadow: none; }
  .rail-title { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; }
  h1 { margin: 0; font-size: clamp(21px, 3vw, 34px); overflow-wrap: anywhere; }
  .rail-title strong {
    border-radius: 20px;
    padding: 4px 12px;
    background: var(--stamp-green);
    color: var(--paper-white);
    font-size: 12px;
    text-transform: uppercase;
    letter-spacing: .06em;
  }
  .rail { display: grid; grid-template-columns: repeat(7, 1fr); list-style: none; margin: 0; padding: 42px 0 8px; }
  .rail .journey-step {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 7px;
    align-items: center;
    min-width: 0;
    padding: 0;
    background: none;
    border: none;
    box-shadow: none;
    color: var(--ink-soft);
    font: 700 clamp(11px, 1.5vw, 14px) var(--font-mono);
    text-transform: uppercase;
  }
  .rail li + li::before {
    content: '';
    position: absolute;
    width: calc(100% - 18px);
    right: calc(50% + 9px);
    top: 8px;
    border-top: 2px dashed var(--rule-strong);
  }
  .rail li.done::before { border-top: 2px solid var(--stamp-green); }
  .rail svg { position: absolute; bottom: calc(100% + 2px); width: min(48px, 100%); }
  .ring {
    width: 18px;
    height: 18px;
    background: var(--paper-card);
    border: 2px solid var(--ink-muted);
    border-radius: 50%;
    box-shadow: inset 0 0 0 2px var(--paper-card);
  }
  .ring { position: relative; }
  .stamp-ink {
    position: absolute;
    inset: -5px;
    border-radius: 50%;
    border: 2px solid var(--terracotta);
    opacity: 0;
    pointer-events: none;
  }
  .done .ring { background: var(--stamp-green); border-color: var(--stamp-green); }
  .stamped .ring {
    animation: rail-stamp 0.52s cubic-bezier(0.22, 1.35, 0.36, 1) calc(var(--stamp-i, 1) * 55ms) both;
  }
  .stamped .stamp-ink {
    animation: rail-ink 0.6s var(--ease-out) calc(var(--stamp-i, 1) * 55ms + 160ms) both;
  }
  @keyframes rail-stamp {
    0% { transform: translateY(-22px) scale(1.9) rotate(-14deg); opacity: 0; }
    55% { transform: translateY(2px) scale(0.9) rotate(3deg); opacity: 1; }
    78% { transform: translateY(-1px) scale(1.06) rotate(-1.5deg); }
    100% { transform: translateY(0) scale(1) rotate(0); opacity: 1; }
  }
  @keyframes rail-ink {
    0% { transform: scale(0.6); opacity: 0.7; }
    100% { transform: scale(1.65); opacity: 0; }
  }
  .recipient-mark {
    display: flex;
    justify-content: center;
    margin-bottom: -4px;
  }
  .recipient-badge { position: relative; }
  @media (prefers-reduced-motion: reduce) {
    .stamped .ring, .stamped .stamp-ink { animation: none; }
  }
  .current .ring { outline: 2px solid var(--orange); outline-offset: 2px; }
  .short { display: none; }
  .journey-note { text-align: center; }
  .nerd-box { border-block: 1px solid var(--rule-strong); background: transparent; overflow-wrap: anywhere; }
  summary { font: 700 21px var(--font-head); cursor: pointer; }
  @media (width < 640px) {
    .wide { display: none; }
    .short { display: inline; }
  }

  .queue-card {
    background: var(--paper-card);
    border: 1.5px solid var(--ink);
    border-radius: 14px;
    padding: 18px 20px;
    box-shadow: var(--shadow-xs);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .queue-head {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .queue-head h2 {
    margin: 0;
    font: 700 20px/1.2 var(--font-head);
  }
  .queue-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .queue-pill {
    font: 650 13px var(--font-mono);
    padding: 4px 10px;
    border-radius: 999px;
    border: 1.5px solid var(--rule-strong);
    background: var(--paper-white);
    color: var(--ink);
  }
  .queue-pill.primary {
    background: var(--tier-normal-soft);
    border-color: var(--ink);
  }
  .queue-line {
    margin: 0;
    font-size: 16px;
    line-height: 1.45;
    color: var(--ink);
  }
  .queue-callout.replaced {
    background: var(--tier-rushed-soft);
    border: 1.5px solid var(--tier-rushed);
    border-radius: 10px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .queue-callout.replaced p { margin: 0; font-size: 14px; }
  .queue-links { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
  .queue-tips {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 12px;
  }
  .queue-tip {
    background: var(--paper-white);
    border: 1px solid var(--rule-strong);
    border-radius: 10px;
    padding: 12px 14px;
  }
  .queue-tip strong { display: block; margin-bottom: 4px; font-size: 14px; }
  .queue-tip p { margin: 0; font-size: 14px; line-height: 1.45; color: var(--ink-soft); }

  .recipient-hero {
    background: var(--paper-card);
    border: 1.5px solid var(--ink);
    border-radius: 16px;
    padding: 26px clamp(18px, 3vw, 32px);
    box-shadow: var(--shadow-xs);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
  }
  .recipient-hero .rail { width: 100%; }
  .recipient-badge {
    display: inline-flex;
    align-items: center;
    padding: 6px 14px;
    border-radius: 999px;
    font: 700 13px var(--font-mono);
    text-transform: uppercase;
    letter-spacing: 0.05em;
    background: var(--orange);
    color: var(--paper-white);
    border: 1.5px solid var(--ink);
  }
  .recipient-badge.done { background: var(--stamp-green); }
  .recipient-badge.waiting { background: var(--paper-deep); color: var(--ink); }
  .recipient-fiat { margin: -4px 0 0; font-size: 16px; color: var(--ink-soft); font-weight: 600; }
  .recipient-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
    margin-top: 4px;
  }
  .tech-details {
    background: var(--paper-card);
    border: 1.5px solid var(--rule-strong);
    border-radius: 14px;
    padding: 14px 18px;
  }
  .tech-details-body {
    display: flex;
    flex-direction: column;
    gap: 18px;
    margin-top: 16px;
  }
</style>
