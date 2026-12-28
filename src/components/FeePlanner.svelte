<script lang="ts">
  import { fillCopy } from '../lib/copy';
  import { feeCopy as copy } from '../lib/feeCopy';
  import {
    meterScale,
    PARCEL_SIZES,
    positionFor,
    projectTestParcel,
    rateAt,
    type ParcelSizePreset,
  } from '../lib/feePlanner';
  import { feeFiat, formatRate, formatSats, satsToFiat } from '../lib/format';
  import { live } from '../lib/live';
  import { tierLines } from '../lib/market';
  import { currentMarket } from '../lib/store';
  import { estimateInclusion } from '../lib/tracking';
  import type { FeesRecommended } from '../lib/types';
  import { SANDBOX_COPY as sb } from '../lib/sandboxCopy';

  export let rate = 1;
  export let parcelVbytes = PARCEL_SIZES[0].vbytes;
  export let sandboxActive = false;
  export let onadjust: () => void;

  const liveState = live.state;
  let cached: FeesRecommended | null = null;
  let chosen: number | null = null;
  let sizePreset: ParcelSizePreset = 'simple';

  $: current = $liveState.feesRecommended;
  $: if (current && !$liveState.exampleMode) cached = current;
  $: scale = meterScale(current, cached);
  $: position = chosen ?? positionFor(scale.fees.halfHourFee, scale.maxRate);
  // An integer slider can't represent every high rate. Keep the exact initial quote.
  $: rate = chosen === null ? Math.max(1, scale.fees.halfHourFee) : rateAt(position, scale.maxRate);
  $: selectedSize = PARCEL_SIZES.find((p) => p.id === sizePreset) ?? PARCEL_SIZES[0];
  $: parcelVbytes = selectedSize.vbytes;
  $: projection = projectTestParcel(rate, parcelVbytes, $liveState.projected, scale.fees);
  $: totalFiat = satsToFiat(projection.totalSats, $liveState.price);
  $: wait = estimateInclusion(rate, scale.fees);
  $: lines = tierLines($currentMarket);
  // Each third of the dial represents a cargo colour, not a fixed price interval.
  $: angle = rate < lines.cheapBelow
    ? -90 + 60 * rate / lines.cheapBelow
    : rate < lines.rushedFrom
      ? -30 + 60 * (rate - lines.normalFrom) / (lines.rushedFrom - lines.normalFrom)
      : 30 + 60 * (rate - lines.rushedFrom) / Math.max(1, scale.maxRate - lines.rushedFrom);

  $: boardText = (() => {
    if (projection.truckIndex == null) {
      return scale.quiet ? copy.quiet(formatRate(scale.fees.fastestFee)) : wait ? copy.waits[wait] : '';
    }
    if (projection.behindQueue) {
      return fillCopy(sb.boardsBehind, { count: projection.visibleTrucks });
    }
    if (projection.truckIndex === 0) return sb.boardsNext;
    return fillCopy(sb.boardsTruck, { slot: projection.truckIndex + 1 });
  })();

  function slide(value: number) {
    chosen = value;
    sandboxActive = true;
    onadjust();
  }

  function pickSize(id: ParcelSizePreset) {
    sizePreset = id;
    sandboxActive = true;
    onadjust();
  }
</script>

<section aria-labelledby="meter-title">
  <h2 id="meter-title">{copy.title}</h2>
  <svg viewBox="0 0 212 111" aria-hidden="true" stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round">
    <path d="M6 104 A100 100 0 0 1 56 17.4 L66 34.72 A80 80 0 0 0 26 104Z" fill="var(--tier-economy)" />
    <path d="M56 17.4 A100 100 0 0 1 156 17.4 L146 34.72 A80 80 0 0 0 66 34.72Z" fill="var(--tier-normal)" />
    <path d="M156 17.4 A100 100 0 0 1 206 104 H186 A80 80 0 0 0 146 34.72Z" fill="var(--tier-rushed)" />
    {#each Array(19) as _, i}
      <path d={`M106 30v${i % 3 ? 4 : 9}`} transform={`rotate(${i * 10 - 90} 106 104)`} stroke-linecap="round"/>
    {/each}
    <path d="M101 100L106 17L111 100Z" transform={`rotate(${angle} 106 100)`} fill="var(--ink)" />
    <circle cx="106" cy="100" r="8" fill="var(--orange)" />
    <circle cx="106" cy="100" r="2" fill="var(--ink)" />
  </svg>
  <div class="reading"><strong>{formatRate(rate)}</strong> {copy.unit}</div>
  <p class="fee-total">
    {#if totalFiat != null}
      {fillCopy(sb.feeLine, { sats: formatSats(projection.totalSats), fiat: `~${feeFiat(totalFiat)}`, size: parcelVbytes })}
    {:else}
      {fillCopy(sb.feeLineNoFiat, { sats: formatSats(projection.totalSats), size: parcelVbytes })}
    {/if}
  </p>

  <div class="sizes" role="group" aria-label={sb.sizeGroup}>
    {#each PARCEL_SIZES as preset (preset.id)}
      <button
        type="button"
        aria-pressed={sizePreset === preset.id}
        on:click={() => pickSize(preset.id)}
      >
        <b>{sb.sizes[preset.id].name}</b>
        <small>{sb.sizes[preset.id].detail}</small>
      </button>
    {/each}
  </div>

  <div class="dial">
    <input type="range" min="0" max="100" step="1" value={position}
      aria-label={copy.rate} aria-valuetext={`${formatRate(rate)} ${copy.unit}`}
      on:input={event => slide(event.currentTarget.valueAsNumber)} />
    <div class="ticks" aria-hidden="true">
      {#each scale.ticks as tick}
        {@const left = positionFor(tick, scale.maxRate)}
        <span style:left={`${left}%`}>
          {#if left === 0 || left === 100 || (tick === Math.ceil(scale.fees.fastestFee) && left > 14 && left < 86)}
            {formatRate(tick)}
          {/if}
        </span>
      {/each}
    </div>
  </div>
  <p class="wait" aria-live="polite">
    {boardText}
  </p>
  {#if scale.estimated || $liveState.status === 'offline'}
    <small>{copy.cached}</small>
  {:else if $liveState.exampleMode}
    <small>{copy.example}</small>
  {/if}
</section>

<style>
  section {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 18px clamp(16px, 2vw, 32px);
    text-align: center;
    color: var(--ink);
    background: var(--paper-card);
    border: 1.5px solid var(--ink);
    border-radius: 14px;
    box-shadow: 0 2px 0 rgba(44,38,33,.12);
  }
  h2 { margin: 0; font: 750 24px/1.1 'Fraunces', Georgia, serif; }
  svg { width: min(52%, 168px); margin: 10px auto 4px; }
  .reading, .ticks { font: 600 14px/1.2 'JetBrains Mono', monospace; }
  strong { font-size: 28px; }
  p { margin: 3px 0; font-size: 14px; line-height: 1.35; color: var(--ink-soft); }
  .fee-total { font-weight: 600; color: var(--ink); }
  .sizes {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    width: 100%;
    margin: 10px 0 6px;
  }
  .sizes button {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 6px 5px;
    border-radius: 10px;
    border: 1.5px solid var(--rule-strong);
    background: var(--paper-white);
    color: var(--ink);
    cursor: pointer;
    font: inherit;
  }
  .sizes button b { font-size: 12px; line-height: 1.2; }
  .sizes button small { font-size: 11px; color: var(--ink-soft); font-family: var(--font-mono); }
  .sizes button[aria-pressed='true'] {
    background: var(--ink);
    color: var(--paper-white);
    border-color: var(--ink);
  }
  .sizes button[aria-pressed='true'] small { color: var(--paper-deep); }
  .dial { width: 100%; }
  input {
    margin: 0;
    width: 100%;
    height: 36px;
    appearance: none;
    cursor: pointer;
    background: transparent;
  }
  input::-webkit-slider-runnable-track {
    background: var(--paper-deep); border: 1.5px solid var(--ink); height: 8px; border-radius: 6px;
  }
  input::-moz-range-track {
    background: var(--paper-deep); border: 1.5px solid var(--ink); height: 6px; border-radius: 6px;
  }
  input::-webkit-slider-thumb {
    appearance: none;
    background: var(--orange); border: 2px solid var(--ink); border-radius: 50%;
    width: 22px; height: 22px; margin-top: -8px;
  }
  input::-moz-range-thumb {
    background: var(--orange); border: 2px solid var(--ink); border-radius: 50%;
    width: 18px; height: 18px;
  }
  .ticks { position: relative; margin: -8px 11px 4px; height: 22px; color: var(--ink-soft); font-size: 12px; }
  span { position: absolute; transform: translateX(-50%); }
  span::before { content: ''; display: block; width: 1px; height: 4px; margin: 0 auto 2px; background: var(--ink-soft); }
  .wait { color: var(--ink); font-weight: 700; font-size: 15px; }
  small { color: var(--ink-soft); }
</style>
