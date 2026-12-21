<script lang="ts">
  import { onMount } from 'svelte';
  import { live } from '../lib/live';

  const state = live.state;
  let previous = $state.newBlockSeq;
  let cheer = 0;
  let timer: ReturnType<typeof setTimeout>;
  let pizzaDay = false;

  $: celebrate($state.newBlockSeq);
  function celebrate(sequence: number) {
    if (sequence === previous) return;
    previous = sequence;
    clearTimeout(timer);
    cheer = sequence;
    if (cheer) timer = setTimeout(() => cheer = 0, 2200);
  }

  onMount(() => {
    let midnight: ReturnType<typeof setTimeout>;
    function checkDate() {
      const now = new Date();
      pizzaDay = now.getMonth() === 4 && now.getDate() === 22;
      const today = now.getTime();
      midnight = setTimeout(checkDate, now.setHours(24, 0, 0, 0) - today);
    }
    checkDate();
    return () => { clearTimeout(midnight); clearTimeout(timer); };
  });
</script>

{#if pizzaDay}
  <svg class="pizza-scooter" viewBox="0 0 90 60" aria-hidden="true">
    <ellipse cx="45" cy="56" rx="43" ry="3" fill="var(--rule)" stroke="none"/>
    <path d="M1 48a10 10 0 1 0 20 0a10 10 0 1 0-20 0M65 48a10 10 0 1 0 20 0a10 10 0 1 0-20 0" fill="var(--ink)" transform="translate(2 -1)"/>
    <path d="M8 47a5 5 0 1 0 10 0a5 5 0 1 0-10 0M72 47a5 5 0 1 0 10 0a5 5 0 1 0-10 0"/>
    <path d="M77 47 61 12H52M57 12l-5-7" fill="none" stroke-width="3"/>
    <path d="M3 44Q6 26 24 26H36L43 40H55Q62 29 58 18H68L73 35Q63 38 61 47H36Z" fill="var(--terracotta)"/>
    <path d="M63 42Q72 25 88 40Z" fill="var(--terracotta)"/>
    <path d="M11 36h12m-13 4h10" stroke="var(--paper)"/>
    <path d="M63 9h8v10h-8a5 5 0 0 1 0-10Z" fill="var(--sun)"/>
    <rect x="24" y="21" width="22" height="7" rx="3" fill="var(--teal)"/>
    <rect x="2" y="2" width="26" height="25" rx="3"/>
    <path d="M6 9q9-7 18 0l-9 14Z" fill="var(--sun)"/>
    <path d="M9 10q6-4 12 0" fill="none"/>
    <path d="M13 13h.1m4 2h.1" stroke="var(--terracotta)" stroke-width="3"/>
  </svg>
{/if}

{#if cheer}
  {#key cheer}
    <svg class="block-cheer" viewBox="0 0 320 50" aria-hidden="true">
      <g class="confetti" stroke-width="4">
        <path d="M52 7l3 4m52 1 4-4m63 4 2-5m60 2 4 3" stroke="var(--orange)"/>
        <path d="M70 13l3-5m54 1 2 3m69-5 4 4m65 2 2-5" stroke="var(--teal)"/>
        <path d="M89 7v4m59 1 4-5m67 4 2-4m32 1-3 4" stroke="var(--terracotta)"/>
      </g>
      {#each [1, -1] as side}
        <g transform={side === 1 ? undefined : 'translate(320) scale(-1 1)'}>
          <g class="bird">
            <path d="M3 35l10 1q4-22 17-15c12 7-2 34-27 14Z"/>
            <path d="M20 34Q3 35 5 15q14 3 15 19Z" fill={side === 1 ? 'var(--teal)' : 'var(--orange)'}/>
            <path d="M24 26q2-4 5-1m9-7 3-5m1 10 6-2" fill="none"/>
            <path d="M34 25l7 2-5 2 4 4-7-1Z" fill="var(--sun)"/>
          </g>
        </g>
      {/each}
    </svg>
  {/key}
{/if}

<style>
  svg {
    position:absolute; left:50%; transform:translateX(-50%); pointer-events:none;
    stroke:var(--ink); stroke-width:2; stroke-linecap:round; stroke-linejoin:round;
    fill:var(--paper-white);
  }
  /* Leave room on the road beneath the truck, between its axles. */
  :global(.world):has(.pizza-scooter) :global(.main) { padding-bottom:24px; }
  .pizza-scooter { bottom:2px; width:90px; }
  .block-cheer { top:0; width:clamp(310px,32vw,440px); }
  @media (prefers-reduced-motion:no-preference) {
    .bird { animation:hop .36s ease-in-out 6 alternate; }
    .confetti { animation:toss 1.1s ease-out 2 both; }
  }
  @keyframes hop { to { transform:translateY(-10px); } }
  @keyframes toss {
    from { transform:translateY(9px); opacity:0; }
    30% { transform:translateY(-4px); opacity:1; }
    to { transform:translateY(8px); opacity:0; }
  }
</style>
