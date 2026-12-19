<script lang="ts">
  import { ICON_PATHS } from '../lib/typesTable';

  export let name: string;
  export let size = 20;
  export let strokeWidth = 2;
  export let title = '';

  const EXTRA: Record<string, string> = {
    settings:
      'M12 9a3 3 0 100 6 3 3 0 000-6zM19.4 13.5a7.6 7.6 0 000-3l2-1.5-2-3.4-2.3 1a7.6 7.6 0 00-2.6-1.5L14 2h-4l-.5 2.6a7.6 7.6 0 00-2.6 1.5l-2.3-1-2 3.4 2 1.5a7.6 7.6 0 000 3l-2 1.5 2 3.4 2.3-1a7.6 7.6 0 002.6 1.5L10 22h4l.5-2.6a7.6 7.6 0 002.6-1.5l2.3 1 2-3.4z',
    check: 'M4 12l5 5L20 6',
    close: 'M6 6l12 12M18 6L6 18',
    chevronRight: 'M9 5l7 7-7 7',
    chevronLeft: 'M15 5l-7 7 7 7',
    chevronDown: 'M5 9l7 7 7-7',
    search: 'M11 19a8 8 0 100-16 8 8 0 000 16zM21 21l-4.5-4.5',
    clock: 'M12 3a9 9 0 100 18 9 9 0 000-18zM12 7v5l3 2',
    story: 'M5 4h14v16H5zM8 8h8M8 12h8M8 16h5',
    types: 'M4 5h7v7H4zM13 5h7v7h-7zM4 14h7v5H4zM13 14h7v5h-7z',
    depot: 'M3 10l9-6 9 6v10H3zM9 20v-6h6v6',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    download: 'M12 4v11M7 11l5 5 5-5M4 20h16',
    sound: 'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6M19 6a8 8 0 010 12',
    soundOff: 'M4 9v6h4l5 4V5L8 9zM17 9l4 6M21 9l-4 6',
    list: 'M4 6h16M4 12h16M4 18h16',
    grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
    stamp: 'M12 3a4 4 0 00-2 7.5c.5.4-.5 2-1.5 3.5h7c-1-1.5-2-3.1-1.5-3.5A4 4 0 0012 3zM5 17h14v3H5z',
    palette:
      'M12 3a9 9 0 100 18h1.5a2.3 2.3 0 002.2-3 1.4 1.4 0 011.4-1.7H19a2 2 0 002-2 9 9 0 00-9-9zM7.5 10.5h.01M10 7.5h.01M14 7.5h.01M16.5 10.5h.01',
    arrowRight: 'M4 12h15M13 6l6 6-6 6',
    lock: 'M6 11h12v9H6zM8 11V8a4 4 0 018 0v3',
  };

  $: path = ICON_PATHS[name] ?? EXTRA[name] ?? EXTRA.question;
  $: filled = ['reward', 'truck'].includes(name);
</script>

<svg
  class="icon"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill={filled ? 'currentColor' : 'none'}
  stroke="currentColor"
  stroke-width={strokeWidth}
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden={title ? undefined : 'true'}
  role={title ? 'img' : undefined}
>
  {#if title}<title>{title}</title>{/if}
  <path d={path} />
</svg>
