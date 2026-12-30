// Shared requestAnimationFrame clock with IntersectionObserver auto-pause
// and prefers-reduced-motion support for Warm Storybook 2D canvas & spring motion.

export type SceneDraw = (dt: number, timeSec: number) => boolean;

interface Scene {
  el: Element;
  draw: SceneDraw;
  visible: boolean;
  always: boolean;
  observer: IntersectionObserver | null;
}

export interface Spring1D {
  x: number;
  v: number;
}

export interface Spring2D {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const MAX_DT = 0.05;
const scenes = new Set<Scene>();
let running = false;
let rafId = 0;
let lastTime = 0;
let reduced = false;
let initialized = false;

function syncReduced(): void {
  if (typeof window === 'undefined' || !window.matchMedia) return;
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  reduced = mq.matches;
  const onChange = (e: MediaQueryListEvent) => {
    reduced = e.matches;
    kickClock();
  };
  mq.addEventListener?.('change', onChange);
}

function ensureInit(): void {
  if (initialized) return;
  initialized = true;
  syncReduced();
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && scenes.size > 0) kickClock();
    });
  }
}

export function prefersReducedMotion(): boolean {
  ensureInit();
  return reduced;
}

export function fitCanvas(canvas: HTMLCanvasElement): {
  ctx: CanvasRenderingContext2D | null;
  w: number;
  h: number;
} {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const w = Math.max(1, Math.round(rect.width * dpr));
  const h = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: rect.width, h: rect.height };
}

function frame(now: number): void {
  const raw = lastTime ? (now - lastTime) / 1000 : 0.016;
  const dt = Math.min(MAX_DT, Math.max(0, raw));
  lastTime = now;

  let keepAlive = false;
  for (const scene of scenes) {
    if (!scene.visible && !scene.always) continue;
    if (scene.draw(dt, now / 1000)) keepAlive = true;
  }

  if (keepAlive && scenes.size > 0 && (typeof document === 'undefined' || !document.hidden)) {
    rafId = requestAnimationFrame(frame);
  } else {
    running = false;
    rafId = 0;
  }
}

export function kickClock(): void {
  ensureInit();
  if (typeof requestAnimationFrame === 'undefined' || scenes.size === 0) return;
  if (!running) {
    running = true;
    lastTime = performance.now();
    rafId = requestAnimationFrame(frame);
  }
}

export function registerScene(
  el: Element,
  draw: SceneDraw,
  opts?: { always?: boolean; rootMargin?: string },
): () => void {
  ensureInit();
  const scene: Scene = {
    el,
    draw,
    visible: true,
    always: Boolean(opts?.always),
    observer: null,
  };

  if (typeof IntersectionObserver !== 'undefined') {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.target === el) scene.visible = entry.isIntersecting;
        }
        if (scene.visible) kickClock();
      },
      { rootMargin: opts?.rootMargin ?? '80px' },
    );
    observer.observe(el);
    scene.observer = observer;
  }

  scenes.add(scene);
  kickClock();

  return () => {
    scene.observer?.disconnect();
    scenes.delete(scene);
    if (scenes.size === 0 && running) {
      cancelAnimationFrame(rafId);
      running = false;
      rafId = 0;
    }
  };
}

export function stepSpring1D(
  s: Spring1D,
  target: number,
  stiffness: number,
  damping: number,
  dt: number,
): boolean {
  const clamped = Math.min(MAX_DT, Math.max(0, dt));
  const acc = (target - s.x) * stiffness - s.v * damping;
  s.v += acc * clamped;
  s.x += s.v * clamped;
  return Math.abs(target - s.x) > 0.002 || Math.abs(s.v) > 0.002;
}

export function stepSpring2D(
  s: Spring2D,
  tx: number,
  ty: number,
  stiffness: number,
  damping: number,
  dt: number,
  substeps = 3,
): boolean {
  const clamped = Math.min(MAX_DT, Math.max(0, dt));
  const h = clamped / substeps;
  for (let i = 0; i < substeps; i++) {
    s.vx += ((tx - s.x) * stiffness - s.vx * damping) * h;
    s.vy += ((ty - s.y) * stiffness - s.vy * damping) * h;
    s.x += s.vx * h;
    s.y += s.vy * h;
  }
  return (
    Math.abs(tx - s.x) > 0.2 ||
    Math.abs(ty - s.y) > 0.2 ||
    Math.abs(s.vx) > 1 ||
    Math.abs(s.vy) > 1
  );
}
