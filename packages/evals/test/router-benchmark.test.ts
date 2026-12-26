import { describe, expect, it } from 'vitest';
import { runRouterBenchmark } from '../src/router-benchmark';

describe('router benchmark (simulated)', () => {
  it('spends fewer tokens and less money than always asking a strong model', async () => {
    const { old, now, requests, oldPromptSmallModelUsd } = await runRouterBenchmark();
    expect(now.inputTokens).toBeLessThan(old.inputTokens / 3);
    expect(now.usd).toBeLessThan(old.usd / 20);
    expect(now.usd).toBeLessThan(oldPromptSmallModelUsd);
    expect(now.rules).toBeGreaterThan(0);
    expect(now.cached).toBe(1);
    expect(now.escalated).toBe(1);
    expect(old.calls).toBe(requests);
  });
});
