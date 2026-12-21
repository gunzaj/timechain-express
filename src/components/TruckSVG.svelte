<script context="module" lang="ts">
  export interface InspectedParcel {
    hatch?: boolean;
    txid?: string;
    pctText: string;
    rate?: number;
    tier?: Tier;
    vsize?: number;
    restCount?: number;
  }
</script>

<script lang="ts">
  import { COPY, fillCopy } from '../lib/copy';
  import { BLOCK_CAPACITY_VB, type Tier } from '../lib/config';
  import { formatInt, formatPercent, formatRate } from '../lib/format';
  import { tierFor } from '../lib/market';
  import { ROAD } from '../lib/roadCopy';
  import { packTruck, type TruckParcel } from '../lib/truck';

  export let parcels: TruckParcel[] = [];
  export let nTx = 0;
  export let blockVSize = 0;
  export let marketM = 2;
  export let maxParcels = 110;
  export let vertical = false;
  export let ariaLabel = '';
  export let plate = '';
  export let interactive = true;
  export let loading = false;
  export let selectedTxid: string | null = null;
  export let activeTier: Tier | null = null;
  export let onselect: ((txid: string) => void) | undefined = undefined;
  export let oninspect: ((info: InspectedParcel | null) => void) | undefined = undefined;

  let tooltip = '';
  const fills = { cheap: 'var(--tier-economy)', normal: 'var(--tier-normal)', rushed: 'var(--tier-rushed)' };
  $: boxes = packTruck(parcels, nTx, blockVSize, vertical ? Math.min(48, maxParcels) : maxParcels);
  $: selected = boxes.find(b => b.parcel?.txid === selectedTxid);

  function inspect(info: InspectedParcel | null, label = '') {
    if (!interactive) return;
    tooltip = label;
    oninspect?.(info);
  }
</script>

<div class="vehicle">
  <svg class="truck-svg" viewBox="0 0 560 236" role={interactive ? 'group' : 'img'} aria-label={ariaLabel}
    stroke="var(--ink)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <defs>
      <pattern id="kraft-lines" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(38)">
        <path d="M0 0H8V8H0Z" fill="var(--tier-bundled)" stroke="none"/>
        <path d="M0 0V8" stroke="var(--rule-strong)" />
      </pattern>
      <linearGradient id="courier-paint" x2="0" y2="1">
        <stop stop-color="var(--orange-light)" />
        <stop offset="1" stop-color="var(--orange)" />
      </linearGradient>
    </defs>
    <g aria-hidden="true">
      <ellipse cx="280" cy="230" rx="273" ry="6" stroke="none" fill="var(--rule)"/>
      <path d="M13 178H532V201H13Z" fill="var(--ink-soft)"/>
      <path d="M12 184H403V195H12Q5 195 5 189Q5 184 12 184Z" fill="var(--road-edge)" />
      <path d="M204 193h97v14h-97z" fill="var(--paper-deep)"/>
      <path d="M14 4H400Q410 4 410 14V180H5V14Q5 4 14 4Z" fill="var(--orange)" />
      <path d="M14 14H400V170H14Z" fill="var(--tier-bundled)"/>
      <path d="M20 9H394" stroke="var(--sun)" />
      <path d="M4 154H11V173H4Z" fill="var(--tier-rushed)" />
      {#each [23, 130, 237, 344] as x}
        <path d="M{x} 189h31" stroke="var(--paper-white)" stroke-width="5"/>
      {/each}
      <path fill="url(#courier-paint)" d="M418 193V65Q418 42 437 42H477Q494 42 501 59L520 106L540 112Q551 116 551 130V193Z" />
      <path d="M425 56Q427 48 440 48H477" stroke="var(--sun)" fill="none" stroke-width="4"/>
      <g class="sparkles" fill="var(--sun)">
        {#each [[447, 22], [474, 12], [501, 28]] as [x, y]}
          <path d="M{x} {y - 11}l3 8 7 3-7 3-3 8-3-8-7-3 7-3Z"/>
        {/each}
      </g>
      <path d="M429 105V68Q429 58 438 58H477Q485 58 490 69L505 105Z" fill="var(--paper-card)"/>
      <path d="M436 99L457 64H467L446 99ZM451 99L472 64H477L456 99Z" stroke="none" fill="var(--hill-far)"/>
      <path d="M478 58L489 105M496 99L516 93" fill="none"/>
      <path d="M512 82Q524 78 524 85V99Q524 105 512 103Z" fill="var(--ink-soft)"/>
      <path d="M419 115H544L550 123H419Z" fill="var(--paper-card)" stroke="none"/>
      <path d="M429 111V174H454M505 111V163M435 132H445" fill="none" />
      <path d="M525 137H551M525 143H551M525 149H551" stroke-width="3"/>
      <path d="M537 159H552V174H537Q529 174 529 166Q529 159 537 159Z" fill="var(--sun)"/>
      <path d="M520 182H555V196H520Z" fill="var(--paper-deep)"/>
      <path d="M440 191A41 41 0 0 1 519 191Z" fill="var(--ink-soft)"/>
      {#if plate}
        <text x="470" y="149" font-size="12" font-weight="700">{plate}</text>
      {:else}
        <path d="M455 138H492L482 152H447Z" fill="var(--paper-card)" stroke="none"/>
        <path d="M451 145H478L473 152" stroke="var(--orange)" fill="none" stroke-width="3"/>
      {/if}
      {#each [68, 138, 480] as x}
        <g transform="translate({x} 201)">
          <circle r="30" fill="var(--ink)"/>
          <circle r="25" fill="none" stroke="var(--ink-soft)"/>
          <circle r="18" fill="var(--paper-card)"/>
          <circle class="wheel" r="12" fill="none" stroke-dasharray="1 8.425" stroke-width="3"/>
          <circle r="6" fill="var(--orange-light)"/>
        </g>
      {/each}
    </g>

    {#each boxes as box (box.parcel?.txid ?? 'bundle')}
      {@const p = box.parcel}
      {@const pctText = formatPercent(box.vsize / BLOCK_CAPACITY_VB, box.vsize < 1000 ? 2 : 1)}
      {#if p}
        {@const tier = tierFor(p.rate, marketM)}
        {@const label = fillCopy(ROAD.tooltip, { size: formatInt(p.vsize), rate: formatRate(p.rate), tier: ROAD.tiers[tier] })}
        {@const show = () => inspect({ ...p, tier, pctText }, label)}
        <a class="parcel-link" class:dim={activeTier && tier !== activeTier} class:match={tier === activeTier}
          href={interactive ? `#/tx/${p.txid}` : undefined}
          aria-label={`${fillCopy(COPY.depot.parcelAria, { id: p.txid.slice(0, 8), pct: pctText, tier: ROAD.tiers[tier] })}, ${label}`}
          aria-current={p.txid === selectedTxid ? 'true' : undefined}
          onmouseenter={show} onfocus={show} onmouseleave={() => inspect(null)} onblur={() => inspect(null)}
          onclick={(event) => {
            if (onselect && interactive && !event.metaKey && !event.ctrlKey) {
              event.preventDefault();
              onselect(p.txid);
            }
          }}>
          <rect class="parcel-rect" x={box.x} y={box.y} width={box.w} height={box.h} fill={fills[tier]}/>
          {#if box.w > 20 && box.h > 15}
            <path d="M{box.x + box.w / 2} {box.y + 1}v{box.h - 2}" stroke="var(--paper-white)" opacity=".42" stroke-width={Math.min(10, box.w / 5)}/>
            <path d="M{box.x + 2} {box.y + 3}h{box.w - 4}" stroke="var(--paper-white)" opacity=".35" />
            {#if box.w > 40 && box.h > 30}
              <path d="M{box.x + 5} {box.y + box.h - 14}h12v9h-12Z" stroke-width="1" fill="var(--paper-card)"/>
            {/if}
          {/if}
        </a>
      {:else}
        {@const label = fillCopy(COPY.depot.hatchedAria, { count: formatInt(box.count), pct: pctText })}
        {@const show = () => inspect({ hatch: true, restCount: box.count, pctText }, label)}
        <g class="hatch-pile" class:dim={activeTier} role="img" aria-label={label}
          onmouseenter={show} onmouseleave={() => inspect(null)}>
          <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="url(#kraft-lines)" stroke-width="1"/>
          <g transform="translate({box.x + box.w / 2} {box.y + box.h / 2}) scale({Math.min(1.2, box.w / 101, box.h / 52)})">
            <path d="M-47 -22H47V22H-47Z" fill="var(--paper-card)" stroke-width="1.3"/>
            <text y="-2" font-size="16" font-weight="700">{formatInt(box.count)}</text>
            <text y="14" font-size="13" font-weight="600">{box.count === 1 ? ROAD.single : ROAD.small}</text>
          </g>
        </g>
      {/if}
    {:else}
      <text x="207" y="96" font-size="19" font-weight="700">
        {loading ? ROAD.loading : nTx === 1 ? ROAD.coinbase : ROAD.unavailable}
      </text>
    {/each}
    {#if selected}
      <g pointer-events="none" fill="none" aria-hidden="true">
        <path d="M{selected.x} {selected.y}h{selected.w}v{selected.h}h{-selected.w}Z" stroke-width="5"/>
        <path d="M{selected.x} {selected.y}h{selected.w}v{selected.h}h{-selected.w}Z" stroke="var(--paper-white)" stroke-width="2"/>
      </g>
    {/if}
  </svg>
  {#if tooltip}
    <span class="tooltip" aria-hidden="true">{tooltip}</span>
  {/if}
</div>

<style>
  .vehicle { position:relative; width:100%; }
  .sparkles { display:none; }
  :global(.truck-scene.gold) .sparkles { display:inline; }
  @media (prefers-reduced-motion:no-preference) {
    :global(.truck-scene.gold) .sparkles path {
      transform-box:fill-box; transform-origin:center; animation:shine .6s ease-out backwards;
    }
    .sparkles path:nth-child(2) { animation-delay:.12s; }
    .sparkles path:nth-child(3) { animation-delay:.24s; }
    :global(.truck-anim:is(.leaving,.entering)) .wheel {
      transform-box:fill-box; transform-origin:center; animation:spin-wheel .55s linear infinite;
    }
  }
  @keyframes spin-wheel { to { transform:rotate(360deg); } }
  @keyframes shine { from { transform:scale(0) rotate(-90deg); } 70% { transform:scale(1.25); } }
  svg.truck-svg { display:block; width:100%; height:auto; filter:none; }
  text { stroke:none; fill:var(--ink); text-anchor:middle; }
  .dim { opacity:.22; }
  .parcel-rect { stroke-width:1; vector-effect:non-scaling-stroke; }
  .match .parcel-rect { stroke-width:1.8; }
  .parcel-link path, .tooltip { pointer-events:none; }
  .truck-svg .parcel-link:is(:hover,:focus-visible) .parcel-rect {
    stroke:var(--ink); stroke-width:3; filter:brightness(1.12);
  }
  .truck-svg .parcel-link:is(:hover,:focus-visible) { opacity:1; }
  .truck-svg .hatch-pile { cursor:help; }
  .tooltip {
    position:absolute; left:50%; bottom:100%; transform:translateX(-50%); z-index:1;
    white-space:nowrap; padding:5px 10px; border-radius:8px; color:var(--ink);
    background:var(--paper-card); border:1px solid var(--ink); font-size:13px; font-weight:700;
    box-shadow:0 2px 0 var(--rule);
  }
</style>
