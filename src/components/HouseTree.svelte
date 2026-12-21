<script lang="ts">
  import { COPY } from '../lib/copy';
  import { HOUSE } from '../lib/houseCopy';
  import type { WalletScript } from '../lib/xpub';
  import House from './House.svelte';

  export let root: string = HOUSE.master;
  export let scripts: WalletScript[] = ['p2wpkh', 'p2tr', 'p2sh-p2wpkh', 'p2pkh'];
</script>

<div class="tree">
  <strong class="mono">{root}</strong>
  <svg viewBox="0 0 400 44" preserveAspectRatio="none" aria-hidden="true">
    {#each scripts as _, i}
      {@const x = (i + .5) * 400 / scripts.length}
      <path d="M200 0C200 26 {x} 7 {x} 44" vector-effect="non-scaling-stroke"/>
    {/each}
  </svg>
  <div class="branches">
    {#each scripts as script}
      <div>
        <House kind={script} />
        {COPY.wallet.script[script]}
        <span class="mono">{HOUSE.prefixes[script]}</span>
      </div>
    {/each}
  </div>
</div>

<style>
  .tree { width: min(100%, 590px); margin: auto; text-align: center; }
  strong {
    display: inline-block; background: var(--tier-normal-soft); border-radius: 50px;
    padding: 6px 18px; border: 2px solid var(--ink); font-size: 14px;
  }
  svg { display: block; width: 100%; height: clamp(28px, 4vw, 56px); fill: none; stroke: var(--ink); stroke-width: 2; }
  .branches { display: flex; justify-content: space-around; align-items: flex-start; }
  .branches div { width: 25%; font-size: clamp(12px, 1.45vw, 16px); font-weight: 700; text-wrap: balance; }
  span { display: block; margin-top: 3px; color: var(--ink-soft); font-size: .9em; }
</style>
