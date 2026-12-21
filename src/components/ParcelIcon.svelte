<script lang="ts">
  import Sticker from './Sticker.svelte';

  export let kind = '';
  export let size = 46;
</script>

<span class="mini-parcel" style="width:{size}px;height:{size}px" aria-hidden="true">
  <svg width={size} height={size} viewBox="0 0 48 48" fill="var(--tier-normal)" stroke="var(--ink)" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round">
    <path d="M3 12 25 3l20 9-1 24-21 9L4 35Z"/>
    <path d="m3 12 20 10 22-10-20-9Z" fill="var(--tier-normal-soft)"/>
    <path d="m23 22 22-10-1 24-21 9Z" fill="var(--ink)" fill-opacity=".12"/>
    <path d="m11 16 22-9.4 5 2.2-22 9.7.2 8-5-2.5Z" fill="var(--paper-white)" stroke-width="1.2"/>
    <path d="m8 30 6 3m23-1 3-1.4"/>
  </svg>
  {#if kind}
    <span class="sticker-wrap"><Sticker {kind} size={Math.round(size * 0.42)} /></span>
  {/if}
</span>
