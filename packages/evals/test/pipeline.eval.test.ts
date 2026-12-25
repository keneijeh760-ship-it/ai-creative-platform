import { describe, expect, it } from 'vitest';
import { allPassed } from '../src/scorecards.js';
import { runAllEvals } from '../src/run-all.js';

describe('ADR-026 media/agent eval gates', () => {
  it(
    'passes S1–S5, M14 director, and M15 primitive scorecards on synthetic fixtures',
    async () => {
      const results = await runAllEvals();
      for (const r of results) {
        const failed = r.checks.filter((c) => !c.ok);
        expect(failed, `${r.process} failed: ${failed.map((f) => f.name).join(', ')}`).toEqual([]);
      }
      expect(allPassed(results)).toBe(true);
    },
    120_000,
  );
});
