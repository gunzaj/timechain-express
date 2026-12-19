<script lang="ts">
  import { live } from '../lib/live';
  import { fillCopy } from '../lib/copy';
  import { OFFLINE } from '../lib/offlineCopy';
  import { savedBlocks } from '../lib/savedBlocks';

  const state = live.state;
  $: offline = $state.status === 'offline' && !$state.exampleMode;
  $: saved = offline ? savedBlocks() : null;
</script>

{#if offline}
  <aside class="notice">
    <span role="status">
      {OFFLINE.unavailable}
      {#if $state.tip && $state.lastUpdated}
        {fillCopy(OFFLINE.updated, { date: new Date($state.lastUpdated).toLocaleString() })}
      {/if}
    </span>
    {#if saved}
      {#await saved then entries}
        {#if entries.length}
          <nav aria-label={OFFLINE.saved}>
            {OFFLINE.saved}
            {#each entries as { block }}
              <a href={`#/truck/${block.height}`}>#{block.height}</a>
            {/each}
          </nav>
        {/if}
      {/await}
    {/if}
  </aside>
{/if}

<style>
  .notice {
    background: var(--paper-3);
    color: var(--ink);
    padding: 12px 16px;
    text-align: center;
    font-size: 15px;
  }
  nav { display: flex; flex-wrap: wrap; gap: 0 12px; align-items: center; justify-content: center; }
  a { color: inherit; text-decoration: underline; padding: 8px 0; }
</style>
