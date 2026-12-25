import { BudgetExceededError } from './budget';
import { NotConfiguredError } from './model';
import { AiUnavailableError } from './server-client';

/** Where an answer came from. Shown to the user with every result. */
export interface AnswerSource {
  kind: 'rules' | 'cache' | 'model';
  label: string;
}

export interface LadderStep {
  source: AnswerSource;
  outcome: 'answered' | 'skipped' | 'rejected' | 'failed';
  detail: string;
}

export interface Rung<T> {
  source: AnswerSource;
  /** How often to ask again on the same rung after a rejected answer. */
  repairs?: number;
  /** Null means "not something I can answer". `rejection` says why the previous answer was refused. */
  run(rejection: string | null, trail: readonly LadderStep[]): Promise<T | null>;
}

export type Verdict = { ok: true } | { ok: false; reason: string };

export interface LadderResult<T> {
  value: T;
  source: AnswerSource;
  trail: LadderStep[];
}

export class LadderFailedError extends Error {
  constructor(
    message: string,
    readonly trail: LadderStep[],
    readonly lastError: unknown,
  ) {
    super(message);
    this.name = 'LadderFailedError';
  }
}

/**
 * Tries the cheapest way first and moves up only when an answer is missing or fails the product's own checks.
 * Running out of budget stops the whole climb: a stronger model would only cost more.
 */
export async function climb<T>(options: {
  rungs: Rung<T>[];
  validate: (value: T, source: AnswerSource) => Verdict | Promise<Verdict>;
  signal?: AbortSignal;
}): Promise<LadderResult<T>> {
  const trail: LadderStep[] = [];
  let rejection: string | null = null;
  let lastError: unknown = null;
  for (const rung of options.rungs) {
    for (let turn = 0; turn <= (rung.repairs ?? 0); turn++) {
      if (options.signal?.aborted) throw new Error('Cancelled');
      let value: T | null;
      try {
        value = await rung.run(rejection, trail);
      } catch (error) {
        if (options.signal?.aborted || error instanceof BudgetExceededError || error instanceof NotConfiguredError || error instanceof AiUnavailableError) throw error;
        lastError = error;
        trail.push({ source: rung.source, outcome: 'failed', detail: error instanceof Error ? error.message : 'Failed' });
        break;
      }
      if (value === null) {
        trail.push({ source: rung.source, outcome: 'skipped', detail: 'Not something this step can answer' });
        break;
      }
      const verdict = await options.validate(value, rung.source);
      if (verdict.ok) {
        trail.push({ source: rung.source, outcome: 'answered', detail: 'Passed the checks' });
        return { value, source: rung.source, trail };
      }
      lastError = null;
      rejection = verdict.reason.slice(0, 500);
      trail.push({ source: rung.source, outcome: 'rejected', detail: rejection });
    }
  }
  const last = trail.filter((step) => step.outcome !== 'skipped').at(-1);
  throw new LadderFailedError(last ? last.detail : 'Nothing could answer the request.', trail, lastError);
}
