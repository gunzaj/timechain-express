<script lang="ts">
  import { COPY } from '../lib/copy';
  import { live } from '../lib/live';

  const liveState = live.state;
  $: priceFromCoinGecko = $liveState.priceSource === 'coingecko' && !$liveState.exampleMode;
</script>

<footer class="site-footer">
  <div class="footer-inner">
    <p>
      {COPY.footer.privacy}
      {#if priceFromCoinGecko} {COPY.footer.priceFromCoingecko}{/if}
    </p>
    <div class="footer-links">
      <a href="#/about">{COPY.footer.aboutLink}</a>
    </div>
  </div>
</footer>
