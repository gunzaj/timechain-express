<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { gateInfo } from '../lib/store';

  $: remainingSec = Math.max(0, Math.ceil(($gateInfo.pausedUntil - $gateInfo.tick) / 1000));
  $: text =
    remainingSec > 60
      ? fillCopy(COPY.rateLimit.bannerSeconds, { seconds: remainingSec })
      : remainingSec > 3
        ? fillCopy(COPY.rateLimit.bannerSeconds, { seconds: remainingSec })
        : COPY.rateLimit.banner;
</script>

{#if $gateInfo.paused}
  <div class="rate-banner" role="status" aria-live="polite">{text}</div>
{/if}
