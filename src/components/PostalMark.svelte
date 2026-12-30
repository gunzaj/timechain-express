<script lang="ts">
  import { onMount } from 'svelte';
  import { fitCanvas, kickClock, prefersReducedMotion, registerScene, stepSpring1D } from '../lib/motionClock';

  export let size = 44;
  export let typing = false;
  export let textLength = 0;
  export let nodTrigger = 0;
  export let happy = false;

  let canvas: HTMLCanvasElement;
  let lastTrigger = nodTrigger;

  const state = {
    blink: 0,
    nextBlink: 2.2,
    gaze: 0,
    nod: { x: 0, v: 0 },
    sparkle: 0,
    happyAmt: 0,
    t: 0,
  };

  $: if (nodTrigger !== lastTrigger) {
    lastTrigger = nodTrigger;
    if (!prefersReducedMotion()) {
      state.nod.v -= 9;
      state.sparkle = 1;
      kickClock();
    }
  }

  $: if (typing || textLength >= 0 || happy) {
    kickClock();
  }

  function rrect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    c.beginPath();
    if (typeof c.roundRect === 'function') {
      c.roundRect(x, y, w, h, r);
    } else {
      c.rect(x, y, w, h);
    }
  }

  onMount(() => {
    const unregister = registerScene(canvas, (dt) => {
      const { ctx: c, w: W, h: H } = fitCanvas(canvas);
      if (!c) return false;
      c.clearRect(0, 0, W, H);

      const reduced = prefersReducedMotion();
      const a = reduced ? 0 : 1;
      state.t += dt;
      state.nextBlink -= dt;
      if (state.nextBlink <= 0 && a > 0) {
        state.blink = 1;
        state.nextBlink = 2.4 + Math.random() * 2.6;
      }
      if (state.blink > 0) state.blink = Math.max(0, state.blink - dt * 7);

      const active = typing || textLength > 0;
      const gazeTarget = active ? Math.min(1, 0.45 + textLength / 40) : 0;
      state.gaze += (gazeTarget - state.gaze) * Math.min(1, dt * 6);

      stepSpring1D(state.nod, 0, 90, 9, dt);
      if (state.sparkle > 0) state.sparkle = Math.max(0, state.sparkle - dt * 1.1);
      const wantHappy = state.sparkle > 0 || happy ? 1 : 0;
      state.happyAmt += (wantHappy - state.happyAmt) * Math.min(1, dt * 5);

      const s = Math.min(W, H) / 150;
      c.save();
      c.translate(W / 2, H / 2 + 6 * s);
      c.scale(s, s);
      const floatY = Math.sin(state.t * 1.6) * 3 * a;
      const breathe = 1 + Math.sin(state.t * 1.6) * 0.015 * a;
      c.translate(0, floatY);
      c.rotate(state.nod.x * 0.12 + (active ? 0.05 * state.gaze * a : 0));
      c.scale(breathe, 2 - breathe);

      // Ground shadow
      c.fillStyle = 'rgba(44,38,33,.12)';
      c.beginPath();
      c.ellipse(0, 60 - floatY, 50, 6, 0, 0, Math.PI * 2);
      c.fill();

      // Parcel body
      c.lineWidth = 3;
      c.strokeStyle = '#2C2621';
      c.lineJoin = 'round';
      c.fillStyle = '#E5B96B';
      rrect(c, -52, -44, 104, 96, 9);
      c.fill();
      c.stroke();

      // Side shading
      c.fillStyle = 'rgba(138,95,40,.14)';
      rrect(c, 30, -42, 20, 92, 6);
      c.fill();

      // Flaps
      c.strokeStyle = '#8a5f28';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(-52, -22);
      c.lineTo(-14, -4);
      c.moveTo(52, -22);
      c.lineTo(14, -4);
      c.stroke();

      // Tape
      c.fillStyle = '#F6E8CD';
      c.strokeStyle = '#2C2621';
      c.lineWidth = 2;
      c.fillRect(-9, -44, 18, 30);
      c.strokeRect(-9, -44, 18, 30);

      // Wax seal
      c.fillStyle = '#C9533B';
      c.beginPath();
      c.arc(0, -12, 11, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.fillStyle = '#F6DDD6';
      c.font = '700 11px Fraunces, Georgia, serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('T', 0, -11.5);

      // Cheeks
      c.fillStyle = `rgba(232,122,36,${0.28 + 0.25 * state.happyAmt})`;
      c.beginPath();
      c.ellipse(-32, 24, 7, 4.5, 0, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.ellipse(32, 24, 7, 4.5, 0, 0, Math.PI * 2);
      c.fill();

      // Eyes
      const gx = state.gaze * 5.5;
      const gy = state.gaze * 1.5;
      const lid = state.blink > 0 ? Math.sin(Math.min(1, state.blink) * Math.PI) : 0;
      for (const ex of [-17, 17]) {
        c.fillStyle = '#FFFDF8';
        c.strokeStyle = '#2C2621';
        c.lineWidth = 2.2;
        c.beginPath();
        c.ellipse(ex, 12, 10, 11 * (1 - lid * 0.92), 0, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        if (lid < 0.8) {
          c.fillStyle = '#2C2621';
          c.beginPath();
          c.arc(ex + gx, 13 + gy, 4.6, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = '#FFFDF8';
          c.beginPath();
          c.arc(ex + gx + 1.6, 11.4 + gy, 1.6, 0, Math.PI * 2);
          c.fill();
        }
      }

      // Mouth
      c.strokeStyle = '#2C2621';
      c.lineWidth = 2.4;
      c.lineCap = 'round';
      c.beginPath();
      if (state.happyAmt > 0.3) c.arc(0, 26, 9, 0.15 * Math.PI, 0.85 * Math.PI);
      else c.arc(0, 27, 6, 0.2 * Math.PI, 0.8 * Math.PI);
      c.stroke();

      // Little feet
      c.fillStyle = '#8a5f28';
      rrect(c, -34, 50, 18, 7, 3);
      c.fill();
      rrect(c, 16, 50, 18, 7, 3);
      c.fill();
      c.restore();

      // Sparkles on nod
      if (state.sparkle > 0 && a > 0) {
        const p = 1 - state.sparkle;
        const pts: [number, number, number][] = [
          [-52, -50, 0],
          [54, -40, 1.3],
          [46, 44, 2.2],
          [-56, 30, 0.7],
        ];
        for (const [sx, sy, ph] of pts) {
          const sz = (5 + 5 * Math.sin(p * Math.PI)) * s;
          const x = W / 2 + sx * s + Math.cos(ph) * p * 10 * s;
          const y = H / 2 + sy * s + Math.sin(ph) * p * 10 * s - p * 8 * s;
          c.save();
          c.translate(x, y);
          c.rotate(p * 1.2 + ph);
          c.globalAlpha = Math.sin(p * Math.PI);
          c.fillStyle = ph > 1.5 ? '#3F7382' : '#E87A24';
          c.beginPath();
          for (let k = 0; k < 8; k++) {
            const rr = k % 2 ? sz * 0.38 : sz;
            const ang = (k * Math.PI) / 4;
            c.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
          }
          c.closePath();
          c.fill();
          c.restore();
        }
      }

      return !reduced;
    });

    return unregister;
  });
</script>

<span class="postal-mark" style="width:{size}px;height:{size}px" aria-hidden="true">
  <canvas bind:this={canvas}></canvas>
</span>

<style>
  .postal-mark {
    display: inline-block;
    flex-shrink: 0;
    position: relative;
  }
  .postal-mark canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
</style>
