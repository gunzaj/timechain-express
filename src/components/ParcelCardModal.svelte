<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import {
    drawParcelCard, loadCardFonts, renderParcelPng,
    type CardFormat, type CardTheme, type ParcelCardInput, type ParcelCardMode,
  } from '../lib/card';
  import { TIME } from '../lib/timeCopy';
  import { PARCEL_CARD_COPY as copy } from '../lib/upgradesCopy';
  import { prefersReducedMotion } from '../lib/motionClock';

  export let amountText: string;
  export let fiatText: string | null = null;
  export let feeText: string;
  export let rateText: string;
  export let truckHeight: number | null = null;
  export let dateText: string;
  export let stamps: number;
  export let txid: string;
  export let onclose: () => void;

  const themes = Object.keys(TIME.themes) as CardTheme[];

  let mode: ParcelCardMode = 'receipt';
  let note = '';
  let theme: CardTheme = 'parchment';
  let previewFormat: CardFormat = 'portrait';
  let canvas: HTMLCanvasElement;
  let downloading: CardFormat | null = null;
  let error = '';
  let ready = false;
  let dealing = false;
  let dealTimer: ReturnType<typeof setTimeout>;

  function triggerDeal() {
    if (prefersReducedMotion()) return;
    dealing = false;
    clearTimeout(dealTimer);
    requestAnimationFrame(() => {
      dealing = true;
      dealTimer = setTimeout(() => { dealing = false; }, 760);
    });
  }

  function setMode(next: ParcelCardMode) {
    if (mode === next) return;
    mode = next;
    triggerDeal();
  }

  function setTheme(next: CardTheme) {
    if (theme === next) return;
    theme = next;
    triggerDeal();
  }

  $: input = {
    mode,
    note,
    amountText,
    fiatText,
    feeText,
    rateText,
    truckHeight,
    dateText,
    stamps,
    txid,
    theme,
    format: previewFormat,
  } satisfies ParcelCardInput;

  $: if (ready && canvas && input) {
    try {
      drawParcelCard(canvas, input);
    } catch {
      error = TIME.drawError;
    }
  }

  onMount(async () => {
    try {
      await loadCardFonts();
    } catch {
      // Fonts may already be loaded or fallback cleanly
    }
    ready = true;
    triggerDeal();
    await tick();
    if (canvas) {
      try {
        drawParcelCard(canvas, input);
      } catch {
        error = TIME.drawError;
      }
    }
  });

  function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape') onclose();
  }

  async function download(format: CardFormat) {
    if (downloading) return;
    downloading = format;
    error = '';
    try {
      const blob = await renderParcelPng({ ...input, format });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const prefix = mode === 'gift' ? 'timechain-gift' : 'timechain-receipt';
      a.download = `${prefix}-${txid.slice(0, 8)}-${format}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    } catch {
      error = TIME.exportError;
    } finally {
      downloading = null;
    }
  }

  onDestroy(() => {
    downloading = null;
    clearTimeout(dealTimer);
  });
</script>

<svelte:window on:keydown={onKey} />

<div class="backdrop" role="presentation" on:click|self={onclose}>
  <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="parcel-card-title">
    <div class="dialog-head">
      <h2 id="parcel-card-title">{copy.modalTitle}</h2>
      <button type="button" class="close-btn" on:click={onclose} aria-label={copy.close}>
        {copy.close}
      </button>
    </div>

    <div class="dialog-body">
      <div class="controls">
        <div class="field">
          <span class="label">{copy.modeLabel}</span>
          <div class="pills" role="group" aria-label={copy.modeLabel}>
            <button type="button" aria-pressed={mode === 'receipt'} on:click={() => setMode('receipt')}>
              {copy.modeReceipt}
            </button>
            <button type="button" aria-pressed={mode === 'gift'} on:click={() => setMode('gift')}>
              {copy.modeGift}
            </button>
          </div>
        </div>

        <div class="field">
          <label class="label" for="parcel-card-note">{copy.noteLabel}</label>
          <input
            id="parcel-card-note"
            type="text"
            maxlength="60"
            bind:value={note}
            placeholder={mode === 'gift' ? copy.notePlaceholderGift : copy.notePlaceholderReceipt}
          />
        </div>

        <div class="field">
          <span class="label">{copy.themeLabel}</span>
          <div class="pills" role="group" aria-label={copy.themeLabel}>
            {#each themes as th (th)}
              <button type="button" aria-pressed={theme === th} on:click={() => setTheme(th)}>
                {TIME.themes[th]}
              </button>
            {/each}
          </div>
        </div>

        <div class="downloads">
          <button
            type="button"
            class="btn"
            disabled={downloading !== null}
            on:click={() => download('portrait')}
          >
            {downloading === 'portrait' ? copy.downloading : copy.downloadPortrait}
          </button>
          <button
            type="button"
            class="btn secondary"
            disabled={downloading !== null}
            on:click={() => download('landscape')}
          >
            {downloading === 'landscape' ? copy.downloading : copy.downloadLandscape}
          </button>
        </div>

        {#if error}
          <p class="err" role="alert">{error}</p>
        {/if}
      </div>

      <div class="preview">
        <canvas bind:this={canvas} class:dealing width="900" height="1200"></canvas>
      </div>
    </div>
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(44, 38, 33, 0.45);
    display: grid;
    place-items: center;
    padding: 16px;
    overflow-y: auto;
  }
  .dialog {
    width: min(920px, 100%);
    max-height: 92vh;
    overflow-y: auto;
    background: var(--paper-card);
    color: var(--ink);
    border: 2px solid var(--ink);
    border-radius: 16px;
    box-shadow: 0 8px 0 rgba(44, 38, 33, 0.2);
    padding: 20px 22px;
  }
  .dialog-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--rule);
  }
  .dialog-head h2 {
    margin: 0;
    font: 700 22px/1.2 var(--font-head);
  }
  .close-btn {
    border: 1.5px solid var(--ink);
    background: var(--paper-white);
    color: var(--ink);
    border-radius: 999px;
    padding: 6px 14px;
    font: 650 14px var(--font-body);
    cursor: pointer;
  }
  .close-btn:hover {
    background: var(--sun);
  }
  .dialog-body {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(240px, 340px);
    gap: 24px;
    margin-top: 16px;
    align-items: start;
  }
  .controls {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .label {
    font: 700 13px var(--font-body);
    color: var(--ink-soft);
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .pills {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .pills button {
    border: 1.5px solid var(--rule-strong);
    background: var(--paper-white);
    color: var(--ink);
    border-radius: 999px;
    padding: 8px 14px;
    font: 650 14px var(--font-body);
    cursor: pointer;
  }
  .pills button[aria-pressed='true'] {
    background: var(--ink);
    color: var(--paper-white);
    border-color: var(--ink);
  }
  input {
    padding: 10px 12px;
    border: 1.5px solid var(--ink);
    border-radius: 10px;
    background: var(--paper-white);
    color: var(--ink);
    font: 500 15px var(--font-body);
  }
  .downloads {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 6px;
  }
  .preview {
    display: flex;
    justify-content: center;
    perspective: 1200px;
    overflow: hidden;
    background: var(--paper-deep);
    border: 1.5px solid var(--rule-strong);
    border-radius: 12px;
    padding: 12px;
  }
  canvas {
    width: 100%;
    height: auto;
    border-radius: 6px;
    display: block;
    transform-origin: 50% 100%;
    box-shadow: 0 10px 24px rgba(44, 38, 33, 0.16), 0 2px 0 rgba(44, 38, 33, 0.18);
  }
  canvas.dealing {
    animation: paper-deal 0.72s cubic-bezier(0.2, 0.9, 0.28, 1.12) both;
  }
  @keyframes paper-deal {
    0% { transform: translate(-42%, 16%) rotate(-14deg) rotateY(26deg) scale(0.92); opacity: 0; }
    45% { opacity: 1; }
    70% { transform: translate(2%, -2%) rotate(2.2deg) rotateY(-4deg) scale(1.015); }
    86% { transform: translate(-0.5%, 0.5%) rotate(-0.8deg) scale(0.995); }
    100% { transform: none; opacity: 1; }
  }
  @media (prefers-reduced-motion: reduce) {
    canvas.dealing { animation: none; }
  }
  .err {
    color: var(--tier-rushed);
    font-weight: 600;
    margin: 0;
  }
  @media (max-width: 760px) {
    .dialog-body {
      grid-template-columns: 1fr;
    }
    .preview canvas {
      max-width: 280px;
    }
  }
</style>
