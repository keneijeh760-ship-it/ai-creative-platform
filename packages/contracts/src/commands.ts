import { z } from 'zod';
import { AspectRatio, ModelSelectionMode } from './enums';
import { BriefContent, BriefInterpretation, DirectionContent, DirectionProposal } from './creative';

const Uuid = z.uuid();

export const CommandPayloads = {
  UpdateProjectMetadata: z
    .object({
      name: z.string().trim().min(1).max(120).optional(),
      description: z.string().trim().max(2000).nullable().optional(),
    })
    .strict()
    .refine((v) => v.name !== undefined || v.description !== undefined, 'Provide name or description'),
  ArchiveProject: z.object({}).strict(),
  UnarchiveProject: z.object({}).strict(),
  UpdateBrief: BriefContent.strict(),
  InterpretBrief: z.object({ directionCount: z.number().int().min(2).max(3).default(3) }).strict(),
  RecordBriefInterpretation: z
    .object({
      agentRunId: Uuid,
      briefVersion: z.number().int().min(1),
      interpretation: BriefInterpretation,
      directions: z.array(DirectionProposal).min(1).max(5),
    })
    .strict(),
  UpdateCreativeDirection: z
    .object({
      directionId: Uuid,
      patch: DirectionContent.partial()
        .strict()
        .refine((v) => Object.keys(v).length > 0, 'Patch must change at least one field'),
    })
    .strict(),
  ApproveCreativeDirection: z.object({ directionId: Uuid }).strict(),
  RejectCreativeDirection: z.object({ directionId: Uuid }).strict(),
  GenerateImage: z
    .object({
      prompt: z.string().trim().min(1).max(4000),
      negativePrompt: z.string().trim().max(2000).nullable().default(null),
      aspectRatio: AspectRatio,
      variations: z.number().int().min(1).max(4),
      creativeDirectionId: Uuid.nullable().default(null),
      model: z
        .object({
          mode: ModelSelectionMode,
          modelKey: z.string().min(1).max(100).nullable().default(null),
          locked: z.boolean().default(false),
        })
        .strict()
        .refine((m) => m.mode === 'AUTO' || m.modelKey !== null, 'modelKey is required unless mode is AUTO')
        .refine((m) => !m.locked || m.modelKey !== null, 'A locked model requires modelKey'),
      billingAccountId: Uuid.nullable().default(null),
    })
    .strict(),
  CancelGeneration: z.object({ generationId: Uuid }).strict(),
  DeleteAsset: z.object({ assetId: Uuid, acknowledgeDependencies: z.boolean().default(false) }).strict(),
} as const;

export type CommandType = keyof typeof CommandPayloads;
export const COMMAND_TYPES = Object.keys(CommandPayloads) as CommandType[];
export type CommandPayload<T extends CommandType> = z.infer<(typeof CommandPayloads)[T]>;
export type CommandPayloadInput<T extends CommandType> = z.input<(typeof CommandPayloads)[T]>;

export const CommandEnvelope = z.object({
  type: z.enum(COMMAND_TYPES as [CommandType, ...CommandType[]]),
  version: z.number().int().min(1).default(1),
  idempotencyKey: z.string().min(8).max(128),
  expectedRevision: z.number().int().min(0),
  leaseToken: z.string().min(16).max(200).nullable().default(null),
  confirmed: z.boolean().default(false),
  payload: z.unknown(),
});
export type CommandEnvelope = z.infer<typeof CommandEnvelope>;
export type CommandEnvelopeInput = z.input<typeof CommandEnvelope>;

export interface CommandResult<R = unknown> {
  operationId: string;
  revision: number;
  replayed: boolean;
  result: R;
}

/** Returned with CONFIRMATION_REQUIRED so the client can show what it is confirming. */
export interface ConfirmationDetails {
  risk: 'MEDIUM' | 'HIGH';
  reasons: string[];
  estimatedCredits: number;
}
