<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import Icon from './Icon.svelte';

  export let stamps: number;
  export let compact = false;

  $: shown = Math.min(6, Math.max(0, stamps));
  $: extra = Math.max(0, stamps - 6);
  $: delivered = shown >= 6;
</script>

<span class="stamps-wrap" class:delivered class:compact>
  <span class="stamp-track" aria-hidden="true">
    {#each Array(6) as _, i (i)}
      <span class="stamp-slot">
        <span class="stamp" class:filled={i < shown} class:latest={i === shown - 1 && shown < 6}>
          {#if i < shown}<Icon name="check" size={compact ? 12 : 14} strokeWidth={3.2} />{/if}
        </span>
      </span>
    {/each}
  </span>
  <span
    class="stamps"
    role="img"
    aria-label={fillCopy(COPY.parcel.stampsAria, { n: Math.min(6, stamps) })}
  >
    {#each Array(6) as _, i (i)}
      <span class="stamp" class:filled={i < shown}>
        {#if i < shown}<Icon name="check" size={compact ? 12 : 14} strokeWidth={3.2} />{/if}
      </span>
    {/each}
    {#if extra > 0}
      <span class="stamp extra">{fillCopy(COPY.parcel.stampsPlus, { n: extra })}</span>
    {/if}
  </span>
  {#if delivered}
    <span class="stamp-seal" aria-hidden="true">
      <span class="stamp-seal-inner">{COPY.parcel.stampsDelivered}</span>
    </span>
  {/if}
</span>

<style>
  .stamps-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  /* The decorative track is the visible, styled version; .stamps keeps the accessible role/img. */
  .stamp-track {
    display: inline-flex;
    align-items: center;
    gap: 0;
  }
  .stamp-slot {
    display: inline-flex;
    align-items: center;
  }
  .stamp-slot + .stamp-slot::before {
    content: '';
    display: block;
    width: 10px;
    height: 2px;
    border-radius: 2px;
    background: repeating-linear-gradient(90deg, var(--line-strong) 0 3px, transparent 3px 5px);
  }
  .stamp {
    width: 30px;
    height: 30px;
    border-radius: 50%;
    border: 2px dashed var(--line-strong);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    background: var(--card);
    color: transparent;
    flex-shrink: 0;
    transition:
      transform 0.18s ease,
      background-color 0.18s ease;
  }
  .stamp.filled {
    border: 2px solid #a42a20;
    background: radial-gradient(circle at 35% 28%, #e05248, #c9372c 62%, #b22c22);
    color: #fff;
    box-shadow:
      0 2px 0 rgba(120, 30, 22, 0.25),
      inset 0 0 0 2px rgba(255, 255, 255, 0.18);
  }
  .stamp.latest {
    animation: stamp-dot-press 0.28s cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
  }
  .stamp.extra {
    border-style: solid;
    border-color: var(--red);
    color: var(--red);
    background: #fbe0dc;
    font-size: 12.5px;
    font-weight: 700;
    width: auto;
    min-width: 32px;
    padding: 0 6px;
    border-radius: 999px;
  }
  .stamps-wrap.compact .stamp {
    width: 24px;
    height: 24px;
  }
  /* Screen-reader only accessible summary; the decorative track mirrors it. */
  .stamps {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
  }
  .stamp-seal {
    position: relative;
    display: inline-grid;
    place-items: center;
    width: 74px;
    height: 74px;
    border-radius: 50%;
    border: 3px solid #c9372c;
    color: #c9372c;
    background: rgba(var(--rgb-card), 0.55);
    transform: rotate(-9deg);
    box-shadow: inset 0 0 0 3px var(--card), inset 0 0 0 5px rgba(201, 55, 44, 0.85);
    animation: stamp-press 0.36s cubic-bezier(0.2, 0.9, 0.3, 1.15) both;
    flex-shrink: 0;
  }
  /* One soft ink ripple spreading out after the stamp lands. */
  .stamp-seal::after {
    content: '';
    position: absolute;
    inset: -5px;
    border-radius: 50%;
    border: 2px solid rgba(201, 55, 44, 0.6);
    pointer-events: none;
    animation: stamp-ripple 0.62s ease-out 0.16s both;
  }
  .stamp-seal-inner {
    font-family: var(--font-head);
    font-weight: 800;
    font-size: 10.5px;
    letter-spacing: 0.11em;
    text-transform: uppercase;
    line-height: 1.05;
    text-align: center;
    max-width: 50px;
  }
  @media (max-width: 640px) {
    .stamp {
      width: 27px;
      height: 27px;
    }
    .stamp-slot + .stamp-slot::before {
      width: 5px;
    }
    .stamp-seal {
      width: 64px;
      height: 64px;
    }
    .stamp-seal-inner {
      font-size: 9.5px;
      max-width: 44px;
    }
  }
  @keyframes stamp-dot-press {
    0% {
      transform: scale(1.35);
      opacity: 0.4;
    }
    70% {
      transform: scale(0.94);
      opacity: 1;
    }
    100% {
      transform: scale(1);
      opacity: 1;
    }
  }
  @keyframes stamp-press {
    0% {
      transform: rotate(-14deg) scale(1.7);
      opacity: 0;
    }
    58% {
      transform: rotate(-8deg) scale(0.93);
      opacity: 1;
    }
    100% {
      transform: rotate(-9deg) scale(1);
      opacity: 0.92;
    }
  }
  @keyframes stamp-ripple {
    0% {
      transform: scale(0.86);
      opacity: 0.55;
    }
    100% {
      transform: scale(1.38);
      opacity: 0;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .stamp.latest,
    .stamp-seal {
      animation: none;
    }
    .stamp-seal::after {
      display: none;
    }
    .stamp {
      transition: none;
    }
  }
</style>
