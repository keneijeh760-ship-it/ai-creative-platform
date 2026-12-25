import { describe, expect, it, vi } from 'vitest';
import { correctDrift, PlaybackClock } from './playback';

function harness(duration = 2) {
  let next: ((now: number) => void) | null = null;
  let now = 0;
  const clock = new PlaybackClock({
    request: (cb) => {
      next = cb;
      return 1;
    },
    cancel: () => {
      next = null;
    },
    now: () => now,
  });
  clock.configure(duration, 30);
  const advance = (ms: number) => {
    now += ms;
    const run = next;
    next = null;
    run?.(now);
  };
  return { clock, advance, scheduled: () => next !== null };
}

describe('PlaybackClock', () => {
  it('advances with real time and stops at the end', () => {
    const { clock, advance, scheduled } = harness();
    clock.play();
    for (let i = 0; i < 10; i += 1) advance(100);
    expect(clock.getTime()).toBeCloseTo(1);
    for (let i = 0; i < 12; i += 1) advance(100);
    expect(clock.getTime()).toBe(2);
    expect(clock.getState().playing).toBe(false);
    expect(scheduled()).toBe(false);
  });
  it('starts over when played from the end', () => {
    const { clock } = harness();
    clock.seek(2);
    clock.play();
    expect(clock.getTime()).toBe(0);
  });
  it('waits for media instead of running ahead of it', () => {
    const { clock, advance } = harness();
    clock.play();
    clock.isBuffering = () => true;
    advance(200);
    expect(clock.getTime()).toBe(0);
    clock.isBuffering = () => false;
    advance(200);
    expect(clock.getTime()).toBeCloseTo(0.2);
  });
  it('keeps pace with media when a covered window gets one frame a second', () => {
    const { clock, advance } = harness(60);
    clock.play();
    for (let i = 0; i < 5; i += 1) advance(1000);
    expect(clock.getTime()).toBeCloseTo(5);
  });
  it('does not leap after a long stall', () => {
    const { clock, advance } = harness(60);
    clock.play();
    advance(20_000);
    expect(clock.getTime()).toBeLessThanOrEqual(1.5);
  });
  it('rests on a frame when paused or stepped', () => {
    const { clock, advance } = harness();
    clock.play();
    advance(110);
    clock.pause();
    expect(clock.getTime() * 30).toBeCloseTo(Math.round(clock.getTime() * 30), 6);
    const before = clock.getTime();
    clock.step(1);
    expect(clock.getTime()).toBeCloseTo(before + 1 / 30);
  });
  it('tells state listeners only about real changes', () => {
    const { clock } = harness();
    const listener = vi.fn();
    clock.subscribeState(listener);
    clock.play();
    clock.play();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('correctDrift', () => {
  it('ignores tiny errors, nudges the rate for small ones and seeks for large ones', () => {
    expect(correctDrift(1, 1.01, 1)).toEqual({ seekTo: null, rate: 1 });
    expect(correctDrift(1, 1.1, 1).rate).toBeGreaterThan(1);
    expect(correctDrift(1.1, 1, 1).rate).toBeLessThan(1);
    expect(correctDrift(1, 3, 1).seekTo).toBe(3);
  });
});
