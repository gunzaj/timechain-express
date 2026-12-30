// One-shot Warm Storybook 2D canvas micro-burst for 6/6 parcel delivery.
// Lazy-imported only when a parcel reaches 6/6 confirmations; removes its canvas on finish.

import { fitCanvas, prefersReducedMotion, registerScene } from './motionClock';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  w: number;
  h: number;
  color: string;
  life: number;
  age: number;
  star: boolean;
}

const COLORS = ['#C9533B', '#F6D365', '#6EA179', '#3F7382', '#E87A24'];
const seenTxids = new Set<string>();

export function hasCelebrated(txid: string): boolean {
  return seenTxids.has(txid);
}

export function fireDeliveryBurst(anchor: HTMLElement, txid?: string): () => void {
  if (typeof document === 'undefined' || prefersReducedMotion()) return () => {};
  if (txid) {
    if (seenTxids.has(txid)) return () => {};
    seenTxids.add(txid);
  }

  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText =
    'position:absolute;left:50%;top:50%;width:300px;height:300px;transform:translate(-50%,-50%);pointer-events:none;z-index:8;';
  anchor.appendChild(canvas);

  const particles: Particle[] = [];
  const count = 42;
  for (let i = 0; i < count; i++) {
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.7;
    const speed = 120 + Math.random() * 170;
    particles.push({
      x: 0,
      y: 0,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      rot: Math.random() * 6,
      vr: (Math.random() - 0.5) * 12,
      w: 5 + Math.random() * 5,
      h: 3 + Math.random() * 4,
      color: COLORS[i % COLORS.length],
      life: 1.25 + Math.random() * 0.5,
      age: 0,
      star: i % 5 === 0,
    });
  }

  let cleanup: () => void = () => {};
  let disposed = false;

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cleanup();
    canvas.remove();
  };

  cleanup = registerScene(
    canvas,
    (dt) => {
      const { ctx, w, h } = fitCanvas(canvas);
      if (!ctx) {
        dispose();
        return false;
      }
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2;
      const cy = h / 2;
      let alive = 0;

      for (const p of particles) {
        p.age += dt;
        if (p.age > p.life) continue;
        alive++;
        p.vy += 420 * dt;
        p.vx *= 1 - 1.2 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;

        ctx.save();
        ctx.translate(cx + p.x, cy + p.y);
        ctx.rotate(p.rot);
        ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
        ctx.fillStyle = p.color;
        if (p.star) {
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const rr = k % 2 ? p.w * 0.35 : p.w * 0.8;
            const an = (k * Math.PI) / 4;
            ctx.lineTo(Math.cos(an) * rr, Math.sin(an) * rr);
          }
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * (0.4 + 0.6 * Math.abs(Math.cos(p.rot * 1.7))));
        }
        ctx.restore();
      }

      if (!alive) {
        dispose();
        return false;
      }
      return true;
    },
    { always: true },
  );

  return dispose;
}
