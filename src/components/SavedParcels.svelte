<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { shortId } from '../lib/format';
  import { live } from '../lib/live';
  import { exampleMode } from '../lib/store';
  import { pins, setPinned, stampCount, storageFailed, tracking } from '../lib/tracking';
  import { trackingCopy as t } from '../lib/trackingCopy';
  import StampDots from './StampDots.svelte';
  import TrackingAlerts from './TrackingAlerts.svelte';

  const liveState = live.state;
</script>

{#if $pins.length}
  <section class="saved-parcels" aria-labelledby="saved-parcels-title">
    <h2 id="saved-parcels-title">{t.title}</h2>
    <p class="hint">{t.privacy}</p>
    {#if $exampleMode || $tracking.offline}
      <p role="status">{$exampleMode ? t.paused : t.offline}</p>
    {/if}
    <ul>
      {#each $pins as id (id)}
        {@const reading = $tracking.readings[id]}
        {@const stamps = stampCount(reading?.status, $liveState.tip?.height)}
        <li>
          {#if $exampleMode}
            <code>{shortId(id)}</code>
          {:else}
            <a class="mono" href={`#/tx/${id}`}>{shortId(id)}</a>
          {/if}
          <button class="btn secondary small" type="button" on:click={() => setPinned(id, false)}
            aria-label={fillCopy(t.removeLabel, { id: shortId(id) })}>{t.remove}</button>
          {#if !$exampleMode}
            <div class="progress" aria-live="polite">
              {#if reading?.status}
                <StampDots {stamps} compact />
                {stamps >= 6 ? COPY.parcel.stampsDelivered : stamps ? COPY.parcel.stampsLoaded : COPY.parcel.stampsWaiting}
              {:else if !reading?.error && !$tracking.offline}
                {t.checking}
              {/if}
              {#if reading?.error && !$tracking.offline}<span class="hint">{t[reading.error]}</span>{/if}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
    {#if !$exampleMode}<TrackingAlerts />{/if}
  </section>
{/if}
{#if $storageFailed}<p class="hint" role="status">{t.storage}</p>{/if}

<style>
  .saved-parcels {
    background: linear-gradient(180deg, var(--card-hi) 0%, var(--card) 100%);
    border: 1.5px solid var(--line-strong);
    border-radius: 18px;
    padding: clamp(14px, 3vw, 22px);
    box-shadow: var(--shadow-sm);
  }
  h2 { margin: 0; font-size: 21px; }
  ul { margin: 8px 0 0; padding: 0; list-style: none; }
  li, .progress { display: flex; gap: 10px 16px; flex-wrap: wrap; align-items: center; }
  li { border-block: 1px dashed var(--line-strong); padding-block: 12px; }
  li + li { border-top: none; }
  button { order: 1; margin-left: auto; }
  .progress { font-size: 14px; }
  @media (max-width: 760px) {
    button { order: 0; }
    .progress { flex-basis: 100%; }
  }
</style>
