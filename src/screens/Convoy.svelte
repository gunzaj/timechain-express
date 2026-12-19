<script lang="ts">
  import { onMount } from 'svelte';
  import { COPY, fillCopy } from '../lib/copy';
  import { formatInt } from '../lib/format';
  import { computeHalving } from '../lib/halving';
  import { live } from '../lib/live';
  import { navigate } from '../lib/router';
  import { getSource } from '../lib/store';
  import type { Block } from '../lib/types';
  import Icon from '../components/Icon.svelte';
  import TruckCard from '../components/TruckCard.svelte';

  const liveState = live.state;

  let older: Block[] = [];
  let loadingOlder = false;
  let loadError = '';
  let noMore = false;
  let loadedOnce = false;
  let jumpHeight = '';
  let jumpError = false;

  function jumpToTruck() {
    const cleaned = jumpHeight.replace(/[,\s#]/g, '');
    if (!/^\d+$/.test(cleaned)) {
      jumpError = true;
      return;
    }
    const n = Number(cleaned);
    if (!Number.isSafeInteger(n) || n < 0 || (tip != null && n > tip)) {
      jumpError = true;
      return;
    }
    jumpError = false;
    navigate(`/truck/${n}`);
  }

  $: merged = mergeBlocks($liveState.recentBlocks, older);
  $: blocks = merged;
  $: price = $liveState.price;
  $: tip = $liveState.tip?.height ?? blocks[0]?.height ?? null;
  $: halving = tip != null ? computeHalving(tip, $liveState.difficulty, Date.now()) : null;

  function mergeBlocks(fresh: Block[], extra: Block[]): Block[] {
    const map = new Map<number, Block>();
    for (const b of [...fresh, ...extra]) {
      if (!b || !b.id) continue;
      if (!map.has(b.height)) map.set(b.height, b);
    }
    return [...map.values()].sort((a, b) => b.height - a.height);
  }

  async function loadOlder() {
    if (loadingOlder) return;
    loadingOlder = true;
    loadError = '';
    try {
      const oldest = blocks.length > 0 ? blocks[blocks.length - 1].height : ($liveState.tip?.height ?? 0);
      const end = Math.max(0, oldest - 1);
      const source = await getSource();
      const fetched = await source.getRecentBlocks(end);
      older = mergeBlocks(older, fetched);
      if (fetched.length === 0 || fetched.some((b) => b.height <= 0) || end === 0) noMore = true;
      loadedOnce = true;
    } catch {
      loadError = COPY.convoy.loadOlderError;
    } finally {
      loadingOlder = false;
    }
    if (noMore) return;
    if (blocks.length > 0 && blocks[blocks.length - 1].height === 0) noMore = true;
  }

  onMount(() => {
    loadedOnce = false;
  });

  $: if (blocks.length > 0 && blocks[blocks.length - 1].height === 0) noMore = true;
</script>

<div>
  <div class="page-head">
    <h1>{COPY.convoy.title}</h1>
    <p>{COPY.convoy.subtitle}</p>
  </div>

  <div class="convoy-strip">
    <div class="convoy-links">
      <span class="muted">{COPY.convoy.milestonesStrip}</span>
      <a href="#/truck/0">{COPY.convoy.linkGenesis}</a>
      <span class="muted" aria-hidden="true">·</span>
      <a href="#/truck/170">{COPY.convoy.linkPayment}</a>
      <span class="muted" aria-hidden="true">·</span>
      <a href="#/truck/57043">{COPY.convoy.linkPizza}</a>
      <span class="muted" aria-hidden="true">·</span>
      <a href="#/story">{COPY.convoy.linkStory}</a>
      <span class="muted" aria-hidden="true">·</span>
      <a href="#/find">{COPY.convoy.findLink}</a>
    </div>
    {#if halving}
      <div class="halving-line">
        <Icon name="clock" size={17} />
        <span>{fillCopy(COPY.halving.lineConvoy, { left: formatInt(halving.left), monthYear: halving.monthYear })}</span>
        <a href="#/story">{COPY.nav.storyDesktop}</a>
      </div>
    {/if}
    <form class="convoy-jump" on:submit|preventDefault={jumpToTruck}>
      <label for="convoy-jump-input">{COPY.convoy.jumpLabel}</label>
      <div class="convoy-jump-field">
        <input
          id="convoy-jump-input"
          type="text"
          inputmode="numeric"
          bind:value={jumpHeight}
          on:input={() => (jumpError = false)}
          placeholder={COPY.convoy.jumpPlaceholder}
          aria-invalid={jumpError}
        />
        <button class="btn secondary small" type="submit">{COPY.convoy.jumpGo}</button>
      </div>
      {#if jumpError}
        <small class="form-error" role="alert">{COPY.convoy.jumpError}</small>
      {/if}
    </form>
  </div>

  {#if blocks.length === 0}
    {#if $liveState.loaded}
      <div class="state-panel">
        <h2>{COPY.convoy.error}</h2>
        <button class="btn" type="button" on:click={() => live.retryLive()}>{COPY.common.retry}</button>
      </div>
    {:else}
      <div class="state-panel">
        <span class="spinner"></span>
        <p>{COPY.common.loading}</p>
      </div>
    {/if}
  {:else}
    <div class="convoy-row" aria-label={COPY.convoy.title}>
      {#each blocks as b (b.height)}
        <TruckCard block={b} price={price} />
      {/each}
    </div>

    <div class="convoy-foot" style="flex-direction:column;gap:10px">
      {#if loadError}
        <p class="form-error" role="alert">{loadError}</p>
      {/if}
      {#if noMore}
        <p class="hint">{COPY.convoy.noMore}</p>
      {:else}
        <button class="btn kraft" type="button" on:click={loadOlder} disabled={loadingOlder}>
          {#if loadingOlder}
            <span class="spinner" style="width:18px;height:18px;border-width:3px"></span>
            {COPY.convoy.loading}
          {:else}
            {COPY.convoy.loadOlder}
          {/if}
        </button>
      {/if}
    </div>
  {/if}
</div>

<style>
  .convoy-strip {
    background: var(--card-tint);
    box-shadow: var(--shadow-sm);
  }
  .convoy-links {
    gap: 4px 14px;
  }
  .convoy-links [aria-hidden] {
    display: none;
  }
  .convoy-links a {
    padding-block: 6px;
  }
  .halving-line span {
    flex: 1 1 12rem;
  }

  .convoy-row {
    --rail: clamp(20px, 4vw, 40px);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    padding: 0 0 16px var(--rail);
    overflow: visible;
    background: linear-gradient(var(--line-strong), var(--line-strong))
      8px 36px / 2px calc(100% - 36px) no-repeat;
  }
  .convoy-row > :global(.truck-card) {
    position: relative;
    box-shadow: var(--shadow-xs);
  }
  .convoy-row > :global(.truck-card)::before {
    content: '';
    position: absolute;
    top: 29px;
    left: calc(2px - var(--rail));
    width: 12px;
    height: 12px;
    border-radius: 50%;
    border: 2px solid var(--kraft-edge);
    background: var(--card);
    box-shadow: 0 0 0 4px var(--paper);
  }
  .convoy-row > :global(.truck-card:first-child) {
    border-color: var(--kraft-edge);
    background: linear-gradient(115deg, var(--card-hi), var(--paper-warm-2));
  }
  .convoy-row > :global(.truck-card:first-child)::before {
    background: var(--green);
    border-color: var(--green);
  }
  .convoy-row > :global(.truck-card:is(:hover, :focus-visible)) {
    border-color: var(--kraft-edge);
    box-shadow: var(--shadow-sm);
  }
  .convoy-row :global(.truck-card-lines) {
    font-variant-numeric: tabular-nums;
  }
  @media (min-width: 760px) {
    .convoy-row > :global(.truck-card) {
      display: grid;
      grid-template-columns: minmax(220px, 1fr) 2fr;
      align-items: center;
      gap: 8px 20px;
    }
    .convoy-row :global(.truck-card-lines) {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 3px 14px;
      border-left: 1px dashed var(--line-strong);
      padding-left: 20px;
    }
    .convoy-row :global(.truck-card-lines li) {
      padding-left: 0;
    }
    .convoy-row :global(.truck-card-lines li)::before {
      display: none;
    }
    .convoy-row :global(.truck-card-bar) {
      grid-column: 1 / -1;
      height: 6px;
    }
  }
</style>
