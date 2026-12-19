<script lang="ts">
  import Sticker from './Sticker.svelte';

  export let kind = '';
  export let size = 46;
</script>

<span class="mini-parcel" style="width:{size}px;height:{size}px" aria-hidden="true">
  <span class="mini-parcel-box"></span>
  {#if kind}
    <span class="sticker-wrap"><Sticker {kind} size={Math.round(size * 0.42)} /></span>
  {/if}
</span>
