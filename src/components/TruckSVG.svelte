<script lang="ts">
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
  export let interactive = true;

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
  $: cargo = vertical ? { x: 34, y: 178, w: 292, h: 432 } : { x: 206, y: 48, w: 500, h: 236 };
  $: capacityRatio = Math.max(0, Math.min(1, (blockVSize || 0) / BLOCK_CAPACITY_VB));
  $: fillPct = formatPercent(capacityRatio, capacityRatio < 0.1 ? 1 : 0);

  $: built = buildRects(parcels, nTx, blockVSize, maxParcels, cargo);

  function buildRects(
    parcels: TruckParcel[],
    nTx: number,
    blockVSize: number,
    maxParcels: number,
    cargo: { x: number; y: number; w: number; h: number },
  ): DrawRect[] {
    const list = [...parcels].filter((p) => p && p.txid && Number.isFinite(p.vsize) && p.vsize > 0);
    const totalKnownV = list.reduce((s, p) => s + p.vsize, 0);
    const knownCount = list.length;
    const totalVs = Math.max(blockVSize || 0, totalKnownV);
    const totalCount = Math.max(nTx || 0, knownCount);
    const restVs = Math.max(0, totalVs - totalKnownV);
    const restCount = Math.max(0, totalCount - knownCount);

    const sorted = [...list].sort((a, b) => b.vsize - a.vsize || a.txid.localeCompare(b.txid));
    const drawn = sorted.slice(0, maxParcels);
    const dropped = sorted.slice(maxParcels);
    const droppedVs = dropped.reduce((s, p) => s + p.vsize, 0);

    const restAllVs = restVs + droppedVs;
    const restAllCount = restCount + dropped.length;

    const values: number[] = drawn.map((p) => p.vsize);
    const hatchIndex = restAllCount > 0 && restAllVs > 0 ? values.length : -1;
    if (hatchIndex >= 0) values.push(restAllVs);

    const share = Math.max(0, Math.min(1, totalVs / BLOCK_CAPACITY_VB));
    const regionH = cargo.h * Math.max(share, 0.001);
    const regionY = cargo.y + (cargo.h - regionH);
    const rects = squarify(values, cargo.x, regionY, cargo.w, regionH);

    const out: DrawRect[] = [];
    for (let i = 0; i < drawn.length; i += 1) {
      const r = rects[i];
      if (!r || r.w <= 0 || r.h <= 0) continue;
      const p = drawn[i];
      const tier = tierFor(p.rate, marketM);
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
    return fillCopy(COPY.depot.hatchedAria, { count, pct });
  }

  function hatchTitle(count: number, pct: string): string {
    return `${fillCopy(COPY.depot.smallParcelsPile, { count })} · ${fillCopy(COPY.depot.shareOfTruck, { pct })}`;
  }

  function showRushedTag(r: DrawRect): boolean {
    if (!r.tier || r.tier !== 'rushed') return false;
    return r.w >= 58 && r.h >= 26;
  }
</script>

<svg
  class="truck-svg"
  viewBox="0 0 {vbW} {vbH}"
  role="img"
  aria-label={ariaLabel}
  preserveAspectRatio="xMidYMid meet"
>
  <defs>
    <pattern id={vertical ? 'hatch-v' : 'hatch-h'} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="10" height="10" fill="#E7DFD0" />
      <line x1="0" y1="0" x2="0" y2="10" stroke="#9C917C" stroke-width="3" />
    </pattern>
  </defs>

  {#if !vertical}
    <!-- depot building on the left -->
    <g aria-hidden="true">
      <rect x="18" y="112" width="118" height="128" rx="8" fill="#F3E6CF" stroke="#B98D52" stroke-width="4" />
      <path d="M10 114L77 72l67 42z" fill="#E3C79B" stroke="#B98D52" stroke-width="4" stroke-linejoin="round" />
      <rect x="42" y="158" width="44" height="82" rx="5" fill="#D6A965" stroke="#AE7D3E" stroke-width="3" />
      <rect x="52" y="96" width="50" height="20" rx="5" fill="#1E2A3A" />
      <text x="77" y="110.5" text-anchor="middle" font-family="Bricolage Grotesque, sans-serif" font-weight="700" font-size="12" fill="#FBF7EF">{COPY.truck.svgDepotLabel}</text>
      <line x1="6" y1="318" x2="894" y2="318" stroke="#DCCFB8" stroke-width="5" stroke-linecap="round" />
      <!-- motion streaks behind truck -->
      <g stroke="#C9A56E" stroke-width="5" stroke-linecap="round" opacity="0.75">
        <line x1="146" y1="110" x2="186" y2="110" />
        <line x1="156" y1="150" x2="188" y2="150" />
        <line x1="146" y1="190" x2="186" y2="190" />
      </g>
    </g>
    <!-- cargo box -->
    <rect x="194" y="36" width="524" height="260" rx="18" fill="#E3C79B" stroke="#B98D52" stroke-width="7" />
    <rect x="206" y="48" width="500" height="236" rx="9" fill="#F3E6CF" stroke="#C9A56E" stroke-width="3" />
    <!-- cab -->
    <g aria-hidden="true">
      <path d="M734 296V130q0-34 36-38h58q26 2 44 28l40 62q8 13 8 30v84z" fill="#F2C14E" stroke="#B98A2A" stroke-width="7" stroke-linejoin="round" />
      <path d="M772 128h50q14 0 24 16l26 42h-100z" fill="#CBE7F5" stroke="#B98A2A" stroke-width="5" stroke-linejoin="round" />
      <line x1="762" y1="140" x2="762" y2="292" stroke="#B98A2A" stroke-width="4" />
      <rect x="812" y="212" width="36" height="11" rx="5" fill="#1E2A3A" />
      <circle cx="912" cy="262" r="12" fill="#FFF3C4" stroke="#B98A2A" stroke-width="4" />
      <circle cx="280" cy="300" r="38" fill="#26313F" />
      <circle cx="280" cy="300" r="16" fill="#F4EDDF" />
      <circle cx="280" cy="300" r="6" fill="#26313F" />
      <circle cx="770" cy="300" r="38" fill="#26313F" />
      <circle cx="770" cy="300" r="16" fill="#F4EDDF" />
      <circle cx="770" cy="300" r="6" fill="#26313F" />
    </g>
  {:else}
    <g aria-hidden="true">
      <!-- cab at top -->
      <path d="M64 152V76q0-26 26-32h180q26 6 26 32v76z" fill="#F2C14E" stroke="#B98A2A" stroke-width="6" stroke-linejoin="round" />
      <path d="M92 64h176q12 4 12 22v34H92V78q0-10 0-14z" fill="#CBE7F5" stroke="#B98A2A" stroke-width="4" />
      <line x1="180" y1="64" x2="180" y2="152" stroke="#B98A2A" stroke-width="3" />
      <circle cx="46" cy="116" r="18" fill="#26313F" />
      <circle cx="46" cy="116" r="7" fill="#F4EDDF" />
      <circle cx="314" cy="116" r="18" fill="#26313F" />
      <circle cx="314" cy="116" r="7" fill="#F4EDDF" />
      <path d="M330 132l16 18v18l-22-8z" fill="#FFF3C4" stroke="#B98A2A" stroke-width="3" />
      <!-- motion streaks above (truck drives up) -->
      <g stroke="#C9A56E" stroke-width="4" stroke-linecap="round" opacity="0.75">
        <line x1="110" y1="4" x2="110" y2="24" />
        <line x1="150" y1="10" x2="150" y2="24" />
        <line x1="192" y1="2" x2="192" y2="24" />
      </g>
    </g>
    <!-- cargo box -->
    <rect x="22" y="164" width="316" height="460" rx="16" fill="#E3C79B" stroke="#B98D52" stroke-width="7" />
    <rect x="34" y="178" width="292" height="432" rx="8" fill="#F3E6CF" stroke="#C9A56E" stroke-width="3" />
    {#if capacityRatio < 0.02}
      <text x="180" y="400" text-anchor="middle" font-family="Figtree, sans-serif" font-size="15" fill="#6B5A3E">…</text>
    {/if}
  {/if}

  <!-- parcels -->
  {#each built as r, i (r.parcel ? r.parcel.txid : `hatch-${i}`)}
    {#if r.hatch}
      <g
        class="hatch-pile"
        role="img"
        aria-label={hatchAria(r.restCount ?? 0, r.pctText ?? '')}
      >
        <title>{hatchTitle(r.restCount ?? 0, r.pctText ?? '')}</title>
        <rect
          x={r.x + 1}
          y={r.y + 1}
          width={Math.max(0, r.w - 2)}
          height={Math.max(0, r.h - 2)}
          rx="3"
          fill={`url(#${vertical ? 'hatch-v' : 'hatch-h'})`}
          stroke="#8C8270"
          stroke-width="1.5"
          stroke-dasharray="4 3"
        />
        {#if r.w > 78 && r.h > 30}
          <text
            x={r.x + r.w / 2}
            y={r.y + r.h / 2 + 4}
            text-anchor="middle"
            font-family="Figtree, sans-serif"
            font-weight="700"
            font-size={r.w > 150 ? 13 : 11}
            fill="#3E382C"
            pointer-events="none"
          >{fillCopy(COPY.depot.smallParcelsPile, { count: r.restCount ?? 0 })}</text>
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
          class="parcel-link"
          href={`#/tx/${p.txid}`}
          aria-label={parcelAria(p, tier, r.pctText ?? '')}
        >
          <title>{`${parcelAria(p, tier, r.pctText ?? '')} · ${fillCopy(COPY.depot.shareOfTruck, { pct: r.pctText ?? '' })}`}</title>
          <rect
            class="parcel-rect"
            x={r.x + 1.25}
            y={r.y + 1.25}
            width={w}
            height={h}
            rx={Math.min(5, w / 4, h / 4)}
            fill={shade.fill}
            stroke={shade.edge}
            stroke-width={tier === 'rushed' ? 1.8 : 1.3}
          />
          {#if w > 14 && h > 14}
            <line
              x1={r.x + r.w / 2}
              y1={r.y + 2}
              x2={r.x + r.w / 2}
              y2={r.y + Math.min(10, r.h * 0.3)}
              stroke="rgba(255,253,248,0.65)"
              stroke-width="2.4"
              pointer-events="none"
            />
          {/if}
          {#if showRushedTag(r)}
            <g pointer-events="none">
              <rect
                x={r.x + r.w / 2 - 24}
                y={r.y + r.h / 2 - 9}
                width="48"
                height="17"
                rx="4"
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
        <g>
          <title>{parcelAria(p, tier, r.pctText ?? '')}</title>
          <rect
            class="parcel-rect"
            x={r.x + 1.25}
            y={r.y + 1.25}
            width={w}
            height={h}
            rx={Math.min(5, w / 4, h / 4)}
            fill={shade.fill}
            stroke={shade.edge}
            stroke-width={tier === 'rushed' ? 1.8 : 1.3}
          />
        </g>
      {/if}
    {/if}
  {/each}

  <!-- truck outline on top for hatching edge clarity -->
  {#if !vertical}
    <rect x="194" y="36" width="524" height="260" rx="18" fill="none" stroke="#B98D52" stroke-width="7" pointer-events="none" />
  {:else}
    <rect x="22" y="164" width="316" height="460" rx="16" fill="none" stroke="#B98D52" stroke-width="7" pointer-events="none" />
  {/if}
</svg>
