import { proxyActivities } from '@temporalio/workflow';
import type { AiActivities, ControlPlaneActivities, FailureInfo, GenerateImageWorkflowInput, WorkflowOutcome } from '../workflow-types';
import { NO_FAILOVER_TYPES, describeFailure, failureType } from './failures';

const control = proxyActivities<ControlPlaneActivities>({
  startToCloseTimeout: '30 seconds',
  retry: { initialInterval: '1 second', maximumInterval: '30 seconds', maximumAttempts: 10 },
});

/**
 * Generates each variation in turn. Per variation: bounded retries on the assigned model, then fallback to the next
 * authorised candidate (never outside the list chosen at request time; a locked model has no fallback).
 * Cancellation is a database flag checked before each variation. Delivered outputs are charged, the rest released.
 */
export async function generateImageWorkflow(input: GenerateImageWorkflowInput): Promise<WorkflowOutcome> {
  const ai = proxyActivities<AiActivities>({
    taskQueue: input.taskQueues.ai,
    startToCloseTimeout: '5 minutes',
    retry: {
      initialInterval: '2 seconds',
      backoffCoefficient: 2,
      maximumAttempts: 3,
      nonRetryableErrorTypes: ['InvalidRequest', 'ContentPolicy', 'ProviderNotConfigured'],
    },
  });
  const { generationId } = input;
  const plan = await control.beginGeneration({ generationId });
  if (!plan) return { status: 'SKIPPED' };

  const delivered = new Set(plan.completedVariations);
  let lastFailure: FailureInfo | null = null;
  let canceled = false;
  let aborted = false;

  for (let v = 0; v < plan.variations && !aborted; v++) {
    if (delivered.has(v)) continue;
    if (await control.isGenerationCancelRequested({ generationId })) {
      canceled = true;
      break;
    }
    for (const candidate of plan.candidates) {
      try {
        const output = await ai.generate_image({
          ...plan.baseRequest,
          variationIndex: v,
          provider: candidate.provider,
          modelKey: candidate.modelKey,
          seed: plan.seedBase + v,
          storage: { bucket: plan.bucket, objectKey: `${plan.objectKeyPrefix}/v${v}` },
        });
        await control.recordGeneratedAsset({ generationId, variationIndex: v, output });
        delivered.add(v);
        break;
      } catch (err) {
        lastFailure = describeFailure(err);
        await control.recordAttemptFailure({ generationId, variationIndex: v, modelKey: candidate.modelKey, provider: candidate.provider, ...lastFailure });
        if (NO_FAILOVER_TYPES.has(failureType(err) ?? '')) {
          aborted = true;
          break;
        }
      }
    }
    await control.reportProgress({
      generationId,
      completed: delivered.size,
      total: plan.variations,
      message: `${delivered.size} of ${plan.variations} images ready`,
    });
  }

  const outcome = canceled
    ? 'CANCELED'
    : delivered.size === plan.variations
      ? 'SUCCEEDED'
      : delivered.size > 0
        ? 'PARTIALLY_SUCCEEDED'
        : 'FAILED';
  await control.finishGeneration({ generationId, outcome, ...(outcome === 'SUCCEEDED' || outcome === 'CANCELED' ? {} : (lastFailure ?? {})) });
  return { status: outcome };
}
