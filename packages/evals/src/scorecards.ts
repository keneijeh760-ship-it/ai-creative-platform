export type EvalStatus = 'pass' | 'fail';

export interface EvalCheck {
  name: string;
  ok: boolean;
  detail: string;
}

export interface ScorecardResult {
  process:
    | 's1-probe'
    | 's2-index'
    | 's3-agent'
    | 's4-compile'
    | 's5-authoritative-render'
    | 'm14-director-privacy-budget'
    | 'm14-director-fallback-regression'
    | 'm15-primitives-render'
    | 'm15-proposal-overlay-compile';
  status: EvalStatus;
  checks: EvalCheck[];
  durationMs: number;
}

export function summarize(results: ScorecardResult[]): { passed: number; failed: number; results: ScorecardResult[] } {
  const passed = results.filter((r) => r.status === 'pass').length;
  return { passed, failed: results.length - passed, results };
}

export function allPassed(results: ScorecardResult[]): boolean {
  return results.every((r) => r.status === 'pass');
}

export function finish(process: ScorecardResult['process'], checks: EvalCheck[], started: number): ScorecardResult {
  return {
    process,
    status: checks.every((c) => c.ok) ? 'pass' : 'fail',
    checks,
    durationMs: Date.now() - started,
  };
}
