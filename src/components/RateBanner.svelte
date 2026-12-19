<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { gateInfo } from '../lib/store';
  import Icon from './Icon.svelte';

  $: remainingSec = Math.max(0, Math.ceil(($gateInfo.pausedUntil - $gateInfo.tick) / 1000));
  $: text =
    remainingSec > 60
      ? fillCopy(COPY.rateLimit.bannerSeconds, { seconds: remainingSec })
      : remainingSec > 3
        ? fillCopy(COPY.rateLimit.bannerSeconds, { seconds: remainingSec })
        : COPY.rateLimit.banner;
</script>

{#if $gateInfo.paused}
  <div class="rate-banner-wrap">
    <div class="rate-banner" role="status" aria-live="polite">
      <span class="rate-banner-icon" aria-hidden="true"><Icon name="clock" size={16} /></span>
      <span>{text}</span>
    </div>
  </div>
{/if}
