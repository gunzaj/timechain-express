<script lang="ts">
  import { onDestroy } from 'svelte';
  import { prefersReducedMotion } from '../lib/motionClock';
  import { COPY, fillCopy, parcelPassCopy as c } from '../lib/copy';
  import { classifyTx, type Classification } from '../lib/classify';
  import {
    feeFiat, formatAmount, formatDateTimeLocal, formatInt, formatSats, formatUtcStamp,
    rateUnit, satsToFiat, shortId,
  } from '../lib/format';
  import { live } from '../lib/live';
  import { tierFor } from '../lib/market';
  import { buildParcelShareUrl, defaultTimezone } from '../lib/router';
  import { isReplaceable } from '../lib/script';
  import { currentMarket, exampleMode, settings } from '../lib/store';
  import { pinLimit, pins, setPinned, storageFailed } from '../lib/tracking';
  import { trackingCopy as t } from '../lib/trackingCopy';
  import type { Tx } from '../lib/types';
  import Icon from './Icon.svelte';
  import ParcelIcon from './ParcelIcon.svelte';
  import Sentence from './Sentence.svelte';

  export let tx: Tx;
  export let confirmations: number;
  export let expanded = false;
  export let classification: Classification | undefined = undefined;
  export let price: number | null | undefined = undefined;
  export let oncard: (() => void) | undefined = undefined;

  const liveState = live.state;
  const zone = defaultTimezone();
  $: quote = price === undefined ? $liveState.price : price;
  $: result = classification ?? classifyTx(tx, { units: $settings.units, price: quote });
  $: details = result.details;
  $: tier = tierFor(details.rate, $currentMarket);
  $: count = Math.min(6, Math.max(0, confirmations));
  $: height = tx.status?.block_height;
  $: time = tx.status?.block_time;
  $: pinned = $pins.includes(tx.txid);
  $: full = !pinned && $pins.length >= pinLimit;
  $: specs = [
    { label: COPY.parcel.tilesAmount, value: formatAmount(details.amountSent, $settings.units), fiat: satsToFiat(details.amountSent, quote) },
    { label: c.fee, value: formatSats(details.fee), fiat: satsToFiat(details.fee, quote) },
    { label: c.rate, value: rateUnit(details.rate) },
    { label: c.size, value: fillCopy(c.vbytes, { size: formatInt(details.vsize) }) },
  ];

  let copied = '';
  let timer: ReturnType<typeof setTimeout>;
  let stampEl: HTMLDivElement;
  let landed = false;
  let lastCount = -1;
  let lastTxid = '';
  let landTimer: ReturnType<typeof setTimeout>;
  let stopBurst: (() => void) | null = null;

  $: if (tx.txid !== lastTxid) {
    lastTxid = tx.txid;
    lastCount = -1;
    landed = false;
    stopBurst?.();
    stopBurst = null;
  }

  $: if (expanded && stampEl && count !== lastCount) {
    const prev = lastCount;
    lastCount = count;
    if (count > 0 && (prev >= 0 || count === 6) && !prefersReducedMotion()) {
      landed = false;
      clearTimeout(landTimer);
      requestAnimationFrame(() => {
        landed = true;
        landTimer = setTimeout(() => { landed = false; }, 680);
      });
    }
    if (count === 6 && !prefersReducedMotion()) {
      const id = tx.txid;
      const el = stampEl;
      setTimeout(() => {
        if (tx.txid !== id || !el) return;
        void import('../lib/confettiBurst').then(({ fireDeliveryBurst }) => {
          if (tx.txid !== id || !el) return;
          stopBurst = fireDeliveryBurst(el, id);
        });
      }, 240);
    }
  }

  onDestroy(() => {
    clearTimeout(timer);
    clearTimeout(landTimer);
    stopBurst?.();
  });
  async function copy(target: 'id' | 'link' | 'recipient') {
    const id = tx.txid;
    try {
      const value = target === 'id'
        ? id
        : buildParcelShareUrl(id, location.href, target === 'recipient');
      await navigator.clipboard.writeText(value);
      copied = target + id;
    } catch {
      copied = 'error' + id;
    }
    clearTimeout(timer);
    timer = setTimeout(() => copied = '', 2400);
  }
</script>

<article class="parcel-pass" class:expanded aria-label={c.title}>
  <div class="body">
    <div class="heading">
      <ParcelIcon size={40} />
      <strong class="badge">{COPY.types[result.kind].name}</strong>
      {#if expanded}
        <span class="confidence">{COPY.parcel.confidence[result.typeConf]}</span>
        {#if isReplaceable(tx)}<strong class="badge" title={COPY.parcel.rbfNote}>{c.replaceable}</strong>{/if}
      {/if}
      <div class="id">
        <span class="mono">{expanded ? tx.txid : shortId(tx.txid)}</span>
        <button type="button" on:click={() => copy('id')} title={COPY.common.copyId}
          aria-label={copied === 'id' + tx.txid ? COPY.common.copied : COPY.common.copyId}>
          <Icon name={copied === 'id' + tx.txid ? 'check' : 'copy'} size={16} />
        </button>
      </div>
    </div>
    {#if copied === 'error' + tx.txid}<small role="status">{c.copyFailed}</small>{/if}
    <Sentence segments={result.segments} big />
    <div class="tile-grid">
      {#each specs as spec}
        <div class="tile">
          <span>{spec.label}</span>
          <strong>{spec.value}</strong>
          {#if spec.fiat != null}<small>{feeFiat(spec.fiat)}</small>{/if}
        </div>
      {/each}
    </div>
    {#if expanded}
      {#if time != null}
        <div class="dates">
          <span>{formatDateTimeLocal(time, zone)} ({zone})</span>
          <span>{formatUtcStamp(time)}</span>
        </div>
      {/if}
      <slot />
    {/if}
  </div>
  <div class="stub">
    <div class="destination">
      {#if height != null}
        <a href={`#/truck/${height}`}>{fillCopy(c.truck, {height: formatInt(height)})}</a>
      {:else}
        {COPY.parcel.journeyDepot}
      {/if}
      <span class="badge {tier}">{c.tiers[tier]}</span>
    </div>
    <div class="stamp" bind:this={stampEl} class:done={count === 6} class:waiting={!count} class:landed>
      {#if count}<b>{fillCopy(c.progress, {n: count})}</b>{/if}
      <span>{count === 6 ? COPY.parcel.stampsDelivered : count ? c.moving : c.waiting}</span>
      <i class="stamp-ring" aria-hidden="true"></i>
    </div>
    <div class="actions">
      {#if expanded}
        {#if !$exampleMode}
          <button type="button" class="primary" disabled={full} aria-pressed={pinned}
            on:click={() => setPinned(tx.txid, !pinned)}>{pinned ? t.unpin : t.pin}</button>
        {/if}
        <button type="button" class="secondary" on:click={() => copy('link')}>
          {copied === 'link' + tx.txid ? COPY.common.copied : c.copyLink}
        </button>
        <button type="button" class="secondary" on:click={() => copy('recipient')}>
          {copied === 'recipient' + tx.txid ? COPY.common.copied : c.sendTrackingLink}
        </button>
        {#if oncard}
          <button type="button" class="secondary" on:click={oncard}>
            {c.saveReceiptCard}
          </button>
        {/if}
      {:else}
        <a class="primary" href={`#/tx/${tx.txid}`}>{c.inspect}</a>
      {/if}
    </div>
  </div>
</article>
{#if expanded && !$exampleMode}
  <p class="hint">{t.privacy}</p>
  {#if full || $storageFailed}<p class="hint" role="status">{full ? t.limit : t.storage}</p>{/if}
{/if}

<style>
  .parcel-pass {
    position: relative;
    display: grid;
    grid-template-columns: 70% 30%;
    background: var(--paper-card);
    color: var(--ink);
    min-width: 0;
    border: 1.5px solid var(--ink);
    border-radius: 14px;
    box-shadow: 0 2px 0 rgba(44, 38, 33, .12);
  }
  .parcel-pass::before {
    content: '';
    position: absolute;
    inset: 0 7px auto;
    height: 4px;
    z-index: 1;
    background: repeating-linear-gradient(45deg, var(--airmail-red) 0 6px, transparent 6px 12px, var(--airmail-blue) 12px 18px, transparent 18px 24px);
  }
  .body, .stub { display: flex; flex-direction: column; min-width: 0; gap: 18px; }
  .body { padding: clamp(18px, 2vw, 30px); justify-content: space-between; container-type: inline-size; }
  .heading, .dates, .actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .dates, .confidence, .id { color: var(--ink-soft); font-size: 13px; }
  .dates { font: 12px var(--font-mono); justify-content: space-between; overflow-wrap: anywhere; }
  .badge { border-radius: 2em; background: var(--tier-normal-soft); padding: 4px 11px; font: 750 14px var(--font-body); }
  .cheap { background: var(--tier-economy-soft); }
  .rushed { background: var(--tier-rushed-soft); }
  .id { display: flex; align-items: center; gap: 4px; margin-left: auto; min-width: 0; overflow-wrap: anywhere; }
  .expanded .id { width: 100%; }
  .id button { display: grid; place-items: center; border: 0; background: transparent; color: var(--ink); width: 40px; height: 40px; flex: none; }
  .id button:hover { color: var(--teal); }
  .body .tile-grid {
    display: grid;
    grid-template-columns: 1.45fr 1.2fr 1fr 1fr;
    gap: 0;
    border-block: 1px solid var(--rule-strong);
  }
  .tile-grid .tile {
    padding: 12px 4px;
    background: transparent;
    border: 0;
    border-radius: 0;
    box-shadow: none;
    color: var(--ink);
    overflow-wrap: anywhere;
    font: 500 clamp(12px, 2.5cqi, 15px)/1.45 var(--font-mono);
    font-variant-numeric: tabular-nums;
  }
  .tile::before { display: none; }
  .tile span { text-transform: uppercase; font: 800 11px var(--font-body); letter-spacing: .07em; }
  .tile span, .tile small, .hint { color: var(--ink-soft); }
  .stub {
    position: relative;
    background: var(--paper-deep);
    border-radius: 0 14px 14px 0;
    border-left: 1.5px dashed var(--rule-strong);
    text-align: center;
    justify-content: center;
    align-items: center;
    padding: 24px 12px;
  }
  .stub::before, .stub::after {
    content: '';
    position: absolute;
    z-index: 2;
    left: -9px;
    width: 16px;
    height: 10px;
    background: var(--paper);
    border: 1.5px solid var(--ink);
  }
  .stub::before { top: -2px; border-top: 0; border-radius: 0 0 12px 12px; }
  .stub::after { bottom: -3px; border-bottom: 0; border-radius: 12px 12px 0 0; }
  .destination { display: grid; justify-items: center; gap: 8px; font: 750 clamp(17px, 1.5vw, 22px) var(--font-head); }
  .destination a { color: inherit; text-underline-offset: 3px; }
  .stamp {
    position: relative;
    color: var(--orange);
    transform: rotate(-8deg);
    width: 122px;
    height: auto;
    background: none;
    aspect-ratio: 1;
    border-radius: 50%;
    border: 4px double;
    outline: 1px dashed;
    outline-offset: -9px;
    display: grid;
    justify-items: center;
    align-content: center;
    font: 900 13px var(--font-body);
    letter-spacing: .05em;
    text-transform: uppercase;
    mix-blend-mode: multiply;
  }
  .stamp.done { color: var(--stamp-green); }
  .stamp.waiting { color: var(--ink-soft); }
  .stamp b { font: 800 29px var(--font-head); }
  .stamp span { border-block: 2px solid; padding: 3px 1px; }
  .stamp:not(.done,.waiting) span { color: var(--ink-soft); }
  .stamp-ring {
    position: absolute;
    inset: -6px;
    border-radius: 50%;
    border: 2px solid currentColor;
    opacity: 0;
    pointer-events: none;
  }
  .stamp.landed { animation: pass-seal-pop 0.6s cubic-bezier(0.22, 1.35, 0.36, 1) both; }
  .stamp.landed .stamp-ring { animation: pass-ink-ring 0.6s var(--ease-out) 0.16s both; }
  @keyframes pass-seal-pop {
    0% { transform: rotate(-8deg) scale(0.7); }
    58% { transform: rotate(-8deg) scale(1.13); }
    80% { transform: rotate(-8deg) scale(0.97); }
    100% { transform: rotate(-8deg) scale(1); }
  }
  @keyframes pass-ink-ring {
    0% { transform: scale(0.7); opacity: 0.7; }
    100% { transform: scale(1.42); opacity: 0; }
  }
  @media (prefers-reduced-motion: reduce) {
    .stamp.landed, .stamp.landed .stamp-ring { animation: none; }
  }
  .actions { justify-content: center; }
  .actions > * { border: 1.5px solid var(--ink); border-radius: 9px; text-decoration: none; font: 750 15px var(--font-body); padding: 11px 15px; }
  .actions .primary { background: var(--ink); color: var(--paper-white); }
  .actions .secondary { background: transparent; color: var(--ink); }
  .actions > *:hover { color: var(--ink); background: var(--sun); }
  @media (width < 1200px) {
    .body .tile-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .tile:nth-child(n+3) { border-top: 1px solid var(--rule); }
  }
  @media (width < 768px) {
    .parcel-pass { grid-template-columns: 100%; }
    .stub {
      display: grid;
      grid-template-columns: 1fr auto;
      border: 0;
      border-top: 1.5px dashed var(--rule-strong);
      border-radius: 0 0 14px 14px;
      padding: 18px;
      gap: 12px;
    }
    .stub::before, .stub::after { top: -6px; transform: rotate(-90deg); }
    .stub::before { left: -5px; }
    .stub::after { left: auto; right: -5px; }
    .stamp { width: 106px; font-size: 11px; }
    .actions { grid-column: 1 / -1; }
    .actions > * { flex: 1; }
  }
</style>
