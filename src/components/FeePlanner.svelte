<script lang="ts">
  import { feeCopy as copy } from '../lib/feeCopy';
  import { MAX_VSIZE, planFees, validSize } from '../lib/feePlanner';
  import { feeFiat, formatInt, formatRate, formatSats } from '../lib/format';
  import { live } from '../lib/live';

  const liveState = live.state;
  let size: number | undefined = 140;
  $: plan = validSize(size) ? planFees($liveState.feesRecommended, size, $liveState.price) : null;
  $: savings = plan?.savings;
</script>

<div class="planner">
  <h2 id="price-title">{copy.title}</h2>
  <p class="planner-intro">{copy.intro}</p>
  <div class="size">
    <label for="fee-size">{copy.size}</label>
    <div class="size-input-wrap">
      <input id="fee-size" type="number" inputmode="numeric" min="1" max={MAX_VSIZE}
        step="1" required bind:value={size} aria-invalid={!validSize(size)}
        aria-describedby={validSize(size) ? 'fee-help' : 'fee-error'} />
      <span class="size-unit">{copy.unit}</span>
    </div>
  </div>
  <div class="presets" role="group" aria-label={copy.presetsLabel}>
    {#each copy.presets as preset (preset.size)}
      <button
        type="button"
        class="preset-pill"
        aria-pressed={size === preset.size}
        on:click={() => (size = preset.size)}
      >
        <span>{preset.label}</span>
        <span class="preset-size">{preset.size} {copy.unit}</span>
      </button>
    {/each}
  </div>
  <p id="fee-help">{copy.sizeHint}</p>

  <div aria-live="polite" aria-atomic="true">
    {#if !validSize(size)}
      <p id="fee-error">{copy.invalid(formatInt(MAX_VSIZE))}</p>
    {:else if plan}
      {#if $liveState.exampleMode}
        <strong class="status-pill">{copy.example}</strong>
      {:else if $liveState.status === 'offline'}
        <strong class="status-pill">{copy.offline}</strong>
      {/if}
      <dl>
        {#each plan.targets as target, index}
          {@const quote = plan.quotes[index]}
          <div class="tier tier-{target}">
            <dt>
              <strong>
                <span class="tier-dot" aria-hidden="true"></span>
                {copy[target].name}
              </strong>
              {#if quote}<span class="tier-time">{copy[target].time}</span>{/if}
            </dt>
            <dd>
              {#if quote}
                {#if quote.fiat != null}
                  <strong class="tier-primary">{feeFiat(quote.fiat)}</strong>
                  <span class="tier-sub">{copy.detail(formatSats(quote.sats), formatRate(quote.rate))}</span>
                {:else}
                  <strong class="tier-primary">{formatSats(quote.sats)}</strong>
                  <span class="tier-sub">{copy.rateOnly(formatRate(quote.rate))}</span>
                {/if}
              {:else}
                {copy.missing}
              {/if}
            </dd>
          </div>
        {/each}
      </dl>
      {#if savings}
        {@const amount = savings.fiat != null
          ? `${feeFiat(savings.fiat)} (${formatSats(savings.sats)})`
          : formatSats(savings.sats)}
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
  h2 { font-size: 21px; margin: 0 0 6px; }
  .planner p { margin: 8px 0 0; font-size: 13.5px; line-height: 1.45; color: var(--ink-soft); }
  .planner .planner-intro { margin: 0 0 12px; color: var(--muted); }
  .size { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
  .size-input-wrap { display: inline-flex; align-items: center; gap: 6px; }
  .size-unit { font-weight: 700; color: var(--muted); font-family: var(--font-mono); font-size: 13px; }
  label { margin-right: auto; font-weight: 700; font-size: 15.5px; }
  input {
    width: 6.2em;
    max-width: 100%;
    padding: 8px 10px;
    min-height: 44px;
    font: 700 16px var(--font-mono);
    border: 1.5px solid var(--line-strong);
    border-radius: 12px;
    background: var(--card);
    color: var(--ink);
    box-shadow: 0 1px 2px rgba(var(--rgb-warm), 0.06) inset;
    transition: border-color 0.16s ease, box-shadow 0.16s ease;
  }
  input:hover { border-color: var(--kraft-edge); }
  input:focus { border-color: var(--blue); box-shadow: 0 0 0 3px rgba(31, 95, 209, 0.12); outline: none; }
  input[aria-invalid='true'] { border-color: var(--red); }
  .presets {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
    margin-top: 10px;
  }
  .preset-pill {
    min-height: 44px;
    padding: 5px 6px;
    border-radius: 13px;
    border: 1.5px solid var(--line);
    background: rgba(var(--rgb-card), 0.78);
    color: var(--ink-soft);
    font-size: 12.5px;
    font-weight: 700;
    line-height: 1.15;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease, transform 0.15s ease;
  }
  .preset-size {
    font-family: var(--font-mono);
    font-size: 11.5px;
    font-weight: 600;
    opacity: 0.78;
  }
  .preset-pill:hover {
    border-color: var(--kraft-edge);
    color: var(--ink);
    background: var(--card);
  }
  .preset-pill[aria-pressed='true'] {
    background: linear-gradient(180deg, var(--ink-mid) 0%, var(--ink) 100%);
    border-color: var(--ink-strong);
    color: var(--on-ink);
  }
  #fee-error { font-weight: 700; color: var(--red); }
  .status-pill {
    display: inline-block;
    margin-bottom: 8px;
    padding: 3px 10px;
    border-radius: 999px;
    background: var(--paper-2);
    border: 1px solid var(--line-strong);
    font-size: 12.5px;
    font-weight: 700;
    color: var(--ink-soft);
  }
  .planner > div[aria-live] { margin-top: 12px; }
  dl {
    margin: 0;
    display: grid;
    gap: 8px;
  }
  .tier {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 10px;
    padding: 11px 13px;
    border-radius: 14px;
    background: rgba(var(--rgb-card), 0.86);
    border: 1.5px solid var(--line);
    box-shadow: 0 1px 0 var(--shine-soft) inset;
    transition: border-color 0.16s ease, transform 0.16s ease;
  }
  .tier:hover {
    border-color: var(--kraft-edge);
  }
  .tier-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    display: inline-block;
    margin-right: 6px;
    vertical-align: middle;
  }
  .tier-fastestFee .tier-dot { background: #b8742f; box-shadow: 0 0 0 3px rgba(184, 116, 47, 0.22); }
  .tier-halfHourFee .tier-dot { background: #d6a965; box-shadow: 0 0 0 3px rgba(214, 169, 101, 0.24); }
  .tier-hourFee .tier-dot { background: #157a53; box-shadow: 0 0 0 3px rgba(21, 122, 83, 0.2); }
  dt, dd { display: grid; gap: 3px; align-content: start; margin: 0; color: var(--ink-soft); }
  dd { margin-left: auto; text-align: right; }
  dt strong { display: inline-flex; align-items: center; }
  strong { color: var(--ink); font-size: 15.5px; }
  .tier-time { font-size: 12.5px; color: var(--muted); padding-left: 15px; }
  .tier-primary { font-family: var(--font-head); font-weight: 800; font-size: 18px; line-height: 1.15; }
  .tier-sub { font-family: var(--font-mono); font-size: 12px; color: var(--muted); }
  .planner .saving {
    margin-top: 10px;
    background: var(--saving-bg, #e6f6ee);
    border: 1.5px solid var(--saving-border, #9ccbb5);
    border-left: 4px solid var(--green);
    border-radius: 12px;
    padding: 10px 12px;
    font-weight: 700;
    color: var(--saving-ink, #0f5f40);
  }
</style>
