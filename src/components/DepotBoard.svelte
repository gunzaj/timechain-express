<script lang="ts">
  import { BLOCK_CAPACITY_VB } from '../lib/config';
  import { COPY, fillCopy } from '../lib/copy';
  import { feeCopy as copy } from '../lib/feeCopy';
  import { formatFullness, formatInt, formatParcels, formatRate, formatSats, shortId } from '../lib/format';
  import { live } from '../lib/live';
  import type { BlockSummaryRow } from '../lib/types';
  import HalvingCard from './HalvingCard.svelte';
  import Icon from './Icon.svelte';
  import ParcelIcon from './ParcelIcon.svelte';

  export let biggest: BlockSummaryRow[];
  export let selectedTxid: string;
  export let loading: boolean;
  export let loadError: boolean;
  export let oninspect: (txid: string) => void;

  const liveState = live.state;
  const depot = COPY.depot;
  let departures: HTMLElement;
  $: tip = $liveState.tip;
  $: latest = $liveState.recentBlocks.slice(0, 8);
  // Position zero is already on the road. The final projection can pool multiple loads.
  $: queue = $liveState.projected.slice(1, 4);
  $: more = $liveState.projected.length - 4;

  export function showDepartures() {
    departures.focus({ preventScroll: true });
    departures.scrollIntoView({ block: 'start' });
  }
</script>

<section class="departures" tabindex="-1" bind:this={departures} aria-labelledby="latest-title">
  <header>
    <h2 id="latest-title">{depot.latestTitle}</h2>
    <a class="convoy-link" href="#/convoy">{copy.convoy} <Icon name="arrowRight" size={17} /></a>
  </header>
  {#if latest.length}
    <div class="latest-grid">
      {#each latest as block (block.id)}
        <a href={`#/truck/${block.height}`}>
          <strong><Icon name="truck" size={18} /> #{formatInt(block.height)}</strong>
          <span>{formatParcels(block.tx_count)}</span>
        </a>
      {/each}
    </div>
  {:else}
    <p>{depot.latestEmpty}</p>
  {/if}
</section>

<div class="board">
  <section class="sheet biggest-section" aria-labelledby="biggest-title">
    <header>
      <h2 id="biggest-title">{depot.biggestParcelsTitle}</h2>
      {#if tip}<a href={`#/truck/${tip.height}`}>#{formatInt(tip.height)}</a>{/if}
    </header>
    {#each biggest as parcel (parcel.txid)}
      <button class="biggest-row" class:current={selectedTxid === parcel.txid}
        aria-label={copy.inspect(shortId(parcel.txid))} on:click={() => oninspect(parcel.txid)}>
        <ParcelIcon size={28} />
        <span>
          <strong>{copy.parcelSize(formatInt(parcel.vsize))}</strong>
          <code>{shortId(parcel.txid, 5, 4)}</code>
        </span>
        <span>{copy.feePaid(formatSats(parcel.fee))}</span>
        <Icon name="chevronRight" size={16} />
      </button>
    {:else}
      <p>{loading ? COPY.common.loading : loadError ? copy.unavailable : copy.empty}</p>
    {/each}
  </section>

  <section class="sheet queue-section" aria-labelledby="queue-title">
    <h2 id="queue-title">{depot.queueTitle}</h2>
    {#if queue.length}
      <p>{copy.projected}</p>
      {#each queue as truck, i}
        {@const ratio = truck.blockVSize / BLOCK_CAPACITY_VB}
        <div class="queue-row">
          <strong>
            <Icon name="truck" size={20} />
            {#if ratio > 1}
              {copy.pooled}
            {:else if tip}
              {fillCopy(depot.queueCardHeight, { height: formatInt(tip.height + i + 2) })}
            {:else}
              {fillCopy(depot.queueCard, { n: i + 2 })}
            {/if}
          </strong>
          <span>
            {#if ratio > 1}
              {formatParcels(truck.nTx)}
            {:else}
              {fillCopy(depot.queueStats, {
                count: formatInt(truck.nTx), fullness: formatFullness(ratio), rate: formatRate(truck.medianFee),
              })}
            {/if}
          </span>
          <div class="track" aria-hidden="true"><div style:width={`${Math.min(100, ratio * 100)}%`}></div></div>
        </div>
      {/each}
      {#if more > 0}<p>{copy.moreTrucks(more)}</p>{/if}
    {:else}
      <p>{$liveState.loaded ? copy.noForecast : COPY.common.loading}</p>
    {/if}
  </section>

  <div class="halving-section">
    <HalvingCard tip={tip?.height ?? null} difficulty={$liveState.difficulty} />
  </div>
</div>

<style>
  .departures { margin: 28px 0; scroll-margin-top: 100px; }
  header, strong, .convoy-link { display: flex; align-items: center; gap: 6px; }
  header { justify-content: space-between; flex-wrap: wrap; gap: 4px 12px; }
  h2 { margin: 0; font: 750 21px/1.2 var(--font-head); }
  p, span { font-size: 14px; color: var(--ink-soft); line-height: 1.4; }
  p { margin: 8px 0; }
  a { color: var(--ink); font-weight: 700; text-underline-offset: 4px; }
  header a { display: inline-flex; align-items: center; min-height: 40px; font-size: 14px; }
  .latest-grid {
    margin-top: 8px; display: grid; grid-template-columns: repeat(8, minmax(0, 1fr));
    background: var(--paper-card); border: 1px solid var(--rule-strong); border-radius: 14px;
    box-shadow: 0 2px 0 var(--rule);
  }
  .latest-grid a {
    display: grid; justify-items: center; gap: 4px; padding: 12px 2px; text-decoration: none;
    border-right: 1px dashed var(--rule-strong); font-weight: 500;
  }
  .latest-grid a:last-child, .latest-grid a:nth-child(8n) { border-right: 0; }
  .latest-grid a:hover, .biggest-row:hover { background: var(--tier-normal-soft); }
  strong { color: var(--ink); font: 700 14px/1.4 var(--font-mono); }
  .latest-grid :global(svg) { color: var(--teal); }
  .board {
    display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: clamp(28px, 2.4vw, 32px);
  }
  .sheet {
    background: var(--paper-card); border-radius: 14px; border: 1px solid var(--rule-strong);
    box-shadow: 0 2px 0 var(--rule); padding: 18px;
  }
  .biggest-section header { margin-bottom: 6px; }
  .biggest-row {
    display: grid; width: 100%; grid-template-columns: auto 1fr auto auto; gap: 8px;
    align-items: center; text-align: left; background: none; color: var(--ink); font: inherit;
    border: none; border-top: 1px dashed var(--rule-strong); padding: 6px 2px; cursor: pointer;
  }
  .biggest-row.current { background: var(--tier-economy-soft); }
  .biggest-row span:last-of-type { text-align: right; }
  code { font: 500 12px var(--font-mono); }
  .queue-row { padding: 10px 0; border-top: 1px dashed var(--rule-strong); }
  .queue-row strong { margin-bottom: 3px; }
  .track { margin-top: 7px; border-radius: 4px; background: var(--paper-deep); }
  .track div { height: 5px; background: var(--orange); border-radius: inherit; }
  .halving-section { display: grid; }
  .halving-section :global(.halving-card) { height: 100%; display: grid; align-content: center; gap: 8px; }
  .halving-section :global(progress) { margin-inline: auto; }
  @media (max-width: 1023px) {
    .departures { scroll-margin-top: 12px; }
    .latest-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    .latest-grid a:nth-child(4n) { border-right: 0; }
    .latest-grid a:nth-child(n+5) { border-top: 1px dashed var(--rule-strong); }
    .board { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; }
    .halving-section { grid-column: 1 / -1; }
  }
  @media (max-width: 700px) {
    .latest-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .latest-grid a:nth-child(2n) { border-right: 0; }
    .latest-grid a:nth-child(n+3) { border-top: 1px dashed var(--rule-strong); }
    .latest-grid a { padding: 8px 2px; gap: 1px; }
    .board { grid-template-columns: minmax(0, 1fr); }
    .sheet { padding: 14px; }
  }
</style>
