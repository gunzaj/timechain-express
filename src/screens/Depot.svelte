<script lang="ts">
  import { onDestroy } from 'svelte';
  import DepotBoard from '../components/DepotBoard.svelte';
  import DepotRoad from '../components/DepotRoad.svelte';
  import FeePlanner from '../components/FeePlanner.svelte';
  import Learn from '../components/Learn.svelte';
  import ParcelPass from '../components/ParcelPass.svelte';
  import SavedParcels from '../components/SavedParcels.svelte';
  import Icon from '../components/Icon.svelte';
  import { BLOCK_CAPACITY_VB, type Tier } from '../lib/config';
  import { COPY } from '../lib/copy';
  import { feeCopy as copy } from '../lib/feeCopy';
  import { formatFullness, formatInt, formatRate, shortId } from '../lib/format';
  import { live } from '../lib/live';
  import { tierFor, tierLines } from '../lib/market';
  import { currentMarket, getSource, selectedParcel } from '../lib/store';
  import { stampCount } from '../lib/tracking';
  import type { TruckParcel } from '../lib/truck';
  import type { Block, Tx } from '../lib/types';
  import { blockVSizeOf } from '../lib/view';

  const liveState = live.state;
  type Parcel = TruckParcel & { fee: number };
  const columns = { txid: copy.txid, vsize: copy.size, fee: copy.fee, rate: copy.unit };
  type Column = keyof typeof columns;
  const keys = Object.keys(columns) as Column[];
  const tiers: Tier[] = ['rushed', 'normal', 'cheap'];
  let view: 'truck' | 'list' = 'truck';
  let filter: Tier | 'meter' | null = null;
  let meterRate = 1;
  let parcelVbytes = 140;
  let sandboxActive = false;
  let query = '';
  let order: Column = 'vsize';
  let descending = true;
  let limit = 50;
  let parcels: Parcel[] = [];
  let biggest: Parcel[] = [];
  let board: DepotBoard;
  let toys: HTMLDivElement;
  let selectedTxid = '';
  let tx: Tx | null = null;
  let loading = true;
  let loadError = false;
  let parcelError = false;
  let request = 0;

  $: block = $liveState.tip;
  $: blockKey = `${$liveState.exampleMode}:${block?.id ?? ''}`;
  $: if (blockKey) void loadBlock();
  $: marketM = $currentMarket;
  $: activeTier = filter === 'meter' ? tierFor(meterRate, marketM) : filter;
  $: lines = tierLines(marketM);
  $: ranges = copy.ranges(lines.normalFrom, lines.rushedFrom);
  $: blockSize = blockVSizeOf(block);
  $: matches = view === 'list' ? matching(parcels, query, activeTier, marketM, order, descending) : [];
  $: if (matches) limit = 50;

  onDestroy(() => { request++; });

  async function loadBlock() {
    const id = ++request;
    const target: Block | null = block;
    parcels = [];
    biggest = [];
    selectedTxid = '';
    tx = null;
    query = '';
    loadError = parcelError = false;
    loading = !target || target.tx_count > 1;
    if (!target || !loading) return;
    try {
      const source = await getSource();
      if (id !== request) return;
      const rows = await source.getBlockSummary(target.id);
      if (id !== request) return;
      parcels = rows.filter(row => row.txid && row.vsize > 0)
        .map(row => ({ ...row, rate: row.rate ?? row.fee / row.vsize }))
        .sort((a, b) => b.vsize - a.vsize);
      loading = false;
      // The live summary is in block order; example fixtures can put coinbase anywhere.
      biggest = parcels.filter(p => $liveState.exampleMode ? p.fee > 0 : p.txid !== rows[0]?.txid).slice(0, 5);
      if (biggest.length) void select(biggest[0].txid);
    } catch {
      if (id !== request) return;
      loading = false;
      loadError = true;
    }
  }

  async function select(txid: string) {
    const id = ++request;
    selectedTxid = $selectedParcel = txid;
    parcelError = false;
    tx = null;
    try {
      const source = await getSource();
      if (id !== request) return;
      const result = await source.getTx(txid);
      if (id === request) tx = result;
    } catch {
      if (id === request) parcelError = true;
    }
  }

  function matching(rows: Parcel[], query: string, tier: Tier | null, market: number, key: Column, desc: boolean) {
    const search = query.trim().toLowerCase();
    return rows.filter(row => row.txid.includes(search) && (!tier || tierFor(row.rate, market) === tier))
      .sort((a, b) => (desc ? -1 : 1) * (key === 'txid' ? a.txid.localeCompare(b.txid) : a[key] - b[key]));
  }

  function sortBy(key: Column) {
    descending = key === order ? !descending : key !== 'txid';
    order = key;
  }

  function inspect(txid: string) {
    if (tx?.txid !== txid) void select(txid);
    toys.focus({ preventScroll: true });
    toys.scrollIntoView({ block: 'start' });
  }
</script>

{#if view === 'truck'}
  <DepotRoad {block} {loading} {parcels} {selectedTxid} {activeTier} {marketM} testParcelRate={sandboxActive ? meterRate : null} testParcelVbytes={parcelVbytes} onselect={select} />
{/if}

<div class="workspace">
  <div class="controls">
    <div class="filters" role="group" aria-label={copy.filter}>
      <button aria-pressed={!activeTier} on:click={() => filter = null}>{copy.all}</button>
      {#each tiers as tier}
        <button aria-pressed={activeTier === tier} on:click={() => filter = tier}>
          <i class={tier}></i>{copy.tiers[tier]} <span>({ranges[tier]})</span>
        </button>
      {/each}
    </div>
    <button class="departures-jump" on:click={() => board.showDepartures()}>
      <Icon name="clock" size={16} /> {copy.departures} <Icon name="chevronDown" size={14} />
    </button>
    <div class="switch">
      <button aria-pressed={view === 'truck'} on:click={() => view = 'truck'}>
        <Icon name="truck" size={16} /> {COPY.depot.truckView}
      </button>
      <button aria-pressed={view === 'list'} on:click={() => view = 'list'}>
        <Icon name="list" size={16} /> {COPY.depot.listView}
      </button>
    </div>
  </div>

  {#if view === 'list' && block}
    <div class="list">
      <div class="list-heading">
        <h2>#{formatInt(block.height)}</h2>
        <input type="search" aria-label={copy.search} placeholder={copy.search} bind:value={query} />
      </div>
      <div class="scroll">
        <table>
          <thead><tr>
            {#each keys as key}
              <th aria-sort={order !== key ? 'none' : descending ? 'descending' : 'ascending'}>
                <button on:click={() => sortBy(key)}>{columns[key]} {order === key ? descending ? '↓' : '↑' : ''}</button>
              </th>
            {/each}
          </tr></thead>
          <tbody>
            {#each matches.slice(0, limit) as row (row.txid)}
              <tr class:selected={row.txid === selectedTxid}>
                <td><button title={row.txid} on:click={() => select(row.txid)}>
                  <i class={tierFor(row.rate, marketM)}></i>{shortId(row.txid, 8, 6)}
                </button></td>
                <td>{formatInt(row.vsize)}</td>
                <td>{formatInt(row.fee)}</td>
                <td>{formatRate(row.rate)}</td>
              </tr>
            {/each}
          </tbody>
        </table>
        {#if !matches.length && parcels.length}<p>{copy.noResults}</p>{/if}
        {#if matches.length > limit}<button on:click={() => limit += 50}>{copy.more}</button>{/if}
      </div>
    </div>
  {/if}

  {#if activeTier && block}
    <p class="caption" role="status">{copy.highlight(copy.tiers[activeTier], formatInt(block.height))}</p>
  {/if}
  <div class="toys" bind:this={toys} tabindex="-1">
    {#if tx}
      <ParcelPass {tx} confirmations={stampCount(tx.status, block?.height)} />
    {:else}
      <div class="placeholder" role="status">
        {#if loadError || parcelError}
          {loadError ? copy.unavailable : copy.missing}
          <button on:click={() => loadError ? loadBlock() : select(selectedTxid)}>{copy.retry}</button>
        {:else if loading || selectedTxid}
          {COPY.common.loading}
        {:else}
          {copy.empty}
        {/if}
      </div>
    {/if}
    <FeePlanner bind:rate={meterRate} bind:parcelVbytes bind:sandboxActive onadjust={() => filter = 'meter'} />
  </div>
  <DepotBoard bind:this={board} {biggest} {loading} {loadError} {selectedTxid} oninspect={inspect} />
  <div class="extras">
    <SavedParcels />
    <Learn fullness={blockSize ? formatFullness(blockSize / BLOCK_CAPACITY_VB) : null}
      target={$liveState.feesRecommended?.halfHourFee ?? null} />
  </div>
</div>

<style>
  .workspace {
    width: min(1320px, 94%);
    margin: 0 auto;
    padding: 16px 0 36px;
    color: var(--ink);
  }
  .controls, .filters, .switch, .list-heading {
    display: flex; align-items: center; flex-wrap: wrap; gap: 8px;
  }
  .controls, .list-heading { justify-content: space-between; gap: 12px; }
  .departures-jump { margin-left: auto; text-decoration: underline; text-underline-offset: 4px; }
  button {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    padding: 8px 12px; background: transparent; font: inherit; font-weight: 650;
    font-size: 14px; line-height: 1.2; border-radius: 100px;
    color: var(--ink); cursor: pointer; border: 1px solid transparent;
  }
  button:hover { background: var(--paper-deep); }
  .filters button, .switch, .placeholder button { border: 1px solid var(--rule-strong); background: var(--paper-card); }
  .filters button:hover, .placeholder button:hover { border-color: var(--ink); }
  .switch { border-radius: 100px; padding: 3px; gap: 0; flex-wrap: nowrap; }
  button[aria-pressed=true] { color: var(--paper-white); background: var(--ink); border-color: var(--ink); }
  .filters span { font-weight: 500; font-size: 13px; }
  i { width: 13px; height: 13px; border: 1px solid var(--ink); border-radius: 3px; }
  .rushed { background: var(--tier-rushed); }
  .normal { background: var(--tier-normal); }
  .cheap { background: var(--tier-economy); }
  .caption { color: var(--ink-soft); font-size: 14px; text-align: center; margin: 12px 0 -10px; }
  .toys {
    scroll-margin-top: 100px;
    margin-top: 24px; display: grid; grid-template-columns: minmax(0, 13fr) minmax(0, 7fr);
    gap: clamp(28px, 2.4vw, 32px);
  }
  .extras { display: grid; gap: 16px; margin-top: 24px; }
  .placeholder {
    display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 12px;
    min-height: 210px; background: var(--paper-card); border-radius: 14px; border: 1px dashed var(--rule-strong);
  }
  .list { margin: 20px 0; }
  .list-heading { margin-bottom: 12px; }
  h2 { margin: 0; }
  input { padding: 10px 14px; background: var(--paper-card); border: 1px solid var(--rule-strong); border-radius: 10px; }
  .scroll { overflow: auto; max-height: 42vh; }
  table { width: 100%; border-collapse: collapse; white-space: nowrap; }
  th, td { text-align: right; padding: 4px 12px; border-bottom: 1px solid var(--rule); }
  th { position: sticky; top: 0; background: var(--paper-deep); }
  td, td button { font: 500 14px 'JetBrains Mono', monospace; }
  th:first-child, td:first-child { text-align: left; }
  th button, td button { padding: 8px 0; }
  tr.selected { background: var(--tier-normal-soft); }
  @media (max-width: 1023px) {
    .toys { grid-template-columns: minmax(0, 1fr); scroll-margin-top: 12px; }
    .departures-jump { margin: 0; }
    .controls { justify-content: center; }
    .filters { justify-content: center; }
  }
  @media (max-width: 639px) {
    .departures-jump { padding-inline: 0; min-height: 44px; }
    .departures-jump :global(svg:first-child) { display: none; }
    .switch button { padding-inline: 7px; gap: 4px; }
    .filters { display: grid; grid-template-columns: 1fr 1fr; width: 100%; }
    .filters button { min-height: 48px; flex-wrap: wrap; gap: 2px 6px; padding: 6px; }
    .filters span { width: 100%; }
    .switch button { min-height: 42px; }
    .workspace { width: calc(100% - 28px); }
    th, td { padding: 3px 6px; }
    td, td button { font-size: 12px; }
  }
</style>
