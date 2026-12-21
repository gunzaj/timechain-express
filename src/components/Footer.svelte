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
      <a href="#/convoy">{COPY.nav.convoy}</a>
      <a href="#/types">{COPY.nav.types}</a>
      <a href="#/about">{COPY.footer.aboutLink}</a>
      <a href={COPY.footer.sourceUrl} target="_blank" rel="noopener noreferrer">{COPY.footer.sourceLink}</a>
    </div>
  </div>
</footer>
