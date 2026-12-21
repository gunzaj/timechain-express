<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { HOUSE } from '../lib/houseCopy';
  import { computeHalving } from '../lib/halving';
  import { formatAmount, formatInt, formatPercent } from '../lib/format';
  import { settings } from '../lib/store';
  import type { DifficultyAdjustment } from '../lib/types';

  export let tip: number | null = null;
  export let difficulty: DifficultyAdjustment | null = null;
  export let full = false;

  $: info = tip != null ? computeHalving(tip, difficulty, Date.now()) : null;
  $: units = $settings.units;
  $: progress = info ? fillCopy(COPY.halving.progress, { pct: formatPercent(info.progress, 0) }) : '';
</script>

<div class="gantry" class:full>
  <section class="halving-card">
    <h2>
      {HOUSE.next}
      {#if info}<span class="mono">{fillCopy(HOUSE.height, { height: formatInt(info.nextHeight) })}</span>{/if}
    </h2>
    {#if info}
      <div class="facts">
        <p><strong>{formatInt(info.left)}</strong> {COPY.halving.blocksLeft}</p>
        <div>
          <b>{fillCopy(COPY.halving.estimate, { monthYear: info.monthYear })}</b>
          <p>{fillCopy(COPY.halving.rewardChangeSats, {
            now: formatAmount(Math.round(info.rewardNow * 1e8), units),
            after: formatAmount(Math.round(info.rewardAfter * 1e8), units),
          })}</p>
        </div>
      </div>
      <progress value={info.progress} max="1" aria-label={progress}></progress>
      <p class="hint">{progress} {COPY.halving.subtitle}</p>
      {#if full}
        <details>
          <summary>{HOUSE.pace}</summary>
          {fillCopy(COPY.halving.paceUsed, { seconds: formatInt(info.paceSec) })}
          {#if info.paceFallback}{COPY.halving.paceFallback}{/if}
          {fillCopy(COPY.halving.yearsLeft, { years: info.yearsText })}
          {COPY.halving.estimateNote}
        </details>
      {/if}
    {:else}
      <p>{COPY.halving.loading}</p>
    {/if}
  </section>
</div>

<style>
  .gantry { position: relative; text-align: center; }
  .full { max-width: 840px; margin: 0 auto; padding-bottom: 42px; width: 100%; }
  .full::before, .full::after {
    content: ''; position: absolute; bottom: 0; left: 10%; width: 16px; height: 46px;
    border: 2px solid var(--ink); border-bottom: 0;
    background: repeating-linear-gradient(45deg, var(--ink) 0 6px, var(--sun) 6px 13px);
  }
  .full::after { left: auto; right: 10%; }
  .halving-card {
    position: relative; z-index: 1; padding: 20px; border: 2px solid var(--ink); border-radius: 14px;
    background: var(--paper-card); outline: 1px solid var(--ink); outline-offset: -7px;
    box-shadow: 0 2px 0 var(--rule-strong); overflow-wrap: anywhere;
  }
  .halving-card::after { content: none; }
  h2 { display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 8px; }
  h2 span { background: var(--orange); color: var(--ink); font-size: 18px; border: 2px solid; padding: 4px 10px; border-radius: 9px; }
  .facts { display: flex; flex-wrap: wrap; gap: 12px 30px; align-items: center; justify-content: center; margin: 12px 0; }
  strong { font: 750 clamp(32px, 4vw, 48px)/1.1 var(--font-head); display: block; }
  p { margin: 0; }
  progress { width: 92%; height: 12px; accent-color: var(--stamp-green); }
  .halving-card .hint, details { font-size: 14px; margin-top: 4px; color: var(--ink-soft); }
  summary { cursor: pointer; font-weight: 700; }
</style>
