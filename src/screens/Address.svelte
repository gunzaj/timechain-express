<script lang="ts">
  import { HOUSE, COPY, fillCopy } from '../lib/copy';
  import {
    addressFlow,
    confirmedBalance,
    mempoolBalance,
    parseAddress,
    totalBalance,
  } from '../lib/address';
  import { isNotFound } from '../lib/data';
  import { amountParts, formatAmount, formatDateTimeLocal, formatFiat, formatInt, formatUtcStamp, satsToFiat, shortId } from '../lib/format';
  import { resolvePrice } from '../lib/price';
  import {
    buildStatementCsv,
    MAX_LABEL_LENGTH,
    removeAddress,
    saveAddress,
    savedAddresses,
    type StatementRow,
  } from '../lib/savedAddresses';
  import { SAVED_ADDR_COPY as sc } from '../lib/upgradesCopy';
  import { live } from '../lib/live';
  import { exampleMode, getSource, settings } from '../lib/store';
  import type { Units } from '../lib/config';
  import type { AddressInfo, AddressUtxo, Tx } from '../lib/types';

  import Icon from '../components/Icon.svelte';
  import SavedAddresses from '../components/SavedAddresses.svelte';
  import House from '../components/House.svelte';
  import HouseLookup from '../components/HouseLookup.svelte';

  export let address: string;

  const liveState = live.state;

  let loading = true;
  let loadingMore = false;
  let error = '';
  let invalid = false;
  let info: AddressInfo | null = null;
  let txs: Tx[] = [];
  let utxos: AddressUtxo[] = [];
  let utxoUnavailable = false;
  let hasMore = false;
  let visibleTxs = 20;
  let copied = false;
  let saveOpen = false;
  let labelDraft = '';
  let saveError = '';
  let historicalPrices: Record<string, number> = {};
  let loadKey = '';
  let loadSeq = 0;

  $: units = $settings.units as Units;
  $: price = $liveState.price;
  $: parsed = parseAddress(address);
  $: canonical = parsed?.address ?? address;
  $: kindLabel = parsed ? COPY.address.kind[parsed.kind] : COPY.address.kind.other;
  $: confirmed = info ? confirmedBalance(info) : 0;
  $: pending = info ? mempoolBalance(info) : 0;
  $: balance = info ? totalBalance(info) : 0;
  $: received = info ? info.chain.fundedTxoSum + info.mempool.fundedTxoSum : 0;
  $: sent = info ? info.chain.spentTxoSum + info.mempool.spentTxoSum : 0;
  $: txCount = info ? info.chain.txCount + info.mempool.txCount : 0;
  $: balanceParts = amountParts(balance, units, price);
  $: if (canonical) {
    const key = `${canonical}|${$exampleMode}`;
    if (key !== loadKey) {
      loadKey = key;
      void load();
    }
  }

  async function load() {
    const seq = ++loadSeq;
    loading = true;
    error = '';
    invalid = false;
    info = null;
    txs = [];
    utxos = [];
    utxoUnavailable = false;
    hasMore = false;
    visibleTxs = 20;
    historicalPrices = {};
    saveOpen = false;
    saveError = '';
    if (!parsed) {
      invalid = true;
      loading = false;
      return;
    }
    try {
      const source = await getSource();
      const [nextInfo, nextTxs, nextUtxos] = await Promise.all([
        source.getAddress(parsed.address),
        source.getAddressTxs(parsed.address),
        source.getAddressUtxos(parsed.address),
      ]);
      if (seq !== loadSeq) return;
      info = nextInfo;
      txs = nextTxs;
      utxos = nextUtxos.utxos;
      utxoUnavailable = nextUtxos.unavailable;
      const confirmedCount = nextTxs.filter((tx) => tx.status?.confirmed).length;
      hasMore = confirmedCount >= 25;
      loading = false;
      void hydrateHistoricalPrices(nextTxs, seq);
    } catch (err) {
      if (seq !== loadSeq) return;
      error = isNotFound(err) ? COPY.address.notFound : COPY.common.errorBody;
      loading = false;
    }
  }

  async function loadMore() {
    if (!parsed || loadingMore || !hasMore) return;
    const lastConfirmed = [...txs].reverse().find((tx) => tx.status?.confirmed);
    if (!lastConfirmed) return;
    loadingMore = true;
    try {
      const source = await getSource();
      const more = await source.getAddressTxs(parsed.address, lastConfirmed.txid);
      const seen = new Set(txs.map((tx) => tx.txid));
      const added = more.filter((tx) => !seen.has(tx.txid));
      txs = [...txs, ...added];
      hasMore = more.length >= 25;
      void hydrateHistoricalPrices(added, loadSeq);
    } catch {
      error = COPY.common.errorBody;
    } finally {
      loadingMore = false;
    }
  }

  $: savedItem = canonical ? $savedAddresses.find((item) => item.id === canonical) ?? null : null;

  function openSaveForm() {
    labelDraft = savedItem?.label ?? '';
    saveError = '';
    saveOpen = true;
  }

  function submitSave() {
    if (!canonical) return;
    const ok = saveAddress(canonical, 'address', labelDraft);
    if (!ok) {
      saveError = sc.limitReached;
      return;
    }
    saveOpen = false;
    saveError = '';
  }

  async function hydrateHistoricalPrices(list: Tx[], seq: number) {
    const source = await getSource();
    if (seq !== loadSeq) return;
    const targets = list.filter((t) => t.status?.confirmed && t.status.block_time != null).slice(0, 8);
    const next: Record<string, number> = { ...historicalPrices };
    for (const t of targets) {
      if (seq !== loadSeq) return;
      if (next[t.txid] != null || !t.status?.block_time) continue;
      try {
        const ctx = await resolvePrice(source, t.status.block_time, Date.now(), null, true);
        if (seq !== loadSeq) return;
        if (ctx.historical && ctx.price != null) {
          next[t.txid] = ctx.price;
          historicalPrices = { ...next };
        }
      } catch {
        // Gracefully omit when historical price is unavailable
      }
    }
  }

  function exportCsv() {
    if (!canonical) return;
    const todayPrice = $liveState.price;
    const rows: StatementRow[] = txs.map((t) => {
      const flow = addressFlow(t, canonical);
      const absSats = Math.abs(flow.net);
      const direction = flow.sent === 0 ? 'Received' : flow.received === 0 ? 'Sent' : 'Net';
      const signedSats = flow.net;
      const btc = (signedSats / 1e8).toFixed(8);
      const thenPrice = historicalPrices[t.txid];
      const thenFiat = thenPrice != null ? satsToFiat(absSats, thenPrice) : null;
      const todayFiat = todayPrice != null ? satsToFiat(absSats, todayPrice) : null;
      return {
        date: t.status?.block_time ? formatUtcStamp(t.status.block_time) : 'Unconfirmed',
        status: t.status?.confirmed && t.status.block_height != null ? `Block #${t.status.block_height}` : 'Pending',
        direction,
        amountBtc: btc,
        amountSats: signedSats,
        valueThen: thenFiat != null ? formatFiat(thenFiat) : '',
        valueToday: todayFiat != null ? formatFiat(todayFiat) : '',
        txid: t.txid,
      };
    });
    const csv = buildStatementCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `timechain-statement-${canonical.slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function printStatement() {
    window.print();
  }

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(canonical);
      copied = true;
      setTimeout(() => (copied = false), 1800);
    } catch {
      copied = false;
    }
  }

  function flowLabel(flow: ReturnType<typeof addressFlow>, units: Units): string {
    if (flow.sent === 0) return fillCopy(COPY.address.incoming, { amount: formatAmount(flow.received, units) });
    if (flow.received === 0) return fillCopy(COPY.address.outgoing, { amount: formatAmount(flow.sent, units) });
    return fillCopy(COPY.address.change, { amount: formatAmount(flow.net, units) });
  }
</script>

{#if !address}
  <HouseLookup />
{:else}
<div class="holdings-page">
  <div class="page-head">
    <h1>{COPY.address.title}</h1>
    <p>{COPY.address.subtitle}</p>
  </div>

  {#if $exampleMode}
    <p class="hint">{COPY.address.exampleNote}</p>
  {/if}

  {#if invalid}
    <div class="state-panel" role="alert">
      <h2>{COPY.address.invalid}</h2>
      <a class="btn" href="#/">{COPY.common.backHome}</a>
    </div>
  {:else if loading}
    <div class="state-panel" role="status">
      <span class="spinner"></span>
      <p>{COPY.common.loading}</p>
    </div>
  {:else if error || !info}
    <div class="state-panel" role="alert">
      <h2>{error || COPY.address.notFound}</h2>
      <button class="btn" type="button" on:click={load}>{COPY.common.retry}</button>
    </div>
  {:else}
    <section class="holdings-hero">
      <House landscape kind={parsed?.kind} />
      <div>
      <span class="format">{kindLabel}</span>
      <h2>{balanceParts.label}</h2>
      {#if balanceParts.sub}<p>{balanceParts.sub}</p>{/if}
      <dl>
        <div><dt>{HOUSE.confirmed}</dt><dd>{formatAmount(confirmed, units)}</dd></div>
        <div><dt>{HOUSE.pending}</dt><dd>{formatAmount(pending, units)}</dd></div>
      </dl>
      <p class="holdings-id mono">{canonical}</p>
      {#if savedItem?.label}
        <p class="saved-label">{savedItem.label}</p>
      {/if}
      <div class="btn-row no-print">
        <button class="btn secondary small" type="button" on:click={copyAddress}>
          <Icon name="copy" size={15} /> {copied ? COPY.address.copied : COPY.address.copyAddress}
        </button>
        <button class="btn secondary small" type="button" on:click={openSaveForm}>
          {savedItem ? sc.editLabel : sc.saveButton}
        </button>
        {#if savedItem}
          <button class="btn secondary small" type="button" on:click={() => removeAddress(canonical)}>
            {sc.remove}
          </button>
        {/if}
        {#if txs.length > 0}
          <button class="btn secondary small" type="button" on:click={exportCsv}>{sc.exportCsv}</button>
          <button class="btn secondary small" type="button" on:click={printStatement}>{sc.printStatement}</button>
        {/if}
        <a class="btn secondary small" href={`https://mempool.space/address/${canonical}`} target="_blank" rel="noopener noreferrer">
          {COPY.address.openMempool}
        </a>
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
      <p class="hint">{COPY.address.privacy}</p>
      </div>
    </section>

    <dl class="totals">
      <div><dt>{COPY.address.received}</dt><dd>{formatAmount(received, units)}</dd></div>
      <div><dt>{COPY.address.sent}</dt><dd>{formatAmount(sent, units)}</dd></div>
      <div><dt>{COPY.address.txCount}</dt><dd>{formatInt(txCount)}</dd></div>
      <div><dt>{COPY.address.utxoCount}</dt><dd>{utxoUnavailable ? HOUSE.unavailable : formatInt(utxos.length)}</dd></div>
    </dl>

    <section aria-labelledby="address-history-title">
      <h2 id="address-history-title">{COPY.address.historyTitle}</h2>
      {#if txs.length === 0}
        <p class="hint">{COPY.address.historyEmpty}</p>
      {:else}
        <div class="ledger">
          {#each txs.slice(0, visibleTxs) as tx (tx.txid)}
            {@const flow = addressFlow(tx, canonical)}
            {@const absSats = Math.abs(flow.net)}
            {@const thenPrice = historicalPrices[tx.txid]}
            {@const thenFiat = thenPrice != null && absSats > 0 ? satsToFiat(absSats, thenPrice) : null}
            {@const todayFiat = $liveState.price != null && absSats > 0 ? satsToFiat(absSats, $liveState.price) : null}
            <a href={`#/tx/${tx.txid}`}>
              <span class="mono">{shortId(tx.txid)}</span>
              <div class="flow-col">
                <strong class:incoming={flow.net >= 0}>{flowLabel(flow, units)}</strong>
                {#if thenFiat != null && todayFiat != null}
                  <small class="value-compare">{fillCopy(sc.valueComparison, { then: formatFiat(thenFiat), today: formatFiat(todayFiat) })}</small>
                {/if}
              </div>
              <span class="muted">
                {tx.status?.confirmed && tx.status.block_height != null
                  ? fillCopy(COPY.truck.title, { height: formatInt(tx.status.block_height) })
                  : COPY.truck.stampsWaiting}
              </span>
              {#if tx.status?.block_time}
                <span class="muted">{formatDateTimeLocal(tx.status.block_time)}</span>
              {/if}
            </a>
          {/each}
        </div>
        {#if visibleTxs < txs.length}
          <button class="btn secondary" type="button" on:click={() => (visibleTxs += 20)}>
            {COPY.address.showMore}
          </button>
        {:else if hasMore}
          <button class="btn secondary" type="button" on:click={loadMore} disabled={loadingMore}>
            {loadingMore ? COPY.common.loading : COPY.address.loadMore}
          </button>
        {/if}
      {/if}
    </section>

    <section aria-labelledby="address-utxo-title">
      <h2 id="address-utxo-title">{COPY.address.utxoTitle}</h2>
      {#if utxoUnavailable}
        <p class="hint">{COPY.address.utxoUnavailable}</p>
      {:else if utxos.length === 0}
        <p class="hint">{COPY.address.utxoEmpty}</p>
      {:else}
        <div class="ledger unspent">
          {#each utxos.slice(0, 25) as utxo (utxo.txid + ':' + utxo.vout)}
            <a href={`#/tx/${utxo.txid}`}>
              <span class="mono">{shortId(utxo.txid)}:{utxo.vout}</span>
              <strong>{formatAmount(utxo.value, units)}</strong>
            </a>
          {/each}
        </div>
      {/if}
    </section>
    <SavedAddresses currentId={canonical} />
  {/if}
</div>
{/if}

<style>
  .holdings-page { grid-template-columns: minmax(0, 1fr); gap: 28px; }
  .holdings-hero { display: grid; align-items: center; grid-template-columns: 38% minmax(0, 1fr); gap: 32px; }
  .holdings-hero h2 { font-size: clamp(30px, 4vw, 56px); overflow-wrap: anywhere; margin-top: 12px; }
  .holdings-hero p { margin: 10px 0; }
  .format, strong { display: inline-block; padding: 4px 10px; background: var(--tier-rushed-soft); border-radius: 8px; font-size: 14px; }
  .format { background: var(--paper-deep); font-weight: 700; }
  strong.incoming { background: var(--tier-economy-soft); color: var(--ink); }
  dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin: 16px 0; }
  .totals { grid-template-columns: 2fr 2fr 1fr 1fr; border-block: 1px solid var(--rule-strong); padding: 16px 0; margin: 0; }
  dt { color: var(--ink-soft); font-size: 14px; }
  dd { margin: 4px 0 0; font: 600 15px var(--font-mono); overflow-wrap: anywhere; }
  .ledger { margin: 12px 0; }
  .ledger a {
    color: var(--ink); text-decoration: none; display: grid; align-items: center; justify-items: start;
    grid-template-columns: 1fr 1.3fr 1fr 1fr; gap: 8px; padding: 14px 0; border-top: 1px solid var(--rule);
    overflow-wrap: anywhere;
  }
  .ledger a:hover { background: var(--paper-card); }
  .unspent a { grid-template-columns: 1fr 1fr; }
  .unspent strong { background: none; font-family: var(--font-mono); }
  @media (max-width: 780px) {
    .holdings-hero { grid-template-columns: 100%; gap: 12px; }
    .holdings-hero > :global(svg) { max-width: 260px; margin: auto; }
    .totals, .ledger a { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    strong, dd, .ledger a { font-size: 13px; }
  }
  .saved-label { font: 700 18px var(--font-head); color: var(--teal); margin: 4px 0 0; }
  .save-form { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; align-items: center; }
  .save-form input { padding: 7px 10px; border: 1.5px solid var(--ink); border-radius: 8px; background: var(--paper-white); font: 500 14px var(--font-body); }
  .flow-col { display: flex; flex-direction: column; gap: 3px; align-items: flex-start; }
  .value-compare { font-size: 12px; color: var(--ink-soft); font-family: var(--font-mono); }
</style>
