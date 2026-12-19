<script context="module" lang="ts">
  import { derived, readable } from 'svelte/store';
  import { settings } from '../lib/store';

  const hour = readable(new Date().getHours(), (set) => {
    const refresh = () => set(new Date().getHours());
    refresh();
    const timer = setInterval(refresh, 60_000);
    return () => clearInterval(timer);
  });

  export interface InspectedParcel {
    hatch?: boolean;
    txid?: string;
    pctText: string;
    rate?: number;
    tier?: Tier;
    vsize?: number;
    restCount?: number;
  }

  export const depotSky = derived([settings, hour], ([$settings, hour]) => {
    if ($settings.theme === 'midnight' || hour < 6 || hour >= 19) return 'night';
    return hour >= 17 ? 'sunset' : 'day';
  });
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { COPY, fillCopy } from '../lib/copy';
  import { BLOCK_CAPACITY_VB, TIER_SHADES, type Tier } from '../lib/config';
  import { formatInt, formatPercent } from '../lib/format';
  import { tierFor } from '../lib/market';
  import { squarify } from '../lib/squarify';
  import type { TruckParcel } from '../lib/truck';

  export let parcels: TruckParcel[] = [];
  export let nTx = 0;
  export let blockVSize = 0;
  export let marketM = 2;
  export let maxParcels = 110;
  export let vertical = false;
  export let ariaLabel = '';
  export let plate = '';
  export let interactive = true;
  export let motion: 'idle' | 'leaving' | 'entering' = 'idle';
  export let oninspect: ((info: InspectedParcel | null) => void) | undefined = undefined;
  $: night = $depotSky === 'night';
  $: sunset = $depotSky === 'sunset';

  function emitInspect(info: InspectedParcel | null) {
    oninspect?.(info);
  }

  let mounted = false;
  onMount(() => { mounted = true; });

  // Keyed nodes persist through repacking; only newly shown parcels settle in.
  function arrive(node: Element) {
    if (!mounted || motion !== 'idle' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    node.animate?.(
      [{ transform: 'translateY(-4px)', opacity: .55 }, { transform: 'translateY(0)', opacity: 1 }],
      { duration: 280, easing: 'ease-out' },
    );
  }

  interface DrawRect {
    x: number;
    y: number;
    w: number;
    h: number;
    parcel?: TruckParcel;
    tier?: Tier;
    hatch?: boolean;
    restCount?: number;
    pctText?: string;
  }

  $: vbW = vertical ? 360 : 900;
  $: vbH = vertical ? 640 : 360;
  $: cargo = vertical ? { x: 34, y: 178, w: 292, h: 432 } : { x: 194, y: 55, w: 474, h: 214 };
  $: capacityRatio = Math.max(0, Math.min(1, (blockVSize || 0) / BLOCK_CAPACITY_VB));

  $: built = buildRects(parcels, nTx, blockVSize, maxParcels, cargo, marketM);

  function buildRects(
    parcels: TruckParcel[],
    nTx: number,
    blockVSize: number,
    maxParcels: number,
    cargo: { x: number; y: number; w: number; h: number },
    market: number,
  ): DrawRect[] {
    const list = [...parcels].filter((p) => p && p.txid && Number.isFinite(p.vsize) && p.vsize > 0);
    const totalKnownV = list.reduce((s, p) => s + p.vsize, 0);
    const knownCount = list.length;
    const totalVs = Math.max(blockVSize || 0, totalKnownV);
    const totalCount = Math.max(nTx || 0, knownCount);
    const restVs = Math.max(0, totalVs - totalKnownV);
    const restCount = Math.max(0, totalCount - knownCount);

    const sorted = [...list].sort((a, b) => b.vsize - a.vsize || a.txid.localeCompare(b.txid));
    const share = Math.max(0, Math.min(1, totalVs / BLOCK_CAPACITY_VB));
    const regionH = cargo.h * Math.max(share, 0.001);
    const regionY = cargo.y + (cargo.h - regionH);
    const regionArea = cargo.w * regionH;

    // Keep every drawn parcel large enough to hover and click easily.
    // When thousands of tiny transactions dominate a block, cap the bundled pile's
    // visual share so the biggest individual parcels still get ~48% of the cargo bay
    // (hover readouts and tooltips still report each item's exact % of the block).
    const minSide = vertical ? 24 : 18;
    const minBoxArea = minSide * minSide;
    let drawnCount = Math.min(maxParcels, sorted.length);
    let drawn: TruckParcel[] = [];
    let restAllVs = restVs;
    let restAllCount = restCount;
    let hatchIndex = -1;
    let rects: ReturnType<typeof squarify> = [];

    while (drawnCount >= 0) {
      drawn = sorted.slice(0, drawnCount);
      const dropped = sorted.slice(drawnCount);
      const droppedVs = dropped.reduce((s, p) => s + p.vsize, 0);
      restAllVs = restVs + droppedVs;
      restAllCount = restCount + dropped.length;

      const drawnVs = drawn.reduce((s, p) => s + p.vsize, 0);
      const values: number[] = drawn.map((p) => p.vsize);
      hatchIndex = restAllCount > 0 && restAllVs > 0 ? values.length : -1;
      if (hatchIndex >= 0) {
        const layoutHatchVs = drawnVs > 0 ? Math.min(restAllVs, drawnVs * 1.08) : restAllVs;
        values.push(layoutHatchVs);
      }
      rects = squarify(values, cargo.x, regionY, cargo.w, regionH);

      if (drawnCount <= 1 || regionArea < minBoxArea * 4) break;
      let smallest = Infinity;
      for (let i = 0; i < drawnCount; i += 1) {
        const r = rects[i];
        if (!r) continue;
        smallest = Math.min(smallest, r.w, r.h);
      }
      if (smallest >= minSide) break;
      drawnCount = Math.max(1, Math.floor(drawnCount * 0.78));
    }

    const out: DrawRect[] = [];
    for (let i = 0; i < drawn.length; i += 1) {
      const r = rects[i];
      if (!r || r.w <= 0 || r.h <= 0) continue;
      const p = drawn[i];
      const tier = tierFor(p.rate, market);
      const pct = p.vsize / BLOCK_CAPACITY_VB;
      out.push({
        x: r.x,
        y: r.y,
        w: r.w,
        h: r.h,
        parcel: p,
        tier,
        pctText: formatPercent(pct, pct < 0.001 ? 2 : 1),
      });
    }
    if (hatchIndex >= 0) {
      const r = rects[hatchIndex];
      if (r && r.w > 0 && r.h > 0) {
        const pct = restAllVs / BLOCK_CAPACITY_VB;
        out.push({
          x: r.x,
          y: r.y,
          w: r.w,
          h: r.h,
          hatch: true,
          restCount: restAllCount,
          pctText: formatPercent(pct, pct < 0.001 ? 2 : 1),
        });
      }
    }
    return out;
  }

  function parcelAria(p: TruckParcel, tier: Tier, pct: string): string {
    return fillCopy(COPY.depot.parcelAria, {
      id: p.txid.slice(0, 8),
      pct,
      tier: COPY.depot.tierNames[tier],
    });
  }

  function hatchAria(count: number, pct: string): string {
    return fillCopy(COPY.depot.hatchedAria, { count: formatInt(count), pct });
  }

  function hatchTitle(count: number, pct: string): string {
    return `${fillCopy(COPY.depot.smallParcelsPile, { count: formatInt(count) })} · ${fillCopy(COPY.depot.shareOfTruck, { pct })}`;
  }

  function showRushedTag(r: DrawRect): boolean {
    if (!r.tier || r.tier !== 'rushed') return false;
    return r.w >= 58 && r.h >= 26;
  }

  function showParcelLabel(r: DrawRect): boolean {
    return r.w >= 84 && r.h >= 46;
  }
</script>

<svg
  class="truck-svg"
  class:night
  class:sunset
  viewBox="0 0 {vbW} {vbH}"
  role={interactive ? 'group' : 'img'}
  aria-label={ariaLabel}
  preserveAspectRatio="xMidYMid meet"
>
  <defs>
    <pattern id={vertical ? 'hatch-v' : 'hatch-h'} width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="11" height="11" fill="var(--hatch-bg)" />
      <line x1="0" y1="0" x2="0" y2="11" stroke="var(--hatch-line)" stroke-width="2.2" />
    </pattern>
    <linearGradient id={vertical ? 'cargo-v' : 'cargo-h'} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FBF1DE" />
      <stop offset="1" stop-color="#F0E1C5" />
    </linearGradient>
    <linearGradient id={vertical ? 'cab-v' : 'cab-h'} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffb45b" />
      <stop offset=".55" stop-color="#ff8b32" />
      <stop offset="1" stop-color="#e95c20" />
    </linearGradient>
    <linearGradient id={vertical ? 'glass-v' : 'glass-h'} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#9bd2d7" />
      <stop offset="1" stop-color="#42627b" />
    </linearGradient>
    <linearGradient id={vertical ? 'road-v' : 'road-h'} x1="0" y1="0" x2="0" y2="1">
      <stop class="road-top" offset="0" stop-color="#F6EFE1" />
      <stop class="road-bottom" offset="1" stop-color="#EDE2CE" />
    </linearGradient>
    <linearGradient id={vertical ? 'sky-v' : 'sky-h'} x2="0" y2="1">
      <stop offset="0" stop-color="var(--zenith)" />
      <stop offset=".85" stop-color="var(--horizon)" />
    </linearGradient>
  </defs>

  <!-- A narrow slice of the same skyline sits above the portrait cab. -->
  <g aria-hidden="true" pointer-events="none" transform={vertical ? 'scale(.4)' : undefined}>
    <rect width="900" height="325" fill={vertical ? 'url(#sky-v)' : 'url(#sky-h)'} />
    {#if night}
      <g fill="#fff3c6">
        <circle cx="88" cy="64" r="47" opacity=".08" />
        <path d="M96 34a31 31 0 1 0 21 45A33 33 0 0 1 96 34" />
        <path class="night-stars" d="M153 36l2 8 8 2-8 2-2 8-2-8-8-2 8-2zM759 47l2 9 9 2-9 2-2 9-2-9-9-2 9-2zM838 82l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" />
        <path d="M24 32h.1M41 97h.1M135 86h.1M178 18h.1M233 30h.1M310 14h.1M369 27h.1M482 18h.1M533 31h.1M622 15h.1M711 34h.1M729 85h.1M795 20h.1M866 47h.1M809 65h.1M880 110h.1" stroke="#fff8da" stroke-width="3.5" stroke-linecap="round" />
      </g>
    {:else if sunset}
      <circle cx="85" cy="115" r="69" fill="#ffd793" opacity=".35" />
      <circle cx="85" cy="115" r="40" fill="#fff1ae" />
      <path d="M0 79h63l-34 5H0zm78 19h81l-52 5H78zm641-35h156l-75 6h-81zm83 36h98v6z" fill="#ffdfb3" />
    {:else}
      <circle cx="88" cy="66" r="48" fill="#fff7d8" opacity=".65" />
      <circle cx="88" cy="66" r="34" fill="#ffb451" />
      <path d="M0 92h31a19 19 0 0 1 36-8q17-5 24 12H0zM717 78q4-14 25-13c5-29 49-32 59-5q23-4 31 18zM851 42q5-12 16-10 10-24 33-14v24z" fill="#fffdf3" />
      <path d="M129 65q6-2 10 5 2-7 9-8m3-17q5-1 9 4 2-6 8-7" stroke="#516375" stroke-width="2.4" fill="none" stroke-linecap="round" />
    {/if}
    <path d="M0 115Q82 162 153 106T332 115L560 166Q721 49 807 137L900 96V325H0Z" fill="var(--ridge)" />
    <path d="M0 144Q68 116 178 188T395 161L694 203Q764 194 830 152T900 141V325H0Z" fill="var(--hill)" />
    <path d="M0 217Q138 186 237 244L675 265Q835 195 900 203V325H0Z" fill="var(--field)" />
    <g fill="var(--pine)">
      {#each [[8,262,1.1],[147,258,.78],[166,253,1.2],[877,254,1.05],[898,247,1.38]] as [x,y,s]}
        <path transform="translate({x} {y}) scale({s})" d="M-3 0v-16h-21l15-26h-10l14-23h-7L0-96l13 31H6l13 23H9l15 26H3V0z" />
      {/each}
    </g>
  </g>

  {#if !vertical}
    <g aria-hidden="true">
      <path d="M0 267H900V360H0Z" fill="url(#road-h)" />
      <path class="road-dash" d="M0 275H900" stroke-width="2" />
      <path class="road-dash" d="M0 348H900" stroke-width="4" stroke-dasharray="48 31" />
      <g stroke="#263749" stroke-width="3" stroke-linejoin="round">
        <path d="M17 268v-94l57-40 58 40v94z" fill={night ? '#87919f' : '#fff0cf'} />
        <path d="M8 178l66-49 67 49-6 8-61-44-60 44z" fill="#e87537" />
        <path d="M32 267v-60h51v60" fill="#caa879" />
        <path d="M33 218h49m-49 12h49m-49 12h49m-49 12h49" opacity=".48" stroke-width="2" />
        <path d="M95 207h24v24H95z" fill={night || sunset ? '#ffdf80' : '#b3d6df'} />
        <path d="M107 207v24m-12-12h24" stroke-width="2" />
        <rect x="37" y="170" width="75" height="24" rx="4" fill="#263749" />
        <text x="74.5" y="187" text-anchor="middle" font-family="Bricolage Grotesque, sans-serif" font-weight="800" font-size="14" letter-spacing="1.5" fill="#fff7e4" stroke="none">{COPY.truck.svgDepotLabel}</text>
        {#each [[92,253],[123,253],[112,227]] as [x,y]}
          <rect {x} {y} width="31" height="26" rx="2" fill="#e3ae69" stroke-width="2.5" />
          <path d="M{x+12} {y+1}h7v10h-7z" fill="#ffebbc" stroke="none" />
        {/each}
      </g>
      <path class="speed-lines" d="M129 116h37m-19 10h20" stroke-width="3" stroke-linecap="round" />
    </g>

  {:else}
    <g aria-hidden="true">
      <rect y="106" width="360" height="534" fill="url(#road-v)" />
      <path class="road-dash" d="M10 120v500m340-500v500" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="20 18" opacity=".75" />
    </g>
  {/if}

  <g class="truck-anim" class:idle={motion === 'idle'} class:leaving={motion === 'leaving'} class:entering={motion === 'entering'}>
  {#if !vertical}
    <ellipse class="ambient-shadow" cx="503" cy="328" rx="366" ry="10" opacity=".17" />
    <!-- soft idle puffs at the tailpipe while the truck waits -->
    <g class="idle-puffs" aria-hidden="true">
      <circle class="idle-puff" cx="178" cy="292" r="6.5" fill="#1E2A3A" />
      <circle class="idle-puff" cx="166" cy="282" r="5" fill="#1E2A3A" />
      <circle class="idle-puff" cx="155" cy="272" r="3.8" fill="#1E2A3A" />
    </g>

    <g aria-hidden="true" stroke="#1e2d40" stroke-width="5" stroke-linejoin="round">
      <rect x="187" y="272" width="649" height="24" rx="5" fill="#46566a" />
      <rect x="393" y="285" width="136" height="21" rx="6" fill="#a6b3b6" />
      <path d="M414 286v19m94-19v19" />
      <path d="M178 70v23m0 139v24" stroke="#e55131" stroke-width="11" stroke-linecap="round" />
      {#if plate}
        <g aria-hidden="true">
          <rect x="366" y="13" width="130" height="27" rx="7" fill="#1e2d40" stroke="#ffe0ab" stroke-width="2.5" />
          <text
            x="431"
            y="31.5"
            text-anchor="middle"
            font-family="JetBrains Mono, ui-monospace, monospace"
            font-weight="700"
            font-size="14"
            fill="#fff7e4"
            stroke="none"
          >{plate}</text>
        </g>
      {/if}
      <rect x="181" y="42" width="500" height="240" rx="12" fill="#ffe0ab" />
      <rect x="194" y="55" width="474" height="214" rx="3" fill="url(#cargo-h)" stroke-width="3" />
      <path d="M193 50h476" stroke="#fff6de" stroke-width="4" />
      <path d="M196 275h468" stroke="#ee7336" stroke-dasharray="30 24" />
      <path class="ambient-shadow" d="M196 57h470v10H196z" stroke="none" opacity=".06" />
      <rect x="720" y="97" width="43" height="16" rx="7" fill="#ffca63" />
      <path d="M694 292V129q0-22 22-22h54q21 0 32 22l29 61 17 7q12 5 12 20v75z" fill="url(#cab-h)" />
      <path d="M700 202h151v9H700z" fill="#fff0cb" stroke="none" />
      <path d="M711 182v-48q0-9 9-9h48q13 0 19 14l22 48h-93q-5 0-5-5z" fill="url(#glass-h)" />
      <path d="M746 128h16l-31 56h-16zm25 0 6 3-30 53h-7z" fill="#fff" opacity=".34" stroke="none" />
      <path d="M776 129l13 56m7-9h20" />
      <rect x="808" y="154" width="14" height="28" rx="6" fill="#495970" stroke-width="4" />
      <path d="M711 194v82h28m68-82v60" fill="none" stroke-width="2" opacity=".6" />
      <path d="M722 223h15m93 1h28m-28 9h28" stroke-linecap="round" />
      <rect x="827" y="274" width="42" height="20" rx="5" fill="#c5ced0" />
      <rect x="837" y="245" width="23" height="18" rx="6" fill="#fff6c3" stroke-width="4" />
      {#if night || sunset}
        <path d="M850 246l50-18v67l-50-33z" fill="#ffe68a" opacity=".54" stroke="none" />
        <circle cx="850" cy="254" r="23" fill="#ffdd75" opacity=".25" stroke="none" />
      {/if}
      {#each [278, 777] as x}
        <g transform="translate({x} 306)">
          <path class="ambient-shadow" d="M-36 0a36 36 0 0 1 72 0z" opacity=".2" stroke="none" />
          <g class="wheel" stroke="none" fill="#1e2d40">
            <circle r="36" />
            <circle r="28" fill="none" stroke="#445366" stroke-width="3" />
            <circle r="19" fill="#fff1d7" />
            <circle r="13" stroke="#788693" stroke-dasharray="1 9.21" stroke-linecap="round" stroke-width="3" fill="none" />
            <circle r="7" fill="#ff852e" stroke="#1e2d40" stroke-width="3" />
          </g>
        </g>
      {/each}
    </g>
  {:else}
    <g aria-hidden="true">
      <ellipse class="ambient-shadow" cx="180" cy="624" rx="170" ry="10" fill="#1E2A3A" opacity="0.07" />
      <!-- motion streaks above (truck drives up) -->
      <g class="speed-lines" stroke="#C9A56E" stroke-width="4" stroke-linecap="round" opacity="0.75">
        <line x1="110" y1="6" x2="110" y2="26" />
        <line x1="152" y1="12" x2="152" y2="26" />
        <line x1="194" y1="4" x2="194" y2="26" />
        <line x1="236" y1="10" x2="236" y2="26" />
      </g>
      <!-- soft idle puffs at the tailpipe while the truck waits -->
      <g class="idle-puffs" aria-hidden="true">
        <circle class="idle-puff" cx="178" cy="622" r="6" fill="#1E2A3A" />
        <circle class="idle-puff" cx="164" cy="629" r="4.8" fill="#1E2A3A" />
        <circle class="idle-puff" cx="151" cy="633" r="3.6" fill="#1E2A3A" />
      </g>
    </g>
    <!-- cab at top (top-down view) -->
    <g aria-hidden="true" class="portrait-cab">
      <!-- headlights -->
      {#if night || sunset}
        <path d="M58 45L38 0h48L73 45zm232 0L274 0h49l-20 45z" fill="#ffe79e" opacity=".52" />
      {/if}
      <path d="M49 99h262M92 150h176v18H92z" stroke="#1e2d40" stroke-width="7" fill="#46566a" />
      <rect x="52" y="42" width="24" height="9" rx="4.5" fill="#FFF3C4" stroke="#B98A2A" stroke-width="3" />
      <rect x="284" y="42" width="24" height="9" rx="4.5" fill="#FFF3C4" stroke="#B98A2A" stroke-width="3" />
      <!-- side mirrors -->
      <rect x="34" y="86" width="18" height="26" rx="7" fill="#ff913c" stroke-width="3.5" />
      <rect x="308" y="86" width="18" height="26" rx="7" fill="#ff913c" stroke-width="3.5" />
      <!-- cab body -->
      <path d="M64 66q0-22 22-24h188q22 2 22 24v78q0 12-12 12H76q-12 0-12-12z" fill="url(#cab-v)" stroke="#1e2d40" stroke-width="5" stroke-linejoin="round" />
      <!-- windshield -->
      <path d="M90 52h180q12 2 12 14v34q0 8-8 8H86q-8 0-8-8V66q0-12 12-14z" fill="url(#glass-v)" stroke="#1e2d40" stroke-width="4" />
      <path d="M104 58h62l-22 44H86V70z" fill="#FFFFFF" opacity="0.35" />
      <line x1="180" y1="52" x2="180" y2="108" stroke="#B98A2A" stroke-width="3" />
      <!-- hood details / wipers -->
      {#if plate}
        <rect x="116" y="118" width="128" height="26" rx="7" fill="#1e2d40" stroke="#ffe0ab" stroke-width="2.5" />
        <text
          x="180"
          y="135.5"
          text-anchor="middle"
          font-family="JetBrains Mono, ui-monospace, monospace"
          font-weight="700"
          font-size="13.5"
          fill="#fff7e4"
        >{plate}</text>
      {:else}
        <line x1="126" y1="120" x2="158" y2="132" stroke="#B98A2A" stroke-width="3.5" stroke-linecap="round" />
        <line x1="234" y1="120" x2="202" y2="132" stroke="#B98A2A" stroke-width="3.5" stroke-linecap="round" />
        <rect x="166" y="130" width="28" height="10" rx="5" fill="#1E2A3A" opacity="0.8" />
      {/if}
    </g>
    <!-- cargo box -->
    <rect class="ambient-shadow" x="22" y="170" width="316" height="462" rx="16" fill="#1E2A3A" opacity="0.08" />
    <rect x="22" y="164" width="316" height="460" rx="16" fill="#ffe0ab" stroke="#1e2d40" stroke-width="5" />
    <rect x="34" y="178" width="292" height="432" rx="8" fill="url(#cargo-v)" stroke="#1e2d40" stroke-width="3" />
    <g aria-hidden="true">
      <rect x="14" y="270" width="8" height="26" rx="4" fill="#C9372C" />
      <rect x="338" y="270" width="8" height="26" rx="4" fill="#C9372C" />
      <rect x="14" y="492" width="8" height="26" rx="4" fill="#C9372C" />
      <rect x="338" y="492" width="8" height="26" rx="4" fill="#C9372C" />
      <circle cx="28" cy="172" r="2.6" fill="#B98D52" />
      <circle cx="332" cy="172" r="2.6" fill="#B98D52" />
      <circle cx="28" cy="616" r="2.6" fill="#B98D52" />
      <circle cx="332" cy="616" r="2.6" fill="#B98D52" />
    </g>
    {#if capacityRatio < 0.02}
      <text x="180" y="400" text-anchor="middle" font-family="Figtree, sans-serif" font-size="15" fill="#6B5A3E">…</text>
    {/if}
  {/if}

  <!-- parcels -->
  {#each built as r, i (r.parcel ? r.parcel.txid : `hatch-${i}`)}
    {#if r.hatch}
      <!-- svelte-ignore a11y_no_noninteractive_tabindex a11y_no_noninteractive_element_interactions -->
      <g
        class="hatch-pile"
        role={interactive ? 'button' : 'img'}
        tabindex={interactive ? 0 : undefined}
        aria-label={hatchAria(r.restCount ?? 0, r.pctText ?? '')}
        on:mouseenter={() => emitInspect({ hatch: true, restCount: r.restCount ?? 0, pctText: r.pctText ?? '' })}
        on:mouseleave={() => emitInspect(null)}
        on:focus={() => emitInspect({ hatch: true, restCount: r.restCount ?? 0, pctText: r.pctText ?? '' })}
        on:blur={() => emitInspect(null)}
        on:keydown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            emitInspect({ hatch: true, restCount: r.restCount ?? 0, pctText: r.pctText ?? '' });
          }
        }}
      >
        <title>{hatchTitle(r.restCount ?? 0, r.pctText ?? '')}</title>
        <rect
          x={r.x + 1.5}
          y={r.y + 1.5}
          width={Math.max(0, r.w - 3)}
          height={Math.max(0, r.h - 3)}
          rx={Math.min(7, r.w / 5, r.h / 5)}
          fill={`url(#${vertical ? 'hatch-v' : 'hatch-h'})`}
          stroke="var(--hatch-stroke)"
          stroke-width="1.8"
          stroke-dasharray="5 4"
        />
        {#if r.w > 96 && r.h > 44}
          {@const label = fillCopy(COPY.depot.smallParcelsPile, { count: formatInt(r.restCount ?? 0) })}
          {@const pillW = Math.min(r.w - 16, Math.max(96, label.length * 6.9 + 26))}
          <g pointer-events="none">
            <rect
              x={r.x + r.w / 2 - pillW / 2}
              y={r.y + r.h / 2 - 14}
              width={pillW}
              height="28"
              rx="14"
              fill="var(--pile-pill-bg)"
              stroke="var(--pile-pill-border)"
              stroke-width="1.5"
            />
            <text
              x={r.x + r.w / 2}
              y={r.y + r.h / 2 + 4.5}
              text-anchor="middle"
              font-family="Figtree, sans-serif"
              font-weight="700"
              font-size={r.w > 170 ? 12.5 : 11}
              fill="var(--pile-pill-ink)"
            >{label}</text>
          </g>
        {/if}
      </g>
    {:else if r.parcel && r.tier}
      {@const p = r.parcel}
      {@const tier = r.tier}
      {@const shade = TIER_SHADES[tier]}
      {@const w = Math.max(0, r.w - 2.5)}
      {@const h = Math.max(0, r.h - 2.5)}
      {#if interactive}
        <a
          use:arrive
          class="parcel-link"
          href={`#/tx/${p.txid}`}
          aria-label={parcelAria(p, tier, r.pctText ?? '')}
          on:mouseenter={() => emitInspect({ txid: p.txid, pctText: r.pctText ?? '', rate: p.rate, tier, vsize: p.vsize })}
          on:mouseleave={() => emitInspect(null)}
          on:focus={() => emitInspect({ txid: p.txid, pctText: r.pctText ?? '', rate: p.rate, tier, vsize: p.vsize })}
          on:blur={() => emitInspect(null)}
        >
          <title>{`${parcelAria(p, tier, r.pctText ?? '')} · ${fillCopy(COPY.depot.shareOfTruck, { pct: r.pctText ?? '' })}`}</title>
          <rect
            class="parcel-rect"
            x={r.x + 1.25}
            y={r.y + 1.25}
            width={w}
            height={h}
            rx={Math.min(6, w / 4, h / 4)}
            fill={shade.fill}
            stroke={shade.edge}
            stroke-width={tier === 'rushed' ? 2 : 1.5}
          />
          {#if w > 14 && h > 14}
            <line
              x1={r.x + r.w / 2}
              y1={r.y + 2.5}
              x2={r.x + r.w / 2}
              y2={r.y + Math.min(11, r.h * 0.3)}
              stroke="rgba(255,253,248,0.7)"
              stroke-width="2.6"
              pointer-events="none"
            />
            <rect
              x={r.x + 3.5}
              y={r.y + 3.5}
              width={Math.min(10, w * 0.22)}
              height="2.5"
              rx="1.25"
              fill="rgba(255,253,248,0.45)"
              pointer-events="none"
            />
          {/if}
          {#if showParcelLabel(r) && tier !== 'rushed'}
            <text
              x={r.x + r.w / 2}
              y={r.y + r.h / 2 + 4}
              text-anchor="middle"
              font-family="JetBrains Mono, monospace"
              font-weight="700"
              font-size={r.w > 130 ? 12 : 10.5}
              fill="rgba(30,42,58,0.62)"
              pointer-events="none"
            >{r.pctText}</text>
          {/if}
          {#if showRushedTag(r)}
            <g pointer-events="none">
              <rect
                x={r.x + r.w / 2 - 25}
                y={r.y + r.h / 2 - 9.5}
                width="50"
                height="19"
                rx="5"
                fill="#C9372C"
              />
              <text
                x={r.x + r.w / 2}
                y={r.y + r.h / 2 + 3}
                text-anchor="middle"
                font-family="Figtree, sans-serif"
                font-weight="800"
                font-size="10"
                letter-spacing="0.4"
                fill="#FFFFFF"
              >{COPY.depot.tierNames.rushed.toUpperCase()}</text>
            </g>
          {/if}
        </a>
      {:else}
        <g use:arrive>
          <title>{parcelAria(p, tier, r.pctText ?? '')}</title>
          <rect
            class="parcel-rect"
            x={r.x + 1.25}
            y={r.y + 1.25}
            width={w}
            height={h}
            rx={Math.min(6, w / 4, h / 4)}
            fill={shade.fill}
            stroke={shade.edge}
            stroke-width={tier === 'rushed' ? 2 : 1.5}
          />
        </g>
      {/if}
    {/if}
  {/each}
  </g>
</svg>

<style>
  .truck-svg {
    --zenith: #c5e3eb;
    --horizon: #ffefcc;
    --ridge: #b8ccbf;
    --hill: #90b5a1;
    --field: #709784;
    --pine: #416c65;
    --hatch-bg: #efe5d1;
    --hatch-line: #cbb996;
    --hatch-stroke: #a89b84;
    --pile-pill-bg: #fffdf8;
    --pile-pill-border: #c9b994;
    --pile-pill-ink: #4a4132;
    overflow: hidden;
    border-radius: 14px;
  }
  .truck-svg.sunset {
    --zenith: #bc8ea7;
    --horizon: #ffbe72;
    --ridge: #bd7977;
    --hill: #876578;
    --field: #61576a;
    --pine: #413e57;
    --road-hi: #ebc099;
    --road-lo: #c39280;
    --line-strong: #89615a;
  }
  .truck-svg.night {
    --zenith: #12203e;
    --horizon: #566789;
    --ridge: #435778;
    --hill: #324768;
    --field: #263953;
    --pine: #192c44;
    --road-hi: #40506a;
    --road-lo: #263349;
    --line-strong: #77869a;
    --hatch-bg: #e7d9bf;
    --hatch-line: #bea67f;
    --hatch-stroke: #8e7a5b;
    --pile-pill-bg: #1e2d40;
    --pile-pill-border: #566e87;
    --pile-pill-ink: #fff4da;
  }
  .portrait-cab rect,
  .portrait-cab line {
    stroke: #1e2d40;
  }
  .truck-svg text {
    user-select: none;
  }
  @media (prefers-reduced-motion: no-preference) {
    .night-stars {
      animation: star-twinkle 4.2s ease-in-out infinite;
    }
    .truck-anim.idle {
      animation: engine-hum 3.4s ease-in-out infinite;
    }
  }
  @keyframes star-twinkle {
    0%, 100% { opacity: 0.95; }
    50% { opacity: 0.45; }
  }
  @keyframes engine-hum {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-0.8px); }
  }
</style>
