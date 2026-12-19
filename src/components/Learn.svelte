<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { formatInt, formatRate } from '../lib/format';
  import { settings, updateSetting } from '../lib/store';
  import type { Tx } from '../lib/types';
  import Icon from './Icon.svelte';

  export let tx: Tx | null = null;
  export let fullness: string | null = null;
  export let target: number | null = null;

  const text = COPY.learn;
  $: size = tx ? Math.ceil(tx.weight / 4) : 0;
  $: rate = tx && size ? formatRate(tx.fee / size) : '';
  $: coinbase = tx?.vin[0]?.is_coinbase;
</script>

<div class="learn">
  <button type="button" class="learn-toggle" aria-expanded={$settings.learn}
    on:click={() => updateSetting('learn', !$settings.learn)}>
    <Icon name="story" size={18} />
    {COPY.settings.learnLabel}
    <Icon name="chevronDown" size={16} />
  </button>
  {#if $settings.learn}
    {#if tx}
      {#if coinbase}
        <details open>
          <summary>{text.reward}</summary>
          <p>{text.coinbase}</p>
        </details>
      {:else}
        <details open>
          <summary>{text.fee}</summary>
          <p>{fillCopy(text.calculation, { fee: formatInt(tx.fee), size: formatInt(size), rate })}</p>
        </details>
        <details>
          <summary>{text.size}</summary>
          <p>{fillCopy(text.inputs, { inputs: tx.vin.length, outputs: tx.vout.length, size: formatInt(size) })}</p>
        </details>
      {/if}
      {#if tx.status?.confirmed && tx.status.block_height != null}
        <details>
          <summary>{text.stamps}</summary>
          <p>{fillCopy(text.confirmed, { height: formatInt(tx.status.block_height) })}</p>
        </details>
      {:else if !tx.status?.confirmed}
        <details open>
          <summary>{text.waiting}</summary>
          <p>{text.reason}</p>
          {#if target != null && target > 0}
            <p>{fillCopy(text.compare, { rate, target: formatRate(target) })}</p>
          {/if}
        </details>
      {/if}
    {:else}
      <details open>
        <summary>{text.priority}</summary>
        <p>{text.rate}</p>
        {#if target != null && target > 0}
          <p>{fillCopy(text.sample, { rate: target, fee: formatInt(Math.ceil(140 * target)) })}</p>
        {/if}
      </details>
      {#if fullness}
        <details>
          <summary>{text.capacity}</summary>
          <p>{fillCopy(text.space, { fullness })}</p>
        </details>
      {/if}
    {/if}
  {/if}
</div>

<style>
  .learn {
    background: var(--paper-soft);
    border: 1px solid var(--line);
    border-radius: 14px;
    padding: 0 14px;
    font-size: 15px;
  }
  .learn-toggle, summary {
    font: 700 15px var(--font-body);
    color: var(--ink);
    cursor: pointer;
    min-height: 44px;
    padding: 12px 0;
  }
  .learn-toggle {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    border: none;
    background: none;
  }
  .learn-toggle :global(svg:last-child) {
    margin-left: auto;
    transition: transform 0.2s var(--ease-out);
  }
  .learn-toggle[aria-expanded=true] :global(svg:last-child) { transform: rotate(180deg); }
  .learn-toggle:hover, summary:hover, summary::marker { color: var(--orange); }
  details { border-top: 1px dashed var(--line-strong); }
  p { margin: 0; padding-bottom: 12px; color: var(--ink-soft); max-width: 68ch; }
  @media (prefers-reduced-motion: reduce) {
    .learn-toggle :global(svg:last-child) { transition: none; }
  }
</style>
