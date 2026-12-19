<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { BLOCK_CAPACITY_VB } from '../lib/config';
  import { formatDateMedium, formatFiat, formatFullness, formatInt, formatRate, satsToFiat } from '../lib/format';
  import type { Block } from '../lib/types';
  import { blockDriver, blockVSizeOf } from '../lib/view';
  import Icon from './Icon.svelte';

  export let block: Block;
  export let price: number | null = null;
  export let timezone = 'UTC';

  $: vsize = blockVSizeOf(block);
  $: fullness = formatFullness(vsize / BLOCK_CAPACITY_VB);
  $: usual = block.extras?.medianFee && block.extras.medianFee > 0 ? block.extras.medianFee : 0.5;
  $: feesFiat = satsToFiat(block.extras?.totalFees ?? 0, price);
  $: dateText = formatDateMedium(block.timestamp, timezone);
  $: driver = blockDriver(block);
</script>

<a class="truck-card" href={`#/truck/${block.height}`}>
  <div class="truck-card-top">
    <span class="truck-card-icon" aria-hidden="true"><Icon name="truck" size={24} /></span>
    <span class="truck-card-title">{fillCopy(COPY.convoy.cardTitle, { height: formatInt(block.height) })}</span>
  </div>
  <ul class="truck-card-lines">
    <li>{dateText}</li>
    {#if driver}
      <li class="truck-card-driver">{fillCopy(COPY.convoy.cardDriver, { driver })}</li>
    {/if}
    <li>{fillCopy(COPY.convoy.cardParcels, { count: formatInt(block.tx_count) })} · {fillCopy(COPY.convoy.cardFullness, { fullness })}</li>
    <li>{fillCopy(COPY.convoy.cardUsual, { rate: formatRate(usual) })}</li>
    {#if feesFiat != null && feesFiat >= 0.01}
      <li>{fillCopy(COPY.convoy.cardFees, { euro: formatFiat(feesFiat) })}</li>
    {/if}
  </ul>
  <div class="truck-card-bar" aria-hidden="true"><span style="width:{Math.min(100, (vsize / BLOCK_CAPACITY_VB) * 100)}%"></span></div>
</a>
