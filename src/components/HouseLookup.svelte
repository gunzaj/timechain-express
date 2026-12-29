<script lang="ts">
  import { HOUSE, COPY } from '../lib/copy';
  import { SAMPLE_ADDRESS, SAMPLE_XPUB } from '../lib/config';
  import { classifyLookup, lookupHash } from '../lib/lookup';
  import { navigate } from '../lib/router';
  import House from './House.svelte';
  import HouseTree from './HouseTree.svelte';
  import SavedAddresses from './SavedAddresses.svelte';

  let value = '';
  let error = '';

  function submit() {
    const result = classifyLookup(value);
    if (result.ok && (result.kind === 'address' || result.kind === 'wallet')) {
      navigate(result.hash);
    } else if (!result.ok && result.error === 'privateKey') {
      value = '';
      error = COPY.depot.trackPrivate;
    } else {
      error = !result.ok && result.error === 'testnet' ? COPY.depot.trackTestnet : HOUSE.invalid;
    }
  }
</script>

<section>
  <h1>{HOUSE.title}</h1>
  <p>{HOUSE.intro}</p>
  <form on:submit|preventDefault={submit}>
    <input id="address-search" aria-label={HOUSE.paste} placeholder={HOUSE.paste} autocomplete="off"
      spellcheck="false" autocapitalize="none" bind:value on:input={() => error = ''} />
    <button class="btn" type="submit">{HOUSE.open}</button>
  </form>
  {#if error}<p role="alert">{error}</p>{/if}
  <p class="hint">{HOUSE.caution}</p>
  <div class="examples">
    <div>
      <div class="hill"><House landscape /></div>
      <a class="btn secondary" href={lookupHash('address', SAMPLE_ADDRESS)}>{HOUSE.sampleAddress}</a>
    </div>
    <div>
      <HouseTree />
      <a class="btn secondary" href={lookupHash('wallet', SAMPLE_XPUB)}>{HOUSE.sampleWallet}</a>
    </div>
  </div>
  <SavedAddresses />
  <p class="hint">{COPY.wallet.privacy}</p>
</section>

<style>
  section { text-align: center; margin: 1rem auto; max-width: 1020px; width: 100%; }
  p { margin: 10px auto; color: var(--ink-soft); max-width: 72ch; }
  form {
    margin: 24px auto 0; display: flex; align-items: center; max-width: 620px;
    border: 1.5px solid var(--ink); border-radius: 32px; padding: 5px;
    background: var(--paper-card); box-shadow: 0 2px 0 var(--rule);
  }
  input { flex: 1; min-width: 0; padding: 10px 14px; color: inherit; background: none; border: 0; font: 16px var(--font-body); }
  .btn { border-radius: 32px; }
  .examples { display: grid; grid-template-columns: 2fr 3fr; gap: 32px; margin: 36px auto; }
  .examples > div { display: grid; grid-template-rows: 1fr auto; place-items: center; gap: 18px; }
  .hill { width: min(100%, 370px); }
  @media (max-width: 730px) {
    .examples { grid-template-columns: 100%; margin: 24px auto; }
    .hill { width: 220px; }
  }
</style>
