<script lang="ts">
  import type { Classification } from '../lib/classify';
  import type { Units } from '../lib/config';
  import { COPY, parcelPassCopy as c } from '../lib/copy';
  import { formatAmount, shortId } from '../lib/format';
  import type { Tx } from '../lib/types';
  import ParcelIcon from './ParcelIcon.svelte';

  export let tx: Tx;
  export let classification: Classification;
  export let units: Units;

  $: details = classification.details;
</script>

<section aria-label={c.flow}>
  <div>
    <h2>{c.from}</h2>
    <ul>
      {#each details.inputs as input}
        <li>
          {#if input.coinbase}
            {COPY.parcel.coinbaseInput}
          {:else if !tx.vin[input.index].prevout}
            {COPY.parcel.missingInputs}
          {:else}
            {#if input.address}
              <a href={`#/address/${input.address}`} title={input.address}>{shortId(input.address)}</a>
            {:else}
              {COPY.parcel.customOutput}
            {/if}
            <strong>{formatAmount(input.value, units)}</strong>
          {/if}
        </li>
      {/each}
    </ul>
  </div>
  <div class="summary">
    <ParcelIcon size={54} />
    <h2>{c.parcel}</h2>
    <strong>{formatAmount(details.amountSent, units)}</strong>
  </div>
  <div>
    <h2>{c.to}</h2>
    <ul>
      {#each details.outputs as output}
        {@const change = output.index === classification.change.index}
        <li class:change>
          {#if output.address}
            <a href={`#/address/${output.address}`} title={output.address}>{shortId(output.address)}</a>
          {:else}
            {output.opReturn ? c.data : COPY.parcel.customOutput}
          {/if}
          <strong>{formatAmount(output.value, units)}</strong>
          {#if change}<small>{c.change} ({COPY.change.confidence[classification.change.confidence]})</small>{/if}
        </li>
      {/each}
    </ul>
  </div>
</section>

<style>
  section {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(120px, .55fr) minmax(0, 1fr);
    align-items: center;
    gap: 6%;
    padding: 24px 0;
    border-block: 1px solid var(--rule-strong);
  }
  h2 { font-size: 21px; margin: 0; }
  ul { padding: 0; margin: 8px 0 0; list-style: none; overflow: auto; max-height: 280px; }
  li {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 4px 10px;
    padding: 12px 6px;
    border-top: 1px solid var(--rule);
    overflow-wrap: anywhere;
  }
  a, strong { font: 600 13px var(--font-mono); }
  a { color: var(--teal); text-decoration: underline; text-underline-offset: 3px; }
  .change { background: var(--tier-normal-soft); }
  small { width: 100%; color: var(--ink-soft); }
  .summary { display: grid; justify-items: center; gap: 4px; text-align: center; position: relative; overflow-wrap: anywhere; }
  .summary::before, .summary::after {
    content: '';
    position: absolute;
    top: 50%;
    width: 24%;
    height: 12px;
    background: var(--ink);
    clip-path: polygon(0 40%, 84% 40%, 72% 0, 80% 0, 100% 50%, 80% 100%, 72% 100%, 84% 60%, 0 60%);
  }
  .summary::before { right: 103%; }
  .summary::after { left: 103%; }
  @media (width < 768px) {
    section { grid-template-columns: 100%; gap: 46px; }
    .summary::before, .summary::after { width: 28px; left: calc(50% - 14px); transform: rotate(90deg); }
    .summary::before { top: -30px; }
    .summary::after { top: calc(100% + 16px); }
  }
</style>
