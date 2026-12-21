<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { HOUSE } from '../lib/houseCopy';
  import { formatAmount, formatFiat } from '../lib/format';
  import { live } from '../lib/live';
  import { settings } from '../lib/store';
  import type { Units } from '../lib/config';
  import HalvingCard from '../components/HalvingCard.svelte';

  const liveState = live.state;
  $: units = $settings.units;
  $: price = $liveState.price;
  $: pizzaValue = price != null && price > 0 ? formatFiat(10000 * price) : null;

  function unitize(text: string, units: Units): string {
    if (units !== 'sats') return text;
    return text.replace(/(\d[\d,.]*)(?: to (\d[\d,.]*))?\s+(?:BTC|(?:new )?bitcoin)\b/g,
      (_, first: string, second?: string) => {
        const sats = (value: string) => formatAmount(Math.round(Number(value.replace(/,/g, '')) * 1e8), units);
        return second ? fillCopy(HOUSE.range, { first: sats(first), second: sats(second) }) : sats(first);
      });
  }
</script>

<div class="page-head">
  <h1>{COPY.story.title}</h1>
  <p>{COPY.story.subtitle}</p>
</div>

<div class="route">
  <HalvingCard tip={$liveState.tip?.height ?? null} difficulty={$liveState.difficulty} full />
  <div class="timeline">
    {#each COPY.storyCards as card, i (card.id)}
      <article class="story-card" aria-labelledby={`story-${card.id}`}>
        <svg class="bend" viewBox="0 0 300 320" preserveAspectRatio="none" aria-hidden="true">
          <g fill="none">
            <path d="M150 -1C150 83 263 88 263 160S150 237 150 321" stroke="var(--road-edge)" stroke-width="54"/>
            <path d="M150 -1C150 83 263 88 263 160S150 237 150 321" stroke="var(--road)" stroke-width="49"/>
            <path d="M150 0C150 83 263 88 263 160S150 237 150 320" stroke="var(--paper-white)" stroke-width="4" stroke-dasharray="22 15"/>
          </g>
        </svg>
        <div class="post">
          <a href={`#/truck/${card.height}`} class:halving={'rewardLine' in card} class:pizza={card.id === 'pizza'}>
            <span>{card.kind}</span>
            {fillCopy(COPY.story.openTruck, { height: card.heightLabel })}
          </a>
          <svg viewBox="0 0 230 78" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
            <path d="M108 0h14v62h-14Z" fill="var(--kraft)"/>
            <path d="M113 6v22m4 8v14M76 63h81M49 67h14m87 5h22" fill="none"/>
            {#each [35, 65, 188] as x, j}
              <g transform="translate({x} 61) scale({(i + j) % 2 ? .75 : 1})">
                <path d="M0 -58Q-17 -36 -10 -31Q-27 -6 0 -12Q27 -6 10 -31Q17 -36 0 -58Z" fill="var(--tier-economy)"/>
                <path d="M0 -38v38m0 -18l7 -8m-7 -2l-5 -6"/>
              </g>
            {/each}
            <path d="M92 63q-3 -12 6 -9q9 -16 16 0q11 -2 9 9Z" fill="var(--tier-economy)"/>
          </svg>
        </div>
        <div class="entry">
          <div class="mono">{card.date}</div>
          <h2 id={`story-${card.id}`}>{unitize(card.title, units)}</h2>
          <p>{unitize(card.body, units)}</p>
          {#if 'rewardLine' in card}<strong>{unitize(card.rewardLine, units)}</strong>{/if}
          {#if 'quote' in card}
            <blockquote>{COPY.story.quotePrefix}{card.quote}{COPY.story.quoteSuffix}</blockquote>
          {/if}
          {#if card.id === 'pizza'}
            <p><strong>{pizzaValue != null ? unitize(fillCopy(COPY.story.pizzaToday, { euro: pizzaValue }), units) : COPY.story.pizzaNoPrice}</strong></p>
          {/if}
          {#if card.txid}<a class="btn secondary small" href={`#/tx/${card.txid}`}>{COPY.story.openParcel}</a>{/if}
        </div>
      </article>
    {/each}
  </div>
</div>

<style>
  .page-head { text-align: center; margin-bottom: 28px; }
  .page-head p { margin-inline: auto; }
  .route {
    background: radial-gradient(ellipse 90% 150px at 80% 100%, var(--hill-near) 99%, transparent 100%) top / 100% 320px no-repeat,
      linear-gradient(var(--sky-top), var(--hill-far) 320px, var(--hill-near) 320px);
    padding: 28px 16px 0; border-radius: 14px; overflow: hidden;
  }
  .timeline { display: block; width: 100%; max-width: 1120px; padding: 0; margin: 0 auto; }
  .timeline::before, .story-card::before { content: none; }
  .story-card, .story-card:hover {
    position: relative; display: grid; align-items: center; grid-template-columns: 35% 1fr; gap: 14%;
    padding: 32px 3%; background: none; border: none; box-shadow: none; transform: none; min-height: 250px;
  }
  .story-card:nth-child(even) { grid-template-columns: 1fr 35%; }
  .story-card:nth-child(even) .entry { grid-area: 1 / 1; }
  .story-card .bend { position: absolute; top: 0; left: 37%; width: 26%; height: 100%; pointer-events: none; }
  .story-card:nth-child(odd) .bend { transform: scaleX(-1); }
  .post { width: min(100%, 260px); margin: auto; text-align: center; }
  .post a {
    display: block; padding: 14px 8px; font: 600 clamp(14px, 1.5vw, 17px) var(--font-mono);
    text-decoration: none; color: var(--paper-white); background: var(--teal);
    border: 2px solid var(--ink); outline: 1px solid currentColor; outline-offset: -6px;
    border-radius: 10px; box-shadow: 0 3px 0 var(--ink); transform: rotate(-2deg);
  }
  .post a.halving { background: var(--sun); color: var(--ink); }
  .post a.pizza { background: var(--orange-light); color: var(--ink); }
  .post a:hover, .post a:focus-visible { text-decoration: underline; }
  .post span { display: block; font: 700 24px var(--font-head); margin-bottom: 4px; }
  .entry { overflow-wrap: anywhere; }
  .entry .mono { font-size: 13px; color: var(--ink-soft); }
  .entry h2 { margin-top: 6px; font-size: clamp(23px, 2.4vw, 34px); }
  .entry p { margin: 10px 0; line-height: 1.55; }
  blockquote { margin: 12px 0; padding-left: 12px; font-family: var(--font-head); border-left: 3px solid var(--teal); }
  @media (max-width: 760px) {
    .route { padding: 18px 10px 0; }
    .story-card, .story-card:nth-child(even) { display: block; padding: 24px 0 24px 14%; }
    .story-card .bend { width: 14%; left: -2%; }
    .post { max-width: 220px; }
    .post span { font-size: 19px; }
  }
</style>
