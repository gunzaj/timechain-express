<script lang="ts">
  import { onMount } from 'svelte';
  import { COPY, fillCopy } from '../lib/copy';
  import { formatInt } from '../lib/format';
  import { computeHalving } from '../lib/halving';
  import { live } from '../lib/live';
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
