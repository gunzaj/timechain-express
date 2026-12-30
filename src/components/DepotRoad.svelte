<script lang="ts">
  import { onMount } from 'svelte';
  import { BLOCK_CAPACITY_VB, type Tier } from '../lib/config';
  import { fillCopy } from '../lib/copy';
  import { formatFullness, formatInt, formatParcels, formatRate } from '../lib/format';
  import { live } from '../lib/live';
  import { isPhone } from '../lib/phone';
  import { ROAD } from '../lib/roadCopy';
  import { projectTestParcel } from '../lib/feePlanner';
  import { blockFloorRate } from '../lib/queue';
  import { SANDBOX_COPY as sb } from '../lib/sandboxCopy';
  import type { TruckParcel } from '../lib/truck';
  import type { Block } from '../lib/types';
  import { blockDriver, blockVSizeOf } from '../lib/view';
  import TruckSVG from './TruckSVG.svelte';
  import RoadSurprise from './RoadSurprise.svelte';
  import DepotCelebration from './DepotCelebration.svelte';
  import { goldPaint, goldUnlocked, togglePaint } from '../lib/store';
  import { fitCanvas, kickClock, prefersReducedMotion, registerScene, stepSpring1D, stepSpring2D } from '../lib/motionClock';

  export let block: Block | null = null;
  export let parcels: TruckParcel[] = [];
  export let marketM = 2;
  export let selectedTxid: string | null = null;
  export let activeTier: Tier | null = null;
  export let onselect: (txid: string) => void;
  export let loading = false;
  export let testParcelRate: number | null = null;
  export let testParcelVbytes = 140;

  const state = live.state;
  let viewport: HTMLElement;
  let skyCanvas: HTMLCanvasElement;
  let queueEl: HTMLDivElement;
  let parcelEl: HTMLDivElement;
  let now = Date.now();

  const clouds = [
    { x: 0.08, y: 0.14, s: 1.0, v: 0.010 },
    { x: 0.36, y: 0.09, s: 0.72, v: 0.014 },
    { x: 0.64, y: 0.18, s: 0.85, v: 0.008 },
    { x: 0.87, y: 0.24, s: 0.62, v: 0.012 },
  ];

  function drawCloud(c: CanvasRenderingContext2D, x: number, y: number, s: number) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.beginPath();
    c.moveTo(0, 36);
    c.quadraticCurveTo(2, 17, 20, 19);
    c.bezierCurveTo(24, -5, 63, -9, 70, 22);
    c.quadraticCurveTo(97, 17, 97, 38);
    c.quadraticCurveTo(97, 45, 83, 45);
    c.lineTo(11, 45);
    c.quadraticCurveTo(0, 45, 0, 36);
    c.closePath();
    c.fillStyle = '#FFFDF8';
    c.globalAlpha = 0.84;
    c.fill();
    c.globalAlpha = 0.55;
    c.strokeStyle = '#2C2621';
    c.lineWidth = 1.6;
    c.stroke();
    c.restore();
  }

  const hop = { x: 0, y: 0, vx: 0, vy: 0 };
  const squash = { x: 0, v: 0 };
  let hopInit = false;
  let lastSlotKey = '';
  let lastVbytes = testParcelVbytes;
  let unregisterHop: (() => void) | null = null;

  function parcelTarget(): { x: number; y: number } | null {
    if (!queueEl || !parcelEl) return null;
    const activeCard = queueEl.querySelector<HTMLElement>('.sandbox-truck.active');
    if (!activeCard) return null;
    const qr = queueEl.getBoundingClientRect();
    const cr = activeCard.getBoundingClientRect();
    const pw = parcelEl.offsetWidth || 44;
    const ph = parcelEl.offsetHeight || 40;
    return {
      x: cr.left - qr.left + cr.width / 2 - pw / 2,
      y: cr.top - qr.top - ph + 8,
    };
  }

  function renderHop() {
    if (!parcelEl) return;
    const rot = Math.max(-14, Math.min(14, hop.vx * 0.012));
    const sx = 1 + squash.x;
    const sy = 1 - squash.x;
    parcelEl.style.transform = `translate(${hop.x.toFixed(1)}px,${hop.y.toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
  }

  function attachHopScene() {
    unregisterHop?.();
    unregisterHop = null;
    if (!queueEl) return;
    unregisterHop = registerScene(queueEl, (dt) => {
      const tp = parcelTarget();
      if (!tp) return false;
      if (!hopInit || prefersReducedMotion()) {
        hop.x = tp.x; hop.y = tp.y; hop.vx = 0; hop.vy = 0;
        squash.x = 0; squash.v = 0;
        hopInit = true;
        renderHop();
        return false;
      }
      const moving = stepSpring2D(hop, tp.x, tp.y, 120, 15, dt, 3);
      const squashing = stepSpring1D(squash, 0, 160, 12, dt);
      renderHop();
      return moving || squashing;
    });
  }
  let expanded = false;
  let stage = { block, parcels, loading };
  let motion: 'idle' | 'leaving' | 'entering' = 'idle';
  let timer: ReturnType<typeof setTimeout>;
  let sequence = $state.newBlockSeq;

  // Keep the departing cargo intact while the new summary loads.
  $: updateStage($state.newBlockSeq, { block, parcels, loading });
  function updateStage(seq: number, incoming: typeof stage) {
    if (seq !== sequence) {
      sequence = seq;
      clearTimeout(timer);
      if (seq && stage.block && !prefersReducedMotion()) {
        motion = 'leaving';
        timer = setTimeout(() => {
          stage = { block, parcels, loading };
          motion = 'entering';
          timer = setTimeout(() => motion = 'idle', 620);
        }, 720);
      } else motion = 'idle';
    }
    if (motion !== 'leaving') stage = incoming;
  }
  onMount(() => {
    const center = () => viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
    center();
    const observer = new ResizeObserver(center);
    observer.observe(viewport);
    const clock = setInterval(() => now = Date.now(), 30000);
    const unregisterSky = skyCanvas
      ? registerScene(skyCanvas, (dt) => {
          const { ctx, w, h } = fitCanvas(skyCanvas);
          if (!ctx) return false;
          ctx.clearRect(0, 0, w, h);
          const reduced = prefersReducedMotion();
          const a = reduced ? 0 : 1;
          const scale = Math.max(0.58, w / 1440);
          for (const cl of clouds) {
            cl.x += cl.v * dt * a;
            if (cl.x > 1.12) cl.x = -0.14;
            drawCloud(ctx, cl.x * w, cl.y * h * 0.82, cl.s * scale);
          }
          return !reduced;
        })
      : () => {};
    const onResize = () => { hopInit = false; kickClock(); };
    window.addEventListener('resize', onResize);
    return () => {
      observer.disconnect();
      clearInterval(clock);
      clearTimeout(timer);
      unregisterSky();
      unregisterHop?.();
      window.removeEventListener('resize', onResize);
    };
  });

  const number = (height: number) => fillCopy(ROAD.number, { height: formatInt(height) });
  const title = (height: number) => fillCopy(ROAD.truck, { height: formatInt(height) });
  const fullness = (size: number) => fillCopy(ROAD.full, { ratio: formatFullness(size / BLOCK_CAPACITY_VB) });
  $: height = block?.height ?? $state.tip?.height;
  $: forecast = $state.projected[0];
  $: testProj = testParcelRate != null
    ? projectTestParcel(testParcelRate, testParcelVbytes, $state.projected, $state.feesRecommended)
    : null;
  $: previewTrucks = $state.projected.slice(0, 4);
  $: slotKey = testProj ? (testProj.behindQueue || (testProj.truckIndex != null && testProj.truckIndex >= previewTrucks.length) ? 'behind' : String(testProj.truckIndex ?? 'none')) : '';
  $: if (queueEl && parcelEl && slotKey) {
    if (!unregisterHop) attachHopScene();
    if (slotKey !== lastSlotKey) {
      const hadPrev = lastSlotKey !== '';
      lastSlotKey = slotKey;
      if (hadPrev && !prefersReducedMotion()) {
        hop.vy = -520;
        squash.x = 0.18;
      }
      requestAnimationFrame(() => kickClock());
    }
  } else if (!slotKey) {
    lastSlotKey = '';
    hopInit = false;
    unregisterHop?.();
    unregisterHop = null;
  }
  $: if (testParcelVbytes !== lastVbytes) {
    lastVbytes = testParcelVbytes;
    if (hopInit && !prefersReducedMotion()) {
      hop.vy -= 140;
      squash.x = 0.12;
      kickClock();
    }
  }
  $: floor = forecast?.feeRange?.[0] ?? $state.feesRecommended?.fastestFee;
  $: minutes = block ? Math.floor((now / 1000 - block.timestamp) / 60) : 0;
  $: confirmed = minutes > 1440 || $state.exampleMode ? ROAD.confirmed :
    minutes < 1 ? ROAD.justNow : fillCopy(ROAD.ago, { minutes });
  $: driver = blockDriver(block);
  $: size = blockVSizeOf(block);
  $: subtitle = block ? [confirmed, formatParcels(block.tx_count), size && fullness(size),
    driver && fillCopy(ROAD.driver, { name: driver })].filter(Boolean).join(', ') : '';
</script>

{#snippet rig(label: string, next = false)}
  <svg viewBox="0 0 160 95" aria-hidden="true" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
    <ellipse cx="78" cy="91" rx="75" ry="4" stroke="none" fill="var(--rule)"/>
    <path d="M9 67H149V80H9Z" fill="var(--ink-soft)"/>
    <rect x="4" y="6" width="103" height="67" rx="6" fill="var(--paper-card)"/>
    <path d="M5 15H106V21H5ZM5 59H106V65H5Z" stroke="none" fill={next ? 'var(--orange)' : 'var(--teal)'}/>
    <text x="55" y="45">{label}</text>
    <path d="M111 77V33Q111 27 118 27H129Q135 27 138 35L146 51L154 55V77Z" fill="var(--orange)"/>
    <path d="M117 50V34H131L139 50Z" fill="var(--paper-card)"/>
    <path d="M118 57H123M148 60H154M148 66H154"/>
    <path d="M145 72H157V78H145Z" fill="var(--road-edge)"/>
    {#each [28, 126] as x}
      <circle cx={x} cy="80" r="12" fill="var(--ink)"/>
      <circle cx={x} cy="80" r="7" fill="var(--paper-card)"/>
      <circle cx={x} cy="80" r="2" fill="var(--ink)"/>
    {/each}
    {#if next}
      <g class="loading-box">
        <path d="M3 49H23V68H3Z" fill="var(--tier-normal)"/>
        <path d="M13 51V58" stroke="var(--paper-white)" stroke-width="5"/>
      </g>
    {/if}
  </svg>
{/snippet}

<section class="highway" aria-label={ROAD.title}>
  <div class="viewport" bind:this={viewport}>
    <div class="world">
      <svg class="sky" viewBox="0 0 1440 350" preserveAspectRatio="none" aria-hidden="true"
        stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">
        <defs>
          <path id="cloud" d="M0 36Q2 17 20 19C24 -5 63 -9 70 22Q97 17 97 38Q97 45 83 45H11Q0 45 0 36Z" fill="var(--paper-white)"/>
          <g id="pine">
            <path d="M0 0V-24" />
            <path d="M-14 -14Q-10 -46 0 -73Q10 -49 14 -14Q0 -6 -14 -14Z" fill="var(--tier-economy)"/>
            <path d="M0 -12V-39L-5 -44M0 -25L6 -31" fill="none"/>
          </g>
        </defs>
        <circle cx="1340" cy="65" r="55" fill="var(--sun)" opacity=".26" stroke="none"/>
        <circle cx="1340" cy="65" r="34" fill="var(--sun)"/>

        <path d="M0 185Q140 123 350 199T770 202T1130 182T1440 154V350H0Z" fill="var(--hill-far)" stroke="none"/>
        <path d="M0 261Q138 276 298 224T725 252T1150 250T1440 223V350H0Z" fill="var(--hill-near)" stroke="none"/>
        <use href="#pine" x="36" y="307"/>
        <use href="#pine" x="246" y="287"/>
        <use href="#pine" x="388" y="283"/>
        <use href="#pine" x="1054" y="301"/>
        <use href="#pine" x="1391" y="292"/>
        <use href="#pine" transform="translate(1418 303) scale(.75)"/>
        <path d="M236 84q10 -3 17 7q1 -11 13 -14M272 66q6 -2 11 5q2 -8 10 -9M1074 74q8 -3 16 5q1 -8 11 -11" fill="none"/>
      </svg>
      <canvas class="sky-clouds" bind:this={skyCanvas} aria-hidden="true"></canvas>
      <div class="paving"></div>
      <DepotCelebration />
      <RoadSurprise kind="shades" />
      <div class="station">
        <svg viewBox="0 0 210 186" aria-hidden="true" stroke="var(--ink)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">
          <path d="M17 75H191V184H17Z" fill="var(--paper-card)"/>
          <path d="M17 87H191V98H17Z" fill="var(--road-edge)" stroke="none"/>
          <path d="M5 82L104 22L203 82V89H5Z" fill="var(--teal)"/>
          <path d="M20 77L104 26L188 77Z" fill="var(--hill-far)"/>
          <path d="M4 79L104 18L204 79V85L104 27L4 85Z" fill="var(--teal)"/>
          <circle cx="104" cy="44" r="27" fill="var(--sun)"/>
          <circle cx="104" cy="44" r="22" fill="var(--paper-white)"/>
          <path d="M104 26V29M86 44H89M119 44H122M104 59V62M104 32V44L115 38" fill="none"/>
          <rect x="60" y="75" width="88" height="26" rx="3" fill="var(--paper-white)"/>
          <text x="104" y="94">{ROAD.depot}</text>
          <text x="162" y="28">{ROAD.clock}</text>
          <path d="M91 184V142C91 99 176 99 176 142V184Z" fill="var(--ink-soft)"/>
          <path d="M32 114H73V151H32Z" fill="var(--sky-top)"/>
          <path d="M52 114V151M32 133H73"/>
          {#each [[103,159],[132,159],[118,135],[174,159]] as [x,y]}
            <path d="M{x} {y}h26v24h-26Z" fill="var(--tier-normal)"/>
            <path d="M{x + 13} {y + 2}v8" stroke="var(--paper-white)" stroke-width="6"/>
          {/each}
          <path d="M10 184H205"/>
        </svg>
        <RoadSurprise kind="cat" />
        {#if $state.mempool}
          <span>{fillCopy(ROAD.waiting, { count: formatInt($state.mempool.count) })}</span>
        {/if}
      </div>
      <div class="next" class:has-test={testProj?.truckIndex === 0} class:convoy-leaving={motion === 'leaving'}>
        {#if testProj?.truckIndex === 0}
          <div class="test-parcel-flag" role="status">{sb.roadBadge}</div>
        {/if}
        <button type="button" aria-expanded={expanded} onclick={() => expanded = !expanded}>
          <span>{floor != null ? fillCopy(ROAD.forecast, { rate: formatRate(floor) }) : ROAD.next}</span>
          <div class="rig-bob" style="--bob-d:-0.4s">{@render rig(height == null ? ROAD.next : number(height + 1), true)}</div>
          <div class="ambient-exhaust" aria-hidden="true"><i class="puff"></i><i class="puff"></i><i class="puff"></i></div>
        </button>
        {#if expanded}
          <div class="summary">
            {#if forecast}
              <strong>{formatParcels(forecast.nTx)} · {fullness(forecast.blockVSize)}</strong>
              {#if floor != null}<div>{fillCopy(ROAD.floor, { rate: formatRate(floor) })}</div>{/if}
              {ROAD.note}
            {:else}{ROAD.empty}{/if}
          </div>
        {/if}
      </div>
      <div class="main">
        <h1>
          {#if height != null}<a href={`#/truck/${height}`}>{title(height)}</a>
          {:else}{loading ? ROAD.loading : ROAD.missing}{/if}
        </h1>
        <p>{subtitle}</p>
        <div class="truck-scene truck-anim {motion}" class:gold={$goldPaint}>
          {#if motion === 'leaving'}
            <div class="exhaust" aria-hidden="true"><span></span><span></span><span></span></div>
          {/if}
          <TruckSVG parcels={stage.parcels} nTx={stage.block?.tx_count ?? 0} blockVSize={blockVSizeOf(stage.block)} {marketM}
            {selectedTxid} {activeTier} {onselect} loading={stage.loading} interactive={motion !== 'leaving'} maxParcels={$isPhone ? 48 : 110}
            ariaLabel={height == null ? ROAD.title : title(height)}/>
          {#if motion === 'idle'}
            <RoadSurprise kind="wave" />
            <RoadSurprise kind="horn" />
          {/if}
        </div>
      </div>
      <div class="convoy">
        <strong>{ROAD.convoy}</strong>
        {#each [1, 2] as offset}
          {#if height != null && height >= offset}
            <a href={`#/truck/${height - offset}`} aria-label={title(height - offset)}>
              <div class="rig-bob" style={`--bob-d:${-offset * 0.55}s`}>{@render rig(number(height - offset))}</div>
            </a>
          {/if}
        {/each}
      </div>
    </div>
  </div>
  <div role="status">
    {#if $goldUnlocked}
      <div class="reward">
        <strong>{ROAD.gold}</strong>
        <button type="button" aria-pressed={$goldPaint} onclick={togglePaint}>{ROAD.paint}</button>
      </div>
    {/if}
  </div>
  {#if testProj && previewTrucks.length > 0}
    <div class="sandbox-queue" bind:this={queueEl} role="status" aria-label={sb.roadQueueLabel}>
      <div class="hopping-parcel" bind:this={parcelEl} aria-hidden="true">
        <span class="sandbox-badge">{sb.roadBadge}</span>
        <svg class="mini-parcel" viewBox="0 0 36 30" stroke="var(--ink)" stroke-width="1.8" stroke-linejoin="round">
          <rect x="4" y="6" width="28" height="22" rx="4" fill="var(--tier-normal)"/>
          <rect x="15" y="6" width="6" height="10" fill="var(--paper-white)"/>
          <circle cx="18" cy="17" r="3.5" fill="var(--terracotta)"/>
        </svg>
      </div>
      {#each previewTrucks as mb, idx (idx)}
        {@const slotFloor = blockFloorRate(mb)}
        {@const active = !testProj.behindQueue && testProj.truckIndex === idx}
        <div class="sandbox-truck" class:active>
          {#if active}
            <span class="sr-only">{sb.roadBadge}</span>
          {/if}
          <strong>{idx === 0 ? ROAD.next : fillCopy(sb.roadTruckLabel, { offset: idx + 1 })}</strong>
          <small>{slotFloor != null ? `~${formatRate(slotFloor)} sat/vB` : ROAD.next}</small>
        </div>
      {/each}
      {#if testProj.behindQueue || (testProj.truckIndex != null && testProj.truckIndex >= previewTrucks.length)}
        <div class="sandbox-truck active behind">
          <span class="sr-only">{sb.roadBadge}</span>
          <strong>{sb.roadBehind}</strong>
        </div>
      {/if}
    </div>
  {/if}
  {#if parcels.length && block && block.tx_count > 1}
    <p class="prompt">{$isPhone ? ROAD.mobilePrompt : ROAD.prompt}</p>
  {/if}
</section>

<style>
  .highway { width:100%; min-width:0; text-align:center; color:var(--ink); }
  .viewport {
    overflow-x:auto; scroll-snap-type:x proximity; -webkit-overflow-scrolling:touch;
    background:linear-gradient(var(--sky-top), var(--sky-mid) 58%, var(--hill-near) 78%);
  }
  .world {
    position:relative; isolation:isolate; margin:auto; padding:23px 0 31px;
    min-width:1000px; max-width:1480px;
  }
  svg { display:block; width:100%; overflow:visible; }
  text { text-anchor:middle; font:700 16px var(--font-mono); fill:var(--ink); stroke:none; }
  .station text { font:800 17px var(--font-head); }
  .sky { position:absolute; inset:0; height:calc(100% - 40px); z-index:-2; }
  .sky-clouds { position:absolute; inset:0; width:100%; height:calc(100% - 40px); z-index:-1; pointer-events:none; }
  .paving {
    position:absolute; bottom:0; width:100%; height:57px; z-index:-1;
    background:var(--road); border-block:2px solid var(--road-edge);
  }
  .paving::after {
    content:''; position:absolute; inset:auto 0 12px; height:3px;
    background:repeating-linear-gradient(90deg,var(--road-edge) 0 27px,transparent 27px 49px);
  }
  .main { width:42%; min-width:340px; margin:auto; scroll-snap-align:center; }
  h1 { margin:0; font:700 clamp(32px,3.3vw,50px)/1.1 var(--font-head); letter-spacing:-.035em; }
  a { color:inherit; text-decoration:none; }
  h1 a:hover { text-decoration:underline; text-decoration-thickness:2px; text-underline-offset:5px; }
  p { margin:6px auto 19px; font-size:clamp(14px,1.14vw,17px); line-height:1.35; color:var(--ink-soft); }
  .station,.next,.convoy { position:absolute; bottom:33px; }
  .station { left:2%; width:14%; bottom:48px; scroll-snap-align:start; }
  .station span,.next span {
    white-space:nowrap; font-size:clamp(12px,1vw,15px); font-weight:700;
    border:1.5px solid var(--ink); background:var(--paper-card); border-radius:99px;
    padding:4px 9px; box-shadow:0 2px 0 var(--rule); position:absolute; left:50%;
    transform:translateX(-50%); bottom:100%;
  }
  .next { left:16.25%; width:11.7%; }
  .next button { background:none; border:none; padding:0; width:100%; cursor:pointer; display:block; color:inherit; }
  .summary {
    position:absolute; bottom:calc(100% + 36px); left:50%; transform:translateX(-50%);
    width:230px; font-size:14px; padding:10px; border:1.5px solid var(--ink);
    border-radius:14px; background:var(--paper-card); box-shadow:0 2px 0 var(--rule);
  }
  .convoy { right:4%; width:23%; display:flex; align-items:end; justify-content:space-between; scroll-snap-align:end; }
  .convoy strong { position:absolute; bottom:calc(100% + 23px); width:100%; font:600 clamp(17px,1.6vw,23px) var(--font-head); }
  .convoy a { width:48%; }
  .convoy a + a { width:42%; }
  .convoy:has(a + a)::before {
    content:''; position:absolute; left:-13%; right:26%; bottom:17%;
    border-top:2px dashed var(--ink-soft); z-index:-1;
  }
  .prompt { margin:10px auto 0; font-size:14px; }
  .truck-anim { position:relative; }
  .gold { --orange: var(--tier-normal); --orange-light: var(--sun); }
  .reward { display:flex; align-items:center; justify-content:center; gap:12px; margin-top:10px; }
  .reward button {
    background:var(--paper-card); color:var(--ink); border:2px solid var(--ink); border-radius:24px;
    padding:6px 14px; min-height:44px; cursor:pointer; font-weight:700;
  }
  .reward button[aria-pressed=true] { background:var(--sun); box-shadow:0 2px var(--ink); }
  .exhaust { position:absolute; bottom:12%; left:1%; }
  .exhaust span {
    position:absolute; width:12px; height:12px; border:1px solid var(--ink-soft);
    border-radius:50%; background:var(--paper-white);
  }
  .rig-bob { display:block; transform-origin:50% 100%; }
  .ambient-exhaust { position:absolute; left:-3%; bottom:20%; pointer-events:none; }
  .ambient-exhaust .puff {
    position:absolute; width:9px; height:9px; border-radius:50%;
    background:rgba(132,122,111,0.34); border:1px solid rgba(44,38,33,0.12);
    opacity:0;
  }
  .next.convoy-leaving > button > span:first-child { opacity:0.2; transition:opacity 0.2s ease; }
  @media (prefers-reduced-motion:no-preference) {
    .leaving { animation:depart .72s cubic-bezier(.55,0,.85,.4) both; }
    .entering { animation:arrive .62s cubic-bezier(.22,.8,.3,1) both; }
    .rig-bob { animation:idle-bob 1.6s ease-in-out infinite; animation-delay:var(--bob-d,0s); }
    .truck-scene.idle { animation:idle-bob 1.85s ease-in-out infinite; transform-origin:50% 100%; }
    .ambient-exhaust .puff { animation:ambient-puff 2.4s ease-out infinite; }
    .ambient-exhaust .puff:nth-child(2) { animation-delay:.8s; }
    .ambient-exhaust .puff:nth-child(3) { animation-delay:1.6s; }
    .test-parcel-flag { animation:flag-pop .38s cubic-bezier(.22,1.35,.36,1) both; }
    .exhaust span { animation:smoke .45s linear both; }
    .exhaust span:nth-child(2) { animation-delay:.1s; }
    .exhaust span:nth-child(3) { animation-delay:.2s; }
    .convoy a,.next button { transition:transform .2s; }
    .convoy a:hover,.next button:hover { transform:translate(3px,-3px); }
    .loading-box { animation:load 3s ease-in-out infinite; }
  }
  @keyframes idle-bob { 0%,100% { transform:translateY(0); } 50% { transform:translateY(-2.2px); } }
  @keyframes ambient-puff {
    0% { transform:translate(0,0) scale(.4); opacity:0; }
    16% { opacity:.75; }
    100% { transform:translate(-30px,-26px) scale(1.55); opacity:0; }
  }
  @keyframes flag-pop {
    0% { transform:translateX(-50%) translateY(8px) scale(.8); opacity:0; }
    100% { transform:translateX(-50%) translateY(0) scale(1); opacity:1; }
  }
  @keyframes depart { to { transform:translateX(62%); opacity:0; } }
  @keyframes arrive { from { transform:translateX(-62%); opacity:0; } }
  @keyframes smoke { to { transform:translate(-48px,-22px) scale(1.6); opacity:0; } }
  @keyframes load {
    0% { transform:translateX(-28px); opacity:0; }
    30%,60% { opacity:1; }
    85%,100% { transform:translateX(6px); opacity:0; }
  }
  @media (max-width:639px) {
    .world { min-width:0; width:clamp(810px,220vw,1080px); }
    .main p { width:min(100%,90vw); }
    .prompt { font-size:13px; }
    .next span { font-size:11px; padding-inline:5px; }
    .station span { font-size:11px; }
    .convoy strong { font-size:16px; }
  }
  @media (min-width:1481px) {
    .viewport { overflow:clip; }
    .paving { width:100vw; left:calc(50% - 50vw); }
  }
  .next.has-test { filter: drop-shadow(0 0 0 var(--orange)); }
  .test-parcel-flag {
    position: absolute;
    left: 50%;
    bottom: calc(100% + 34px);
    transform: translateX(-50%);
    white-space: nowrap;
    background: var(--orange);
    color: var(--paper-white);
    border: 1.5px solid var(--ink);
    border-radius: 999px;
    padding: 4px 10px;
    font: 700 12px var(--font-body);
    box-shadow: 0 2px 0 rgba(44, 38, 33, 0.18);
    z-index: 3;
  }
  .sandbox-queue {
    position: relative;
    width: min(920px, 94%);
    margin: 46px auto 0;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
  }
  .hopping-parcel {
    position: absolute;
    left: 0;
    top: 0;
    z-index: 4;
    display: flex;
    flex-direction: column;
    align-items: center;
    pointer-events: none;
    will-change: transform;
    transform: translate(-200px, -200px);
  }
  .mini-parcel {
    width: 34px;
    height: 28px;
    display: block;
    margin-top: -2px;
  }
  .sandbox-truck {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    padding: 10px 14px;
    min-width: 132px;
    border-radius: 12px;
    border: 1.5px solid var(--rule-strong);
    background: var(--paper-card);
    color: var(--ink);
  }
  .sandbox-truck.active {
    border-color: var(--ink);
    background: var(--tier-normal-soft);
    box-shadow: 0 2px 0 rgba(44, 38, 33, 0.18);
  }
  .sandbox-truck strong { font: 700 14px var(--font-body); }
  .sandbox-truck small { font: 600 12px var(--font-mono); color: var(--ink-soft); }
  .sandbox-badge {
    background: var(--orange);
    color: var(--paper-white);
    border: 1.5px solid var(--ink);
    border-radius: 999px;
    padding: 2px 8px;
    font: 700 11px var(--font-body);
    margin-bottom: 4px;
  }
</style>
