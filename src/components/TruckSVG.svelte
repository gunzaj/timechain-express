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

  function showParcelLabel(r: DrawRect): boolean {
    return r.w >= 84 && r.h >= 46;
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
    <pattern id={vertical ? 'hatch-v' : 'hatch-h'} width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="11" height="11" fill="#EFE5D1" />
      <line x1="0" y1="0" x2="0" y2="11" stroke="#CBB996" stroke-width="2.2" />
    </pattern>
    <linearGradient id={vertical ? 'cargo-v' : 'cargo-h'} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FBF1DE" />
      <stop offset="1" stop-color="#F0E1C5" />
    </linearGradient>
    <linearGradient id={vertical ? 'cab-v' : 'cab-h'} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F8D169" />
      <stop offset="1" stop-color="#EDB93F" />
    </linearGradient>
    <linearGradient id={vertical ? 'glass-v' : 'glass-h'} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#E4F4FC" />
      <stop offset="0.55" stop-color="#C5E6F6" />
      <stop offset="1" stop-color="#B2DAF0" />
    </linearGradient>
    <linearGradient id={vertical ? 'road-v' : 'road-h'} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F6EFE1" />
      <stop offset="1" stop-color="#EDE2CE" />
    </linearGradient>
  </defs>

  {#if !vertical}
    <!-- ground and backdrop -->
    <g aria-hidden="true">
      <ellipse cx="560" cy="332" rx="320" ry="13" fill="#1E2A3A" opacity="0.07" />
      <rect x="4" y="314" width="892" height="34" rx="17" fill="url(#road-h)" />
      <line x1="34" y1="331" x2="866" y2="331" stroke="#C9B994" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="22 20" opacity="0.8" />
    </g>

    <!-- depot building on the left -->
    <g aria-hidden="true">
      <!-- parcel stack beside the depot -->
      <rect x="126" y="270" width="34" height="30" rx="4" fill="#E9D1A8" stroke="#B98D52" stroke-width="3" />
      <line x1="143" y1="272" x2="143" y2="286" stroke="#FFFDF8" stroke-width="3" opacity="0.7" />
      <rect x="130" y="244" width="26" height="24" rx="4" fill="#F3E6CF" stroke="#B98D52" stroke-width="3" />
      <!-- building -->
      <rect x="20" y="116" width="114" height="146" rx="9" fill="#F8EEDB" stroke="#B98D52" stroke-width="4.5" />
      <path d="M10 120L77 74l67 46z" fill="#E3C79B" stroke="#B98D52" stroke-width="4.5" stroke-linejoin="round" />
      <path d="M28 116L77 84l49 32z" fill="#F3E6CF" opacity="0.7" />
      <rect x="42" y="160" width="46" height="102" rx="5" fill="#E9C98F" stroke="#AE7D3E" stroke-width="3.5" />
      <line x1="46" y1="180" x2="84" y2="180" stroke="#C79A58" stroke-width="2.5" />
      <line x1="46" y1="200" x2="84" y2="200" stroke="#C79A58" stroke-width="2.5" />
      <line x1="46" y1="220" x2="84" y2="220" stroke="#C79A58" stroke-width="2.5" />
      <line x1="46" y1="240" x2="84" y2="240" stroke="#C79A58" stroke-width="2.5" />
      <rect x="96" y="168" width="26" height="26" rx="4" fill="#CBE7F5" stroke="#B98D52" stroke-width="3" />
      <line x1="109" y1="168" x2="109" y2="194" stroke="#B98D52" stroke-width="2.5" />
      <rect x="43" y="96" width="68" height="24" rx="6" fill="#1E2A3A" />
      <text x="77" y="112.5" text-anchor="middle" font-family="Bricolage Grotesque, sans-serif" font-weight="700" font-size="13" letter-spacing="1" fill="#FBF7EF">{COPY.truck.svgDepotLabel}</text>
      <line x1="6" y1="314" x2="894" y2="314" stroke="#C9B994" stroke-width="3" opacity="0.5" />
      <!-- motion streaks behind truck -->
      <g class="speed-lines" stroke="#C9A56E" stroke-width="5" stroke-linecap="round" opacity="0.7">
        <line x1="148" y1="128" x2="186" y2="128" />
        <line x1="160" y1="170" x2="188" y2="170" />
        <line x1="148" y1="212" x2="186" y2="212" />
      </g>
    </g>

    <!-- soft idle puffs at the tailpipe while the truck waits -->
    <g class="idle-puffs" aria-hidden="true">
      <circle class="idle-puff" cx="178" cy="292" r="6.5" fill="#1E2A3A" />
      <circle class="idle-puff" cx="166" cy="282" r="5" fill="#1E2A3A" />
      <circle class="idle-puff" cx="155" cy="272" r="3.8" fill="#1E2A3A" />
    </g>

    <!-- cargo box shadow + body -->
    <rect x="194" y="44" width="526" height="266" rx="20" fill="#1E2A3A" opacity="0.08" />
    <rect x="194" y="36" width="524" height="260" rx="18" fill="#E3C79B" stroke="#B98D52" stroke-width="7" />
    <rect x="183" y="70" width="10" height="26" rx="5" fill="#C9372C" />
    <rect x="183" y="236" width="10" height="26" rx="5" fill="#C9372C" />
    <rect x="206" y="48" width="500" height="236" rx="9" fill="url(#cargo-h)" stroke="#C9A56E" stroke-width="3" />
    <!-- inner soft shading along top and sides -->
    <path d="M215 52h482a5 5 0 015 5v8H210v-8a5 5 0 015-5z" fill="#1E2A3A" opacity="0.06" />
    <line x1="206" y1="283" x2="706" y2="283" stroke="#E2D2B5" stroke-width="2" opacity="0.9" />
    <g fill="#B98D52" aria-hidden="true">
      <circle cx="203" cy="45" r="2.6" />
      <circle cx="203" cy="288" r="2.6" />
      <circle cx="710" cy="45" r="2.6" />
      <circle cx="710" cy="288" r="2.6" />
    </g>

    <!-- cab -->
    <g aria-hidden="true">
      <path d="M734 300V138q0-38 38-42h62q30 2 50 32l42 66q9 15 9 34v72z" fill="url(#cab-h)" stroke="#B98A2A" stroke-width="7" stroke-linejoin="round" />
      <path d="M737 144q0-34 35-38h60q27 2 45 29l38 59h-178z" fill="#F8D169" opacity="0.5" />
      <!-- roof light bar -->
      <rect x="782" y="92" width="52" height="9" rx="4.5" fill="#F9E39B" stroke="#B98A2A" stroke-width="3" />
      <!-- windshield -->
      <path d="M772 128h54q16 0 27 18l25 40h-106z" fill="url(#glass-h)" stroke="#B98A2A" stroke-width="5" stroke-linejoin="round" />
      <path d="M782 134h34l-16 44h-28z" fill="#FFFFFF" opacity="0.35" />
      <!-- door seam and handle -->
      <line x1="762" y1="142" x2="762" y2="294" stroke="#B98A2A" stroke-width="4" />
      <rect x="790" y="212" width="38" height="11" rx="5.5" fill="#1E2A3A" />
      <rect x="802" y="156" width="16" height="10" rx="3" fill="#B98A2A" opacity="0.5" />
      <!-- side mirror -->
      <path d="M748 148l-14 6v14l14 4z" fill="#F2C14E" stroke="#B98A2A" stroke-width="4" stroke-linejoin="round" />
      <!-- front bumper and headlight -->
      <path d="M866 300v-26q0-8 8-8h18v34z" fill="#D7DEE6" stroke="#8D99A6" stroke-width="3.5" />
      <circle cx="910" cy="262" r="12" fill="#FFF3C4" stroke="#B98A2A" stroke-width="4" />
      <circle cx="910" cy="262" r="4.5" fill="#FFFFFF" />
      <!-- wheel wells -->
      <path d="M232 300a48 48 0 0196 0z" fill="#26313F" opacity="0.18" />
      <path d="M722 300a48 48 0 0196 0z" fill="#26313F" opacity="0.18" />
    </g>
    <!-- wheels -->
    <g class="wheel">
      <circle cx="280" cy="300" r="40" fill="#26313F" />
      <circle cx="280" cy="300" r="31" fill="none" stroke="#3D4A5A" stroke-width="3" />
      <circle cx="280" cy="300" r="17" fill="#F4EDDF" />
      <circle cx="280" cy="300" r="6.5" fill="#26313F" />
    </g>
    <g class="wheel">
      <circle cx="770" cy="300" r="40" fill="#26313F" />
      <circle cx="770" cy="300" r="31" fill="none" stroke="#3D4A5A" stroke-width="3" />
      <circle cx="770" cy="300" r="17" fill="#F4EDDF" />
      <circle cx="770" cy="300" r="6.5" fill="#26313F" />
    </g>
  {:else}
    <!-- road behind the top-down truck -->
    <g aria-hidden="true">
      <rect x="0" y="0" width="360" height="640" fill="url(#road-v)" opacity="0.55" />
      <line x1="10" y1="20" x2="10" y2="620" stroke="#C9B994" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="20 18" opacity="0.75" />
      <line x1="350" y1="20" x2="350" y2="620" stroke="#C9B994" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="20 18" opacity="0.75" />
      <ellipse cx="180" cy="624" rx="170" ry="10" fill="#1E2A3A" opacity="0.07" />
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
    <g aria-hidden="true">
      <!-- headlights -->
      <rect x="52" y="42" width="24" height="9" rx="4.5" fill="#FFF3C4" stroke="#B98A2A" stroke-width="3" />
      <rect x="284" y="42" width="24" height="9" rx="4.5" fill="#FFF3C4" stroke="#B98A2A" stroke-width="3" />
      <!-- side mirrors -->
      <rect x="34" y="86" width="18" height="26" rx="7" fill="#F2C14E" stroke="#B98A2A" stroke-width="3.5" />
      <rect x="308" y="86" width="18" height="26" rx="7" fill="#F2C14E" stroke="#B98A2A" stroke-width="3.5" />
      <!-- cab body -->
      <path d="M64 66q0-22 22-24h188q22 2 22 24v78q0 12-12 12H76q-12 0-12-12z" fill="url(#cab-v)" stroke="#B98A2A" stroke-width="6" stroke-linejoin="round" />
      <!-- windshield -->
      <path d="M90 52h180q12 2 12 14v34q0 8-8 8H86q-8 0-8-8V66q0-12 12-14z" fill="url(#glass-v)" stroke="#B98A2A" stroke-width="4" />
      <path d="M104 58h62l-22 44H86V70z" fill="#FFFFFF" opacity="0.35" />
      <line x1="180" y1="52" x2="180" y2="108" stroke="#B98A2A" stroke-width="3" />
      <!-- hood details / wipers -->
      <line x1="126" y1="120" x2="158" y2="132" stroke="#B98A2A" stroke-width="3.5" stroke-linecap="round" />
      <line x1="234" y1="120" x2="202" y2="132" stroke="#B98A2A" stroke-width="3.5" stroke-linecap="round" />
      <rect x="166" y="130" width="28" height="10" rx="5" fill="#1E2A3A" opacity="0.8" />
    </g>
    <!-- cargo box -->
    <rect x="22" y="170" width="316" height="462" rx="16" fill="#1E2A3A" opacity="0.08" />
    <rect x="22" y="164" width="316" height="460" rx="16" fill="#E3C79B" stroke="#B98D52" stroke-width="7" />
    <rect x="34" y="178" width="292" height="432" rx="8" fill="url(#cargo-v)" stroke="#C9A56E" stroke-width="3" />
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
      <g
        class="hatch-pile"
        role="img"
        aria-label={hatchAria(r.restCount ?? 0, r.pctText ?? '')}
      >
        <title>{hatchTitle(r.restCount ?? 0, r.pctText ?? '')}</title>
        <rect
          x={r.x + 1.5}
          y={r.y + 1.5}
          width={Math.max(0, r.w - 3)}
          height={Math.max(0, r.h - 3)}
          rx={Math.min(7, r.w / 5, r.h / 5)}
          fill={`url(#${vertical ? 'hatch-v' : 'hatch-h'})`}
          stroke="#A89B84"
          stroke-width="1.8"
          stroke-dasharray="5 4"
        />
        {#if r.w > 96 && r.h > 44}
          {@const label = fillCopy(COPY.depot.smallParcelsPile, { count: r.restCount ?? 0 })}
          {@const pillW = Math.min(r.w - 16, Math.max(96, label.length * 6.9 + 26))}
          <g pointer-events="none">
            <rect
              x={r.x + r.w / 2 - pillW / 2}
              y={r.y + r.h / 2 - 14}
              width={pillW}
              height="28"
              rx="14"
              fill="#FFFDF8"
              stroke="#C9B994"
              stroke-width="1.5"
            />
            <text
              x={r.x + r.w / 2}
              y={r.y + r.h / 2 + 4.5}
              text-anchor="middle"
              font-family="Figtree, sans-serif"
              font-weight="700"
              font-size={r.w > 170 ? 12.5 : 11}
              fill="#4A4132"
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
            >{r.pctText}%</text>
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
        <g>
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

  <!-- truck outline on top for hatching edge clarity -->
  {#if !vertical}
    <rect x="194" y="36" width="524" height="260" rx="18" fill="none" stroke="#B98D52" stroke-width="7" pointer-events="none" />
    <rect x="203" y="102" width="7" height="88" rx="3.5" fill="#FFFDF8" opacity="0.25" pointer-events="none" />
  {:else}
    <rect x="22" y="164" width="316" height="460" rx="16" fill="none" stroke="#B98D52" stroke-width="7" pointer-events="none" />
  {/if}
</svg>

<style>
  /* tiny utility so the SVG keeps crisp edges on every screen */
  .truck-svg text {
    user-select: none;
  }
</style>
