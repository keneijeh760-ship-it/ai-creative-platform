import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { type CommandPayload, ErrorCode, TERMINAL_GENERATION_STATUSES } from '@acp/contracts';
import { AccessService } from '../../access/access.service';
import { BillingService } from '../../billing/billing.service';
import { AppError } from '../../common/app-error';
import { ModelRegistryService } from '../../models/model-registry.service';
import { type AppliedCommand, type CommandContext, type CommandDefinition, LOW_RISK, type RiskAssessment } from '../command.types';

interface GenerationPlan {
  billingAccountId: string;
  candidateKeys: string[];
  estimatedCredits: number;
}

@Injectable()
export class GenerateImageCommand implements CommandDefinition<'GenerateImage'> {
  readonly type = 'GenerateImage' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.generate' as const;
  readonly requiresLease = true;

  /** Memoised per payload object so preconditions, cost and apply agree within one command execution. */
  private readonly plans = new WeakMap<object, GenerationPlan>();

  constructor(
    private readonly models: ModelRegistryService,
    private readonly access: AccessService,
    private readonly billing: BillingService,
  ) {}

  async preconditions(ctx: CommandContext, p: CommandPayload<'GenerateImage'>): Promise<void> {
    const user = await ctx.tx.user.findUniqueOrThrow({ where: { id: ctx.authorityUserId } });
    if (!user.emailVerifiedAt) throw new AppError(ErrorCode.EMAIL_NOT_VERIFIED, 'Verify your email address before generating');

    if (p.creativeDirectionId) {
      const d = await ctx.tx.creativeDirection.findUnique({ where: { id: p.creativeDirectionId } });
      if (!d || d.projectId !== ctx.project.id) throw AppError.notFound('Creative direction');
      if (d.status !== 'APPROVED') throw AppError.precondition('Generate from the approved direction, or approve this one first');
    }

    // Exactly one funding account, validated against the requester's authority (never client-asserted).
    const billingAccountId = p.billingAccountId ?? (await this.access.defaultBillingAccountId(ctx.tx, ctx.authorityUserId, ctx.project));
    await this.access.assertCanUseBillingAccount(ctx.tx, ctx.authorityUserId, billingAccountId);
    const account = await ctx.tx.billingAccount.findUniqueOrThrow({ where: { id: billingAccountId }, include: { plan: true } });
    if (!account.plan.allowsGeneration) {
      throw AppError.precondition('This account’s plan does not include generation');
    }

    const { candidates } = await this.models.route(
      {
        operation: 'TEXT_TO_IMAGE',
        aspectRatio: p.aspectRatio,
        variations: p.variations,
        mode: p.model.mode,
        modelKey: p.model.modelKey,
        locked: p.model.locked,
      },
      ctx.tx,
    );
    // Reserve for the most expensive authorised candidate so fallback never exceeds the reservation.
    const maxWeight = Math.max(...candidates.map((m) => m.creditWeight));
    this.plans.set(p, {
      billingAccountId,
      candidateKeys: candidates.map((m) => m.key),
      estimatedCredits: maxWeight * p.variations,
    });
  }

  async estimateCredits(_ctx: CommandContext, p: CommandPayload<'GenerateImage'>): Promise<number> {
    return this.plan(p).estimatedCredits;
  }

  async assessRisk(ctx: CommandContext, _p: CommandPayload<'GenerateImage'>, estimatedCredits: number): Promise<RiskAssessment> {
    const user = await ctx.tx.user.findUniqueOrThrow({ where: { id: ctx.authorityUserId }, select: { autoApproveCreditLimit: true } });
    if (estimatedCredits > user.autoApproveCreditLimit) {
      return {
        level: 'HIGH',
        reasons: [`Uses up to ${estimatedCredits} credits. Delivered images are charged even if you regenerate.`],
        requiresConfirmation: true,
      };
    }
    return { level: 'MEDIUM', reasons: ['Within your auto-approve credit limit'], requiresConfirmation: false };
  }

  async apply(ctx: CommandContext, p: CommandPayload<'GenerateImage'>, estimatedCredits: number): Promise<AppliedCommand> {
    const plan = this.plan(p);
    const generationId = randomUUID();
    const primary = plan.candidateKeys[0]!;
    const isMock = (await ctx.tx.aiModel.findUniqueOrThrow({ where: { key: primary } })).isMock;
    await ctx.tx.generation.create({
      data: {
        id: generationId,
        projectId: ctx.project.id,
        requestedById: ctx.authorityUserId,
        billingAccountId: plan.billingAccountId,
        creativeDirectionId: p.creativeDirectionId,
        prompt: p.prompt,
        negativePrompt: p.negativePrompt,
        aspectRatio: p.aspectRatio,
        variations: p.variations,
        selectionMode: p.model.mode,
        modelLocked: p.model.locked,
        requestedModelKey: p.model.modelKey,
        candidateModelKeys: plan.candidateKeys,
        idempotencyKey: `gen:${generationId}`,
        estimatedCredits,
        workflowId: `generation-${generationId}`,
        progressMessage: 'Queued',
      },
    });
    await this.billing.reserve(ctx.tx, {
      billingAccountId: plan.billingAccountId,
      generationId,
      projectId: ctx.project.id,
      actorUserId: ctx.authorityUserId,
      amount: estimatedCredits,
    });
    return {
      result: { generationId, estimatedCredits, candidateModelKeys: plan.candidateKeys, isMock },
      summary: `Started ${p.variations} image ${p.variations === 1 ? 'variation' : 'variations'} with ${primary}${p.model.locked ? ' (locked)' : ''}`,
      reversible: false,
      inverse: null,
      outbox: [{ type: 'generation.start', payload: { generationId } }],
    };
  }

  private plan(p: object): GenerationPlan {
    const plan = this.plans.get(p);
    if (!plan) throw new AppError(ErrorCode.INTERNAL, 'Generation plan missing; preconditions did not run');
    return plan;
  }
}

/**
 * Records the cancellation request. The workflow checks it before each variation: work not yet started is
 * skipped and released; a variation already running at the provider may complete and is charged if delivered.
 */
@Injectable()
export class CancelGenerationCommand implements CommandDefinition<'CancelGeneration'> {
  readonly type = 'CancelGeneration' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.generate' as const;
  readonly requiresLease = true;

  async preconditions(ctx: CommandContext, p: CommandPayload<'CancelGeneration'>): Promise<void> {
    const g = await ctx.tx.generation.findUnique({ where: { id: p.generationId } });
    if (!g || g.projectId !== ctx.project.id) throw AppError.notFound('Generation');
    if (TERMINAL_GENERATION_STATUSES.includes(g.status)) throw AppError.precondition('This generation has already finished');
    if (g.cancelRequestedAt) throw AppError.precondition('Cancellation was already requested');
  }

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'CancelGeneration'>): Promise<AppliedCommand> {
    await ctx.tx.generation.update({
      where: { id: p.generationId },
      data: { cancelRequestedAt: new Date(), progressMessage: 'Cancelling…' },
    });
    return { result: {}, summary: 'Requested cancellation of a generation', reversible: false, inverse: null };
  }
}

@Injectable()
export class DeleteAssetCommand implements CommandDefinition<'DeleteAsset'> {
  readonly type = 'DeleteAsset' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'asset.delete' as const;
  readonly requiresLease = true;

  async preconditions(ctx: CommandContext, p: CommandPayload<'DeleteAsset'>): Promise<void> {
    const asset = await ctx.tx.asset.findUnique({ where: { id: p.assetId } });
    if (!asset || asset.projectId !== ctx.project.id || asset.status === 'DELETED') throw AppError.notFound('Asset');
    const dependents = await ctx.tx.generationInputAsset.findMany({ where: { assetId: p.assetId }, select: { generationId: true } });
    const clips = await ctx.tx.clip.findMany({ where: { assetId: p.assetId }, select: { id: true } });
    if ((dependents.length > 0 || clips.length > 0) && !p.acknowledgeDependencies) {
      throw new AppError(ErrorCode.DEPENDENCIES_EXIST, 'Other work in this project uses this asset', {
        dependents: [
          ...dependents.map((d) => ({ type: 'GENERATION_INPUT' as const, id: d.generationId })),
          ...clips.map((c) => ({ type: 'CLIP' as const, id: c.id })),
        ],
      });
    }
  }

  assessRisk(): RiskAssessment {
    return {
      level: 'HIGH',
      reasons: ['Deleting an asset is permanent. It cannot be restored from the app.'],
      requiresConfirmation: true,
    };
  }

  async apply(ctx: CommandContext, p: CommandPayload<'DeleteAsset'>): Promise<AppliedCommand> {
    await ctx.tx.clip.deleteMany({ where: { assetId: p.assetId } });
    const asset = await ctx.tx.asset.update({
      where: { id: p.assetId },
      data: { status: 'DELETED', deletedAt: new Date() },
    });
    return {
      result: {},
      summary: 'Deleted an asset',
      reversible: false,
      inverse: null,
      outbox: [{ type: 'asset.purge', payload: { assetId: asset.id, objectKey: asset.objectKey } }],
    };
  }
}
