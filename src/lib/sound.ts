// Optional new-truck chime: three soft sine notes under half a second.
// Never plays before a user gesture. Off by default (settings.sound).

let audioCtx: AudioContext | null = null;
let gestureSeen = false;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    if (!audioCtx) audioCtx = new Ctor();
    return audioCtx;
  } catch {
    return null;
  }
}

/** Call from the first pointer/key event to unlock audio for later chimes. */
export function markUserGesture(): void {
  if (!gestureSeen) {
    gestureSeen = true;
    const ctx = getCtx();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
  }
  // Browsers may create a fresh suspended context; resuming here keeps it warm.
  const ctx = getCtx();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
}

export function installGestureUnlock(): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => markUserGesture();
  window.addEventListener('pointerdown', handler, { passive: true });
  window.addEventListener('keydown', handler);
  window.addEventListener('touchstart', handler, { passive: true });
  return () => {
    window.removeEventListener('pointerdown', handler);
    window.removeEventListener('keydown', handler);
    window.removeEventListener('touchstart', handler);
  };
}

export function audioUnlocked(): boolean {
  return gestureSeen;
}

/** Play the three-note chime. Returns true when it was actually played. */
export function playChime(): boolean {
  if (!gestureSeen) return false;
  const ctx = getCtx();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
    const start = ctx.currentTime + 0.02;
    const notes = [
      { freq: 587.33, at: 0.0, dur: 0.13 },
      { freq: 739.99, at: 0.13, dur: 0.13 },
      { freq: 880.0, at: 0.26, dur: 0.2 },
    ];
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, start + n.at);
      gain.gain.setValueAtTime(0.0001, start + n.at);
      gain.gain.exponentialRampToValueAtTime(0.12, start + n.at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.at + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start + n.at);
      osc.stop(start + n.at + n.dur + 0.02);
    }
    return true;
  } catch {
    return false;
  }
}
