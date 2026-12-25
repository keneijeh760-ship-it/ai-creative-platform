import { z } from 'zod';
import type { RiskLevel } from './enums';

export const AIModelOperationSchema = z.enum([
  'TEXT_TO_IMAGE',
  'TEXT_TO_VIDEO',
  'IMAGE_TO_IMAGE',
  'TEXT_TO_AUDIO',
  'BRIEF_INTERPRETATION',
  'TIMELINE_EDIT',
  'VISION_INSPECT',
  'MEDIA_INDEX',
]);
export type AIModelOperation = z.infer<typeof AIModelOperationSchema>;

export const ModelProviderStatusSchema = z.enum(['AVAILABLE', 'UNAVAILABLE', 'DEGRADED', 'UNVERIFIED']);
export type ModelProviderStatus = z.infer<typeof ModelProviderStatusSchema>;

export interface ModelCapability {
  operation: AIModelOperation;
  aspectRatios: string[];
  maxVariations: number;
  creditWeight: number;
  maxResolution?: { width: number; height: number };
}

export interface ModelProviderInfo {
  id: string;
  displayName: string;
  status: ModelProviderStatus;
  capabilities: ModelCapability[];
  isVerified: boolean;
  costPerUnit?: number;
}

export interface GenerationRequest {
  operation: AIModelOperation;
  prompt: string;
  negativePrompt?: string;
  aspectRatio: string;
  variations: number;
  modelKey?: string;
  selectionMode: 'AUTO' | 'RECOMMENDED' | 'MANUAL';
  locked: boolean;
  metadata?: Record<string, unknown>;
}

export interface CostEstimate {
  estimatedCredits: number;
  minCredits: number;
  maxCredits: number;
  currency: string;
  breakdown: Array<{ component: string; credits: number }>;
}

export interface GenerationChunk {
  type: 'progress' | 'result' | 'error' | 'complete';
  progress?: number;
  progressMessage?: string;
  result?: {
    assetId: string;
    url?: string;
    metadata?: Record<string, unknown>;
  };
  error?: {
    code: string;
    message: string;
    retryable: boolean;
  };
}

export interface JobLifecycle {
  jobId: string;
  status: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'CANCELED' | 'PARTIALLY_SUCCEEDED';
  progress: number;
  progressMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
  retryCount: number;
  maxRetries: number;
}

export interface AIAssetProvenance {
  generationId: string | null;
  prompt: string | null;
  negativePrompt: string | null;
  provider: string | null;
  modelKey: string | null;
  isMock: boolean;
  creativeDirectionId: string | null;
  aspectRatio: string | null;
  seed: number | null;
  variationIndex: number | null;
  revisedPrompt: string | null;
  creditsCharged: number | null;
  createdAt: string;
}

export interface AgentRunInfo {
  id: string;
  agent: string;
  task: string;
  status: 'QUEUED' | 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  provider: string | null;
  modelKey: string | null;
  isMock: boolean;
  rationaleSummary: string | null;
  errorMessage: string | null;
  toolTrace: Array<{ tool: string; detail: string }>;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface ApprovalRequest {
  risk: RiskLevel;
  reasons: string[];
  estimatedCredits: number;
  operationType: string;
  description: string;
}

export interface CreditLedgerEntry {
  id: string;
  type: 'RESERVE' | 'SETTLE' | 'RELEASE' | 'CHARGE' | 'REFUND' | 'ADJUSTMENT';
  amount: number;
  generationId: string | null;
  description: string;
  idempotencyKey: string;
  createdAt: string;
}

export interface CreditBalance {
  availableCredits: number;
  reservedCredits: number;
  totalCredits: number;
}
