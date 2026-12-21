<script lang="ts">
  import type { Segment } from '../lib/classify';

  export let segments: Segment[];
  export let big = false;
  export let compact = false;
  export let nerd = false;
  export let nerdLine = '';

  function chipClass(kind: Segment['t']): string {
    if (kind === 'text') return '';
    return `chip chip-${kind}`;
  }
</script>

<p class="sentence" class:big class:compact>
  {#each segments as seg, i (`${i}|${seg.t}|${seg.t === 'text' ? seg.text : `${seg.label}|${seg.sub ?? ''}`}`)}
    {#if seg.t === 'text'}{seg.text}{:else}<span
        class={chipClass(seg.t)}
        title={seg.tip ?? undefined}
      >{seg.label}{#if seg.sub}<span class="chip-sub">{seg.sub}</span>{/if}</span
      >{/if}
  {/each}
</p>
{#if nerd && nerdLine}
  <p class="nerd-line">{nerdLine}</p>
{/if}

<style>
  .sentence.big {
    margin: 0;
    font: 600 clamp(21px, 2vw, 28px)/1.42 var(--font-head);
    text-wrap: pretty;
  }
  .big .chip {
    color: var(--ink);
    padding: 0 .07em;
    line-height: inherit;
    background: linear-gradient(177deg, transparent 16%, var(--wash, var(--tier-economy-soft)) 23% 87%, transparent 94%);
    box-shadow: none;
    border-radius: 12% 6%;
  }
  .big .chip-amount, .big .chip-change { --wash: rgba(246, 211, 101, .42); }
  .big .chip-fee { --wash: var(--tier-normal-soft); }
  .big .chip-sub { font-size: .78em; }
</style>
