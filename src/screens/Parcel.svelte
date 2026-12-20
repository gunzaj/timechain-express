<script lang="ts">
  import { onDestroy } from 'svelte';
  import { COPY, fillCopy } from '../lib/copy';
  import type { Units } from '../lib/config';
  import { classifyTx, nerdSentenceLine, type BlockCtx, type Classification } from '../lib/classify';
  import { isNotFound } from '../lib/data';
  import {
    amountParts,
    feeValueText,
    formatAmount,
    formatBytes,
    formatFiat,
    formatInt,
    formatRate,
    shortId,
  } from '../lib/format';
  import { live } from '../lib/live';
  import { resolvePrice, type PriceContext } from '../lib/price';
  import { defaultTimezone } from '../lib/router';
  import { is2of2P2WSH, isReplaceable } from '../lib/script';
  import { exampleMode, getSource, settings } from '../lib/store';
  import { TYPES_BY_ID } from '../lib/typesTable';
  import type { AddressStats, RbfInfo, Tx, TxStatus } from '../lib/types';
  import {
    estimateInclusion, focusedParcel, pinLimit, pins, setPinned, stampCount, storageFailed, tracking,
  } from '../lib/tracking';
  import { trackingCopy as t } from '../lib/trackingCopy';
  import { isTokenKind, summaryToCtx } from '../lib/view';

  import BadgePills from '../components/BadgePills.svelte';
  import Learn from '../components/Learn.svelte';
  import Icon from '../components/Icon.svelte';
  import Sentence from '../components/Sentence.svelte';
  import StampDots from '../components/StampDots.svelte';
  import Sticker from '../components/Sticker.svelte';
  import TrackingAlerts from '../components/TrackingAlerts.svelte';

  export let txid: string;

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
  let txTz = defaultTimezone();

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

  let idCopied = false;
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  async function copyTxid() {
    if (!tx) return;
    try {
      await navigator.clipboard.writeText(tx.txid);
      idCopied = true;
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        idCopied = false;
        copyTimer = null;
      }, 2000);
    } catch {
      // Clipboard unavailable in restricted context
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
    if (imageUrl) {
      URL.revokeObjectURL(imageUrl);
      imageUrl = null;
    }
  }

  onDestroy(() => {
    loadSeq += 1;
    focusedParcel.set(null);
    if (imageUrl) URL.revokeObjectURL(imageUrl);
    if (copyTimer) clearTimeout(copyTimer);
  });

  // -------------------------------------------------------------------------
  // derived display values
  // -------------------------------------------------------------------------

  $: confirmed = !!tx?.status?.confirmed;
  $: blockHeight = tx?.status?.block_height ?? null;
  $: blockHash = tx?.status?.block_hash ?? '';
  $: price = priceCtx?.price ?? null;
  $: typeDef = classification ? TYPES_BY_ID[classification.kind] ?? TYPES_BY_ID.unknown : null;
  $: typeName = typeDef?.name ?? COPY.types.unknown.name;
  $: nerdLine = classification && tx && nerd ? nerdSentenceLine(classification, tx) : '';

  $: liveTip = $liveState.tip?.height ?? null;
  $: effectiveTip = liveTip != null && (tipHeight == null || liveTip > tipHeight) ? liveTip : tipHeight;
  $: stamps = stampCount(tx?.status, effectiveTip);
  $: stampStatus = !confirmed
    ? COPY.parcel.stampsWaiting
    : stamps >= 6
      ? COPY.parcel.stampsDelivered
      : COPY.parcel.stampsLoaded;
  $: leftForDelivery = Math.max(0, 6 - stamps);

  $: loadedStepDone = confirmed;
  $: deliveredStepDone = confirmed && stamps >= 6;
  $: pinned = $pins.includes(txid);
  $: pinFull = !pinned && $pins.length >= pinLimit;

  $: details = classification?.details;
  $: estimate = details && !$exampleMode && !$tracking.offline && !reading?.error
    ? estimateInclusion(details.rate, $tracking.fees) : null;
  $: amountText = details ? formatAmount(details.amountSent, units) : '';
  $: amountEuroSub = details ? amountParts(details.amountSent, units, price).sub ?? '' : '';
  $: feeText = details ? feeValueText(details.fee, price, units) : '';
  $: changeKnown = classification ? classification.change.index != null : false;
  $: changeText = details && changeKnown ? formatAmount(classification?.change.amount ?? 0, units) : '—';
  $: changeConfWord = classification ? COPY.change.confidence[classification.change.confidence] : '';

  $: historicalLine =
    priceCtx?.historical && priceCtx.price != null
      ? fillCopy(COPY.parcel.historicalLine, { price: formatFiat(priceCtx.price), date: priceCtx.dateText })
      : '';
  $: noPriceLine = priceCtx?.noPrice ? fillCopy(COPY.parcel.noPriceLine, { date: priceCtx.dateText }) : '';

  $: rbfLocal = tx ? isReplaceable(tx) : false;
  $: rbfReplaces = rbfInfo?.replaces ?? [];
  $: rbfReplacements = rbfInfo?.replacements ?? [];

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
  {#if tx && blockHeight != null}
    <div class="parcel-top">
      <a class="back-link" href={`#/truck/${blockHeight}`}>
        <Icon name="chevronLeft" size={16} /> {fillCopy(COPY.parcel.backToTruck, { height: formatInt(blockHeight) })}
      </a>
    </div>
  {/if}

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
  {:else}
    <div class="parcel-top">
      <h1 style="margin:0">{fillCopy(COPY.parcel.title, { id: shortId(tx.txid) })}</h1>
      <div class="parcel-actions">
        <button class="btn secondary small" type="button" on:click={copyTxid}>
          <Icon name={idCopied ? 'check' : 'copy'} size={15} /> {idCopied ? COPY.common.copied : COPY.common.copyId}
        </button>
        {#if !$exampleMode}
          <button class="btn secondary small" type="button" disabled={pinFull}
            aria-pressed={pinned} on:click={() => setPinned(txid, !pinned)}>{pinned ? t.unpin : t.pin}</button>
        {/if}
      </div>
    </div>
    {#if !$exampleMode}
      <p class="hint pin-note">{t.privacy}</p>
      {#if pinFull || $storageFailed}<p class="hint" role="status">{pinFull ? t.limit : t.storage}</p>{/if}
    {/if}

    <div class="parcel-top">
      <span class="parcel-type">
        <Sticker kind={classification.kind} size={22} title={typeName} />
        <span class="parcel-type-name">{typeName}</span>
      </span>
      <span class="confidence-pill {classification.typeConf}">{COPY.parcel.confidence[classification.typeConf]}</span>
    </div>

    <section class="parcel-sentence-card" aria-label={typeName}>
      <Sentence segments={classification.segments} big {nerd} {nerdLine} />
      {#if classification.badges.length > 0}
        <div style="margin-top:14px"><BadgePills badges={classification.badges} /></div>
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
    </section>

    {#if historicalLine}
      <p class="price-note">{historicalLine}</p>
    {:else if noPriceLine}
      <p class="price-note">{noPriceLine}</p>
    {/if}

    <div class="tile-grid">
      <div class="tile tile-amount">
        <span class="tile-label">{COPY.parcel.tilesAmount}</span>
        <span class="tile-value">{amountText}</span>
        {#if amountEuroSub}<span class="tile-sub">{amountEuroSub}</span>{/if}
        <span class="tile-sub">{COPY.parcel.tileAmountSub}</span>
      </div>
      <div class="tile tile-fee">
        <span class="tile-label">{COPY.parcel.tilesFee}</span>
        <span class="tile-value">{feeText}</span>
        <span class="tile-sub">
          {fillCopy(COPY.parcel.tileFeeSub, { sats: formatInt(details.fee), rate: formatRate(details.rate) })}
        </span>
      </div>
      <div class="tile tile-recipients">
        <span class="tile-label">{COPY.parcel.tilesRecipients}</span>
        <span class="tile-value">{fillCopy(COPY.parcel.tileRecipientsCount, { count: formatInt(details.recipients) })}</span>
        <span class="tile-sub">{COPY.parcel.tileRecipientsSub}</span>
        {#if details.customRecipient}<span class="tile-sub">{COPY.parcel.tileRecipientsCustom}</span>{/if}
      </div>
      <div class="tile tile-change">
        <span class="tile-label">{COPY.parcel.tilesChange}</span>
        <span class="tile-value">{changeText}</span>
        <span class="tile-sub">
          {classification.change.confidence === 'none'
            ? COPY.parcel.tileChangeNone
            : fillCopy(COPY.parcel.tileChangeSub, { confidence: changeConfWord })}
        </span>
      </div>
    </div>

    <Learn {tx} target={$tracking.offline || reading?.error ? null : $tracking.fees?.halfHourFee ?? null} />

    <section class="stamp-box" class:delivered={stamps >= 6} aria-labelledby="stamps-title">
      <div class="stamp-box-left">
        <h3 id="stamps-title">{COPY.parcel.stampsTitle}</h3>
        <p class="hint">{COPY.parcel.stampsExplainer}</p>
      </div>
      <div class="stamp-box-right" aria-live="polite">
        <StampDots {stamps} />
        <strong class="stamp-status">{stampStatus}</strong>
      </div>
    </section>

    <section aria-labelledby="journey-title">
      <div class="card-head" style="margin-bottom:8px">
        <h2 id="journey-title" style="font-size:19px">{COPY.parcel.journeyTitle}</h2>
      </div>
      <div class="journey">
        <div class="journey-step" class:done={confirmed} class:current={!confirmed}>
          <span class="journey-dot">{confirmed ? '✓' : '1'}</span>
          <span class="journey-name">{COPY.parcel.journeyDepot}</span>
        </div>
        <div class="journey-step" class:done={loadedStepDone} class:current={loadedStepDone && !deliveredStepDone}>
          <span class="journey-dot">{loadedStepDone ? '✓' : '2'}</span>
          <span class="journey-name">{COPY.parcel.journeyLoaded}</span>
        </div>
        <div class="journey-step" class:done={deliveredStepDone}>
          <span class="journey-dot">{deliveredStepDone ? '✓' : '3'}</span>
          <span class="journey-name">{COPY.parcel.journeyDelivered}</span>
        </div>
      </div>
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

    {#if nerd}
      <section class="nerd-box" aria-labelledby="nerd-title">
        <h3 id="nerd-title">{COPY.parcel.nerdTitle}</h3>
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
              · {vin.prevout ? formatAmount(vin.prevout.value, units) : COPY.parcel.unknownValue}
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
              · {formatAmount(out.value, units)}
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  {/if}
</div>

<style>
  .pin-note { margin: 0; }
</style>
