import { describe, expect, it } from 'vitest';
import { stepSpring1D, stepSpring2D } from '../src/lib/motionClock';

describe('motionClock springs', () => {
  it('stepSpring1D converges toward target and stops', () => {
    const s = { x: 0, v: -9 };
    let moving = true;
    for (let i = 0; i < 240 && moving; i++) {
      moving = stepSpring1D(s, 0, 90, 9, 0.016);
    }
    expect(Math.abs(s.x)).toBeLessThan(0.01);
    expect(Math.abs(s.v)).toBeLessThan(0.01);
    expect(moving).toBe(false);
  });

  it('stepSpring2D arcs upward and settles on target coordinates', () => {
    const s = { x: 0, y: 100, vx: 0, vy: -440 };
    let minY = s.y;
    let moving = true;
    for (let i = 0; i < 300 && moving; i++) {
      moving = stepSpring2D(s, 220, 100, 120, 15, 0.016, 3);
      if (s.y < minY) minY = s.y;
    }
    // Arced noticeably above start/end y = 100
    expect(minY).toBeLessThan(88);
    expect(Math.abs(s.x - 220)).toBeLessThan(0.5);
    expect(Math.abs(s.y - 100)).toBeLessThan(0.5);
    expect(moving).toBe(false);
  });

  it('clamps huge dt spikes so springs never explode', () => {
    const s = { x: 0, y: 0, vx: 0, vy: 0 };
    stepSpring2D(s, 100, 50, 120, 15, 10, 3);
    expect(Number.isFinite(s.x)).toBe(true);
    expect(Number.isFinite(s.y)).toBe(true);
    expect(Math.abs(s.x)).toBeLessThan(500);
    expect(Math.abs(s.y)).toBeLessThan(500);
  });
});
