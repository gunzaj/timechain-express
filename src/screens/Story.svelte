<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { computeHalving } from '../lib/halving';
  import { formatAmount, formatFiat, formatInt } from '../lib/format';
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
  $: pizzaValue = price != null && price > 0 ? formatFiat(10000 * price) : null;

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
            {pizzaValue != null ? fillCopy(COPY.story.pizzaToday, { euro: pizzaValue }) : COPY.story.pizzaNoPrice}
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

<style>
  .timeline {
    width: 100%;
    max-width: none;
    --gutter: clamp(24px, 4vw, 42px);
    padding-left: var(--gutter);
  }
  .timeline::before {
    width: 2px;
    top: 34px;
  }
  .story-card,
  .coming-up {
    --pad: clamp(16px, 3vw, 28px);
    padding: var(--pad);
    overflow-wrap: anywhere;
  }
  .story-card::before,
  .coming-up::before {
    left: calc(1px - var(--gutter));
  }
  .story-card {
    /* A sunrise over the route for the first two dispatches. */
    --print: var(--orange);
    --art:
      linear-gradient(155deg, transparent 58%, var(--kraft-edge) 59%),
      linear-gradient(205deg, transparent 58%, var(--kraft-mid) 59%),
      radial-gradient(circle at 46% 40%, currentColor 18%, transparent 19%);
  }
  .story-card:has(#story-payment) {
    --print: var(--green);
    --art:
      linear-gradient(215deg, transparent 46%, currentColor 47% 53%, transparent 54%) 20% 32% / 38% 32% no-repeat,
      linear-gradient(145deg, transparent 46%, currentColor 47% 53%, transparent 54%) 80% 32% / 38% 32% no-repeat,
      linear-gradient(var(--kraft), var(--kraft)) center / 76% 55% no-repeat;
  }
  .story-card:has(.story-pizza) {
    --print: var(--red);
    --art:
      radial-gradient(circle at 39% 40%, currentColor 7%, transparent 8%),
      radial-gradient(circle at 64% 47%, currentColor 7%, transparent 8%),
      radial-gradient(circle at 48% 64%, currentColor 7%, transparent 8%),
      radial-gradient(circle, var(--kraft) 45%, var(--kraft-edge) 46% 55%, transparent 56%);
  }
  .story-card:has(.story-reward) {
    --print: var(--orange);
    --art:
      radial-gradient(circle, transparent 52%, var(--paper-warm) 53%),
      conic-gradient(currentColor 50%, var(--kraft) 0);
  }
  .story-card:has(#story-segwit, #story-taproot) {
    --print: var(--blue);
    --art: repeating-linear-gradient(135deg, currentColor 0 3px, transparent 3px 8px)
      center / 65% 65% no-repeat;
  }
  .story-card::after {
    content: '';
    position: absolute;
    top: var(--pad);
    right: var(--pad);
    width: 54px;
    aspect-ratio: 1;
    color: var(--print);
    background: var(--art), var(--paper-warm);
    border: 3px dotted var(--line-strong);
    outline: 1px solid currentColor;
    outline-offset: -6px;
    transform: rotate(5deg);
  }
  .story-date {
    margin: 0 62px 14px 0;
    font-size: 14px;
  }
  .story-body {
    max-width: 68ch;
    line-height: 1.6;
  }
  .story-reward {
    background: var(--kraft-light);
    color: var(--kraft-ink);
    border-color: var(--kraft-edge);
  }
  .story-card .btn-row {
    border-top: 1px dashed var(--line);
    padding-top: 14px;
    margin-top: 16px;
  }
  @media (min-width: 760px) {
    .story-card {
      padding-right: 150px;
    }
    .story-card::after {
      width: 88px;
      top: 36px;
      right: 32px;
      border-width: 4px;
      outline-offset: -9px;
    }
    .story-date {
      display: inline-block;
      margin: 0 0 12px 10px;
    }
  }
</style>
