<script lang="ts">
  import { onMount } from 'svelte';
  import { COPY, fillCopy } from '../lib/copy';
  import { GENESIS_TIMESTAMP, STORY_FACTS } from '../lib/config';
  import { esploraSource } from '../lib/data';
  import {
    formatDateTimeLocal,
    formatInt,
    formatUtcStamp,
  } from '../lib/format';
  import { unixToLocalParts, zonedToUnix, type FindResult } from '../lib/find';
  import { TIME } from '../lib/timeCopy';
  import { PRICE_START, gapLabel, historicalPrice, lookupMoment, momentStamp, priceLabel, snapshot, subsidyLabel } from '../lib/timeMachine';
  import { drawCard, loadCardFonts, renderPng, type CardTheme, type CardFormat, type CardInput } from '../lib/card';
  import { addMoment, loadMoments, removeMoment, saveMoments } from '../lib/moments';
  import { buildFindHash, defaultTimezone, navigate, type FindQuery } from '../lib/router';
  import { exampleMode, getSource, settings } from '../lib/store';
  import { blockDriver } from '../lib/view';
  import type { Moment } from '../lib/types';

  import Icon from '../components/Icon.svelte';
  import Toast from '../components/Toast.svelte';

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
  let stampEl: HTMLCanvasElement | null = null;
  let theme: CardTheme = 'parchment';
  let showPrice = true;
  let fontsReady = false;
  let canShare = false;
  let savedPng = false;
  let toastTimer: ReturnType<typeof setTimeout>;
  const themes = Object.keys(TIME.themes) as CardTheme[];
  const formats = Object.keys(TIME.download) as CardFormat[];
  let shareInputEl: HTMLInputElement | null = null;
  let lastQueryKey = '';
  let lookupSeq = 0;

  $: nerd = $settings.nerd;
  let snapshotOpen = false;
  $: snapshotOpen = nerd;
  $: today = unixToLocalParts(Math.floor(Date.now() / 1000), tz).date;
  $: [hours, minutes] = timeStr.split(':').map(Number);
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
    exportFailed = false;
    result = null;
    resultPrice = undefined;
    showPrice = true;
    saved = false;
    copied = false;
    copyError = false;
    formError = '';
    infoNote = '';
  }

  onMount(() => {
    void loadCardFonts().then(() => fontsReady = true).catch(() => drawFailed = true);
    canShare = !!navigator.share && !!navigator.canShare?.({
      files: [new File([new Uint8Array(1)], 'truck.png', { type: 'image/png' })],
    });
    moments = loadMoments();
    if (lastQueryKey === '' && query.ts == null) {
      lastQueryKey = qk;
      initDefaults();
    }
    return () => {
      lookupSeq++;
      clearTimeout(toastTimer);
    };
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
      resultName = who.trim().slice(0, 40) || TIME.unnamed;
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
    // The minute picker cannot represent seconds from a preset or shared URL.
    const ts = result && zone === resultTz && Math.floor(resultTs / 60) === Math.floor(zoned.ts / 60)
      ? resultTs : zoned.ts;
    if (ts < GENESIS_TIMESTAMP) {
      clearResult();
      formError = COPY.find.beforeFirst;
      return;
    }
    if (ts > nowSec) {
      clearResult();
      formError = COPY.find.inFuture;
      return;
    }
    void runLookup(ts, zone, name, zoned.ambiguous);
  }

  $: sparse =
    result != null && Math.abs(result.gapSeconds) > SPARSE_GAP_SEC;

  $: shareLink =
    result != null && typeof location !== 'undefined'
      ? `${location.origin}${location.pathname}${buildFindHash({ ts: resultTs, tz: resultTz, name: resultName === TIME.unnamed ? '' : resultName })}`
      : '';
  $: if (shareLink && location.href !== shareLink) history.replaceState(history.state, '', shareLink);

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
  $: driver = result ? blockDriver(result.winner) : null;
  $: card = result ? {
    theme, showPrice, name: resultName, tz: resultTz,
    height: result.winner.height, hash: result.winner.id,
    blockTs: result.winner.timestamp, gapSeconds: result.gapSeconds,
    priceEur: resultPrice ?? null, miner: driver, nTx: result.winner.tx_count,
    fullness: result.winner.weight ? result.winner.weight / 4_000_000 : undefined,
  } satisfies CardInput : null;
  $: busy = !fontsReady || drawFailed || downloading || resultPrice === undefined;
  $: if (canvasEl && stampEl && card && fontsReady) {
    try {
      drawCard(canvasEl, card, stampEl);
      drawFailed = false;
    } catch {
      drawFailed = true;
    }
  }

  function onNameInput(event: Event) {
    if (!result) return;
    resultName = (event.currentTarget as HTMLInputElement).value.trim().slice(0, 40) || TIME.unnamed;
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
    navigate(buildFindHash({ ts: m.ts, tz: m.tz, name: m.name === TIME.unnamed ? '' : m.name }));
  }

  async function copyShare() {
    if (!shareLink) return;
    copyError = false;
    const text = shareLink;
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

  async function downloadCard(format: CardFormat, share = false) {
    if (!card || busy) return;
    const filename = `timechain-truck-${card.height}.png`;
    const seq = lookupSeq;
    downloading = true;
    exportFailed = false;
    try {
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        stampEl?.animate([
          { transform: 'scale(1.25)', opacity: 0.45 },
          { transform: 'scale(.9)', offset: 0.65 },
          { transform: 'scale(1)', opacity: 1 },
        ], { duration: 280, easing: 'ease-out' });
      }
      const blob = await renderPng({ ...card, format });
      if (seq !== lookupSeq) return;
      if (share) {
        const files = [new File([blob], filename, { type: 'image/png' })];
        if (navigator.canShare?.({ files })) {
          await navigator.share({ files });
          return;
        }
      }
      const url = URL.createObjectURL(blob);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      const a = document.createElement('a');
      a.href = url;
      if ('download' in a && !share) a.download = filename;
      else {
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      document.body.appendChild(a);
      try { a.click(); } finally { a.remove(); }
      savedPng = true;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => savedPng = false, 2200);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      if (seq === lookupSeq) exportFailed = true;
    } finally {
      downloading = false;
    }
  }

  function pickQuickMoment(moment: (typeof TIME.quickMoments)[number]) {
    if (searching || $exampleMode) return;
    const fact = STORY_FACTS.find(({ height }) => height === moment.height);
    if (fact) navigate(buildFindHash({ ts: fact.timestamp, tz: 'UTC', name: moment.name }));
  }

</script>

{#if savedPng}<Toast saved />{/if}

<div class="time-machine">
  <div class="page-head">
    <svg class="clock" class:rewinding={searching} viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="62" r="54" fill="var(--road-edge)" />
      <circle cx="60" cy="58" r="54" fill="var(--sun)" />
      <circle cx="60" cy="58" r="45" fill="var(--paper-card)" />
      {#each Array(12) as _, i}
        <circle cx="60" cy="21" r={i % 3 ? 1 : 2} transform={`rotate(${i * 30} 60 58)`} fill="var(--ink)" />
      {/each}
      <g transform={`rotate(${(hours || 0) * 30 + (minutes || 0) / 2} 60 58)`}>
        <path class="hour-hand" d="M60 58 V37" stroke-width="5" />
      </g>
      <g transform={`rotate(${(minutes || 0) * 6} 60 58)`}>
        <path class="minute-hand" d="M60 58 V28" stroke-width="3" />
      </g>
      <circle cx="60" cy="58" r="4" fill="var(--orange)" />
    </svg>
    <div>
      <h1>{COPY.find.title}</h1>
      <p>{TIME.subtitle}</p>
    </div>
  </div>

  {#if $exampleMode}
    <div class="refusal" role="alert">
      <h2>{COPY.find.refusalTitle}</h2>
      <p>{COPY.find.exampleRefusal}</p>
    </div>
  {:else}
    <div class="find-layout">
      <div class="stack lookup">
        <form class="card find-form" on:submit={onSubmit}>
          <div class="field">
            <label for="find-name">{TIME.nameLabel}</label>
            <input
              id="find-name"
              name="name"
              type="text"
              maxlength="40"
              disabled={searching}
              autocomplete="off"
              placeholder={TIME.placeholder}
              bind:value={name}
              on:input={onNameInput}
            />
            <p class="hint">{TIME.nameHint}</p>
          </div>

          <div class="field-row">
            <div class="field">
              <label for="find-date">{COPY.find.dateLabel}</label>
              <input id="find-date" type="date" min="2009-01-03" max={today} bind:value={dateStr} required />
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
              {#each TIME.quickMoments as m (m.height)}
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

        {#if result}
          <section class="match" aria-labelledby="result-title">
            <h2 id="result-title">{TIME.closest}</h2>
            <div class="match-line">
              <a class="result-block" href={`#/truck/${result.winner.height}`}>{fillCopy(COPY.find.resultBlock, { height: formatInt(result.winner.height) })}</a>
              <span class="result-gap">{gapLabel(result.gapSeconds)}</span>
            </div>
            {#if driver && driver !== COPY.truck.driverUnknown}
              <div>
                <span class="driver-badge">{fillCopy(COPY.truck.driverBadge, { driver })}</span>
              </div>
            {/if}
            <div class="result-stamps">
              <div>{fillCopy(COPY.find.resultStampLocal, { date: momentStamp(result.winner.timestamp, resultTz), tz: resultTz })}</div>
              {#if resultTz !== 'UTC'}
                <div class="muted">{fillCopy(COPY.find.resultStampUtc, { stamp: formatUtcStamp(result.winner.timestamp) })}</div>
              {/if}
            </div>

            {#if sparse}
              <p class="sparse-note">{COPY.find.sparse}</p>
            {/if}

            <details class="nearby">
              <summary>{COPY.find.neighboursTitle}</summary>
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
            </details>
            {#if stats}
              <details class="snapshot" bind:open={snapshotOpen}>
                <summary>{TIME.snapshot}</summary>
                <p class="hint">{fillCopy(TIME.context, { height: formatInt(result.winner.height), source: TIME.sources[result.source] })}</p>
                <dl>
                  <div>
                    <dt>{TIME.price}</dt>
                    <dd aria-live="polite">{resultPrice === undefined ? TIME.checking : priceLabel(resultPrice)}</dd>
                  </div>
                  <div><dt>{TIME.subsidy}</dt><dd>{subsidyLabel(result.winner.height)}</dd></div>
                  <div>
                    <dt>{TIME.since}</dt>
                    <dd>
                      {stats.since == null ? TIME.unavailable : formatInt(stats.since)}
                      {#if stats.since != null}<small>{fillCopy(TIME.tip, { height: formatInt(result.tipHeight) })}</small>{/if}
                    </dd>
                  </div>
                  <div><dt>{TIME.tx}</dt><dd>{stats.transactions == null ? TIME.unavailable : formatInt(stats.transactions)}</dd></div>
                  <div><dt>{TIME.size}</dt><dd>{stats.bytes == null ? TIME.unavailable : fillCopy(TIME.bytes, { count: formatInt(stats.bytes) })}</dd></div>
                  <div><dt>{TIME.difficulty}</dt><dd>{stats.difficulty ?? TIME.unavailable}</dd></div>
                </dl>
                {#if resultPrice !== undefined}
                  <p class="hint">{resultPrice != null ? TIME.estimate : result.winner.timestamp < PRICE_START ? TIME.early : TIME.missing}</p>
                {/if}
                <p class="hint">{TIME.subsidyNote}</p>
              </details>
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
              <p class="caveat">{COPY.find.caveat}</p>
            </details>

            <div class="result-actions">
              <a class="btn" href={`#/truck/${result.winner.height}`}>{TIME.openTruck}</a>
              <a
                class="external"
                href={`https://mempool.space/block/${result.winner.id}`}
                target="_blank"
                rel="noopener noreferrer"
              >{TIME.explorer}</a>
            </div>
          </section>
        {/if}
        {#if moments.length > 0}
          <details class="saved">
            <summary>{COPY.find.savedTitle} ({moments.length})</summary>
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
          </details>
        {:else if !result}
          <p class="hint">{COPY.find.savedEmpty}</p>
        {/if}
      </div>

      <div class="stack output">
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
          <section class="keepsake" aria-labelledby="card-title">
            <h2 id="card-title">{TIME.ticket}</h2>
            {#if resultPrice != null}
              <label class="show-price">
                <input type="checkbox" bind:checked={showPrice} /> {TIME.showPrice}
              </label>
            {/if}
            <fieldset class="themes">
              <legend class="sr-only">{TIME.themeLabel}</legend>
              {#each themes as option}
                <label>
                  <input type="radio" name="theme" value={option} bind:group={theme} class="sr-only" />
                  <span>{TIME.themes[option]}</span>
                </label>
              {/each}
            </fieldset>
            <div class="print" class:failed={drawFailed} role="img" aria-label={fillCopy(TIME.alt, { name: resultName, height: formatInt(result.winner.height) })}>
              <canvas bind:this={canvasEl} width="900" height="1200"></canvas>
              <canvas class="postmark" bind:this={stampEl} width="900" height="1200"></canvas>
            </div>
            {#if drawFailed || exportFailed}
              <p class="form-error" role="alert">{drawFailed ? TIME.drawError : TIME.exportError}</p>
            {/if}
            <div class="downloads">
              {#each formats as format}
                <button type="button" class="btn" on:click={() => downloadCard(format)} disabled={busy}>
                  <Icon name="download" size={16} /> {TIME.download[format]}
                </button>
              {/each}
              {#if canShare}
                <button type="button" class="btn secondary" on:click={() => downloadCard('portrait', true)} disabled={busy}>{TIME.share}</button>
              {/if}
            </div>
            <p class="hint">{COPY.find.cardNote}</p>
            <label class="sr-only" for="share-link">{COPY.find.shareLinkLabel}</label>
            <div class="share-row">
              <button class="btn kraft" type="button" on:click={saveMoment} disabled={saved}>
                <Icon name="check" size={16} /> {saved ? COPY.find.savedButton : TIME.save}
              </button>

              <button class="btn secondary" type="button" on:click={copyShare}>
                <Icon name="copy" size={15} /> {copied ? COPY.find.copiedButton : TIME.copyLink}
              </button>
            </div>
            <input id="share-link" type="text" readonly value={shareLink} bind:this={shareInputEl} on:focus={(e) => e.currentTarget.select()} />
            {#if copyError}<p class="form-error" role="alert">{COPY.find.copyFailed}</p>{/if}
            <p class="hint">{COPY.find.shareNote}</p>
          </section>
        {/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .page-head {
    display: flex;
    gap: clamp(12px, 3vw, 32px);
    align-items: center;
    background: radial-gradient(ellipse at 15% 50%, var(--paper-deep), transparent 75%);
    padding-block: 12px;
  }
  .clock {
    width: clamp(82px, 13vw, 144px);
    flex: none;
    stroke: var(--ink);
    stroke-width: 2;
    stroke-linecap: round;
  }
  @media (prefers-reduced-motion: no-preference) {
    .rewinding .hour-hand, .rewinding .minute-hand {
      transform-origin: 60px 58px;
      animation: rewind 3s linear infinite;
    }
    .rewinding .minute-hand { animation-duration: 750ms; }
  }
  @keyframes rewind {
    to { transform: rotate(-1turn); }
  }
  .time-machine .card, .keepsake {
    background: var(--paper-card);
    border: 1.5px solid var(--ink);
    border-radius: 14px;
    box-shadow: 0 2px 0 rgba(44, 38, 33, 0.12);
  }
  .find-preview-card { border-color: var(--ink); box-shadow: 3px 4px 0 var(--road-edge); }
  .find-preview-stamp { color: var(--stamp-green); }
  .field input, .field select, #share-link {
    background: var(--paper-white);
    border: 1px solid var(--rule-strong);
    border-radius: 9px;
    min-width: 0;
    width: 100%;
  }
  #share-link { padding: 10px; font: 13px var(--font-mono); }
  .field input:focus, .field select:focus, .themes input:focus-visible + span {
    outline: 3px solid var(--orange-light);
    outline-offset: 2px;
    box-shadow: none;
  }
  .quick-chip {
    border: 2px dotted var(--ink-soft);
    border-radius: 4px;
    background: var(--paper-white);
    padding: 6px 10px;
    min-height: 44px;
  }
  .quick-chip:hover { background: var(--sun); border-color: var(--ink); }
  .keepsake {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: clamp(12px, 4cqi, 24px);
  }
  .keepsake h2, .keepsake p { margin: 0; text-align: center; }
  .show-price { display: flex; align-items: center; gap: 8px; cursor: pointer; font-weight: 600; }
  .show-price input { width: 19px; height: 19px; accent-color: var(--teal); }
  .themes, .downloads, .share-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 6px;
    margin: 0;
    width: 100%;
    min-width: 0;
    border: none;
    padding: 0;
  }
  .themes span {
    display: flex;
    align-items: center;
    min-height: 44px;
    padding: 6px 10px;
    border: 1px solid var(--rule-strong);
    border-radius: 999px;
    font-weight: 700;
    font-size: 14px;
    cursor: pointer;
  }
  .themes label:hover span { border-color: var(--ink); }
  .themes input:checked + span { background: var(--sun); border-color: var(--ink); }
  .print {
    position: relative;
    width: min(100%, 430px);
    overflow: hidden;
    box-shadow: 0 2px 0 rgba(44, 38, 33, 0.12);
  }
  .print canvas { display: block; width: 100%; height: auto; }
  .postmark { position: absolute; inset: 0; transform-origin: 77% 70.5%; }
  .print.failed { display: none; }
  .keepsake .btn { flex: 1 1 auto; max-width: 100%; white-space: normal; }
  .snapshot small { display: block; font: 500 13px/1.4 var(--font-body); }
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
  @container (max-width: 335px) {
    .snapshot dl { grid-template-columns: minmax(0, 1fr); }
  }
  .find-layout > .stack {
    container-type: inline-size;
    min-width: 0;
  }
  .find-form .btn { flex: 1; }
  .find-layout { gap: 30px; }
  .match, .saved { overflow-wrap: anywhere; padding-inline: 4px; }
  .match h2 { font-size: 19px; margin: 4px 0 8px; color: var(--ink-soft); }
  .match-line, .result-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 10px 16px; }
  .result-block { color: var(--ink); font: 750 clamp(26px, 6cqi, 36px)/1.2 var(--font-head); text-decoration: none; }
  .result-block:hover { text-decoration: underline; }
  .result-gap { background: var(--tier-economy-soft); color: var(--ink); border: none; box-shadow: none; }
  .result-stamps { margin: 8px 0 16px; font-variant-numeric: tabular-nums; }
  .result-stamps > :first-child { font-weight: 700; }
  .result-actions { margin-top: 14px; }
  .external { font-weight: 650; }
  details { border-top: 1px solid var(--rule-strong); }
  summary { padding: 11px 0; }
  details[open] { padding-bottom: 12px; }
  .saved-meta, .neighbour-gap { overflow-wrap: anywhere; }
  .neighbour-gap:last-child { margin-top: auto; font-weight: 700; }
  @container (max-width: 490px) {
    .neighbours { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 900px) {
    .find-layout { gap: 18px; }
    .lookup { display: contents; }
    .find-form { container-type: inline-size; }
    .output { grid-row: 2; }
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
