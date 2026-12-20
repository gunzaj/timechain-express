<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { COPY, fillCopy } from './lib/copy';
  import { formatFiat, formatInt, shortId } from './lib/format';
  import { live } from './lib/live';
  import { isPhone } from './lib/phone';
  import { route } from './lib/router';
  import { installGestureUnlock } from './lib/sound';
  import { exampleMode, gateInfo, settings, watchGate } from './lib/store';
  import { applyTheme } from './lib/theme';
  import { tracking } from './lib/tracking';
  import type { Route } from './lib/router';

  import ExampleBanner from './components/ExampleBanner.svelte';
  import Footer from './components/Footer.svelte';
  import Icon from './components/Icon.svelte';
  import SearchBox from './components/SearchBox.svelte';
  import RateBanner from './components/RateBanner.svelte';
  import SettingsPopover from './components/SettingsPopover.svelte';
  import Toast from './components/Toast.svelte';

  import Depot from './screens/Depot.svelte';

  async function loadScreen(target: Exclude<Route, { name: 'depot' | 'notfound' }>) {
    switch (target.name) {
      case 'truck':
        return { ...target, component: (await import('./screens/Truck.svelte')).default };
      case 'tx':
        return { ...target, component: (await import('./screens/Parcel.svelte')).default };
      case 'address':
        return { ...target, component: (await import('./screens/Address.svelte')).default };
      case 'wallet':
        return { ...target, component: (await import('./screens/Wallet.svelte')).default };
      case 'find':
        return { ...target, component: (await import('./screens/Find.svelte')).default };
      case 'convoy':
        return { ...target, component: (await import('./screens/Convoy.svelte')).default };
      case 'types':
        return { ...target, component: (await import('./screens/Types.svelte')).default };
      case 'story':
        return { ...target, component: (await import('./screens/Story.svelte')).default };
      case 'about':
        return { ...target, component: (await import('./screens/About.svelte')).default };
    }
  }

  const liveState = live.state;

  let settingsOpen = false;
  let uninstallGesture: (() => void) | null = null;
  let unwatchGate: (() => void) | null = null;
  let lastRouteName = '';

  $: applyTheme($settings.theme);

  $: if ($route && $route.name !== lastRouteName) {
    lastRouteName = $route.name;
    live.setRoute($route.name);
  }

  $: liveDotClass =
    $liveState.status === 'live'
      ? 'live'
      : $liveState.status === 'polling'
        ? 'polling'
        : 'offline';
  $: liveLabel =
    $liveState.status === 'live'
      ? COPY.header.liveLive
      : $liveState.status === 'polling'
        ? COPY.header.livePolling
        : COPY.header.liveOffline;
  $: liveAria = fillCopy(COPY.header.liveAria, { state: liveLabel.toLowerCase() });

  // Keep the initial page focus and only reset it when the keyed view changes.
  $: routeKey = JSON.stringify($route);
  let initialView = true;
  function focusRoute(view: HTMLElement) {
    if (initialView) {
      initialView = false;
      return;
    }
    view.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  const desktopNav: Array<{ name: string; label: string; key: string }> = [
    { name: 'depot', label: COPY.nav.depot, key: 'depot' },
    { name: 'convoy', label: COPY.nav.convoy, key: 'convoy' },
    { name: 'find', label: COPY.nav.findDesktop, key: 'find' },
    { name: 'story', label: COPY.nav.storyDesktop, key: 'story' },
    { name: 'types', label: COPY.nav.types, key: 'types' },
    { name: 'about', label: COPY.nav.about, key: 'about' },
  ];

  const phoneTabs: Array<{ name: string; label: string; icon: string; key: string }> = [
    { name: 'depot', label: COPY.nav.depot, icon: 'depot', key: 'depot' },
    { name: 'convoy', label: COPY.nav.convoy, icon: 'truck', key: 'convoy' },
    { name: 'find', label: COPY.nav.findPhone, icon: 'clock', key: 'find' },
    { name: 'story', label: COPY.nav.storyPhone, icon: 'story', key: 'story' },
    { name: 'types', label: COPY.nav.types, icon: 'types', key: 'types' },
  ];

  $: pageTitle = (() => {
    switch ($route.name) {
      case 'depot':
        return COPY.header.brandName;
      case 'convoy':
        return fillCopy(COPY.common.pageTitle, { page: COPY.convoy.title });
      case 'truck':
        return fillCopy(COPY.common.pageTitle, {
          page: $route.height != null
            ? fillCopy(COPY.truck.title, { height: formatInt($route.height) })
            : COPY.truck.invalidHeight,
        });
      case 'tx':
        return fillCopy(COPY.common.pageTitle, {
          page: fillCopy(COPY.parcel.title, { id: shortId($route.txid) }),
        });
      case 'address':
        return fillCopy(COPY.common.pageTitle, { page: COPY.address.title });
      case 'wallet':
        return fillCopy(COPY.common.pageTitle, { page: COPY.wallet.title });
      case 'find':
        return fillCopy(COPY.common.pageTitle, { page: COPY.find.title });
      case 'types':
        return fillCopy(COPY.common.pageTitle, { page: COPY.typesPage.title });
      case 'story':
        return fillCopy(COPY.common.pageTitle, { page: COPY.story.title });
      case 'about':
        return fillCopy(COPY.common.pageTitle, { page: COPY.about.title });
      default:
        return fillCopy(COPY.common.pageTitle, { page: COPY.notFound.title });
    }
  })();

  function onGlobalKey(e: KeyboardEvent) {
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || settingsOpen) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const input = (document.getElementById('tracking-id') ?? document.getElementById('site-search')) as HTMLInputElement | null;
    if (input && !input.disabled) {
      e.preventDefault();
      input.focus();
      input.select();
    }
  }

  onMount(() => {
    uninstallGesture = installGestureUnlock();
    unwatchGate = watchGate();
    live.init();
    // Keep a shared watcher alive for pinned parcels across route changes.
    return tracking.subscribe(() => {});
  });

  onDestroy(() => {
    uninstallGesture?.();
    unwatchGate?.();
  });

</script>

<svelte:window on:keydown={onGlobalKey} />

<svelte:head>
  <title>{pageTitle}</title>
</svelte:head>

<a class="skip-link" href="#main">{COPY.common.skipToContent}</a>

<header class="site-header">
  <div class="header-inner">
    <a class="brand" href="#/">
      <span class="brand-mark" aria-hidden="true"><Icon name="truck" size={26} /></span>
      <span class="brand-text">
        <span class="brand-name">{COPY.header.brandName}</span>
        <span class="brand-tagline">{COPY.header.tagline}</span>
      </span>
    </a>

    {#if !$isPhone}
      <nav class="desktop-nav" aria-label={COPY.common.mainNav}>
        {#each desktopNav as item (item.name)}
          <a
            class="nav-link"
            class:active={$route.name === item.name}
            aria-current={$route.name === item.name ? 'page' : undefined}
            href={`#/${item.name === 'depot' ? '' : item.name}`}
          >
            {item.label}
          </a>
        {/each}
      </nav>
    {/if}

    {#if !$isPhone && $route.name !== 'depot'}
      <div class="header-search">
        <SearchBox inputId="site-search" compact />
      </div>
    {/if}

    <div class="header-tools">
      {#if $liveState.price != null && !$liveState.exampleMode}
        <span class="price-chip" title={$liveState.priceSource === 'coingecko' ? COPY.footer.priceFromCoingecko : undefined}>
          {#key $liveState.price}
            <span class="num-tick">{fillCopy(COPY.header.priceChip, { price: formatFiat($liveState.price) })}</span>
          {/key}
        </span>
      {/if}
      <span class="live-wrap" role="status" title={liveAria} aria-label={liveAria}>
        <span class="live-dot {liveDotClass}" aria-hidden="true"></span>
        <span class="live-text">{liveLabel}</span>
      </span>
      <button
        class="icon-btn"
        type="button"
        aria-label={COPY.nav.settings}
        aria-expanded={settingsOpen}
        on:click={() => (settingsOpen = !settingsOpen)}
      >
        <Icon name="settings" size={20} />
        <span class="settings-btn-label">{COPY.nav.settings}</span>
      </button>
    </div>
  </div>
</header>

{#if $gateInfo.paused}
  <RateBanner />
{/if}
{#if $exampleMode}
  <ExampleBanner />
{/if}

<main class="site-main" id="main" tabindex="-1">
  {#key routeKey}
    <div class="route-view" tabindex="-1" use:focusRoute>
      {#if $route.name === 'depot'}
        <Depot />
      {:else if $route.name === 'notfound'}
        <div class="state-panel">
          <h2>{COPY.notFound.title}</h2>
          <p>{COPY.notFound.body}</p>
          <a class="btn" href="#/">{COPY.common.backHome}</a>
        </div>
      {:else}
        {#await loadScreen($route)}
          <div class="state-panel" role="status">{COPY.common.loading}</div>
        {:then screen}
          {#if screen.name === 'truck'}
            <svelte:component this={screen.component} height={screen.height} lookup={screen.raw} />
          {:else if screen.name === 'tx'}
            <svelte:component this={screen.component} txid={screen.txid} />
          {:else if screen.name === 'address'}
            <svelte:component this={screen.component} address={screen.address} />
          {:else if screen.name === 'wallet'}
            <svelte:component this={screen.component} key={screen.key} />
          {:else if screen.name === 'find'}
            <svelte:component this={screen.component} query={screen.query} />
          {:else}
            <svelte:component this={screen.component} />
          {/if}
        {:catch}
          <div class="state-panel" role="alert">
            <h2>{COPY.common.errorTitle}</h2>
            <p>{COPY.common.errorBody}</p>
            <button class="btn" type="button" on:click={() => window.location.reload()}>{COPY.common.retry}</button>
            <a class="btn" href="#/">{COPY.common.backHome}</a>
          </div>
        {/await}
      {/if}
    </div>
  {/key}
</main>

<Footer />

{#if $isPhone}
  <nav class="bottom-tabs" aria-label={COPY.common.mainNav}>
    {#each phoneTabs as tab (tab.name)}
      <a
        class="tab"
        class:active={$route.name === tab.name}
        aria-current={$route.name === tab.name ? 'page' : undefined}
        href={`#/${tab.name === 'depot' ? '' : tab.name}`}
        on:click={() => { if ($route.name === tab.name) window.scrollTo({ top: 0 }); }}
      >
        <span class="tab-icon" aria-hidden="true"><Icon name={tab.icon} size={20} /></span>
        <span>{tab.label}</span>
      </a>
    {/each}
  </nav>
{/if}

<Toast />

{#if settingsOpen}
  <SettingsPopover onclose={() => (settingsOpen = false)} />
{/if}
