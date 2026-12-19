<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import Icon from './Icon.svelte';

  export let stamps: number;
  export let compact = false;

  $: shown = Math.min(6, Math.max(0, stamps));
  $: extra = Math.max(0, stamps - 6);
</script>

<span
  class="stamps"
  role="img"
  aria-label={fillCopy(COPY.parcel.stampsAria, { n: Math.min(6, stamps) })}
>
  {#each Array(6) as _, i (i)}
    <span class="stamp" class:filled={i < shown}>
      {#if i < shown}<Icon name="check" size={compact ? 12 : 14} strokeWidth={3} />{/if}
    </span>
  {/each}
  {#if extra > 0}
    <span class="stamp extra">{fillCopy(COPY.parcel.stampsPlus, { n: extra })}</span>
  {/if}
</span>
