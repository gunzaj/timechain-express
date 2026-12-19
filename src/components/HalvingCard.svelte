<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { computeHalving } from '../lib/halving';
  import { formatAmount, formatInt, formatPercent, formatYears } from '../lib/format';
  import { settings } from '../lib/store';
  import type { Units } from '../lib/config';
  import type { DifficultyAdjustment } from '../lib/types';
  import Icon from './Icon.svelte';

  export let tip: number | null = null;
  export let difficulty: DifficultyAdjustment | null = null;
  export let full = false;

  $: units = $settings.units as Units;
  $: info = tip != null ? computeHalving(tip, difficulty, Date.now()) : null;
  $: rewardNowText = info ? (units === 'sats' ? formatAmount(Math.round(info.rewardNow * 1e8), 'sats') : info.rewardNowText) : '';
  $: rewardAfterText = info ? (units === 'sats' ? formatAmount(Math.round(info.rewardAfter * 1e8), 'sats') : info.rewardAfterText) : '';
  $: rewardTemplate = units === 'sats' ? COPY.halving.rewardChangeSats : COPY.halving.rewardChange;
</script>

<div class="card halving-card" class:full>
  <div class="card-head">
    <h2>{COPY.halving.title}</h2>
    <Icon name="clock" size={22} />
  </div>
  <p class="halving-sub">{COPY.halving.subtitle}</p>
  {#if info}
    <div class="halving-number-row">
      <span class="halving-big">
        {#key info.left}
          <span class="halving-digits"><span class="num-tick">{formatInt(info.left)}</span></span>
        {/key}
      </span>
      <span class="halving-left-label">{COPY.halving.blocksLeft}</span>
    </div>
    {#if full}
      <div class="halving-facts">
        <div>{fillCopy(COPY.halving.nextHeight, { height: formatInt(info.nextHeight) })}</div>
        <div>{fillCopy(rewardTemplate, { now: rewardNowText, after: rewardAfterText })}</div>
      </div>
    {:else}
      <div class="halving-facts">
        <div>{fillCopy(rewardTemplate, { now: rewardNowText, after: rewardAfterText })}</div>
      </div>
    {/if}
    <div
      class="halving-progress"
      role="progressbar"
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={Math.round(info.progress * 100)}
      aria-label={fillCopy(COPY.halving.progress, { pct: formatPercent(info.progress, 0) })}
    >
      <span style="width:{Math.max(0.5, Math.min(100, info.progress * 100))}%"></span>
    </div>
    <p class="hint" style="margin-bottom:8px">{fillCopy(COPY.halving.progress, { pct: formatPercent(info.progress, 0) })}</p>
    <p class="halving-estimate">{fillCopy(COPY.halving.estimate, { monthYear: info.monthYear })}</p>
    <p class="hint">{COPY.halving.estimateNote}</p>
    {#if full}
      <p class="hint" style="margin-top:8px">
        {fillCopy(COPY.halving.paceUsed, { seconds: formatInt(info.paceSec) })}
        {#if info.paceFallback}<br />{COPY.halving.paceFallback}{/if}
      </p>
      <p class="hint" style="margin-top:6px">{fillCopy(COPY.halving.yearsLeft, { years: formatYears(info.left * info.paceSec) })}</p>
    {/if}
  {:else}
    <p class="halving-sub">{COPY.halving.loading}</p>
  {/if}
</div>
