<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { amountParts, formatAmount, formatInt, shortId } from '../lib/format';
  import { live } from '../lib/live';
  import { isRateLimited, sleep } from '../lib/data';
  import { exampleMode, getSource, settings } from '../lib/store';
  import type { Units } from '../lib/config';
  import {
    GAP_LIMIT,
    addressConfirmedSats,
    addressMempoolSats,
    parseExtendedPublicKey,
    scanWallet,
    type WalletScanProgress,
    type WalletScanResult,
  } from '../lib/xpub';

  import SearchBox from '../components/SearchBox.svelte';

  export let key: string;

  const liveState = live.state;

  let scanning = false;
  let error = '';
  let invalid = false;
  let stopped = false;
  let result: WalletScanResult | null = null;
  let progress: WalletScanProgress | null = null;
  let loadKey = '';
  let loadSeq = 0;
  let stopRequested = false;

  $: units = $settings.units as Units;
  $: price = $liveState.price;
  $: parsed = parseExtendedPublicKey(key);
  $: note =
    parsed?.prefix === 'ypub'
      ? COPY.wallet.ypubNote
      : parsed?.prefix === 'zpub'
        ? COPY.wallet.zpubNote
        : COPY.wallet.xpubNote;
  $: total = result ? result.confirmedSats + result.mempoolSats : 0;
  $: totalParts = amountParts(total, units, price);
  $: if (key) {
    const next = `${key}|${$exampleMode}`;
    if (next !== loadKey) {
      loadKey = next;
      void runScan();
    }
  }

  function stopScan() {
    stopRequested = true;
    stopped = true;
  }

  async function runScan() {
    const seq = ++loadSeq;
    stopRequested = false;
    stopped = false;
    scanning = true;
    error = '';
    invalid = false;
    result = null;
    progress = null;
    if (!parsed) {
      invalid = true;
      scanning = false;
      return;
    }
    if ($exampleMode) {
      scanning = false;
      return;
    }
    try {
      const source = await getSource();
      const lookup = async (addr: string) => {
        for (;;) {
          try {
            const info = await source.getAddress(addr);
            await sleep(120);
            return info;
          } catch (err) {
            if (isRateLimited(err)) {
              await sleep(Math.max(500, err.remainingMs + 200));
              continue;
            }
            throw err;
          }
        }
      };
      const scanned = await scanWallet(parsed.key, lookup, {
        onProgress: (next) => {
          if (seq === loadSeq) progress = next;
        },
        shouldStop: () => stopRequested || seq !== loadSeq,
      });
      if (seq !== loadSeq) return;
      result = scanned;
      scanning = false;
    } catch (err) {
      if (seq !== loadSeq) return;
      if (stopRequested || (err instanceof Error && err.message === 'stopped')) {
        scanning = false;
        return;
      }
      error = COPY.common.errorBody;
      scanning = false;
    }
  }
</script>

<div class="holdings-page">
  <div class="page-head">
    <h1>{COPY.wallet.title}</h1>
    <p>{COPY.wallet.subtitle}</p>
  </div>

  <SearchBox inputId="wallet-search" />

  {#if $exampleMode}
    <div class="refusal" role="alert">
      <h2>{COPY.wallet.title}</h2>
      <p>{COPY.wallet.exampleRefusal}</p>
    </div>
  {:else if invalid}
    <div class="state-panel" role="alert">
      <h2>{COPY.wallet.invalid}</h2>
      <a class="btn" href="#/">{COPY.common.backHome}</a>
    </div>
  {:else}
    <section class="card holdings-hero">
      <p class="holdings-kicker">{COPY.wallet.heading}</p>
      <p class="holdings-id mono">{parsed?.key ?? key}</p>
      <p class="hint">{note}</p>
      <p class="hint">{fillCopy(COPY.wallet.gapNote, { gap: GAP_LIMIT })}</p>
      <p class="hint">{COPY.wallet.privacy}</p>
    </section>

    {#if scanning}
      <div class="state-panel" role="status">
        <span class="spinner"></span>
        <p>{COPY.wallet.scanning}</p>
        {#if progress}
          <p>{fillCopy(COPY.wallet.progress, { checked: formatInt(progress.checked), used: formatInt(progress.used) })}</p>
          <p class="mono">{fillCopy(COPY.wallet.current, { address: progress.current })}</p>
        {/if}
        <button class="btn secondary" type="button" on:click={stopScan}>{COPY.wallet.stop}</button>
      </div>
    {/if}

    {#if error}
      <div class="state-panel" role="alert">
        <h2>{error}</h2>
        <button class="btn" type="button" on:click={runScan}>{COPY.common.retry}</button>
      </div>
    {/if}

    {#if result}
      {#if stopped}
        <p class="hint">{COPY.wallet.stopped}</p>
      {/if}
      {#if result.stoppedEarly}
        <p class="hint">{COPY.wallet.early}</p>
      {/if}

      <div class="tile-grid holdings-tiles">
        <div class="tile tile-amount">
          <span class="tile-label">{COPY.address.balance}</span>
          <span class="tile-value">{totalParts.label}</span>
          {#if totalParts.sub}<span class="tile-sub">{totalParts.sub}</span>{/if}
        </div>
        <div class="tile">
          <span class="tile-label">{COPY.address.confirmed}</span>
          <span class="tile-value">{formatAmount(result.confirmedSats, units)}</span>
        </div>
        <div class="tile">
          <span class="tile-label">{COPY.address.unconfirmed}</span>
          <span class="tile-value">{formatAmount(result.mempoolSats, units)}</span>
        </div>
        <div class="tile">
          <span class="tile-label">{COPY.wallet.usedTitle}</span>
          <span class="tile-value">{formatInt(result.used.length)}</span>
          <span class="tile-sub">{fillCopy(COPY.wallet.progress, { checked: formatInt(result.addresses.length), used: formatInt(result.used.length) })}</span>
        </div>
      </div>
      <p class="hint">{COPY.wallet.totalsNote}</p>

      <section class="card" aria-labelledby="wallet-used-title">
        <h2 id="wallet-used-title">{COPY.wallet.usedTitle}</h2>
        {#if result.used.length === 0}
          <p class="hint">{COPY.wallet.empty}</p>
        {:else}
          <div class="holdings-list">
            {#each result.used as row (row.address)}
              <a class="holdings-row" href={`#/address/${row.address}`}>
                <span class="mono">{shortId(row.address, 10, 8)}</span>
                <strong>{formatAmount(addressConfirmedSats(row.info) + addressMempoolSats(row.info), units)}</strong>
                <span class="muted">
                  {fillCopy(COPY.wallet.usedMeta, {
                    path: row.path,
                    script: COPY.wallet.script[row.script],
                  })}
                  · {row.chain === 0 ? COPY.wallet.receive : COPY.wallet.change}
                </span>
              </a>
            {/each}
          </div>
        {/if}
      </section>
    {/if}
  {/if}
</div>
