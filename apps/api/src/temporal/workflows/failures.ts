import { ActivityFailure, ApplicationFailure, TimeoutFailure } from '@temporalio/workflow';
import type { FailureInfo } from '../workflow-types';

const USER_MESSAGES: Record<string, string> = {
  ProviderUnavailable: 'The AI provider is unavailable right now. Try again shortly.',
  ProviderTimeout: 'The AI provider took too long to respond.',
  ContentPolicy: 'The provider declined this request under its content policy. Rephrase the prompt and try again.',
  ProviderNotConfigured: 'This model is not configured on the server.',
  InvalidRequest: 'The request was rejected as invalid.',
};

/** Non-retryable failures are not failed over to another model: the request itself is the problem. */
export const NO_FAILOVER_TYPES = new Set(['InvalidRequest', 'ContentPolicy']);

export function describeFailure(err: unknown): FailureInfo {
  const cause = err instanceof ActivityFailure ? err.cause : err;
  if (cause instanceof ApplicationFailure) {
    const code = cause.type ?? 'Unknown';
    return { errorCode: code, errorMessage: USER_MESSAGES[code] ?? cause.message.slice(0, 500) };
  }
  if (cause instanceof TimeoutFailure) {
    return { errorCode: 'ProviderTimeout', errorMessage: USER_MESSAGES.ProviderTimeout! };
  }
  return { errorCode: 'Unknown', errorMessage: 'The job failed unexpectedly.' };
}

export function failureType(err: unknown): string | null {
  const cause = err instanceof ActivityFailure ? err.cause : err;
  return cause instanceof ApplicationFailure ? (cause.type ?? null) : null;
}
