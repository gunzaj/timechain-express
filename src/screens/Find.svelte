<script lang="ts">
  import { onMount } from 'svelte';
  import { COPY, fillCopy } from '../lib/copy';
  import { GENESIS_TIMESTAMP } from '../lib/config';
  import { esploraSource } from '../lib/data';
  import {
    formatDateTimeLocal,
    formatInt,
    formatUtcStamp,
  } from '../lib/format';
  import { unixToLocalParts, zonedToUnix, type FindResult } from '../lib/find';
  import { TIME } from '../lib/timeCopy';
  import { PRICE_START, gapLabel, historicalPrice, lookupMoment, momentStamp, priceLabel, snapshot, subsidyLabel } from '../lib/timeMachine';
  import { drawCard } from '../lib/card';
  import { addMoment, loadMoments, removeMoment, saveMoments } from '../lib/moments';
  import { buildFindHash, defaultTimezone, navigate, type FindQuery } from '../lib/router';
  import { exampleMode, getSource, settings } from '../lib/store';
  import { blockDriver } from '../lib/view';
  import type { Moment } from '../lib/types';

  import Icon from '../components/Icon.svelte';

  export let query: FindQuery;

  type ResultWithSource = FindResult & { source: 'mempool' | 'esplora'; tipHeight: number };

  const SPARSE_GAP_SEC = 2 * 60 * 60;

  const COMMON_ZONES = [
    'Europe/Nicosia',
    'Europe/Prague',
    'Europe/London',
    'Europe/Berlin',
    'America/New_York',
    'America/Los_Angeles',
    'Asia/Tokyo',
    'Australia/Sydney',
    'UTC',
  ];

  const deviceTz = defaultTimezone();
  const allZones: string[] = (() => {
    try {
      const fn = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
      if (typeof fn === 'function') {
        const zones = fn('timeZone');
        if (Array.isArray(zones) && zones.length > 0) return zones;
      }
    } catch {
      // fall through
    }
    return COMMON_ZONES;
  })();

  let name = '';
  let dateStr = '';
  let timeStr = '';
  let tz = deviceTz;

  let searching = false;
  let formError = '';
  let infoNote = '';
  let result: ResultWithSource | null = null;
  let resultTs = 0;
  let resultTz = deviceTz;
  let resultName = '';
  let resultPrice: number | null | undefined = undefined;
  let saved = false;
  let copied = false;
  let copyError = false;
  let downloading = false;
  let drawFailed = false;
  let exportFailed = false;
  let moments: Moment[] = [];
  let canvasEl: HTMLCanvasElement | null = null;
  let shareInputEl: HTMLInputElement | null = null;
  let lastQueryKey = '';
  let lookupSeq = 0;

  $: nerd = $settings.nerd;
  $: commonZones = [...new Set([deviceTz, ...COMMON_ZONES])];
  $: zonesWithCurrent = tz && !allZones.includes(tz) ? [tz, ...allZones] : allZones;
  $: otherZones = zonesWithCurrent.filter((z) => !commonZones.includes(z));
  $: qk = `${query.ts ?? ''}|${query.tz ?? ''}|${query.name ?? ''}`;
  $: if (qk !== lastQueryKey) {
    lastQueryKey = qk;
    if (query.ts != null) applyQuery();
    else initDefaults();
  }

  function initDefaults() {
    tz = deviceTz;
    const parts = unixToLocalParts(Math.floor(Date.now() / 1000), tz);
    dateStr = parts.date;
    timeStr = parts.time;
    name = '';
    clearResult();
  }

  function applyQuery() {
    if (query.ts == null) return;
    const zone = query.tz || deviceTz;
    tz = zone;
    name = (query.name ?? '').slice(0, 40);
    try {
      const parts = unixToLocalParts(query.ts, zone);
      dateStr = parts.date;
      timeStr = parts.time;
    } catch {
      initDefaults();
      formError = TIME.invalidMoment;
      return;
    }
    infoNote = '';
    formError = '';
    void runLookup(query.ts, zone, name, false);
  }

  function clearResult() {
    lookupSeq++;
    searching = false;
    drawFailed = false;
    exportFailed = false;
    result = null;
    resultPrice = undefined;
    saved = false;
    copied = false;
    copyError = false;
    formError = '';
    infoNote = '';
  }

  onMount(() => {
    moments = loadMoments();
    if (lastQueryKey === '' && query.ts == null) {
      lastQueryKey = qk;
      initDefaults();
    }
  });

  function messageFor(code: 'beforeFirst' | 'future' | 'notFound'): string {
    if (code === 'beforeFirst') return COPY.find.beforeFirst;
    if (code === 'future') return COPY.find.inFuture;
    return COPY.find.lookupError;
  }

  async function runLookup(ts: number, zone: string, who: string, ambiguous: boolean) {
    clearResult();
    const seq = lookupSeq;
    searching = true;
    infoNote = ambiguous ? fillCopy(COPY.find.ambiguousDst, { zone }) : '';
    if ($exampleMode) {
      searching = false;
      return;
    }
    try {
      const source = await getSource();
      const res = await lookupMoment(ts, source, esploraSource);
      if (seq !== lookupSeq) return;
      if ('error' in res) {
        formError = messageFor(res.error);
        searching = false;
        return;
      }
      result = res;
      resultTs = ts;
      resultTz = zone;
      resultName = who.trim().slice(0, 40) || COPY.find.unnamed;
      searching = false;
    } catch {
      if (seq !== lookupSeq) return;
      formError = COPY.find.lookupError;
      searching = false;
    }
  }

  function onSubmit(e: Event) {
    e.preventDefault();
    if (searching) return;
    if ($exampleMode) return;
    const zone = tz || deviceTz;
    const zoned = zonedToUnix(dateStr, timeStr, zone);
    if (!zoned.ok || zoned.ts == null) {
      clearResult();
      formError = fillCopy(COPY.find.gapDst, { zone });
      return;
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (zoned.ts < GENESIS_TIMESTAMP) {
      clearResult();
      formError = COPY.find.beforeFirst;
      return;
    }
    if (zoned.ts > nowSec) {
      clearResult();
      formError = COPY.find.inFuture;
      return;
    }
    void runLookup(zoned.ts, zone, name, zoned.ambiguous);
  }

  $: sparse =
    result != null && Math.abs(result.gapSeconds) > SPARSE_GAP_SEC;

  $: shareLink =
    result != null && typeof location !== 'undefined'
      ? `${location.origin}${location.pathname}${buildFindHash({ ts: resultTs, tz: resultTz, name: resultName === COPY.find.unnamed ? '' : resultName })}`
      : '';

  $: currency = $settings.currency;
  $: if (result) {
    const selected = currency;
    const moment = result;
    resultPrice = undefined;
    void getSource().then(source => historicalPrice(source, moment.winner.timestamp, selected))
      .catch(() => null)
      .then(price => {
        if (moment === result && currency === selected) resultPrice = price;
      });
  }
  $: stats = result ? snapshot(result.winner, result.tipHeight) : null;
  $: theme = $settings.theme;
  $: if (canvasEl && result) {
    theme;
    try {
      drawCard(canvasEl, {
        name: resultName,
        height: result.winner.height,
        hash: result.winner.id,
        tz: resultTz,
        blockTs: result.winner.timestamp,
        gapSeconds: result.gapSeconds,
        priceEur: resultPrice ?? null,
      });
      drawFailed = false;
    } catch {
      drawFailed = true;
    }
  }

  function onNameInput(event: Event) {
    if (!result) return;
    resultName = (event.currentTarget as HTMLInputElement).value.trim().slice(0, 40) || COPY.find.unnamed;
    saved = false;
  }

  function saveMoment() {
    if (!result) return;
    const m: Moment = {
      name: resultName,
      ts: resultTs,
      tz: resultTz,
      height: result.winner.height,
      hash: result.winner.id,
    };
    moments = addMoment(moments, m);
    saveMoments(moments);
    saved = true;
  }

  function removeSaved(m: Moment) {
    moments = removeMoment(moments, m.ts, m.tz);
    saveMoments(moments);
  }

  function openSaved(m: Moment) {
    navigate(buildFindHash({ ts: m.ts, tz: m.tz, name: m.name === COPY.find.unnamed ? '' : m.name }));
  }

  async function copyShare() {
    if (!shareLink) return;
    copyError = false;
    const text = `${COPY.find.shareCopyPrefix}${shareLink}`;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
        setTimeout(() => (copied = false), 2200);
        return;
      }
      throw new Error('no clipboard');
    } catch {
      try {
        shareInputEl?.select();
        const ok = document.execCommand('copy');
        if (ok) {
          copied = true;
          setTimeout(() => (copied = false), 2200);
        } else {
          copyError = true;
        }
      } catch {
        copyError = true;
      }
    }
  }

  async function downloadCard() {
    if (!canvasEl || !result || downloading) return;
    const canvas = canvasEl;
    const height = result.winner.height;
    const seq = lookupSeq;
    downloading = true;
    exportFailed = false;
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (seq !== lookupSeq) return;
      if (!blob) throw new Error(TIME.exportError);
      const url = URL.createObjectURL(blob);
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      const a = document.createElement('a');
      a.href = url;
      a.download = `timechain-express-block-${height}.png`;
      document.body.appendChild(a);
      try { a.click(); } finally { a.remove(); }
    } catch {
      if (seq === lookupSeq) exportFailed = true;
    } finally {
      downloading = false;
    }
  }

  function pickQuickMoment(moment: (typeof TIME.quickMoments)[number]) {
    if (searching || $exampleMode) return;
    name = moment.name;
    dateStr = moment.date;
    timeStr = moment.time;
    tz = moment.tz;
    const parsed = zonedToUnix(moment.date, moment.time, moment.tz);
    if (parsed.ok && parsed.ts != null) {
      navigate(buildFindHash({ ts: parsed.ts, tz: moment.tz, name: moment.name }));
    }
  }

</script>

<div>
  <div class="page-head">
    <h1>{COPY.find.title}</h1>
    <p>{TIME.subtitle}</p>
  </div>

  {#if $exampleMode}
    <div class="refusal" role="alert">
      <h2>{COPY.find.refusalTitle}</h2>
      <p>{COPY.find.exampleRefusal}</p>
    </div>
  {:else}
    <div class="find-layout">
      <div class="stack">
        <form class="card find-form" on:submit={onSubmit}>
          <div class="field">
            <label for="find-name">{COPY.find.nameLabel}</label>
            <input
              id="find-name"
              type="text"
              maxlength="40"
              disabled={searching}
              autocomplete="off"
              placeholder={COPY.find.namePlaceholder}
              bind:value={name}
              on:input={onNameInput}
            />
            <p class="hint">{TIME.nameHint}</p>
          </div>

          <div class="field-row">
            <div class="field">
              <label for="find-date">{COPY.find.dateLabel}</label>
              <input id="find-date" type="date" bind:value={dateStr} required />
            </div>
            <div class="field">
              <label for="find-time">{COPY.find.timeLabel}</label>
              <input id="find-time" type="time" bind:value={timeStr} required />
            </div>
          </div>

          <div class="field">
            <label for="find-tz">{COPY.find.timezoneLabel}</label>
            <select id="find-tz" bind:value={tz}>
              <optgroup label={COPY.find.timezoneSuggestionsLabel}>
                {#each commonZones as z (z)}
                  <option value={z}>{z}</option>
                {/each}
              </optgroup>
              <optgroup label={COPY.find.allTimezonesLabel}>
                {#each otherZones as z (z)}
                  <option value={z}>{z}</option>
                {/each}
              </optgroup>
            </select>
          </div>

          {#if formError}
            <p class="form-error" role="alert">{formError}</p>
          {/if}
          {#if infoNote}
            <p class="info-note" role="status">{infoNote}</p>
          {/if}

          <div class="quick-moments">
            <span class="quick-moments-label">{TIME.quickTitle}</span>
            <div class="quick-moments-row">
              {#each TIME.quickMoments as m (m.date + m.time)}
                <button type="button" class="quick-chip" disabled={searching} on:click={() => pickQuickMoment(m)}>
                  {m.label}
                </button>
              {/each}
            </div>
          </div>

          <div class="btn-row">
            <button class="btn" type="submit" disabled={searching}>
              {#if searching}
                <span class="spinner" style="width:18px;height:18px;border-width:3px"></span> {COPY.find.searching}
              {:else}
                <Icon name="search" size={17} /> {COPY.find.findButton}
              {/if}
            </button>
          </div>
        </form>

        {#if moments.length > 0}
          <section class="card" aria-labelledby="saved-title">
            <div class="card-head">
              <h2 id="saved-title" style="font-size:20px">{COPY.find.savedTitle}</h2>
            </div>
            <div class="saved-list">
              {#each moments as m (m.ts + '|' + m.tz)}
                <div class="saved-item">
                  <div class="saved-item-text">
                    <div class="saved-name">{m.name}</div>
                    <div class="saved-meta">
                      {fillCopy(COPY.find.savedMeta, {
                        height: formatInt(m.height),
                        date: formatDateTimeLocal(m.ts, m.tz),
                        tz: m.tz,
                      })}
                    </div>
                  </div>
                  <div class="btn-row">
                    <button class="btn secondary small" type="button" on:click={() => openSaved(m)}>{COPY.find.savedOpen}</button>
                    <button class="btn ghost small" type="button" on:click={() => removeSaved(m)}>{COPY.find.savedRemove}</button>
                  </div>
                </div>
              {/each}
            </div>
          </section>
        {:else}
          <section class="card">
            <h2 style="font-size:20px">{COPY.find.savedTitle}</h2>
            <p class="hint">{COPY.find.savedEmpty}</p>
          </section>
        {/if}
      </div>

      <div class="stack">
        {#if searching && !result}
          <div class="state-panel">
            <span class="spinner"></span>
            <p>{COPY.find.searching}</p>
          </div>
        {/if}

        {#if !searching && !result}
          <section class="card find-preview" aria-labelledby="find-preview-title">
            <div class="find-preview-art" aria-hidden="true">
              <div class="find-preview-card">
                <span class="find-preview-tapecorner"></span>
                <span class="find-preview-brand">{COPY.header.brandName}</span>
                <span class="find-preview-truck"><Icon name="truck" size={46} /></span>
                <span class="find-preview-lines"><i></i><i></i><i></i></span>
                <span class="find-preview-stamp">{COPY.find.cardDelivered}</span>
                <span class="find-preview-punch"></span>
              </div>
            </div>
            <h2 id="find-preview-title">{TIME.preview}</h2>
            <p class="hint">{TIME.previewBody}</p>
          </section>
        {/if}

        {#if result}
          <section class="result-card" aria-labelledby="result-title">
            <h2 id="result-title" style="font-size:21px">{TIME.closest}</h2>
            <div>{fillCopy(COPY.find.localTimeNote, { date: momentStamp(resultTs, resultTz), tz: resultTz })}</div>
            <div class="result-block">{fillCopy(COPY.find.resultBlock, { height: formatInt(result.winner.height) })}</div>
            {#if blockDriver(result.winner)}
              <div>
                <span class="driver-badge">{fillCopy(COPY.truck.driverBadge, { driver: blockDriver(result.winner) ?? '' })}</span>
              </div>
            {/if}
            <div class="result-gap">{gapLabel(result.gapSeconds)}</div>
            <div class="result-stamps">
              <div>{fillCopy(COPY.find.resultStampLocal, { date: momentStamp(result.winner.timestamp, resultTz), tz: resultTz })}</div>
              <div class="muted">{fillCopy(COPY.find.resultStampUtc, { stamp: formatUtcStamp(result.winner.timestamp) })}</div>
            </div>

            {#if sparse}
              <p class="sparse-note">{COPY.find.sparse}</p>
            {/if}

            {#if stats}
              <section class="snapshot" aria-labelledby="snapshot-title">
                <h3 id="snapshot-title">{TIME.snapshot}</h3>
                <p class="hint">{fillCopy(TIME.context, { height: formatInt(result.winner.height), source: TIME.sources[result.source] })}</p>
                <dl>
                  <div>
                    <dt>{TIME.price}</dt>
                    <dd aria-live="polite">{resultPrice === undefined ? TIME.checking : priceLabel(resultPrice)}</dd>
                  </div>
                  <div><dt>{TIME.subsidy}</dt><dd>{subsidyLabel(result.winner.height)}</dd></div>
                  <div>
                    <dt>{TIME.since}</dt>
                    <dd>{stats.since == null ? TIME.unavailable : formatInt(stats.since)}</dd>
                    {#if stats.since != null}<small>{fillCopy(TIME.tip, { height: formatInt(result.tipHeight) })}</small>{/if}
                  </div>
                  <div><dt>{TIME.tx}</dt><dd>{stats.transactions == null ? TIME.unavailable : formatInt(stats.transactions)}</dd></div>
                  <div><dt>{TIME.size}</dt><dd>{stats.bytes == null ? TIME.unavailable : fillCopy(TIME.bytes, { count: formatInt(stats.bytes) })}</dd></div>
                  <div><dt>{TIME.difficulty}</dt><dd>{stats.difficulty ?? TIME.unavailable}</dd></div>
                </dl>
                {#if resultPrice !== undefined}
                  <p class="hint">{resultPrice != null ? TIME.estimate : result.winner.timestamp < PRICE_START ? TIME.early : TIME.missing}</p>
                {/if}
                <p class="hint">{TIME.subsidyNote}</p>
              </section>
            {/if}

            {#if nerd}
              <div class="nerd-line">
                {#if result.winner.mediantime != null}
                  <div>{fillCopy(COPY.find.nerdMedianTime, { date: formatUtcStamp(result.winner.mediantime) })}</div>
                {/if}
                <div>{fillCopy(COPY.find.nerdUnix, { ts: result.winner.timestamp })}</div>
              </div>
            {/if}

            <details>
              <summary>{TIME.why}</summary>
              <p>{fillCopy(COPY.find.compared, { count: result.compared })} {TIME.method}</p>
            </details>
            <p class="caveat">{COPY.find.caveat}</p>

            <div class="result-actions">
              <a class="btn" href={`#/truck/${result.winner.height}`}>{COPY.find.openTruck}</a>
              <a
                class="btn secondary"
                href={`https://mempool.space/block/${result.winner.id}`}
                target="_blank"
                rel="noopener noreferrer"
              >{COPY.find.openMempool}</a>
              <button class="btn kraft" type="button" on:click={saveMoment} disabled={saved}>
                <Icon name="check" size={16} /> {saved ? COPY.find.savedButton : COPY.find.saveButton}
              </button>
            </div>
          </section>

          <section aria-labelledby="neighbours-title">
            <div class="card-head" style="margin-bottom:8px">
              <h2 id="neighbours-title" style="font-size:20px">{COPY.find.neighboursTitle}</h2>
            </div>
            <div class="neighbours">
              {#if result.prior}
                <a class="neighbour" href={`#/truck/${result.prior.height}`}>
                  <span class="neighbour-tag">{TIME.previous}</span>
                  <span class="neighbour-block">{fillCopy(COPY.find.blockLink, { height: formatInt(result.prior.height) })}</span>
                  <span class="neighbour-gap">{formatDateTimeLocal(result.prior.timestamp, resultTz)} ({resultTz})</span>
                  <span class="neighbour-gap">{gapLabel(result.prior.timestamp - resultTs)}</span>
                </a>
              {/if}
              <a class="neighbour winner" href={`#/truck/${result.winner.height}`}>
                <span class="neighbour-tag">{COPY.find.winnerBadge}</span>
                <span class="neighbour-block">{fillCopy(COPY.find.blockLink, { height: formatInt(result.winner.height) })}</span>
                <span class="neighbour-gap">{formatDateTimeLocal(result.winner.timestamp, resultTz)} ({resultTz})</span>
                <span class="neighbour-gap">{gapLabel(result.gapSeconds)}</span>
              </a>
              {#if result.next}
                <a class="neighbour" href={`#/truck/${result.next.height}`}>
                  <span class="neighbour-tag">{TIME.next}</span>
                  <span class="neighbour-block">{fillCopy(COPY.find.blockLink, { height: formatInt(result.next.height) })}</span>
                  <span class="neighbour-gap">{formatDateTimeLocal(result.next.timestamp, resultTz)} ({resultTz})</span>
                  <span class="neighbour-gap">{gapLabel(result.next.timestamp - resultTs)}</span>
                </a>
              {/if}
            </div>
          </section>

          <section class="share-box" aria-labelledby="share-title">
            <h3 id="share-title" style="margin:0 0 4px">{COPY.find.shareTitle}</h3>
            <label class="sr-only" for="share-link">{COPY.find.shareLinkLabel}</label>
            <div class="share-row">
              <input id="share-link" type="text" readonly value={shareLink} bind:this={shareInputEl} on:focus={(e) => e.currentTarget.select()} />
              <button class="btn secondary small" type="button" on:click={copyShare}>
                <Icon name="copy" size={15} /> {copied ? COPY.find.copiedButton : COPY.find.copyButton}
              </button>
            </div>
            {#if copyError}<p class="form-error" role="alert">{COPY.find.copyFailed}</p>{/if}
            <p class="hint">{COPY.find.shareNote}</p>
          </section>

          <section class="card" aria-labelledby="card-title">
            <div class="card-head">
              <h2 id="card-title" style="font-size:20px">{TIME.ticket}</h2>
            </div>
            <div class="card-canvas-wrap">
              <div class="card-canvas-inner" class:failed={drawFailed} role="img" aria-label={fillCopy(TIME.alt, { height: formatInt(result.winner.height) })}>
                <canvas bind:this={canvasEl} width="900" height="1200"></canvas>
              </div>
              {#if drawFailed || exportFailed}<p class="form-error" role="alert">{drawFailed ? TIME.drawError : TIME.exportError}</p>{/if}
              <button class="btn" type="button" on:click={downloadCard} disabled={drawFailed || downloading || resultPrice === undefined}>
                <Icon name="download" size={16} /> {downloading ? TIME.downloading : TIME.download}
              </button>
              <p class="hint">{COPY.find.cardNote}</p>
            </div>
          </section>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .snapshot h3 { margin: 0; font-size: 1.2rem; }
  .snapshot dl {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    background: var(--line);
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
    gap: 1px;
    margin: 12px 0;
  }
  .snapshot dl > div {
    background: var(--card);
    padding: clamp(10px, 3cqi, 16px);
  }
  .snapshot dt, .snapshot small { font-size: 0.875rem; color: var(--muted); }
  .snapshot dd {
    color: var(--ink-hi);
    font: 750 clamp(1rem, 4.5cqi, 1.4rem) / 1.2 var(--font-head);
    font-variant-numeric: tabular-nums;
    margin: 4px 0 0;
  }
  summary { cursor: pointer; font-weight: 700; }
  summary:hover { text-decoration: underline; }
  details p { margin: 8px 0 0; }
  .card-canvas-inner.failed { display: none; }
  .card-canvas-wrap .btn { max-width: 100%; white-space: normal; }
  @container (max-width: 335px) {
    .snapshot dl { grid-template-columns: minmax(0, 1fr); }
  }
  .find-layout > .stack {
    container-type: inline-size;
    min-width: 0;
  }
  .find-form .btn,
  .result-actions .btn {
    flex: 1 1 auto;
  }
  .saved-meta,
  .neighbour-gap,
  .result-card {
    overflow-wrap: anywhere;
  }
  .result-card {
    --inset: clamp(16px, 5cqi, 28px);
    padding: var(--inset);
    background:
      repeating-linear-gradient(115deg,
        var(--orange) 0 14px, transparent 14px 23px,
        var(--ink-hi) 23px 37px, transparent 37px 46px)
        top / 100% 6px no-repeat,
      linear-gradient(150deg, var(--card-hi), var(--card-warm));
    border: 1px solid var(--line-strong);
    box-shadow: var(--shadow-md);
  }
  .result-card h2 {
    color: var(--kraft-ink);
    margin-top: 6px;
    text-wrap: balance;
  }
  .result-block {
    font-size: clamp(28px, 9cqi, 48px);
  }
  .result-gap {
    color: var(--green);
    background: var(--card);
    border: 1px solid currentColor;
    border-radius: 5px;
    box-shadow: none;
  }
  .result-stamps {
    margin-block: 4px;
    border-block: 1px dashed var(--line-strong);
    padding-block: 12px;
    font-variant-numeric: tabular-nums;
  }
  .result-stamps > :first-child,
  .neighbour-gap:last-child {
    font-weight: 700;
  }
  .neighbour-gap:last-child {
    margin-top: auto;
    padding-top: 6px;
  }
  .result-actions {
    border-top: 1px dashed var(--line-strong);
    margin-inline: calc(-1 * var(--inset));
    padding: 16px var(--inset) 0;
  }
  @container (max-width: 490px) {
    .neighbours {
      grid-template-columns: minmax(0, 1fr);
    }
    .result-actions .btn {
      flex-basis: 100%;
    }
  }
  @container (max-width: 370px) {
    .field-row {
      grid-template-columns: minmax(0, 1fr);
    }
    .share-row .btn {
      width: 100%;
    }
  }
</style>
