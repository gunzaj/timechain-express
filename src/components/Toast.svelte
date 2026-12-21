<script lang="ts">
  import { onDestroy } from 'svelte';
  import { COPY, fillCopy } from '../lib/copy';
  import { toastData } from '../lib/store';
  import { formatInt } from '../lib/format';
  import { TIME } from '../lib/timeCopy';
  import Icon from './Icon.svelte';

  export let saved = false;

  let timer: ReturnType<typeof setTimeout> | null = null;
  let seenSeq = 0;

  $: if (!saved && $toastData && $toastData.seq !== seenSeq) {
    seenSeq = $toastData.seq;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => toastData.set(null), 7000);
  }

  $: baseMessage =
    $toastData == null
      ? ''
      : $toastData.txCount === 1
        ? fillCopy(COPY.toast.newBlockOne, { height: formatInt($toastData.height) })
        : fillCopy(COPY.toast.newBlock, {
            height: formatInt($toastData.height),
            count: formatInt($toastData.txCount),
          });
  $: message =
    $toastData?.driver && baseMessage
      ? fillCopy(COPY.toast.newBlockDriver, { base: baseMessage, driver: $toastData.driver })
      : baseMessage;

  onDestroy(() => {
    if (timer) clearTimeout(timer);
  });

  function dismiss() {
    if (timer) clearTimeout(timer);
    toastData.set(null);
  }
</script>

{#if saved}
  <div class="toast" role="status" aria-live="polite">
    <span class="toast-icon" aria-hidden="true"><Icon name="check" size={20} /></span>
    <span>{TIME.saved}</span>
  </div>
{:else if $toastData}
  <div class="toast" role="status" aria-live="polite">
    <span class="toast-icon" aria-hidden="true"><Icon name="truck" size={20} /></span>
    <span>{message}</span>
    <button class="toast-close" type="button" aria-label={COPY.toast.dismiss} on:click={dismiss}>
      <Icon name="close" size={16} />
    </button>
  </div>
{/if}
