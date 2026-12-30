<script lang="ts">
  import { onMount } from 'svelte';
  import { COPY } from '../lib/copy';
  import { classifyLookup } from '../lib/lookup';
  import { navigate } from '../lib/router';
  import { exampleMode } from '../lib/store';
  import { SAMPLE_PARCEL } from '../lib/config';
  import { SAMPLE_XPUB } from '../lib/config';
  import { live } from '../lib/live';
  import { isPhone } from '../lib/phone';
  import Icon from './Icon.svelte';
  import type PostalMarkType from './PostalMark.svelte';

  export let inputId = 'tracking-id';
  export let compact = false;
  export let allowExample = false;

  let value = '';
  let error = '';
  const liveState = live.state;
  let showSamples = false;
  let focused = false;
  let nodTrigger = 0;
  let Mark: typeof PostalMarkType | null = null;
  onMount(async () => { Mark = (await import('./PostalMark.svelte')).default; });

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
    showSamples = false;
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
    nodTrigger += 1;
    navigate(result.hash);
  }
</script>

<form class="tracking" class:compact on:submit|preventDefault={submit}
  on:focusout={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) showSamples = false; }}>
  {#if !compact}
    <label for={inputId}><Icon name="search" size={18} />{COPY.depot.track}</label>
  {/if}
  <div class="tracking-row">
    <span class="mark-slot" style="width:{compact ? 38 : 54}px;height:{compact ? 38 : 54}px" aria-hidden="true">{#if Mark}<svelte:component this={Mark} size={compact ? 38 : 54} typing={focused} textLength={value.length} {nodTrigger} />{/if}</span>
    <div class="tracking-field">
    <input
      id={inputId}
      bind:value
      on:focus={() => { showSamples = true; focused = true; }}
      on:blur={() => { focused = false; }}
      on:keydown={e => { if (e.key === 'Escape') showSamples = false; }}
      on:input={() => { error = ''; showSamples = !value; }}
      placeholder={!compact ? COPY.depot.trackPlaceholder : $isPhone && !showSamples ? COPY.search.label : COPY.search.placeholder}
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
    <button class:btn={!compact} class:search-submit={compact} type="submit" {disabled} aria-label={compact ? COPY.search.action : undefined}>
      {#if compact}<Icon name="search" size={18} />{:else}{COPY.depot.trackAction}{/if}
    </button>
    </div>
  </div>
  <small id={`${inputId}-note`} class:invalid={!!error} aria-live="polite">
    {disabled ? COPY.depot.trackExample : error || (compact ? '' : COPY.depot.trackPrivacy)}
  </small>
  {#if compact && showSamples && !value && !error}
    <div class="jumps">
      <a href={$liveState.tip ? `#/truck/${$liveState.tip.height}` : '#/'}>{COPY.search.latest}</a>
      <a href="#/truck/57043">{COPY.search.pizza}</a>
      <a href={`#/tx/${SAMPLE_PARCEL}`}>{COPY.search.sample}</a>
      <a href={`#/wallet/${SAMPLE_XPUB}`}>{COPY.search.wallet}</a>
    </div>
  {/if}
</form>

<style>
  .compact { position: relative; gap: 0; }
  .tracking-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
  .mark-slot { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .tracking-row .tracking-field { flex: 1; min-width: 0; }
  .compact .tracking-field {
    border: 1.5px solid var(--ink);
    background: var(--paper-card);
    border-radius: 99px;
    padding: 0 2px 0 15px;
    box-shadow: var(--shadow-xs);
  }
  .search-submit {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .compact small { display: none; }
  .jumps, .compact small.invalid {
    position: absolute;
    top: calc(100% + 8px);
    left: 0;
    width: max(100%, 300px);
    max-width: calc(100vw - 32px);
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding: 12px;
    border: 1px solid var(--rule-strong);
    border-radius: 14px;
    background: var(--paper-card);
    box-shadow: var(--shadow-pop);
    z-index: 2;
  }
  .jumps a {
    text-decoration: none;
    color: var(--ink);
    font-size: 14px;
    font-weight: 600;
    border-radius: 30px;
    padding: 7px 10px;
    background: var(--paper-deep);
  }
  .jumps a:hover { background: var(--sun); }
  @media (max-width: 520px) {
    .compact .mark-slot { display: none; }
  }
</style>
