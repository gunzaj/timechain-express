<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { COPY, fillCopy } from './lib/copy';
  import { formatEuro } from './lib/format';
  import { live } from './lib/live';
  import { isPhone } from './lib/phone';
  import { route } from './lib/router';
  import { installGestureUnlock } from './lib/sound';
  import { exampleMode, gateInfo, settings, watchGate } from './lib/store';
  import type { Route } from './lib/router';

  import ExampleBanner from './components/ExampleBanner.svelte';
  import Footer from './components/Footer.svelte';
  import Icon from './components/Icon.svelte';
  import RateBanner from './components/RateBanner.svelte';
  import SettingsPopover from './components/SettingsPopover.svelte';
  import Toast from './components/Toast.svelte';

  import About from './screens/About.svelte';
  import Convoy from './screens/Convoy.svelte';
  import Depot from './screens/Depot.svelte';
  import Find from './screens/Find.svelte';
  import Parcel from './screens/Parcel.svelte';
  import Story from './screens/Story.svelte';
  import Truck from './screens/Truck.svelte';
  import Types from './screens/Types.svelte';

  const liveState = live.state;

  let settingsOpen = false;
  let uninstallGesture: (() => void) | null = null;
  let unwatchGate: (() => void) | null = null;
  let lastRouteName = '';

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

  $: isActive = (name: string): boolean => {
    if (name === 'story') return $route.name === 'story';
    if (name === 'depot') return $route.name === 'depot';
    return $route.name === name;
  };

  // A stable identity for the current screen so the route wrapper fades in
  // only on real navigation, never on live data updates.
  $: routeKey =
    $route.name === 'truck'
      ? `truck:${$route.raw}`
      : $route.name === 'tx'
        ? `tx:${$route.txid}`
        : $route.name === 'find'
          ? `find:${$route.query.ts ?? ''}:${$route.query.tz ?? ''}:${$route.query.name ?? ''}`
          : $route.name;

  const desktopNav: Array<{ name: string; label: string; key: string }> = [
    { name: 'depot', label: COPY.nav.depot, key: 'depot' },
    { name: 'convoy', label: COPY.nav.convoy, key: 'convoy' },
    { name: 'find', label: COPY.nav.find, key: 'find' },
    { name: 'story', label: COPY.nav.storyDesktop, key: 'story' },
    { name: 'types', label: COPY.nav.types, key: 'types' },
    { name: 'about', label: COPY.nav.about, key: 'about' },
  ];

  const phoneTabs: Array<{ name: string; label: string; icon: string; key: string }> = [
    { name: 'depot', label: COPY.nav.depot, icon: 'depot', key: 'depot' },
    { name: 'convoy', label: COPY.nav.convoy, icon: 'truck', key: 'convoy' },
    { name: 'find', label: COPY.nav.find, icon: 'search', key: 'find' },
    { name: 'story', label: COPY.nav.storyPhone, icon: 'story', key: 'story' },
    { name: 'types', label: COPY.nav.types, icon: 'types', key: 'types' },
  ];

  onMount(() => {
    uninstallGesture = installGestureUnlock();
    unwatchGate = watchGate();
    live.init();
    if (lastRouteName && $route.name !== lastRouteName) live.setRoute($route.name);
  });

  onDestroy(() => {
    uninstallGesture?.();
    unwatchGate?.();
  });

</script>

<svelte:head>
  <title>{COPY.header.brandName}</title>
</svelte:head>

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
          <a class="nav-link" class:active={isActive(item.name)} href={`#/${item.name === 'depot' ? '' : item.name}`}>
            {item.label}
          </a>
        {/each}
      </nav>
    {/if}

    <div class="header-tools">
      {#if $liveState.price != null && !$liveState.exampleMode}
        <span class="price-chip" title={$liveState.priceSource === 'coingecko' ? COPY.footer.priceFromCoingecko : undefined}>
          {#key $liveState.price}
            <span class="num-tick">{fillCopy(COPY.header.priceChip, { euro: formatEuro($liveState.price) })}</span>
          {/key}
        </span>
      {/if}
      <span class="live-wrap" title={liveAria} aria-label={liveAria}>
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

<main class="site-main" id="main">
  {#key routeKey}
    <div class="route-view">
      {#if $route.name === 'depot'}
        <Depot />
      {:else if $route.name === 'convoy'}
        <Convoy />
      {:else if $route.name === 'truck'}
        <Truck height={$route.height} />
      {:else if $route.name === 'tx'}
        <Parcel txid={$route.txid} />
      {:else if $route.name === 'find'}
        <Find query={$route.query} />
      {:else if $route.name === 'types'}
        <Types />
      {:else if $route.name === 'story'}
        <Story />
      {:else if $route.name === 'about'}
        <About />
      {:else}
        <div class="state-panel">
          <h2>{COPY.notFound.title}</h2>
          <p>{COPY.notFound.body}</p>
          <a class="btn" href="#/">{COPY.common.backHome}</a>
        </div>
      {/if}
    </div>
  {/key}
</main>

<Footer />

{#if $isPhone}
  <nav class="bottom-tabs" aria-label={COPY.common.mainNav}>
    {#each phoneTabs as tab (tab.name)}
      <a class="tab" class:active={isActive(tab.name)} href={`#/${tab.name === 'depot' ? '' : tab.name}`} on:click={() => window.scrollTo({ top: 0 })}>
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
