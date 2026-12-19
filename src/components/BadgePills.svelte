<script lang="ts">
  import { BADGES_BY_ID } from '../lib/typesTable';
  import Icon from './Icon.svelte';

  export let badges: string[] = [];

  $: items = badges.map((id) => BADGES_BY_ID[id]).filter(Boolean);
</script>

{#if items.length}
  <div class="badge-row">
    {#each items as b (b.id)}
      <span class="badge-pill" title={b.rule}>
        <Icon name={b.icon} size={14} strokeWidth={2.2} />
        {b.name}
      </span>
    {/each}
  </div>
{/if}
