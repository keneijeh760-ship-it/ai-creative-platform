import { describe, expect, it } from 'vitest';
import { allPassed } from '../src/scorecards.js';
import { runLiveAcceptance } from '../src/live-acceptance.js';

describe('live-provider acceptance harness', () => {
  it(
    'always passes mock privacy gates and skips live without an opt-in Gateway key',
    async () => {
      const previous = process.env.ACP_RUN_LIVE_DIRECTOR;
      process.env.ACP_RUN_LIVE_DIRECTOR = '0';
      try {
        const { results, liveSkipped, skipReason } = await runLiveAcceptance();
        expect(liveSkipped).toBe(true);
        expect(skipReason).toMatch(/AI_GATEWAY_API_KEY/);
        expect(allPassed(results)).toBe(true);
        expect(results.every((r) => r.checks.every((c) => c.ok))).toBe(true);
      } finally {
        if (previous === undefined) delete process.env.ACP_RUN_LIVE_DIRECTOR;
        else process.env.ACP_RUN_LIVE_DIRECTOR = previous;
      }
    },
    90_000,
  );
});
