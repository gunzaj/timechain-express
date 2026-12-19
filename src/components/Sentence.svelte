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
