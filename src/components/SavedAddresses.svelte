<script lang="ts">
  import { fillCopy } from '../lib/copy';
  import { shortId } from '../lib/format';
  import { lookupHash } from '../lib/lookup';
  import {
    MAX_LABEL_LENGTH,
    normalizeSavedId,
    removeAddress,
    renameAddress,
    savedAddresses,
    type SavedAddress,
  } from '../lib/savedAddresses';
  import { SAVED_ADDR_COPY as copy } from '../lib/upgradesCopy';

  export let currentId = '';
  $: normalizedCurrentId = normalizeSavedId(currentId);

  let editingId = '';
  let draftLabel = '';

  function startEdit(item: SavedAddress) {
    editingId = item.id;
    draftLabel = item.label;
  }

  function saveEdit(id: string) {
    renameAddress(id, draftLabel);
    editingId = '';
    draftLabel = '';
  }

  function cancelEdit() {
    editingId = '';
    draftLabel = '';
  }

  function displayLabel(item: SavedAddress): string {
    if (item.label) return item.label;
    return fillCopy(copy.unnamed, {
      kind: item.kind === 'wallet' ? copy.kindWallet : copy.kindAddress,
    });
  }
</script>

<section class="saved-shelf no-print" aria-labelledby="saved-addresses-title">
  <div class="shelf-head">
    <h2 id="saved-addresses-title">{copy.shelfTitle}</h2>
    <span class="hint">{copy.shelfHint}</span>
  </div>

  {#if $savedAddresses.length === 0}
    <p class="empty">{copy.shelfEmpty}</p>
  {:else}
    <ul class="shelf-list">
      {#each $savedAddresses as item (item.id)}
        <li class:active={item.id === normalizedCurrentId}>
          {#if editingId === item.id}
            <form class="edit-row" on:submit|preventDefault={() => saveEdit(item.id)}>
              <input
                type="text"
                maxlength={MAX_LABEL_LENGTH}
                bind:value={draftLabel}
                aria-label={copy.labelPrompt}
                placeholder={copy.labelPlaceholder}
              />
              <button type="submit" class="btn small">{copy.saveConfirm}</button>
              <button type="button" class="btn secondary small" on:click={cancelEdit}>{copy.cancel}</button>
            </form>
          {:else}
            <a class="item-link" href={lookupHash(item.kind, item.id)}>
              <span class="kind-pill">{item.kind === 'wallet' ? copy.kindWallet : copy.kindAddress}</span>
              <strong>{displayLabel(item)}</strong>
              <span class="mono id">{shortId(item.id, 10, 8)}</span>
            </a>
            <div class="item-actions">
              <button type="button" class="text-btn" on:click={() => startEdit(item)}>{copy.editLabel}</button>
              <button type="button" class="text-btn danger" on:click={() => removeAddress(item.id)}>{copy.remove}</button>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .saved-shelf {
    width: 100%;
    box-sizing: border-box;
    text-align: left;
    background: var(--paper-card);
    border: 1.5px solid var(--ink);
    border-radius: 14px;
    padding: 18px 20px;
    margin: 24px auto 0;
    box-shadow: var(--shadow-xs);
  }
  .shelf-head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 12px;
  }
  .shelf-head h2 {
    margin: 0;
    font: 700 20px/1.2 var(--font-head);
  }
  .empty {
    margin: 0;
    color: var(--ink-soft);
    font-size: 14px;
  }
  .shelf-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .shelf-list li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 10px 12px;
    background: var(--paper-white);
    border: 1px solid var(--rule-strong);
    border-radius: 10px;
  }
  .shelf-list li.active {
    border-color: var(--ink);
    background: var(--tier-normal-soft);
  }
  .item-link {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    color: var(--ink);
    text-decoration: none;
    min-width: 0;
    flex: 1;
  }
  .item-link:hover strong {
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .kind-pill {
    font: 700 11px var(--font-mono);
    text-transform: uppercase;
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--paper-deep);
    border: 1px solid var(--rule-strong);
  }
  .id {
    font-size: 13px;
    color: var(--ink-soft);
  }
  .item-actions {
    display: flex;
    gap: 10px;
  }
  .text-btn {
    background: none;
    border: 0;
    padding: 4px 6px;
    font: 650 13px var(--font-body);
    color: var(--teal);
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  .text-btn.danger {
    color: var(--tier-rushed);
  }
  .edit-row {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    width: 100%;
    align-items: center;
  }
  .edit-row input {
    flex: 1;
    min-width: 160px;
    padding: 7px 10px;
    border: 1.5px solid var(--ink);
    border-radius: 8px;
    background: var(--paper-white);
    font: 500 14px var(--font-body);
  }
</style>
