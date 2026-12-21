<script lang="ts">
  import type { AddressKind } from '../lib/address';
  import type { WalletScript } from '../lib/xpub';

  export let kind: AddressKind | WalletScript = 'p2wpkh';
  export let landscape = false;

  const roofs = {
    p2wpkh: 'var(--teal)', p2wsh: 'var(--teal)', p2tr: 'var(--orange)',
    p2sh: 'var(--kraft)', 'p2sh-p2wpkh': 'var(--kraft)',
    p2pkh: 'var(--terracotta, var(--tier-rushed))', other: 'var(--ink-soft)',
  };
</script>

<svg viewBox={landscape ? '0 0 300 176' : '89 35 122 108'} fill="none" stroke="var(--ink)"
  stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  {#if landscape}
    <g stroke="none">
      <circle cx="218" cy="42" r="25" fill="var(--sun)" />
      <path d="M0 122Q55 67 115 99T223 89Q270 76 300 119V144H0Z" fill="var(--hill-far)" />
      <path d="M0 138Q150 76 300 138Q275 173 150 172T0 138" fill="var(--hill-near)" />
      <path d="M126 132Q162 145 111 171L163 172Q185 148 145 132" fill="var(--road)" />
    </g>
    <path d="M50 52q7 -4 11 3q3 -8 10 -7M81 32q5 -4 10 2q2 -6 7 -5"/>
    {#each [58, 242, 266] as x, i}
      <g transform="translate({x} {i === 2 ? 138 : 126}) scale({i === 2 ? .62 : 1})">
        <path d="M0 -66C-11 -61 -23 -9 0 -11C22 -9 8 -65 0 -66Z" fill="var(--tier-economy)" />
        <path d="M0 0V-43M0 -24l6 -9M0 -34l-5 -6"/>
      </g>
    {/each}
    <path d="M33 146l-2 -5m5 5l3 -6m184 11l-3 -6m7 5l2 -4M70 157l7 -1m122 -22h9"/>
    <path d="M79 135h144" />
  {/if}
  <path fill="var(--paper-card)" d="M103 85l33 -37 61 36v49h-94Z"/>
  <path fill="var(--paper-deep)" d="M167 86h30v47h-30Z"/>
  <path fill="var(--tier-rushed)" d="M175 65V44h13v31ZM172 41h19v6h-19Z"/>
  <path fill={roofs[kind]} d="M134 44h38l34 43h-38Z"/>
  <path d="M151 51l21 27m-9 -26 21 26m-6 -21 16 21" opacity=".42"/>
  <path fill={roofs[kind]} d="M94 86l40 -44 40 44 -6 5 -34 -37 -34 37Z"/>
  <circle cx="134" cy="75" r="7" fill="var(--sun)"/>
  <path fill={roofs[kind]} d="M124 133v-28a10 10 0 0 1 20 0v28Z"/>
  <circle cx="139" cy="117" r="1" />
  {#each [109, 150, 176] as x}
    <g transform="translate({x} 98)">
      <path fill="var(--sun)" d="M0 0h11v15H0Z"/>
      <path d="M5.5 0v15M0 7h11M-2 16h15" stroke-width="1.5"/>
    </g>
  {/each}
  <path fill="var(--tier-normal)" d="M148 121h16v13h-16Z"/>
  <path d="M156 121v6M120 134h28"/>
  <path fill="var(--tier-economy)" d="M94 134q-5 -12 4 -10q4 -14 12 1q10 -1 6 9ZM182 134q-2 -10 6 -9q7 -15 13 -1q10 -1 6 10Z"/>
</svg>

<style>
  svg { display: block; width: 100%; }
</style>
