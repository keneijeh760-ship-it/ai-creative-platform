import type { ClipGroup, TimelineMarker } from './cutting';
import { z } from 'zod';
import type {
  ActorType,
  AgentRunStatus,
  AspectRatio,
  AssetKind,
  AssetLocality,
  AssetSource,
  DirectionStatus,
  ExportStatus,
  GenerationStatus,
  InterchangeFormat,
  ModelOperation,
  ModelSelectionMode,
  OwnerType,
  RiskLevel,
  TrackKind,
  TrackRole,
} from './enums';
import type { BriefContent, BriefInterpretation } from './creative';
import type { ProjectPermission } from './permissions';
import type { ClipEffects, EditProposalPayload, RationalTime, TextTitle } from './timeline';

export const CreateProjectRequest = z
  .object({
    name: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).nullable().default(null),
    owner: z
      .discriminatedUnion('type', [
        z.object({ type: z.literal('USER') }),
        z.object({ type: z.literal('ORGANIZATION'), organizationId: z.uuid() }),
      ])
      .default({ type: 'USER' }),
    idempotencyKey: z.string().min(8).max(128),
  })
  .strict();
export type CreateProjectRequest = z.infer<typeof CreateProjectRequest>;
export type CreateProjectRequestInput = z.input<typeof CreateProjectRequest>;

export const ListProjectsQuery = z.object({
  includeArchived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export const CreateOrganizationRequest = z
  .object({ name: z.string().trim().min(2).max(120) })
  .strict();

export const AcquireLeaseRequest = z.object({ sessionId: z.string().min(8).max(100) }).strict();
export const LeaseTokenRequest = z.object({ leaseToken: z.string().min(16).max(200) }).strict();

export interface OwnerView {
  type: OwnerType;
  id: string;
  name: string;
}

export interface ProjectSummaryView {
  id: string;
  name: string;
  description: string | null;
  owner: OwnerView;
  revision: number;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  thumbnailAssetId: string | null;
}

export interface LeaseView {
  held: boolean;
  heldByMe: boolean;
  holderDisplayName: string | null;
  expiresAt: string | null;
}

export interface BriefView extends BriefContent {
  version: number;
  updatedAt: string;
}

export interface BriefInterpretationView {
  id: string;
  briefVersion: number;
  agentRunId: string;
  interpretation: BriefInterpretation;
  createdAt: string;
}

export interface CreativeDirectionView {
  id: string;
  interpretationId: string;
  status: DirectionStatus;
  title: string;
  summary: string;
  visualStyle: string;
  mood: string;
  palette: string[];
  composition: string;
  promptSeed: string;
  rationaleSummary: string;
  editedByUser: boolean;
  approvedAt: string | null;
  createdAt: string;
}

export interface AgentRunView {
  id: string;
  agent: string;
  task: string;
  status: AgentRunStatus;
  provider: string | null;
  modelKey: string | null;
  isMock: boolean;
  rationaleSummary: string | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface GenerationAttemptView {
  id: string;
  variationIndex: number;
  attemptNumber: number;
  provider: string;
  modelKey: string;
  status: string;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface GenerationView {
  id: string;
  status: GenerationStatus;
  prompt: string;
  negativePrompt: string | null;
  aspectRatio: AspectRatio;
  variations: number;
  creativeDirectionId: string | null;
  selectionMode: ModelSelectionMode;
  modelLocked: boolean;
  requestedModelKey: string | null;
  candidateModelKeys: string[];
  usedModelKeys: string[];
  isMock: boolean;
  billingAccountId: string;
  estimatedCredits: number;
  settledCredits: number | null;
  progress: number;
  progressMessage: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  cancelRequested: boolean;
  createdAt: string;
  completedAt: string | null;
  outputAssetIds: string[];
  attempts: GenerationAttemptView[];
}

export interface AssetProvenance {
  generationId: string | null;
  prompt: string | null;
  negativePrompt: string | null;
  provider: string | null;
  modelKey: string | null;
  isMock: boolean;
  creativeDirectionId: string | null;
  aspectRatio: AspectRatio | null;
  seed: number | null;
  variationIndex: number | null;
  revisedPrompt: string | null;
  creditsCharged: number | null;
}

export interface AssetView {
  id: string;
  kind: AssetKind;
  source: AssetSource;
  locality: AssetLocality;
  fileName: string | null;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  sha256: string;
  durationSeconds: number | null;
  codec: string | null;
  frameRate: string | null;
  mediaIndexVersion: number | null;
  /** Null for local-only assets because no cloud object exists. */
  previewUrl: string | null;
  previewUrlExpiresAt: string | null;
  createdAt: string;
  provenance: AssetProvenance;
}

export interface ClipView {
  id: string;
  trackId: string;
  assetId: string;
  linkedClipId: string | null;
  sortIndex: number;
  start: RationalTime;
  duration: RationalTime;
  inPoint: RationalTime;
  outPoint: RationalTime | null;
  label: string | null;
  effects: ClipEffects | null;
  /** Left out while the clip is in no group. */
  group?: ClipGroup;
}

export interface TrackView {
  id: string;
  kind: TrackKind;
  role: TrackRole;
  name: string;
  sortIndex: number;
  muted: boolean;
  locked: boolean;
  clips: ClipView[];
}

export interface CompositionView {
  id: string;
  name: string;
  frameRate: RationalTime;
  width: number;
  height: number;
  tracks: TrackView[];
  /** Left out while the project has none. */
  titles?: TextTitle[];
  /** Left out while the project has none. */
  markers?: TimelineMarker[];
}

export interface EditProposalView {
  agentRunId: string;
  status: AgentRunStatus;
  isMock: boolean;
  instruction: string;
  proposal: EditProposalPayload | null;
  rationaleSummary: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface ExportJobView {
  id: string;
  status: ExportStatus;
  format: InterchangeFormat;
  progress: number;
  errorMessage: string | null;
  outputAssetId: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface UploadIntentView {
  uploadId: string;
  putUrl: string;
  putUrlExpiresAt: string;
  objectKey: string;
  mimeType: string;
  maxBytes: number;
}

export interface ProjectDetailView extends ProjectSummaryView {
  graphSchemaVersion: number;
  permissions: ProjectPermission[];
  lease: LeaseView;
  brief: BriefView | null;
  latestInterpretation: BriefInterpretationView | null;
  directions: CreativeDirectionView[];
  agentRuns: AgentRunView[];
  generations: GenerationView[];
  assets: AssetView[];
  composition: CompositionView | null;
  editProposal: EditProposalView | null;
  exports: ExportJobView[];
}

export interface OperationView {
  id: string;
  revision: number;
  commandType: string;
  commandVersion: number;
  actorType: ActorType;
  actorDisplayName: string | null;
  riskLevel: RiskLevel;
  summary: string;
  reversible: boolean;
  createdAt: string;
}

export interface AssetDependenciesView {
  assetId: string;
  dependents: { type: 'GENERATION_INPUT' | 'CLIP'; id: string; description: string }[];
}

export interface DownloadUrlView {
  url: string;
  expiresAt: string;
  fileName: string;
}

export interface ModelView {
  key: string;
  provider: string;
  displayName: string;
  operations: ModelOperation[];
  isMock: boolean;
  verified: boolean;
  available: boolean;
  creditWeight: number;
  aspectRatios: AspectRatio[];
  maxVariations: number;
  description: string;
}

export interface BillingAccountView {
  id: string;
  owner: OwnerView;
  planKey: string;
  availableCredits: number;
  reservedCredits: number;
}

export interface LedgerEntryView {
  id: string;
  type: string;
  amount: number;
  generationId: string | null;
  description: string;
  createdAt: string;
}

export interface OrganizationView {
  id: string;
  name: string;
  slug: string;
  roleKey: string;
  permissions: string[];
}

export interface RoutingPreviewView {
  candidates: ModelView[];
  recommendedModelKey: string | null;
  estimatedCredits: number;
}
