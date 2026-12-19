<script lang="ts">
  import { onDestroy } from 'svelte';
  import { COPY, fillCopy } from '../lib/copy';
  import { gateInfo } from '../lib/store';
  import Icon from './Icon.svelte';

  let now = Date.now();
  let timer: ReturnType<typeof setInterval> | null = null;

  function stopTick() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  $: if ($gateInfo.paused) {
    now = Date.now();
    if (!timer) {
      timer = setInterval(() => {
        now = Date.now();
      }, 1000);
    }
  } else {
    stopTick();
  }

  onDestroy(stopTick);

  $: remainingSec = Math.max(0, Math.ceil(($gateInfo.pausedUntil - now) / 1000));
  $: text =
    remainingSec > 3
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
