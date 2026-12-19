<script lang="ts">
  import { TYPES_BY_ID } from '../lib/typesTable';
  import Icon from './Icon.svelte';

  export let kind: string;
  export let size = 20;
  export let title = '';

  $: def = TYPES_BY_ID[kind] ?? TYPES_BY_ID.unknown;
</script>

<span
  class="sticker"
  style="--tint:{def.tint};--ink:{def.ink};width:{Math.round(size * 1.5)}px;height:{Math.round(size * 1.5)}px;"
  title={title || def.name}
  aria-hidden={title ? undefined : 'true'}
>
  <Icon name={def.icon} size={size} strokeWidth={2.2} />
</span>

<style>
  .sticker {
    display: inline-grid;
    place-items: center;
    border-radius: 50%;
    background: var(--tint);
    color: var(--ink);
    border: 1.5px solid var(--ink);
    flex-shrink: 0;
    box-shadow: 0 1px 0 rgba(var(--rgb-ink), 0.14);
    line-height: 0;
  }
</style>
