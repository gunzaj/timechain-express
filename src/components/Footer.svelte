<script lang="ts">
  import { COPY } from '../lib/copy';
  import { live } from '../lib/live';

  const liveState = live.state;
  $: priceFromCoinGecko = $liveState.priceSource === 'coingecko' && !$liveState.exampleMode;
</script>

<footer class="site-footer">
  <div class="footer-inner">
    <div class="footer-copy">
      <p>
        {COPY.footer.privacy}
        {#if priceFromCoinGecko} {COPY.footer.priceFromCoingecko}{/if}
      </p>
      <p class="footer-meta">
        {COPY.footer.disclaimer}
        {COPY.footer.contactLead}
        <a href={`mailto:${COPY.footer.contactEmail}`}>{COPY.footer.contactEmail}</a>
      </p>
    </div>
    <div class="footer-links">
      <a href="#/about">{COPY.footer.aboutLink}</a>
    </div>
  </div>
</footer>
