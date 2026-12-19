<script lang="ts">
  import { COPY } from '../lib/copy';
  import { settings, updateSetting } from '../lib/store';
  import Icon from './Icon.svelte';

  export let onclose: () => void;

  let panelEl: HTMLDivElement | null = null;

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onclose();
    }
  }

  $: if (panelEl) {
    const first = panelEl.querySelector<HTMLElement>('button, [href], input, select');
    first?.focus();
    panelEl.focus();
  }
</script>

<svelte:window on:keydown={onKey} />

<div class="settings-backdrop" role="presentation" on:click={onclose}></div>
<div
  class="settings-panel"
  role="dialog"
  aria-modal="true"
  aria-labelledby="settings-title"
  tabindex="-1"
  bind:this={panelEl}
>
  <div class="settings-head">
    <h2 id="settings-title">{COPY.settings.title}</h2>
    <button class="settings-close" type="button" aria-label={COPY.common.close} on:click={onclose}>
      <Icon name="close" size={18} />
    </button>
  </div>
  <p class="hint" style="margin-bottom:8px">{COPY.settings.savedNote}</p>

  <div class="settings-row">
    <span class="settings-label">{COPY.settings.modeLabel}</span>
    <div class="segmented" role="group" aria-label={COPY.settings.modeLabel}>
      <button type="button" aria-pressed={!$settings.nerd} on:click={() => updateSetting('nerd', false)}>
        {COPY.settings.modeBeginner}
      </button>
      <button type="button" aria-pressed={$settings.nerd} on:click={() => updateSetting('nerd', true)}>
        {COPY.settings.modeNerd}
      </button>
    </div>
    <p class="hint">{COPY.settings.modeHint}</p>
  </div>

  <div class="settings-row">
    <span class="settings-label">{COPY.settings.unitsLabel}</span>
    <div class="segmented" role="group" aria-label={COPY.settings.unitsLabel}>
      <button type="button" aria-pressed={$settings.units === 'btc'} on:click={() => updateSetting('units', 'btc')}>
        {COPY.settings.unitsBtc}
      </button>
      <button type="button" aria-pressed={$settings.units === 'sats'} on:click={() => updateSetting('units', 'sats')}>
        {COPY.settings.unitsSats}
      </button>
    </div>
    <p class="hint">{COPY.settings.unitsHint}</p>
  </div>

  <div class="settings-row">
    <span class="settings-label">{COPY.settings.tokensLabel}</span>
    <div class="segmented" role="group" aria-label={COPY.settings.tokensLabel}>
      <button type="button" aria-pressed={$settings.tokens === 'show'} on:click={() => updateSetting('tokens', 'show')}>
        {COPY.settings.tokensShow}
      </button>
      <button type="button" aria-pressed={$settings.tokens === 'collapse'} on:click={() => updateSetting('tokens', 'collapse')}>
        {COPY.settings.tokensCollapse}
      </button>
      <button type="button" aria-pressed={$settings.tokens === 'hide'} on:click={() => updateSetting('tokens', 'hide')}>
        {COPY.settings.tokensHide}
      </button>
    </div>
    <p class="hint">{COPY.settings.tokensHint}</p>
  </div>

  <div class="settings-row">
    <span class="settings-label">{COPY.settings.soundLabel}</span>
    <div class="segmented" role="group" aria-label={COPY.settings.soundLabel}>
      <button type="button" aria-pressed={$settings.sound} on:click={() => updateSetting('sound', true)}>
        {COPY.settings.soundOn}
      </button>
      <button type="button" aria-pressed={!$settings.sound} on:click={() => updateSetting('sound', false)}>
        {COPY.settings.soundOff}
      </button>
    </div>
    <p class="hint">{COPY.settings.soundHint}</p>
  </div>
</div>
