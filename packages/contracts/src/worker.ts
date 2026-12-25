/**
 * Payloads exchanged between TypeScript workflows and Python activities (task queue `ai-python`).
 * JSON Schemas are generated from these for the Python contract test: `pnpm --filter @acp/contracts gen:schemas`.
 */
import { z } from 'zod';
import { AspectRatio, TrackKind } from './enums';
import { BriefContent, BriefInterpretation, DirectionProposal } from './creative';
import { EditProposalPayload, RationalTime } from './timeline';

export const AI_PYTHON_TASK_QUEUE = 'ai-python';
export const CONTROL_PLANE_TASK_QUEUE = 'control-plane';

export const ProviderUsage = z.object({
  inputTokens: z.number().int().min(0).nullable(),
  outputTokens: z.number().int().min(0).nullable(),
  /** Provider cost in micro-units of `currency`, if the provider reports or we can compute it. */
  providerCostMicros: z.number().int().min(0).nullable(),
  currency: z.string().length(3).nullable(),
});
export type ProviderUsage = z.infer<typeof ProviderUsage>;

export const InterpretBriefActivityInput = z.object({
  agentRunId: z.uuid(),
  provider: z.string(),
  modelKey: z.string(),
  brief: BriefContent,
  directionCount: z.number().int().min(2).max(3),
});
export type InterpretBriefActivityInput = z.infer<typeof InterpretBriefActivityInput>;

export const InterpretBriefActivityOutput = z.object({
  provider: z.string(),
  modelKey: z.string(),
  isMock: z.boolean(),
  providerRequestId: z.string().nullable(),
  interpretation: BriefInterpretation,
  directions: z.array(DirectionProposal).min(1).max(5),
  usage: ProviderUsage,
});
export type InterpretBriefActivityOutput = z.infer<typeof InterpretBriefActivityOutput>;

export const GenerateImageActivityInput = z.object({
  generationId: z.uuid(),
  variationIndex: z.number().int().min(0),
  provider: z.string(),
  modelKey: z.string(),
  prompt: z.string(),
  negativePrompt: z.string().nullable(),
  aspectRatio: AspectRatio,
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  seed: z.number().int().min(0),
  storage: z.object({ bucket: z.string(), objectKey: z.string() }),
});
export type GenerateImageActivityInput = z.infer<typeof GenerateImageActivityInput>;

export const GenerateImageActivityOutput = z.object({
  provider: z.string(),
  modelKey: z.string(),
  isMock: z.boolean(),
  providerRequestId: z.string().nullable(),
  objectKey: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().positive(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  revisedPrompt: z.string().nullable(),
  usage: ProviderUsage,
});
export type GenerateImageActivityOutput = z.infer<typeof GenerateImageActivityOutput>;

export const TimelineClipSnapshot = z.object({
  id: z.uuid(),
  trackId: z.uuid(),
  trackKind: TrackKind,
  assetId: z.uuid(),
  sortIndex: z.number().int().min(0),
  start: RationalTime,
  duration: RationalTime,
  assetKind: z.string(),
  label: z.string().nullable(),
});
export type TimelineClipSnapshot = z.infer<typeof TimelineClipSnapshot>;

export const ProposeTimelineEditsActivityInput = z.object({
  agentRunId: z.uuid(),
  provider: z.string(),
  modelKey: z.string(),
  instruction: z.string().min(1).max(2000),
  clips: z.array(TimelineClipSnapshot),
  assetIds: z.array(z.uuid()),
});
export type ProposeTimelineEditsActivityInput = z.infer<typeof ProposeTimelineEditsActivityInput>;

export const ProposeTimelineEditsActivityOutput = z.object({
  provider: z.string(),
  modelKey: z.string(),
  isMock: z.boolean(),
  providerRequestId: z.string().nullable(),
  proposal: EditProposalPayload,
  usage: ProviderUsage,
});
export type ProposeTimelineEditsActivityOutput = z.infer<typeof ProposeTimelineEditsActivityOutput>;

/** Error `type` values raised by Python activities. Non-retryable types are never retried or failed over. */
export const ActivityErrorType = {
  PROVIDER_UNAVAILABLE: 'ProviderUnavailable',
  PROVIDER_TIMEOUT: 'ProviderTimeout',
  INVALID_REQUEST: 'InvalidRequest',
  CONTENT_POLICY: 'ContentPolicy',
  NOT_CONFIGURED: 'ProviderNotConfigured',
} as const;

export const NON_RETRYABLE_ACTIVITY_ERRORS = [
  ActivityErrorType.INVALID_REQUEST,
  ActivityErrorType.CONTENT_POLICY,
  ActivityErrorType.NOT_CONFIGURED,
];
