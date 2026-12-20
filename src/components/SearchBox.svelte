<script lang="ts">
  import { COPY } from '../lib/copy';
  import { classifyLookup } from '../lib/lookup';
  import { navigate } from '../lib/router';
  import { exampleMode } from '../lib/store';
  import Icon from './Icon.svelte';

  export let inputId = 'tracking-id';
  export let compact = false;
  export let allowExample = false;

  let value = '';
  let error = '';

  $: disabled = $exampleMode && !allowExample;

  function messageFor(code: 'empty' | 'invalid' | 'privateKey' | 'testnet'): string {
    if (code === 'privateKey') return COPY.depot.trackPrivate;
    if (code === 'testnet') return COPY.depot.trackTestnet;
    return COPY.depot.trackError;
  }

  function clear() {
    value = '';
    error = '';
  }

  function submit() {
    const result = classifyLookup(value);
    if (!result.ok) {
      error = result.error === 'empty' ? COPY.depot.trackError : messageFor(result.error);
      return;
    }
    if (disabled && (result.kind === 'address' || result.kind === 'wallet' || result.kind === 'tx')) {
      error = COPY.depot.trackExample;
      return;
    }
    error = '';
    navigate(result.hash);
  }
</script>

<form class="tracking" class:compact on:submit|preventDefault={submit}>
  {#if !compact}
    <label for={inputId}><Icon name="search" size={18} />{COPY.depot.track}</label>
  {/if}
  <div class="tracking-field">
    {#if compact}
      <span class="search-compact-icon" aria-hidden="true"><Icon name="search" size={16} /></span>
    {/if}
    <input
      id={inputId}
      bind:value
      on:input={() => (error = '')}
      placeholder={compact ? COPY.search.placeholder : COPY.depot.trackPlaceholder}
      aria-label={compact ? COPY.search.aria : undefined}
      aria-invalid={!!error}
      aria-describedby={`${inputId}-note`}
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      {disabled}
    />
    {#if value && !disabled}
      <button class="track-clear" type="button" on:click={clear} aria-label={COPY.common.clear}>
        <Icon name="close" size={16} />
      </button>
    {/if}
    <button class="btn" type="submit" {disabled}>{compact ? COPY.search.action : COPY.depot.trackAction}</button>
  </div>
  <small id={`${inputId}-note`} class:invalid={!!error} aria-live="polite">
    {disabled ? COPY.depot.trackExample : error || (compact ? '' : COPY.depot.trackPrivacy)}
  </small>
</form>
