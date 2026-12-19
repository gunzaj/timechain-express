<script lang="ts">
  import { feeCopy as copy } from '../lib/feeCopy';
  import { MAX_VSIZE, planFees, validSize } from '../lib/feePlanner';
  import { feeFiat, formatInt, formatSats } from '../lib/format';
  import { live } from '../lib/live';

  const liveState = live.state;
  let size: number | undefined = 140;
  $: plan = validSize(size) ? planFees($liveState.feesRecommended, size, $liveState.price) : null;
  $: savings = plan?.savings;
</script>

<div class="planner">
  <h2 id="price-title">{copy.title}</h2>
  <div class="size">
    <label for="fee-size">{copy.size}</label>
    <input id="fee-size" type="number" inputmode="numeric" min="1" max={MAX_VSIZE}
      step="1" required bind:value={size} aria-invalid={!validSize(size)}
      aria-describedby={validSize(size) ? 'fee-help' : 'fee-error'} />
    <span>{copy.unit}</span>
  </div>
  <p id="fee-help">{copy.sizeHint}</p>

  <div aria-live="polite" aria-atomic="true">
    {#if !validSize(size)}
      <p id="fee-error">{copy.invalid(formatInt(MAX_VSIZE))}</p>
    {:else if plan}
      {#if $liveState.exampleMode}
        <strong>{copy.example}</strong>
      {:else if $liveState.status === 'offline'}
        <strong>{copy.offline}</strong>
      {/if}
      <dl>
        {#each plan.targets as target, index}
          {@const quote = plan.quotes[index]}
          <div class="tier">
            <dt>
              <strong>{copy[target].name}</strong>
              {#if quote}<span>{copy[target].time}</span>{/if}
            </dt>
            <dd>
              {#if quote}
                <strong>{formatSats(quote.sats)}</strong>
                {#if quote.fiat != null}<span>{feeFiat(quote.fiat)}</span>{/if}
                <span>{copy.rate(quote.rate)}</span>
              {:else}
                {copy.missing}
              {/if}
            </dd>
          </div>
        {/each}
      </dl>
      {#if savings}
        {@const amount = formatSats(savings.sats) + (savings.fiat == null ? '' : ` (${feeFiat(savings.fiat)})`)}
        <p class="saving">{copy.saving(copy[savings.target].name, amount)}</p>
      {/if}
      {#if !plan.quotes.some(quote => quote?.fiat != null)}
        <p>{copy.noPrice}</p>
      {/if}
      <p>{copy.note}</p>
    {:else}
      <p>{!$liveState.loaded && $liveState.status === 'connecting' ? copy.loading : copy.unavailable}</p>
    {/if}
  </div>
</div>

<style>
  .planner {
    color: var(--ink);
    font-size: 14px;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }
  h2 { font-size: 21px; margin: 0 0 12px; }
  .planner p { margin: 8px 0 0; font-size: 14px; line-height: 1.4; color: var(--ink-soft); }
  .size { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  label { margin-right: auto; font-weight: 700; font-size: 16px; }
  input {
    width: 6.5em;
    max-width: 100%;
    padding: 8px;
    min-height: 44px;
    font: 600 16px var(--font-body);
    border: 1px solid var(--line-strong);
    border-radius: 8px;
    background: var(--card);
    color: var(--ink);
  }
  input:hover { border-color: var(--ink-soft); }
  input[aria-invalid='true'] { border-color: var(--red); }
  #fee-error { font-weight: 700; }
  .planner > div[aria-live] { margin-top: 12px; }
  dl { margin: 0; border-bottom: 1px solid var(--line); }
  .tier {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    padding: 10px 0;
    border-top: 1px solid var(--line);
  }
  dt, dd { display: grid; gap: 3px; align-content: start; margin: 0; color: var(--ink-soft); }
  dd { margin-left: auto; text-align: right; }
  strong { color: var(--ink); font-size: 16px; }
  .planner .saving {
    background: var(--card);
    border-left: 3px solid var(--green);
    padding: 8px 10px;
    font-weight: 700;
    color: var(--ink);
  }
</style>
