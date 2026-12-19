<script lang="ts">
  import {
    canNotify, confirmationSound, notificationError, notifications, toggleNotifications, toggleSound,
  } from '../lib/tracking';
  import { trackingCopy as t } from '../lib/trackingCopy';
</script>

<div class="alerts">
  <label>
    <input type="checkbox" checked={$confirmationSound} on:change={toggleSound} />
    {t.sound}
  </label>
  <button class="btn secondary small" type="button" disabled={!canNotify}
    aria-pressed={$notifications} on:click={toggleNotifications}>
    {#if $notifications}✓ {/if}{t.notify}
  </button>
  <p class="hint">{t.alerts}</p>
  {#if !canNotify || $notificationError}
    <p class="hint" role="status">{$notificationError || t.unavailable}</p>
  {/if}
</div>

<style>
  .alerts, label { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
  .alerts { margin-top: 12px; font-size: 14px; }
  label { gap: 6px; cursor: pointer; }
  input { width: 17px; height: 17px; accent-color: var(--red); }
  p { flex-basis: 100%; margin: 0; }
</style>
