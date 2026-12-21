<script lang="ts">
  import { COPY } from '../lib/copy';

  const genesis = COPY.storyCards.find(card => card.id === 'genesis');
</script>

{#if genesis?.quote}
  <article class="genesis-newspaper" aria-label={genesis.title}>
    <header>
      <strong>{COPY.header.brandName}</strong>
      <span>{genesis.title}</span>
    </header>
    <div class="fold">
      <blockquote>{genesis.quote}</blockquote>
      <p>{genesis.body}</p>
    </div>
  </article>
{/if}

<style>
  .genesis-newspaper {
    max-width: 760px;
    margin: 0 auto 30px;
    text-align: center;
    color: var(--ink);
    perspective: 900px;
  }
  header, .fold {
    background: var(--paper-card);
    padding: 12px clamp(14px, 4vw, 32px);
    border: 2px solid var(--ink);
  }
  header {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 4px 16px;
    border-radius: 14px 14px 0 0;
    border-bottom: 4px double var(--ink);
  }
  strong { font: 800 22px/1.1 var(--font-head); }
  span {
    color: var(--teal);
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: .08em;
    font-size: 13px;
  }
  .fold {
    border-top: none;
    border-radius: 0 0 14px 14px;
    background: linear-gradient(var(--paper-deep), var(--paper-card) 20px);
    box-shadow: var(--shadow-xs);
  }
  blockquote {
    font: 750 clamp(21px, 4vw, 34px)/1.1 var(--font-head);
    text-wrap: balance;
    margin: 4px 0 12px;
  }
  p {
    border-top: 1px solid var(--ink);
    padding-top: 10px;
    margin: 0;
    text-wrap: pretty;
  }
  @media (prefers-reduced-motion: no-preference) {
    .fold {
      transform-origin: top;
      animation: unfold 720ms ease-out;
    }
  }
  @keyframes unfold {
    from { transform: rotateX(90deg); }
    75% { transform: rotateX(-5deg); }
    to { transform: rotateX(0); }
  }
</style>
