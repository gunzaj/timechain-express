<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { COPY } from '../lib/copy';
  import { settings, updateSetting } from '../lib/store';
  import { CURRENCIES, SYMBOLS, type Theme } from '../lib/config';
  import { formatFiat } from '../lib/format';
  import { live } from '../lib/live';
  import Icon from './Icon.svelte';

  export let onclose: () => void;
  const liveState = live.state;

  const themeChoices: Array<{ id: Theme; label: string }> = [
    { id: 'paper', label: COPY.settings.themePaper },
    { id: 'mint', label: COPY.settings.themeMint },
    { id: 'sky', label: COPY.settings.themeSky },
    { id: 'peach', label: COPY.settings.themePeach },
    { id: 'lilac', label: COPY.settings.themeLilac },
    { id: 'midnight', label: COPY.settings.themeMidnight },
  ];

  let panelEl: HTMLDivElement | null = null;
  let previousFocus: HTMLElement | null = null;

  onMount(() => {
    previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = panelEl?.querySelector<HTMLElement>('button, [href], input, select');
    (first ?? panelEl)?.focus();
  });

  onDestroy(() => {
    previousFocus?.focus?.();
  });

  function focusables(): HTMLElement[] {
    if (!panelEl) return [];
    return Array.from(panelEl.querySelectorAll<HTMLElement>('button, [href], input, select')).filter(
      (el) => !el.hasAttribute('disabled') && el.offsetParent !== null,
    );
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onclose();
      return;
    }
    if (e.key !== 'Tab') return;
    const list = focusables();
    if (list.length === 0) return;
    const first = list[0];
    const last = list[list.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panelEl)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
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
  <div class="settings-grabber" aria-hidden="true"></div>
  <div class="settings-head">
    <div class="settings-title-wrap">
      <span class="settings-icon" aria-hidden="true"><Icon name="settings" size={18} /></span>
      <h2 id="settings-title">{COPY.settings.title}</h2>
    </div>
    <button class="settings-close" type="button" aria-label={COPY.common.close} on:click={onclose}>
      <Icon name="close" size={18} />
    </button>
  </div>
  <p class="hint settings-note">{COPY.settings.savedNote}</p>

  <div class="settings-body">
    <div class="settings-row">
      <span class="settings-label">
        <Icon name="coin" size={16} /> {COPY.settings.currencyLabel}
        {#if $liveState.price != null && !$liveState.exampleMode}
          <strong aria-live="polite">{formatFiat($liveState.price)}</strong>
        {/if}
      </span>
      <div class="segmented" role="group" aria-label={COPY.settings.currencyLabel}>
        {#each CURRENCIES as code}
          <button type="button" aria-pressed={$settings.currency === code}
            on:click={() => updateSetting('currency', code)}>
            {SYMBOLS[code]} {code}
          </button>
        {/each}
      </div>
      <p class="hint">{COPY.settings.currencyNote}</p>
    </div>

    <div class="settings-row">
      <span class="settings-label"><Icon name="palette" size={16} /> {COPY.settings.themeLabel}</span>
      <div class="segmented theme-segmented" role="group" aria-label={COPY.settings.themeLabel}>
        {#each themeChoices as t (t.id)}
          <button
            type="button"
            class="theme-choice"
            data-theme-choice={t.id}
            aria-pressed={$settings.theme === t.id}
            on:click={() => updateSetting('theme', t.id)}
          >
            <span class="theme-dot" aria-hidden="true"></span>
            <span class="theme-name">{t.label}</span>
          </button>
        {/each}
      </div>
      <p class="hint">{COPY.settings.themeHint}</p>
    </div>

    <div class="settings-row">
      <span class="settings-label"><Icon name="reward" size={16} /> {COPY.settings.modeLabel}</span>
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
      <span class="settings-label"><Icon name="story" size={16} /> {COPY.settings.learnLabel}</span>
      <div class="segmented" role="group" aria-label={COPY.settings.learnLabel}>
        <button type="button" aria-pressed={$settings.learn} on:click={() => updateSetting('learn', true)}>
          {COPY.settings.learnShow}
        </button>
        <button type="button" aria-pressed={!$settings.learn} on:click={() => updateSetting('learn', false)}>
          {COPY.settings.learnHide}
        </button>
      </div>
      <p class="hint">{COPY.settings.learnHint}</p>
    </div>

    <div class="settings-row">
      <span class="settings-label"><Icon name="coin" size={16} /> {COPY.settings.unitsLabel}</span>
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
      <span class="settings-label"><Icon name="box" size={16} /> {COPY.settings.tokensLabel}</span>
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
      <span class="settings-label"><Icon name={$settings.sound ? 'sound' : 'soundOff'} size={16} /> {COPY.settings.soundLabel}</span>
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

    <a class="settings-about" href="#/about" on:click={onclose}>{COPY.settings.aboutLink}</a>
  </div>
</div>
