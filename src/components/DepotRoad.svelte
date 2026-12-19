<script lang="ts">
  import { depotSky } from './TruckSVG.svelte';
  import { BLOCK_CAPACITY_VB } from '../lib/config';
  import { fillCopy } from '../lib/copy';
  import { formatInt, formatParcels, formatPercent, formatRate } from '../lib/format';
  import { live } from '../lib/live';
  import { ROAD } from '../lib/roadCopy';
  import type { MempoolBlock } from '../lib/types';

  const liveState = live.state;
  let dialog: HTMLDialogElement;
  let ambient = false;
  let width = 0;
  const arrival = $liveState.newBlockSeq;
  const clock = new Intl.DateTimeFormat(undefined, { timeStyle: 'medium' });

  function truck(block: MempoolBlock, index: number) {
    // The last projection can pool the remaining mempool into one oversized bucket.
    const ratio = block.blockVSize / BLOCK_CAPACITY_VB;
    const position = index === 0 ? ROAD.next : fillCopy(ROAD.later, { n: index + 1 });
    const load = ratio > 1 ? ROAD.overflow : formatPercent(ratio, ratio < .1 && ratio > 0 ? 1 : 0);
    const summary = fillCopy(ROAD.summary, { position, parcels: formatParcels(block.nTx), load });
    return { position, load, summary, ratio };
  }

  $: projections = $liveState.projected;
  $: slots = Math.max(2, Math.min(8, Math.floor(width / 110)));
  $: trucks = projections.slice(0, slots).map(truck);
  $: hidden = projections.length - trucks.length;
  $: sky = $depotSky;
</script>

{#snippet scene()}
  <div class="scene" class:night={sky === 'night'} class:sunset={sky === 'sunset'} bind:clientWidth={width}>
    {#if trucks.length}
      <svg viewBox="0 0 {slots * 130} 124" role="img" aria-label={trucks.map(t => t.summary).join('; ')}>
        <defs>
          <g id="depot-rig" stroke="#1e2d40" stroke-width="2.5" stroke-linejoin="round">
            <path d="M3 80h101v8H3z" fill="#52667a" />
            <rect x="2" y="37" width="70" height="44" rx="5" fill="#ffedcf" />
            <path d="M76 85V51h18l10 17 6 3v14z" fill="#ff8c36" />
            <path d="M81 56h10l7 12H81z" fill="#addbe5" />
            <path d="M103 77h6" stroke="#fff1ad" stroke-width="4" />
            <g fill="#fff4da" stroke-width="6">
              <circle cx="19" cy="88" r="7" />
              <circle cx="90" cy="88" r="7" />
            </g>
          </g>
        </defs>
        <path d="M0 69h{slots * 130}v55H0z" fill="var(--asphalt)" />
        <path d="M0 110h{slots * 130}" stroke="#ffebbb" stroke-width="3" stroke-dasharray="30 19" />
        {#key $liveState.newBlockSeq}
        <g class:advance={$liveState.newBlockSeq !== arrival}>
        {#each trucks as t, i}
          {@const height = 34 * Math.min(1, Math.max(0, t.ratio))}
          <g transform="translate({(slots - i - 1) * 130 + 8} 0)">
            <title>{t.summary}</title>
            <text x="53" y="24" fill="var(--sign)">{t.position}</text>
            <use href="#depot-rig" />
            <rect class="load" x="7" y={76 - height} width="60" height={height} rx="2" fill={i ? '#efb76f' : '#ff9143'} />
            <text x="37" y="64" fill="#1e2d40" class:small={t.ratio > 1}>{t.load}</text>
          </g>
        {/each}
        </g>
        {/key}
      </svg>
      <p>
        {ROAD.note}
        {#if trucks.some(t => t.ratio > 1)}{ROAD.backlogNote}{/if}
        {#if hidden}<strong>{fillCopy(ROAD.more, { n: formatInt(hidden) })}</strong>{/if}
      </p>
    {:else}
      <p>{$liveState.loaded || $liveState.status === 'offline' ? ROAD.empty : ROAD.loading}</p>
    {/if}
  </div>
{/snippet}

{#snippet heading()}
  <strong>
    {ROAD.title}
    {#if $liveState.exampleMode} · {ROAD.example}
    {:else if $liveState.status === 'offline'} · {ROAD.offline}{/if}
  </strong>
{/snippet}

<section aria-label={ROAD.title}>
  <div class="bar">
    {@render heading()}
    <button type="button" aria-haspopup="dialog" onclick={() => { dialog.showModal(); ambient = true; }}>
      {ROAD.open}
    </button>
  </div>
  {#if !ambient}{@render scene()}{/if}
</section>

<dialog bind:this={dialog} aria-label={ROAD.title} onclose={() => ambient = false}>
  <div class="bar">
    {@render heading()}
    <button type="button" onclick={() => dialog.close()}>{ROAD.close}</button>
  </div>
  {#if ambient}
    <div class="board">
      <dl>
        {#if $liveState.tip}
          <div><dt>{ROAD.latest}</dt><dd>#{formatInt($liveState.tip.height)}</dd></div>
        {/if}
        {#if $liveState.mempool}
          <div><dt>{ROAD.waiting}</dt><dd>{formatInt($liveState.mempool.count)}</dd></div>
        {/if}
        {#if $liveState.feesRecommended?.fastestFee}
          <div><dt>{ROAD.nextFee}</dt><dd>{fillCopy(ROAD.feeRate, { rate: formatRate($liveState.feesRecommended.fastestFee) })}</dd></div>
        {/if}
      </dl>
      {@render scene()}
      {#if !$liveState.exampleMode && $liveState.lastUpdated}
        <p>{fillCopy(ROAD.at, { time: clock.format($liveState.lastUpdated) })}</p>
      {/if}
    </div>
  {/if}
</dialog>

<style>
  section {
    margin-block: 1rem;
    min-width: 0;
  }
  .bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: .5rem;
    flex-wrap: wrap;
    margin-bottom: .65rem;
  }
  button {
    min-height: 44px;
    color: var(--ink);
    background: var(--paper);
    border: 1px solid var(--line);
    border-radius: 2rem;
    font: inherit;
    font-weight: 700;
    font-size: .875rem;
    padding: .6rem .9rem;
    cursor: pointer;
  }
  button:hover, button:focus-visible { border-color: currentColor; }
  .scene {
    min-width: 0;
    --sky: #c5e3eb;
    --edge: #ffefcc;
    --asphalt: #637684;
    --sign: #1e2d40;
  }
  .sunset {
    --sky: #db9b91;
    --edge: #ffcf8f;
    --asphalt: #695768;
  }
  .night {
    --sky: #12203e;
    --edge: #566789;
    --asphalt: #263349;
    --sign: #fff4da;
  }
  svg {
    display: block;
    width: 100%;
    border-radius: 14px;
    background: linear-gradient(var(--sky), var(--edge) 56%);
  }
  text {
    font-size: 16px;
    font-weight: 800;
    text-anchor: middle;
  }
  .small { font-size: 13px; }
  p {
    color: var(--muted);
    margin: .5rem 0 0;
    font-size: .875rem;
  }
  dialog {
    position: fixed;
    inset: 0;
    margin: 0;
    box-sizing: border-box;
    border: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    padding: clamp(1rem, 4vw, 4rem);
    background: var(--paper);
    color: var(--ink);
  }
  dialog[open] {
    display: grid;
    grid-template-rows: auto 1fr;
    align-items: center;
  }
  dialog p { font-size: 1rem; text-align: center; }
  dialog .bar strong { font: 800 clamp(20px, 2vw, 32px) var(--font-head); }
  .board { min-width: 0; }
  dl {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 1.2rem;
    margin: 0 0 clamp(24px, 6vh, 72px);
  }
  dt { color: var(--muted); font-size: clamp(16px, 1.4vw, 24px); }
  dd {
    margin: 0;
    font: 800 clamp(28px, 4.5vw, 80px) var(--font-head);
    font-variant-numeric: tabular-nums;
    letter-spacing: -.035em;
  }
  dl div:nth-child(2) dd { color: var(--orange); }
  @media (prefers-reduced-motion: no-preference) {
    .load { transition: y .45s ease, height .45s ease; }
    .advance { animation: arrival 1.4s ease-out; }
  }
  @keyframes arrival { from { transform: translateX(-130px); } }
</style>
