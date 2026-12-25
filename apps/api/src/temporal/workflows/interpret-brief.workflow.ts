import { proxyActivities } from '@temporalio/workflow';
import type { AiActivities, ControlPlaneActivities, InterpretBriefWorkflowInput, WorkflowOutcome } from '../workflow-types';
import { describeFailure } from './failures';

const control = proxyActivities<ControlPlaneActivities>({
  startToCloseTimeout: '30 seconds',
  retry: { initialInterval: '1 second', maximumInterval: '30 seconds', maximumAttempts: 10 },
});

/**
 * Creative Director: interpret the brief and propose directions. Results go through the command bus as an AGENT
 * actor (with the requesting user's authority) and remain proposals until a person approves one.
 */
export async function interpretBriefWorkflow(input: InterpretBriefWorkflowInput): Promise<WorkflowOutcome> {
  const ai = proxyActivities<AiActivities>({
    taskQueue: input.taskQueues.ai,
    startToCloseTimeout: '3 minutes',
    scheduleToCloseTimeout: '10 minutes',
    retry: {
      initialInterval: '2 seconds',
      backoffCoefficient: 2,
      maximumAttempts: 3,
      nonRetryableErrorTypes: ['InvalidRequest', 'ContentPolicy', 'ProviderNotConfigured'],
    },
  });

  const started = await control.beginAgentRun({ agentRunId: input.agentRunId });
  if (!started) return { status: 'SKIPPED' };
  try {
    const output = await ai.interpret_brief(started.activityInput);
    await control.recordInterpretation({ agentRunId: input.agentRunId, projectId: started.projectId, briefVersion: started.briefVersion, output });
    return { status: 'SUCCEEDED' };
  } catch (err) {
    await control.failAgentRun({ agentRunId: input.agentRunId, ...describeFailure(err) });
    return { status: 'FAILED' };
  }
}
