/**
 * Types shared by workflows (deterministic sandbox) and activity implementations. Type-only imports keep
 * Nest, Prisma and zod out of the workflow bundle.
 */
import type {
  GenerateImageActivityInput,
  GenerateImageActivityOutput,
  InterpretBriefActivityInput,
  InterpretBriefActivityOutput,
} from '@acp/contracts';

export interface TaskQueues {
  /** Python AI worker queue. Passed in so each environment (and each test) routes to its own workers. */
  ai: string;
}

export interface InterpretBriefWorkflowInput {
  agentRunId: string;
  taskQueues: TaskQueues;
}

export interface GenerateImageWorkflowInput {
  generationId: string;
  taskQueues: TaskQueues;
}

export interface WorkflowOutcome {
  status: 'SUCCEEDED' | 'PARTIALLY_SUCCEEDED' | 'FAILED' | 'CANCELED' | 'SKIPPED';
}

export interface StartedAgentRun {
  projectId: string;
  briefVersion: number;
  activityInput: InterpretBriefActivityInput;
}

export interface GenerationPlan {
  projectId: string;
  /** Model keys in fallback order. Locked models have exactly one. */
  candidates: { modelKey: string; provider: string }[];
  variations: number;
  /** Variation indexes already delivered (non-empty when the workflow resumes after a worker restart). */
  completedVariations: number[];
  baseRequest: Omit<GenerateImageActivityInput, 'variationIndex' | 'provider' | 'modelKey' | 'seed' | 'storage'>;
  bucket: string;
  /** Variation `i` is stored at `${objectKeyPrefix}/v${i}`, so retries overwrite rather than duplicate. */
  objectKeyPrefix: string;
  seedBase: number;
}

export interface FailureInfo {
  errorCode: string;
  errorMessage: string;
}

/** Activities implemented by the TypeScript control plane (task queue `control-plane`). */
export interface ControlPlaneActivities {
  beginAgentRun(input: { agentRunId: string }): Promise<StartedAgentRun | null>;
  recordInterpretation(input: { agentRunId: string; projectId: string; briefVersion: number; output: InterpretBriefActivityOutput }): Promise<void>;
  failAgentRun(input: { agentRunId: string } & FailureInfo): Promise<void>;

  beginGeneration(input: { generationId: string }): Promise<GenerationPlan | null>;
  isGenerationCancelRequested(input: { generationId: string }): Promise<boolean>;
  recordAttemptFailure(input: { generationId: string; variationIndex: number; modelKey: string; provider: string } & FailureInfo): Promise<void>;
  recordGeneratedAsset(input: { generationId: string; variationIndex: number; output: GenerateImageActivityOutput }): Promise<void>;
  reportProgress(input: { generationId: string; completed: number; total: number; message: string }): Promise<void>;
  finishGeneration(input: { generationId: string; outcome: 'SUCCEEDED' | 'PARTIALLY_SUCCEEDED' | 'FAILED' | 'CANCELED' } & Partial<FailureInfo>): Promise<void>;
}

/** Activities implemented by the Python AI worker. Names are snake_case to match the Python definitions. */
export interface AiActivities {
  interpret_brief(input: InterpretBriefActivityInput): Promise<InterpretBriefActivityOutput>;
  generate_image(input: GenerateImageActivityInput): Promise<GenerateImageActivityOutput>;
}
