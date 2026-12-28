<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { COPY, fillCopy } from './lib/copy';
  import { formatFiat, formatInt, shortId } from './lib/format';
  import { live } from './lib/live';
  import { route } from './lib/router';
  import { installGestureUnlock } from './lib/sound';
  import { exampleMode, gateInfo, selectedParcel, settings, watchGate } from './lib/store';
  import { applyTheme } from './lib/theme';
  import { pins, tracking } from './lib/tracking';
  import { DEFAULT_TAB_TITLE, tabTitleForPins } from './lib/queue';
  import { SAMPLE_PARCEL } from './lib/config';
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

  $: if ($route.name === 'tx' && /^[\da-f]{64}$/.test($route.txid)) selectedParcel.set($route.txid);
  $: activeTab = $route.name === 'wallet' ? 'address' : $route.name;
  let tabs: HTMLElement;
  $: if (tabs && activeTab) void revealTab(tabs);

  async function revealTab(nav: HTMLElement) {
    await tick();
    const link = nav.querySelector<HTMLElement>('[aria-current]');
    if (link && nav.scrollWidth > nav.clientWidth) {
      nav.scrollLeft += link.getBoundingClientRect().left - nav.getBoundingClientRect().left
        - (nav.clientWidth - link.offsetWidth) / 2;
    }
  }
  $: addressHref = $route.name === 'wallet' ? `#/wallet/${$route.key}`
    : $route.name === 'address' && $route.address ? `#/address/${$route.address}` : '#/address';
  $: desktopNav = [
    { name: 'depot', label: COPY.nav.depot, href: '#/' },
    { name: 'tx', label: COPY.nav.parcel, href: `#/tx/${$selectedParcel || $pins[0] || SAMPLE_PARCEL}` },
    { name: 'address', label: COPY.nav.addresses, href: addressHref },
    { name: 'find', label: COPY.nav.findDesktop, href: '#/find' },
    { name: 'story', label: COPY.nav.storyDesktop, href: '#/story' },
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

  $: liveTabTitle = tabTitleForPins($pins, $tracking.readings, $liveState.tip?.height ?? null);

  function onGlobalKey(e: KeyboardEvent) {
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || settingsOpen) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const input = (document.getElementById('site-search') ?? document.getElementById('tracking-id')) as HTMLInputElement | null;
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
  <title>{liveTabTitle !== DEFAULT_TAB_TITLE ? liveTabTitle : pageTitle}</title>
</svelte:head>

<a class="skip-link" href="#main">{COPY.common.skipToContent}</a>

<header class="site-header">
  <div class="header-inner">
    <a class="brand" href="#/">
      <svg width="47" height="36" viewBox="0 0 52 38" aria-hidden="true" fill="var(--orange)" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M2 14h6M1 19h5M4 24h4"/>
        <rect x="10" y="5" width="24" height="23" rx="3"/>
        <path d="M34 11h7q3 0 4 4l4 8v5H34z"/>
        <path d="M38 14h4l3 7h-7z" fill="var(--paper-white)"/>
        <path d="M16 16h12m-5-5 5 5-5 5" stroke="var(--paper-white)" stroke-width="3" fill="none"/>
        <g fill="var(--paper)" stroke-width="3"><circle cx="17" cy="29" r="4"/><circle cx="41" cy="29" r="4"/></g>
      </svg>
      <span class="brand-name">{COPY.header.brandName}</span>
    </a>

    <div class="header-search">
      <SearchBox inputId="site-search" compact />
    </div>
    <nav bind:this={tabs} class="desktop-nav" aria-label={COPY.common.mainNav}>
      {#each desktopNav as item (item.name)}
        <a
          class="nav-link"
          class:active={activeTab === item.name}
          aria-current={activeTab === item.name ? 'page' : undefined}
          href={item.href}
        >
          {item.label}
        </a>
      {/each}
    </nav>

    <div class="header-tools">
      <span class="live-wrap" role="status" title={liveAria} aria-label={liveAria}>
        <span class="live-dot {liveDotClass}" aria-hidden="true"></span>
        {#if $liveState.price != null && !$liveState.exampleMode}
          <span class="price-chip" title={$liveState.priceSource === 'coingecko' ? COPY.footer.priceFromCoingecko : undefined}>
            {#key $liveState.price}
              <span class="num-tick">{formatFiat($liveState.price)}</span>
            {/key}
          </span>
        {:else}
          <span class="live-text">{liveLabel}</span>
        {/if}
      </span>
      <button
        class="icon-btn"
        type="button"
        aria-label={COPY.nav.settings}
        aria-expanded={settingsOpen}
        on:click={() => (settingsOpen = !settingsOpen)}
      >
        <Icon name="settings" size={20} />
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

<main class="site-main" class:depot-main={$route.name === 'depot'} id="main" tabindex="-1">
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
            <svelte:component this={screen.component} txid={screen.txid} recipient={Boolean(screen.recipient)} />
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

<Toast />

{#if settingsOpen}
  <SettingsPopover onclose={() => (settingsOpen = false)} />
{/if}
