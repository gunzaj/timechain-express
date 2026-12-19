<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { computeHalving } from '../lib/halving';
  import { formatAmount, formatEuro, formatInt } from '../lib/format';
  import { live } from '../lib/live';
  import { settings } from '../lib/store';
  import type { Units } from '../lib/config';
  import HalvingCard from '../components/HalvingCard.svelte';
  import Icon from '../components/Icon.svelte';

  const liveState = live.state;

  $: units = $settings.units as Units;
  $: tip = $liveState.tip?.height ?? null;
  $: info = tip != null ? computeHalving(tip, $liveState.difficulty, Date.now()) : null;
  $: price = $liveState.price;
  $: pizzaEuro = price != null && price > 0 ? formatEuro(10000 * price) : null;

  /** In sats mode, rewrite the story cards' BTC amounts as whole sats. */
  function unitize(text: string): string {
    if (units !== 'sats' || !text) return text;
    return text.replace(/(\d[\d,.]*)\s+BTC\b/g, (whole, num: string) => {
      const btc = Number(num.replace(/,/g, ''));
      if (!Number.isFinite(btc)) return whole;
      return formatAmount(Math.round(btc * 1e8), units);
    });
  }

  $: cards = COPY.storyCards.map((c) => ({
    id: c.id,
    height: c.height,
    heightLabel: c.heightLabel,
    date: c.date,
    kind: c.kind,
    title: c.title,
    body: unitize(c.body),
    rewardLine: unitize('rewardLine' in c ? (c.rewardLine as string) : ''),
    quote: 'quote' in c ? (c.quote as string) : '',
    txid: c.txid,
  }));
</script>

<div class="stack">
  <div class="page-head">
    <h1>{COPY.story.title}</h1>
    <p>{COPY.story.subtitle}</p>
  </div>

  <div class="halving-story-wrap">
    <HalvingCard {tip} difficulty={$liveState.difficulty} full />
  </div>

  <div class="timeline">
    {#each cards as card (card.id)}
      <article class="story-card" aria-labelledby={`story-${card.id}`}>
        <span class="story-kind">{card.kind}</span>
        <div class="story-date">{card.date}</div>
        <h2 class="story-title" id={`story-${card.id}`}>{card.title}</h2>
        <p class="story-body">{card.body}</p>
        {#if card.rewardLine}
          <div class="story-reward">{card.rewardLine}</div>
        {/if}
        {#if card.quote}
          <blockquote class="story-quote">
            {COPY.story.quotePrefix}{card.quote}{COPY.story.quoteSuffix}
          </blockquote>
        {/if}
        {#if card.id === 'pizza'}
          <p class="story-pizza">
            {pizzaEuro != null ? fillCopy(COPY.story.pizzaToday, { euro: pizzaEuro }) : COPY.story.pizzaNoPrice}
          </p>
        {/if}
        <div class="btn-row">
          <a class="btn secondary small" href={`#/truck/${card.height}`}>
            <Icon name="truck" size={15} />
            {fillCopy(COPY.story.openTruck, { height: card.heightLabel })}
          </a>
          {#if card.txid}
            <a class="btn ghost small" href={`#/tx/${card.txid}`}>
              <Icon name="chevronRight" size={15} />
              {COPY.story.openParcel}
            </a>
          {/if}
        </div>
      </article>
    {/each}

    <article class="coming-up" aria-labelledby="story-coming-up">
      <span class="story-kind">{COPY.story.comingUpKind}</span>
      <h2 class="story-title" id="story-coming-up">{COPY.story.comingUpTitle}</h2>
      {#if info}
        <p class="story-body">
          {fillCopy(units === 'sats' ? COPY.story.comingUpBodySats : COPY.story.comingUpBody, {
            height: formatInt(info.nextHeight),
            now: formatAmount(Math.round(info.rewardNow * 1e8), units),
            after: formatAmount(Math.round(info.rewardAfter * 1e8), units),
          })}
        </p>
        <p class="story-body">
          <strong>{fillCopy(COPY.story.comingUpEta, { monthYear: info.monthYear })}</strong>
        </p>
        <p class="hint">{COPY.story.comingUpNote}</p>
      {:else}
        <p class="story-body">{COPY.halving.loading}</p>
      {/if}
    </article>
  </div>
</div>
