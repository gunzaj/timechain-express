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
  import House from '../components/House.svelte';
  import HouseLookup from '../components/HouseLookup.svelte';
  import { HOUSE } from '../lib/houseCopy';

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
      <div class="btn-row">
        <button class="btn secondary small" type="button" on:click={copyAddress}>
          <Icon name="copy" size={15} /> {copied ? COPY.address.copied : COPY.address.copyAddress}
        </button>
        <a class="btn secondary small" href={`https://mempool.space/address/${canonical}`} target="_blank" rel="noopener noreferrer">
          {COPY.address.openMempool}
        </a>
      </div>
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
            <a href={`#/tx/${tx.txid}`}>
              <span class="mono">{shortId(tx.txid)}</span>
              <strong class:incoming={flow.net >= 0}>{flowLabel(flow, units)}</strong>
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
</style>
