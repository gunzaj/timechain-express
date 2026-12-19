<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { TIER_SHADES, type Tier } from '../lib/config';
  import { formatFiat, formatRate, satsToFiat } from '../lib/format';
  import { tierLines } from '../lib/market';
  import { tierRangeLines } from '../lib/view';

  export let marketM: number;
  export let old = false;
  export let nerd = false;
  export let price: number | null = null;
  /** For old trucks, the anchor euro (price at the time) shown in the line if available. */
  export let showTodayEuro = true;

  const tiers: Tier[] = ['cheap', 'normal', 'rushed'];

  $: lines = tierRangeLines(marketM);
  $: value = satsToFiat(marketM * 140, price);
  $: intro = old
    ? fillCopy(COPY.depot.legendOld, { rate: formatRate(marketM) })
    : value != null && showTodayEuro
      ? fillCopy(COPY.depot.legendToday, { rate: formatRate(marketM), euro: formatFiat(value) })
      : fillCopy(COPY.depot.legendTodayNoPrice, { rate: formatRate(marketM) });

  function desc(t: Tier): string {
    if (t === 'cheap') return COPY.depot.legendCheap;
    if (t === 'normal') return COPY.depot.legendNormal;
    return COPY.depot.legendRushed;
  }
  function range(t: Tier): string {
    if (t === 'cheap') return lines.cheap;
    if (t === 'normal') return lines.normal;
    return lines.rushed;
  }
  void tierLines;
</script>

<div class="legend">
  <p class="legend-intro">{intro}</p>
  <div class="legend-grid">
    {#each tiers as t (t)}
      <div class="legend-item">
        <span
          class="legend-swatch"
          class:rushed={t === 'rushed'}
          style="--swatch-fill:{TIER_SHADES[t].fill};--swatch-edge:{TIER_SHADES[t].edge}"
          aria-hidden="true"
        >
          <span class="legend-swatch-tape"></span>
        </span>
        <div>
          <div class="legend-name">
            {COPY.depot.tierNames[t]}
            {#if t === 'rushed'}<span class="rushed-tag">{COPY.depot.tierNames.rushed.toUpperCase()}</span>{/if}
          </div>
          <p class="legend-desc">{desc(t)}</p>
          {#if nerd}<div class="legend-range">{range(t)}</div>{/if}
        </div>
      </div>
    {/each}
  </div>
</div>
