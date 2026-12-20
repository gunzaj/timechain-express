<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import {
    addressFlow,
    confirmedBalance,
    mempoolBalance,
    parseAddress,
    totalBalance,
  } from '../lib/address';
  import { isNotFound } from '../lib/data';
  import { amountParts, formatAmount, formatDateTimeLocal, formatInt, shortId } from '../lib/format';
  import { live } from '../lib/live';
  import { exampleMode, getSource, settings } from '../lib/store';
  import type { Units } from '../lib/config';
  import type { AddressInfo, AddressUtxo, Tx } from '../lib/types';

  import Icon from '../components/Icon.svelte';
  import SearchBox from '../components/SearchBox.svelte';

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
      txs = [...txs, ...more.filter((tx) => !seen.has(tx.txid))];
      hasMore = more.length >= 25;
    } catch {
      error = COPY.common.errorBody;
    } finally {
      loadingMore = false;
    }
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

  function flowLabel(tx: Tx): string {
    if (!parsed) return '';
    const flow = addressFlow(tx, parsed.address);
    if (flow.sent === 0) return fillCopy(COPY.address.incoming, { amount: formatAmount(flow.received, units) });
    if (flow.received === 0) return fillCopy(COPY.address.outgoing, { amount: formatAmount(flow.sent, units) });
    return fillCopy(COPY.address.change, { amount: formatAmount(flow.net, units) });
  }
</script>

<div class="holdings-page">
  <div class="page-head">
    <h1>{COPY.address.title}</h1>
    <p>{COPY.address.subtitle}</p>
  </div>

  <SearchBox inputId="address-search" allowExample />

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
    <section class="card holdings-hero">
      <p class="holdings-kicker">{kindLabel}</p>
      <p class="holdings-id mono">{canonical}</p>
      <div class="btn-row">
        <button class="btn secondary small" type="button" on:click={copyAddress}>
          <Icon name="copy" size={15} /> {copied ? COPY.address.copied : COPY.address.copyAddress}
        </button>
        <a class="btn secondary small" href={`https://mempool.space/address/${canonical}`} target="_blank" rel="noopener noreferrer">
          {COPY.address.openMempool}
        </a>
      </div>
      <p class="hint">{COPY.address.privacy}</p>
    </section>

    <div class="tile-grid holdings-tiles">
      <div class="tile tile-amount">
        <span class="tile-label">{COPY.address.balance}</span>
        <span class="tile-value">{balanceParts.label}</span>
        {#if balanceParts.sub}<span class="tile-sub">{balanceParts.sub}</span>{/if}
      </div>
      <div class="tile">
        <span class="tile-label">{COPY.address.received}</span>
        <span class="tile-value">{formatAmount(received, units)}</span>
      </div>
      <div class="tile">
        <span class="tile-label">{COPY.address.sent}</span>
        <span class="tile-value">{formatAmount(sent, units)}</span>
      </div>
      <div class="tile">
        <span class="tile-label">{COPY.address.txCount}</span>
        <span class="tile-value">{formatInt(txCount)}</span>
        <span class="tile-sub">{fillCopy(COPY.common.parcelMany, { count: formatInt(txCount) })}</span>
      </div>
    </div>

    <section class="card">
      <dl class="holdings-stats">
        <div><dt>{COPY.address.confirmed}</dt><dd>{formatAmount(confirmed, units)}</dd></div>
        <div><dt>{COPY.address.unconfirmed}</dt><dd>{formatAmount(pending, units)}</dd></div>
        <div><dt>{COPY.address.utxoCount}</dt><dd>{utxoUnavailable ? '—' : formatInt(utxos.length)}</dd></div>
      </dl>
    </section>

    <section class="card" aria-labelledby="address-history-title">
      <h2 id="address-history-title">{COPY.address.historyTitle}</h2>
      {#if txs.length === 0}
        <p class="hint">{COPY.address.historyEmpty}</p>
      {:else}
        <div class="holdings-list">
          {#each txs.slice(0, visibleTxs) as tx (tx.txid)}
            <a class="holdings-row" href={`#/tx/${tx.txid}`}>
              <span class="mono">{shortId(tx.txid)}</span>
              <strong>{flowLabel(tx)}</strong>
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

    <section class="card" aria-labelledby="address-utxo-title">
      <h2 id="address-utxo-title">{COPY.address.utxoTitle}</h2>
      {#if utxoUnavailable}
        <p class="hint">{COPY.address.utxoUnavailable}</p>
      {:else if utxos.length === 0}
        <p class="hint">{COPY.address.utxoEmpty}</p>
      {:else}
        <div class="holdings-list">
          {#each utxos.slice(0, 25) as utxo (utxo.txid + ':' + utxo.vout)}
            <a class="holdings-row" href={`#/tx/${utxo.txid}`}>
              <span class="mono">{shortId(utxo.txid)}:{utxo.vout}</span>
              <strong>{formatAmount(utxo.value, units)}</strong>
            </a>
          {/each}
        </div>
      {/if}
    </section>
  {/if}
</div>
