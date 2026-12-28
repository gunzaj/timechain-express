<script lang="ts">
  import { HOUSE, COPY, fillCopy } from '../lib/copy';
  import { amountParts, formatAmount, formatFiat, formatInt, satsToFiat, shortId } from '../lib/format';
  import {
    buildStatementCsv,
    MAX_LABEL_LENGTH,
    removeAddress,
    saveAddress,
    savedAddresses,
    type StatementRow,
  } from '../lib/savedAddresses';
  import { SAVED_ADDR_COPY as sc } from '../lib/upgradesCopy';
  import SavedAddresses from '../components/SavedAddresses.svelte';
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

  import { onDestroy } from 'svelte';
  import HouseTree from '../components/HouseTree.svelte';

  export let key: string;

  const liveState = live.state;

  let scanning = false;
  let error = '';
  let invalid = false;
  let stopped = false;
  let saveOpen = false;
  let labelDraft = '';
  let saveError = '';

  $: savedItem = parsed ? $savedAddresses.find((item) => item.id === parsed.key) ?? null : null;

  function openSaveForm() {
    labelDraft = savedItem?.label ?? '';
    saveError = '';
    saveOpen = true;
  }

  function submitSave() {
    if (!parsed) return;
    const ok = saveAddress(parsed.key, 'wallet', labelDraft);
    if (!ok) {
      saveError = sc.limitReached;
      return;
    }
    saveOpen = false;
    saveError = '';
  }

  function exportWalletCsv() {
    if (!parsed || !result) return;
    const todayPrice = $liveState.price;
    const rows: StatementRow[] = result.used.map((row) => {
      const total = addressConfirmedSats(row.info) + addressMempoolSats(row.info);
      const todayFiat = todayPrice != null ? satsToFiat(total, todayPrice) : null;
      return {
        date: row.path,
        status: row.chain === 0 ? 'Receive' : 'Change',
        direction: 'Balance',
        amountBtc: (total / 1e8).toFixed(8),
        amountSats: total,
        valueThen: '',
        valueToday: todayFiat != null ? formatFiat(todayFiat) : '',
        txid: row.address,
      };
    });
    const csv = buildStatementCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `timechain-xpub-${parsed.key.slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  let result: WalletScanResult | null = null;
  let progress: WalletScanProgress | null = null;
  let loadKey = '';
  let loadSeq = 0;
  let stopRequested = false;
  onDestroy(() => { loadSeq++; });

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
    const target = parsed;
    stopRequested = false;
    stopped = false;
    scanning = true;
    error = '';
    invalid = false;
    result = null;
    progress = null;
    saveOpen = false;
    saveError = '';
    if (!target) {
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
        for (let attempt = 0; ; attempt++) {
          if (seq !== loadSeq || stopRequested) throw new Error('stopped');
          try {
            const info = await source.getAddress(addr);
            await sleep(120);
            return info;
          } catch (err) {
            if (isRateLimited(err)) {
              await sleep(Math.max(500, err.remainingMs + 200));
              continue;
            }
            if (attempt < 3) {
              await sleep(400 * (attempt + 1));
              continue;
            }
            throw err;
          }
        }
      };
      const scanned = await scanWallet(target.key, lookup, {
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

  {#if invalid || !parsed}
    <div class="state-panel" role="alert">
      <h2>{COPY.wallet.invalid}</h2>
      <a class="btn" href="#/">{COPY.common.backHome}</a>
    </div>
  {:else}
    <section class="holdings-hero">
      <HouseTree root={shortId(parsed.key, 10, 7)} scripts={parsed.scripts} />
      <div>
      <p class="seal">
        <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">
          <path d="M16 2Q10 6 4 6v10q1 9 12 14q11 -5 12 -14V6Q22 6 16 2Z"/>
          <path d="M10 15l4 5 8 -9"/>
        </svg>
        {HOUSE.seal}
      </p>
      <p class="holdings-kicker">{COPY.wallet.heading}</p>
      {#if savedItem?.label}<p class="saved-label">{savedItem.label}</p>{/if}
      <p class="holdings-id mono">{parsed.key}</p>
      <div class="btn-row no-print">
        <button class="btn secondary small" type="button" on:click={openSaveForm}>
          {savedItem ? sc.editLabel : sc.saveButton}
        </button>
        {#if savedItem}
          <button class="btn secondary small" type="button" on:click={() => parsed && removeAddress(parsed.key)}>
            {sc.remove}
          </button>
        {/if}
        {#if result && result.used.length > 0}
          <button class="btn secondary small" type="button" on:click={exportWalletCsv}>{sc.exportCsv}</button>
          <button class="btn secondary small" type="button" on:click={() => window.print()}>{sc.printStatement}</button>
        {/if}
      </div>
      {#if saveOpen}
        <form class="save-form no-print" on:submit|preventDefault={submitSave}>
          <input
            type="text"
            maxlength={MAX_LABEL_LENGTH}
            bind:value={labelDraft}
            aria-label={sc.labelPrompt}
            placeholder={sc.labelPlaceholder}
          />
          <button class="btn small" type="submit">{sc.saveConfirm}</button>
          <button class="btn secondary small" type="button" on:click={() => (saveOpen = false)}>{sc.cancel}</button>
        </form>
        {#if saveError}<p class="hint" role="alert">{saveError}</p>{/if}
      {/if}
      <p class="hint">{note}</p>
      <p class="hint">{fillCopy(COPY.wallet.gapNote, { gap: GAP_LIMIT })}</p>
      <p class="hint">{COPY.wallet.privacy}</p>
      </div>
    </section>

    {#if $exampleMode}
      <p class="refusal" role="alert">{COPY.wallet.exampleRefusal}</p>
    {:else if scanning}
      <div class="scan" role="status">
        <p>{COPY.wallet.scanning}</p>
        <progress aria-label={COPY.wallet.scanning}></progress>
        {#if progress}
          <p>{fillCopy(COPY.wallet.progress, { checked: formatInt(progress.checked), used: formatInt(progress.used) })}</p>
          <p class="mono">{fillCopy(COPY.wallet.current, { address: progress.current })}</p>
        {/if}
        <button class="btn secondary" type="button" on:click={stopScan} disabled={stopped}>{COPY.wallet.stop}</button>
      </div>
    {/if}

    {#if error}
      <div class="state-panel" role="alert">
        <h2>{error}</h2>
        <button class="btn" type="button" on:click={runScan}>{COPY.common.retry}</button>
      </div>
    {/if}

    {#if stopped && !scanning}
      <p class="hint">{result ? COPY.wallet.stopped : HOUSE.stopped}</p>
      <div><button class="btn secondary" type="button" on:click={runScan}>{COPY.common.retry}</button></div>
    {/if}
    {#if result}
      {#if result.stoppedEarly && !stopped}
        <p class="hint">{COPY.wallet.early}</p>
      {/if}

      <div class="totals">
        <div>
          {COPY.address.balance}
          <h2>{totalParts.label}</h2>
          {#if totalParts.sub}{totalParts.sub}{/if}
        </div>
        <div>
          {COPY.address.confirmed}
          <strong>{formatAmount(result.confirmedSats, units)}</strong>
        </div>
        <div>
          {COPY.address.unconfirmed}
          <strong>{formatAmount(result.mempoolSats, units)}</strong>
        </div>
        <div>{fillCopy(COPY.wallet.progress, { checked: formatInt(result.addresses.length), used: formatInt(result.used.length) })}</div>
      </div>
      <p class="hint">{COPY.wallet.totalsNote}</p>

      <section aria-labelledby="wallet-used-title">
        <h2 id="wallet-used-title">{COPY.wallet.usedTitle}</h2>
        {#if result.used.length === 0}
          <p class="hint">{COPY.wallet.empty}</p>
        {:else}
          <div class="ledger">
            {#each result.used as row (row.address)}
              {@const count = row.info.chain.txCount + row.info.mempool.txCount}
              <a href={`#/address/${row.address}`}>
                <span class="mono">{shortId(row.address, 10, 8)}</span>
                <strong>{formatAmount(addressConfirmedSats(row.info) + addressMempoolSats(row.info), units)}</strong>
                <span>{count === 1 ? COPY.common.parcelOne : fillCopy(COPY.common.parcelMany, { count: formatInt(count) })}</span>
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
    <SavedAddresses currentId={parsed?.key ?? ''} />
  {/if}
</div>

<style>
  .holdings-page { grid-template-columns: minmax(0, 1fr); gap: 28px; }
  .holdings-hero { display: grid; align-items: center; gap: 32px; grid-template-columns: 1fr 1fr; }
  .holdings-hero p { margin: 10px 0; }
  .holdings-id { font-size: 13px; }
  .seal {
    background: var(--paper-card); color: var(--stamp-green); border: 2px solid currentColor;
    padding: 12px 18px; border-radius: 14px; display: flex; align-items: center; gap: 12px; font-weight: 800;
  }
  .seal svg { flex: none; }
  .scan, .totals { border-block: 1px solid var(--rule-strong); padding: 18px 0; overflow-wrap: anywhere; }
  .scan { text-align: center; }
  progress { width: min(100%, 500px); accent-color: var(--teal); }
  .totals, .ledger a { display: grid; align-items: center; gap: 14px; grid-template-columns: 2fr 1.3fr 1.3fr 1fr; }
  strong { display: block; font-family: var(--font-mono); }
  .ledger a { border-bottom: 1px solid var(--rule); text-decoration: none; padding: 14px 0; color: inherit; grid-template-columns: 1.5fr 1.5fr 1fr 2fr; }
  .ledger a:hover { background: var(--paper-card); }
  @media (max-width: 850px) {
    .totals, .ledger a, .holdings-hero { grid-template-columns: 100%; gap: 10px; }
  }
  .saved-label { font: 700 18px var(--font-head); color: var(--teal); margin: 4px 0 0; }
  .save-form { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; align-items: center; }
  .save-form input { padding: 7px 10px; border: 1.5px solid var(--ink); border-radius: 8px; background: var(--paper-white); font: 500 14px var(--font-body); }
</style>
