<script lang="ts">
  import { COPY } from '../lib/copy';
  import { live } from '../lib/live';
</script>

<div class="example-banner" role="status">
  <div class="example-banner-inner">
    <span class="example-badge">{COPY.example.banner}</span>
    <p class="example-banner-body">{COPY.example.bannerBody}</p>
    <button class="btn secondary small" type="button" on:click={() => live.retryLive()}>{COPY.example.retryLive}</button>
  </div>
</div>
