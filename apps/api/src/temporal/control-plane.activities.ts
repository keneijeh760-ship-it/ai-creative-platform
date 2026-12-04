import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ASPECT_RATIO_DIMENSIONS,
  type AspectRatio,
  type AssetProvenance,
  GenerateImageActivityOutput,
  InterpretBriefActivityInput,
  InterpretBriefActivityOutput,
} from '@acp/contracts';
import { ApplicationFailure } from '@temporalio/common';
import { generationObjectKey, StorageService } from '../assets/storage.service';
import { BillingService } from '../billing/billing.service';
import { CommandBus } from '../commands/command-bus.service';
import { AppError } from '../common/app-error';
import { PrismaService } from '../prisma/prisma.service';
import type { ControlPlaneActivities, FailureInfo, GenerationPlan, StartedAgentRun } from './workflow-types';

const ACTIVE_RUN = ['QUEUED', 'RUNNING'] as const;
const ACTIVE_GENERATION = ['QUEUED', 'RUNNING'] as const;

/** Stable per generation so a retried variation reproduces the same seed (and, for the mock, the same bytes). */
function seedBase(generationId: string): number {
  return parseInt(generationId.replace(/-/g, '').slice(0, 8), 16) % 1_000_000_000;
}

/** Domain errors (permission revoked, invalid state) will not fix themselves, so they are not retried. */
function nonRetryable(err: unknown): never {
  if (err instanceof AppError) throw ApplicationFailure.nonRetryable(err.message, err.code);
  throw err;
}

function parseOrFail<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false; error: { message: string } } }, value: unknown, what: string): T {
  const r = schema.safeParse(value);
  if (!r.success) throw ApplicationFailure.nonRetryable(`${what} failed contract validation: ${r.error.message.slice(0, 500)}`, 'InvalidProviderOutput');
  return r.data;
}

/**
 * Activities the workflows call back into the control plane with. All state changes to the project graph go
 * through the command bus or narrowly scoped status updates guarded by the current status (idempotent on retry).
 */
@Injectable()
export class ControlPlaneActivitiesService {
  private readonly logger = new Logger(ControlPlaneActivitiesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bus: CommandBus,
    private readonly billing: BillingService,
    private readonly storage: StorageService,
  ) {}

  activities(): ControlPlaneActivities {
    return {
      beginAgentRun: (i) => this.beginAgentRun(i.agentRunId),
      recordInterpretation: (i) => this.recordInterpretation(i),
      failAgentRun: (i) => this.failAgentRun(i.agentRunId, i),
      beginGeneration: (i) => this.beginGeneration(i.generationId),
      isGenerationCancelRequested: (i) => this.isCancelRequested(i.generationId),
      recordAttemptFailure: (i) => this.recordAttemptFailure(i),
      recordGeneratedAsset: (i) => this.recordGeneratedAsset(i),
      reportProgress: (i) => this.reportProgress(i),
      finishGeneration: (i) => this.finishGeneration(i),
    };
  }

  // ----------------------------------------------------------------- Creative Director

  async beginAgentRun(agentRunId: string): Promise<StartedAgentRun | null> {
    const run = await this.prisma.agentRun.findUnique({ where: { id: agentRunId }, include: { project: { include: { brief: true } } } });
    if (!run) throw ApplicationFailure.nonRetryable('Agent run not found', 'NotFound');
    if (!ACTIVE_RUN.includes(run.status as (typeof ACTIVE_RUN)[number])) return null;
    const brief = run.project.brief;
    if (!brief || run.project.deletedAt) {
      await this.failAgentRun(agentRunId, { errorCode: 'PRECONDITION_FAILED', errorMessage: 'The brief is no longer available.' });
      return null;
    }
    await this.prisma.agentRun.updateMany({
      where: { id: agentRunId, status: { in: [...ACTIVE_RUN] } },
      data: { status: 'RUNNING', startedAt: run.startedAt ?? new Date() },
    });
    const requested = run.input as { directionCount?: number };
    const activityInput = parseOrFail(
      InterpretBriefActivityInput,
      {
        agentRunId,
        provider: run.provider,
        modelKey: run.modelKey,
        directionCount: requested.directionCount ?? 3,
        brief: {
          text: brief.text,
          audience: brief.audience,
          tone: brief.tone,
          format: brief.format,
          aspectRatio: brief.aspectRatio,
          mustInclude: brief.mustInclude,
          avoid: brief.avoid,
        },
      },
      'Interpret brief input',
    );
    return { projectId: run.projectId, briefVersion: brief.version, activityInput };
  }

  async recordInterpretation(input: { agentRunId: string; projectId: string; briefVersion: number; output: unknown }): Promise<void> {
    const output = parseOrFail(InterpretBriefActivityOutput, input.output, 'Interpretation');
    await this.prisma.usageRecord.createMany({
      data: [
        {
          agentRunId: input.agentRunId,
          idempotencyKey: `agent-run:${input.agentRunId}:usage`,
          provider: output.provider,
          modelKey: output.modelKey,
          isMock: output.isMock,
          providerRequestId: output.providerRequestId,
          inputTokens: output.usage.inputTokens,
          outputTokens: output.usage.outputTokens,
          providerCostMicros: output.usage.providerCostMicros === null ? null : BigInt(output.usage.providerCostMicros),
          currency: output.usage.currency,
        },
      ],
      skipDuplicates: true,
    });
    const project = await this.prisma.project.findUniqueOrThrow({ where: { id: input.projectId }, select: { revision: true } });
    await this.bus
      .execute(
        input.projectId,
        {
          type: 'RecordBriefInterpretation',
          version: 1,
          idempotencyKey: `agent-run:${input.agentRunId}:record`,
          expectedRevision: project.revision,
          leaseToken: null,
          confirmed: false,
          payload: { agentRunId: input.agentRunId, briefVersion: input.briefVersion, interpretation: output.interpretation, directions: output.directions },
        },
        { type: 'AGENT', userId: null, agentRunId: input.agentRunId },
      )
      .catch(nonRetryable);
  }

  async failAgentRun(agentRunId: string, failure: FailureInfo): Promise<void> {
    await this.prisma.agentRun.updateMany({
      where: { id: agentRunId, status: { in: [...ACTIVE_RUN] } },
      data: { status: 'FAILED', errorCode: failure.errorCode, errorMessage: failure.errorMessage.slice(0, 1000), completedAt: new Date() },
    });
  }

  // ----------------------------------------------------------------- Image generation

  async beginGeneration(generationId: string): Promise<GenerationPlan | null> {
    const g = await this.prisma.generation.findUnique({ where: { id: generationId }, include: { outputs: { select: { variationIndex: true } } } });
    if (!g) throw ApplicationFailure.nonRetryable('Generation not found', 'NotFound');
    if (!ACTIVE_GENERATION.includes(g.status as (typeof ACTIVE_GENERATION)[number])) return null;
    const models = await this.prisma.aiModel.findMany({ where: { key: { in: g.candidateModelKeys } } });
    const candidates = g.candidateModelKeys.flatMap((key) => {
      const m = models.find((x) => x.key === key);
      return m ? [{ modelKey: m.key, provider: m.provider }] : [];
    });
    await this.prisma.generation.updateMany({
      where: { id: generationId, status: { in: [...ACTIVE_GENERATION] } },
      data: { status: 'RUNNING', startedAt: g.startedAt ?? new Date(), progressMessage: 'Generating' },
    });
    const dims = ASPECT_RATIO_DIMENSIONS[g.aspectRatio as AspectRatio];
    return {
      projectId: g.projectId,
      candidates,
      variations: g.variations,
      completedVariations: g.outputs.flatMap((o) => (o.variationIndex === null ? [] : [o.variationIndex])),
      baseRequest: {
        generationId,
        prompt: g.prompt,
        negativePrompt: g.negativePrompt,
        aspectRatio: g.aspectRatio as AspectRatio,
        width: dims.width,
        height: dims.height,
      },
      bucket: this.storage.bucket,
      objectKeyPrefix: generationObjectKey(g.billingAccountId, g.projectId, g.id, 0).replace(/\/v0$/, ''),
      seedBase: seedBase(generationId),
    };
  }

  async isCancelRequested(generationId: string): Promise<boolean> {
    const g = await this.prisma.generation.findUniqueOrThrow({ where: { id: generationId }, select: { cancelRequestedAt: true } });
    return g.cancelRequestedAt !== null;
  }

  async recordAttemptFailure(i: { generationId: string; variationIndex: number; modelKey: string; provider: string } & FailureInfo): Promise<void> {
    const attemptNumber = (await this.prisma.generationAttempt.count({ where: { generationId: i.generationId, variationIndex: i.variationIndex } })) + 1;
    await this.prisma.generationAttempt.create({
      data: {
        generationId: i.generationId,
        variationIndex: i.variationIndex,
        attemptNumber,
        provider: i.provider,
        modelKey: i.modelKey,
        status: 'FAILED',
        errorCode: i.errorCode,
        errorMessage: i.errorMessage.slice(0, 1000),
        completedAt: new Date(),
      },
    });
  }

  /** Registers the stored output as an asset, plus its attempt and usage records. Idempotent per variation. */
  async recordGeneratedAsset(i: { generationId: string; variationIndex: number; output: unknown }): Promise<void> {
    const output = parseOrFail(GenerateImageActivityOutput, i.output, 'Generated image');
    await this.prisma.transact(async (tx) => {
      const g = await tx.generation.findUniqueOrThrow({ where: { id: i.generationId } });
      const existing = await tx.asset.findUnique({ where: { generationId_variationIndex: { generationId: g.id, variationIndex: i.variationIndex } } });
      if (existing) return;
      const expectedKey = generationObjectKey(g.billingAccountId, g.projectId, g.id, i.variationIndex);
      if (output.objectKey !== expectedKey || !g.candidateModelKeys.includes(output.modelKey)) {
        throw ApplicationFailure.nonRetryable('Worker output does not match the assigned job', 'InvalidProviderOutput');
      }
      const model = await tx.aiModel.findUniqueOrThrow({ where: { key: output.modelKey } });
      const provenance: AssetProvenance = {
        generationId: g.id,
        prompt: g.prompt,
        negativePrompt: g.negativePrompt,
        provider: output.provider,
        modelKey: output.modelKey,
        isMock: output.isMock,
        creativeDirectionId: g.creativeDirectionId,
        aspectRatio: g.aspectRatio as AspectRatio,
        seed: seedBase(g.id) + i.variationIndex,
        variationIndex: i.variationIndex,
        revisedPrompt: output.revisedPrompt,
        creditsCharged: model.creditWeight,
      };
      await tx.asset.create({
        data: {
          projectId: g.projectId,
          billingAccountId: g.billingAccountId,
          createdById: g.requestedById,
          generationId: g.id,
          variationIndex: i.variationIndex,
          kind: 'IMAGE',
          source: 'GENERATED',
          bucket: this.storage.bucket,
          objectKey: output.objectKey,
          mimeType: output.mimeType,
          sizeBytes: BigInt(output.sizeBytes),
          width: output.width,
          height: output.height,
          sha256: output.sha256,
          provenance: provenance as unknown as Prisma.InputJsonValue,
        },
      });
      const attemptNumber = (await tx.generationAttempt.count({ where: { generationId: g.id, variationIndex: i.variationIndex } })) + 1;
      await tx.generationAttempt.create({
        data: {
          generationId: g.id,
          variationIndex: i.variationIndex,
          attemptNumber,
          provider: output.provider,
          modelKey: output.modelKey,
          status: 'SUCCEEDED',
          providerRequestId: output.providerRequestId,
          completedAt: new Date(),
        },
      });
      await tx.usageRecord.create({
        data: {
          generationId: g.id,
          idempotencyKey: `generation:${g.id}:v${i.variationIndex}:usage`,
          provider: output.provider,
          modelKey: output.modelKey,
          isMock: output.isMock,
          providerRequestId: output.providerRequestId,
          inputTokens: output.usage.inputTokens,
          outputTokens: output.usage.outputTokens,
          outputs: 1,
          providerCostMicros: output.usage.providerCostMicros === null ? null : BigInt(output.usage.providerCostMicros),
          currency: output.usage.currency,
        },
      });
    });
  }

  async reportProgress(i: { generationId: string; completed: number; total: number; message: string }): Promise<void> {
    await this.prisma.generation.updateMany({
      where: { id: i.generationId, status: 'RUNNING' },
      data: { progress: Math.round((i.completed / i.total) * 100), progressMessage: i.message },
    });
  }

  /** Charges delivered outputs at the weight of the model that produced them and releases the rest. */
  async finishGeneration(i: { generationId: string; outcome: 'SUCCEEDED' | 'PARTIALLY_SUCCEEDED' | 'FAILED' | 'CANCELED' } & Partial<FailureInfo>): Promise<void> {
    const outputs = await this.prisma.asset.findMany({ where: { generationId: i.generationId }, select: { provenance: true } });
    const consumed = outputs.reduce((sum, a) => sum + ((a.provenance as unknown as AssetProvenance).creditsCharged ?? 0), 0);
    const delivered = outputs.length;
    await this.billing.finalize({
      generationId: i.generationId,
      consumedCredits: consumed,
      description: `${delivered} image${delivered === 1 ? '' : 's'} delivered`,
    });
    const g = await this.prisma.generation.findUniqueOrThrow({ where: { id: i.generationId }, select: { variations: true } });
    const message =
      i.outcome === 'SUCCEEDED'
        ? 'Done'
        : i.outcome === 'CANCELED'
          ? `Cancelled. ${delivered} of ${g.variations} images kept.`
          : i.outcome === 'PARTIALLY_SUCCEEDED'
            ? `${delivered} of ${g.variations} images delivered`
            : 'Failed';
    await this.prisma.generation.updateMany({
      where: { id: i.generationId, status: { in: [...ACTIVE_GENERATION] } },
      data: {
        status: i.outcome,
        settledCredits: consumed,
        progress: 100,
        progressMessage: message,
        errorCode: i.errorCode ?? null,
        errorMessage: i.errorMessage?.slice(0, 1000) ?? null,
        completedAt: new Date(),
      },
    });
    this.logger.log({ generationId: i.generationId, outcome: i.outcome, delivered, consumed }, 'generation finished');
  }
}
