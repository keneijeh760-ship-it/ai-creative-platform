import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { STUCK, withoutStall } from '../stall';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('ends work that stops, and says at which step', async () => {
  const work = withoutStall(async (step) => {
    step('sound');
    await new Promise(() => undefined);
  });
  const failed = expect(work).rejects.toThrow(`${STUCK} and could not be finished (at: sound)`);
  await vi.advanceTimersByTimeAsync(61_000);
  await failed;
});

it('leaves slow work alone while it still moves', async () => {
  const work = withoutStall(async (step) => {
    for (let i = 0; i < 10; i++) {
      step('picture');
      await new Promise((done) => setTimeout(done, 50_000));
    }
    return 'made';
  });
  await vi.advanceTimersByTimeAsync(510_000);
  await expect(work).resolves.toBe('made');
  expect(vi.getTimerCount()).toBe(0);
});
