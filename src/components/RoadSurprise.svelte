<script lang="ts">
  import { onDestroy } from 'svelte';
  import { ROAD } from '../lib/roadCopy';
  import { discover, type Surprise } from '../lib/store';
  import { honk } from '../lib/sound';

  export let kind: Surprise;
  let visible = false;
  let timer: ReturnType<typeof setTimeout>;
  function reveal(activate = false) {
    if (kind === 'horn') {
      if (!activate || visible) return;
      honk();
    }
    discover(kind);
    clearTimeout(timer);
    visible = true;
    timer = setTimeout(() => visible = false, kind === 'horn' ? 480 : 2800);
  }
  onDestroy(() => clearTimeout(timer));
</script>

<button type="button" class={kind} aria-label={ROAD[kind]} onclick={() => reveal(true)}
  onpointerenter={event => { if (event.pointerType === 'mouse') reveal(); }}
  onpointerleave={event => { if (event.pointerType === 'mouse') visible = false; }}
  onfocus={() => reveal()} onblur={() => visible = false}>
  {#if visible}
    <svg aria-hidden="true" viewBox={kind === 'wave' ? '420 45 90 65' : kind === 'cat' ? '90 94 90 80' : '0 0 80 80'}
      fill="none" stroke="var(--ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      {#if kind === 'wave'}
        <g class="pop">
          <path d="M436 105q3-17 21-17t21 17Z" fill="var(--teal)"/>
          <path d="M450 93l7 7 7-7" stroke="var(--paper-white)"/>
          <rect x="443" y="66" width="29" height="29" rx="13" fill="var(--tier-normal)"/>
          <path d="M443 74q-1-13 13-13t15 11l6 2q0 3-34 2Z" fill="var(--teal)"/>
          <path d="M454 67h6" stroke="var(--paper-white)"/>
          <path d="M452 81v2m11-2v2m-9 4q4 5 8 0" stroke-width="2.6"/>
          <g class="hand">
            <path d="M444 99q-12 14-14-5l8-2 6 7Z" fill="var(--teal)"/>
            <path d="M431 95q-7-4-6-12q0-3 3-2v-4q2-3 4 0q3-4 5 1l1 7q4-5 5 0l-5 9Z" fill="var(--paper-white)"/>
            <path d="M428 81v3m4-7v5M419 83l-4-3m6-3-3-5"/>
          </g>
        </g>
      {:else if kind === 'cat'}
        <g class="pop">
          <path d="M112 139l2-29 13 10q7-2 14 0l14-10 2 29q-2 15-22 15t-23-15Z" fill="var(--orange-light)"/>
          <path d="M130 120l1 5m6-5-1 5m-15 9q3-6 7 0m13 0q4-6 7 0"/>
          <path d="M132 138h5l-2 2Z" fill="var(--ink)"/>
          <path d="M135 140q-4 7-8 2m8-2q4 7 8 2m-23-2-13-3m13 7-12 2m41-6 13-3m-13 7 12 2"/>
          <path d="M114 155q0-10 8-9t6 10q-7 6-14-1Zm27 1q-1-10 7-10t7 9q-7 6-14 1Z" fill="var(--paper-card)"/>
        </g>
      {:else if kind === 'horn'}
        <g class="beep" stroke-width="4">
          <path d="M47 29l10-9m-7 20h14m-17 11 10 9"/>
          <path d="M17 40h16" stroke="var(--paper-white)" stroke-width="7"/>
        </g>
      {:else}
        <g class="glasses">
          <path d="M11 31h24q1 16-12 16T11 31Zm34 0h24q0 16-12 16T45 31Z" fill="var(--ink)"/>
          <path d="M35 35q5-5 10 0M9 31h62M32 52q8 9 17-1" stroke-width="3"/>
          <path d="M18 39l4-4m30 4 4-4" stroke="var(--paper-white)"/>
        </g>
      {/if}
    </svg>
  {/if}
</button>

<style>
  button {
    position: absolute; padding: 0; border: 0; background: transparent;
    cursor: pointer; border-radius: 12px;
  }
  button::after { content: ''; position: absolute; inset: 50% 0 auto; height: 44px; transform: translateY(-50%); }
  svg { display: block; width: 100%; height: 100%; overflow: visible; pointer-events: none; }
  /* Match the truck, station and sky view boxes, including the 40px road inset. */
  .wave { left: 75%; top: 19.07%; width: 16.07%; height: 27.54%; }
  .horn { right: -1%; top: 70.5%; transform: translateY(-50%); width: 10%; min-width: 44px; aspect-ratio: 1; }
  .cat { left: 42.86%; top: 50.54%; width: 42.86%; height: 43.01%; }
  .shades { left: 90.28%; top: calc((100% - 40px) / 14); width: 5.56%; height: calc((100% - 40px) * 8 / 35); }
  @media (prefers-reduced-motion: no-preference) {
    .pop { animation: peek .23s ease-out; }
    .hand { transform-origin: 437px 99px; animation: hello .32s .18s ease-in-out 6 alternate; }
    .glasses { animation: slide .42s ease-out; }
    .beep { animation: toot .2s ease-out 2; }
  }
  @keyframes toot { from { transform: translateX(-5px); opacity: .4; } }
  @keyframes peek { from { opacity: 0; transform: translateY(10px); } }
  @keyframes hello { from { transform: rotate(-27deg); } to { transform: rotate(12deg); } }
  @keyframes slide {
    from { opacity: 0; transform: translateY(-30px); }
    70% { transform: translateY(4px); }
  }
</style>
