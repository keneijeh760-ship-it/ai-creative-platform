import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type CommandPayload, ErrorCode } from '@acp/contracts';
import { AppError } from '../../common/app-error';
import { ModelRegistryService } from '../../models/model-registry.service';
import { type AppliedCommand, type CommandContext, type CommandDefinition, LOW_RISK } from '../command.types';

export const CREATIVE_DIRECTOR_AGENT = 'creative-director';
export const INTERPRET_BRIEF_TASK = 'interpret-brief';

async function assertVerified(ctx: CommandContext): Promise<void> {
  const user = await ctx.tx.user.findUniqueOrThrow({ where: { id: ctx.authorityUserId }, select: { emailVerifiedAt: true } });
  if (!user.emailVerifiedAt) {
    throw new AppError(ErrorCode.EMAIL_NOT_VERIFIED, 'Verify your email address before starting AI work');
  }
}

async function loadDirection(ctx: CommandContext, directionId: string) {
  const direction = await ctx.tx.creativeDirection.findUnique({ where: { id: directionId } });
  if (!direction || direction.projectId !== ctx.project.id) throw AppError.notFound('Creative direction');
  return direction;
}

@Injectable()
export class InterpretBriefCommand implements CommandDefinition<'InterpretBrief'> {
  readonly type = 'InterpretBrief' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly models: ModelRegistryService) {}

  async preconditions(ctx: CommandContext): Promise<void> {
    await assertVerified(ctx);
    const brief = await ctx.tx.projectBrief.findUnique({ where: { projectId: ctx.project.id } });
    if (!brief) throw AppError.precondition('Write a brief before asking the Creative Director to interpret it');
    const active = await ctx.tx.agentRun.count({
      where: { projectId: ctx.project.id, task: INTERPRET_BRIEF_TASK, status: { in: ['QUEUED', 'RUNNING'] } },
    });
    if (active > 0) throw AppError.precondition('The Creative Director is already working on this brief');
  }

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'InterpretBrief'>): Promise<AppliedCommand> {
    const brief = await ctx.tx.projectBrief.findUniqueOrThrow({ where: { projectId: ctx.project.id } });
    const { candidates } = await this.models.route(
      { operation: 'BRIEF_INTERPRETATION', mode: 'AUTO', modelKey: null, locked: false },
      ctx.tx,
    );
    const model = candidates[0]!;
    const run = await ctx.tx.agentRun.create({
      data: {
        projectId: ctx.project.id,
        requestedById: ctx.authorityUserId,
        agent: CREATIVE_DIRECTOR_AGENT,
        task: INTERPRET_BRIEF_TASK,
        provider: model.provider,
        modelKey: model.key,
        isMock: model.isMock,
        input: { briefVersion: brief.version, directionCount: p.directionCount } as Prisma.InputJsonValue,
      },
    });
    return {
      result: { agentRunId: run.id, modelKey: model.key, isMock: model.isMock },
      summary: `Asked the Creative Director to interpret brief v${brief.version}${model.isMock ? ' (mock)' : ''}`,
      reversible: false,
      inverse: null,
      outbox: [{ type: 'agent_run.start', payload: { agentRunId: run.id } }],
    };
  }
}

/** Written by the Creative Director agent through the bus. Results are provisional proposals, never canon. */
@Injectable()
export class RecordBriefInterpretationCommand implements CommandDefinition<'RecordBriefInterpretation'> {
  readonly type = 'RecordBriefInterpretation' as const;
  readonly version = 1;
  readonly allowedActors = ['AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = false;

  async preconditions(ctx: CommandContext, p: CommandPayload<'RecordBriefInterpretation'>): Promise<void> {
    if (ctx.actor.agentRunId !== p.agentRunId) {
      throw new AppError(ErrorCode.ACTOR_NOT_ALLOWED, 'Agents may only record results for their own run');
    }
  }

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'RecordBriefInterpretation'>): Promise<AppliedCommand> {
    await ctx.tx.creativeDirection.updateMany({
      where: { projectId: ctx.project.id, status: 'PROPOSED' },
      data: { status: 'SUPERSEDED' },
    });
    const interpretation = await ctx.tx.briefInterpretation.create({
      data: {
        projectId: ctx.project.id,
        agentRunId: p.agentRunId,
        briefVersion: p.briefVersion,
        interpretation: p.interpretation as Prisma.InputJsonValue,
      },
    });
    const directionIds: string[] = [];
    for (const d of p.directions) {
      const created = await ctx.tx.creativeDirection.create({
        data: {
          projectId: ctx.project.id,
          interpretationId: interpretation.id,
          title: d.title,
          summary: d.summary,
          visualStyle: d.visualStyle,
          mood: d.mood,
          palette: d.palette,
          composition: d.composition,
          promptSeed: d.promptSeed,
          rationaleSummary: d.rationaleSummary,
        },
      });
      directionIds.push(created.id);
    }
    await ctx.tx.agentRun.update({
      where: { id: p.agentRunId },
      data: {
        status: 'SUCCEEDED',
        completedAt: new Date(),
        output: { interpretationId: interpretation.id, directionIds } as Prisma.InputJsonValue,
        rationaleSummary: `Interpreted brief v${p.briefVersion} and proposed ${p.directions.length} distinct directions for review.`,
      },
    });
    return {
      result: { interpretationId: interpretation.id, directionIds },
      summary: `Creative Director proposed ${p.directions.length} directions`,
      reversible: false,
      inverse: null,
    };
  }
}

@Injectable()
export class UpdateCreativeDirectionCommand implements CommandDefinition<'UpdateCreativeDirection'> {
  readonly type = 'UpdateCreativeDirection' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  async preconditions(ctx: CommandContext, p: CommandPayload<'UpdateCreativeDirection'>): Promise<void> {
    const d = await loadDirection(ctx, p.directionId);
    if (d.status === 'REJECTED' || d.status === 'SUPERSEDED') {
      throw AppError.precondition('Only proposed or approved directions can be edited');
    }
  }

  async assessRisk(ctx: CommandContext, p: CommandPayload<'UpdateCreativeDirection'>) {
    const d = await loadDirection(ctx, p.directionId);
    if (d.status === 'APPROVED') {
      return {
        level: 'MEDIUM' as const,
        reasons: ['This changes the approved creative direction (project canon) used by future generations'],
        requiresConfirmation: true,
      };
    }
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'UpdateCreativeDirection'>): Promise<AppliedCommand> {
    const d = await loadDirection(ctx, p.directionId);
    const previous: Record<string, unknown> = {};
    for (const key of Object.keys(p.patch) as (keyof typeof p.patch)[]) previous[key] = d[key];
    await ctx.tx.creativeDirection.update({ where: { id: d.id }, data: { ...p.patch, editedByUser: true } });
    return {
      result: {},
      summary: `Edited direction "${p.patch.title ?? d.title}"${d.status === 'APPROVED' ? ' (approved canon)' : ''}`,
      reversible: true,
      inverse: { type: 'UpdateCreativeDirection', payload: { directionId: d.id, patch: previous } },
    };
  }
}

@Injectable()
export class ApproveCreativeDirectionCommand implements CommandDefinition<'ApproveCreativeDirection'> {
  readonly type = 'ApproveCreativeDirection' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  async preconditions(ctx: CommandContext, p: CommandPayload<'ApproveCreativeDirection'>): Promise<void> {
    const d = await loadDirection(ctx, p.directionId);
    if (d.status === 'APPROVED') throw AppError.precondition('This direction is already approved');
  }

  assessRisk() {
    // The request itself is the explicit human approval.
    return { level: 'MEDIUM' as const, reasons: ['Sets the approved creative direction for the project'], requiresConfirmation: false };
  }

  async apply(ctx: CommandContext, p: CommandPayload<'ApproveCreativeDirection'>): Promise<AppliedCommand> {
    const d = await loadDirection(ctx, p.directionId);
    const previouslyApproved = await ctx.tx.creativeDirection.findFirst({
      where: { projectId: ctx.project.id, status: 'APPROVED' },
    });
    if (previouslyApproved) {
      await ctx.tx.creativeDirection.update({ where: { id: previouslyApproved.id }, data: { status: 'SUPERSEDED' } });
    }
    await ctx.tx.creativeDirection.update({
      where: { id: d.id },
      data: { status: 'APPROVED', approvedAt: new Date(), approvedById: ctx.authorityUserId },
    });
    return {
      result: { directionId: d.id, supersededDirectionId: previouslyApproved?.id ?? null },
      summary: `Approved direction "${d.title}"`,
      reversible: true,
      inverse: { directionId: d.id, previousStatus: d.status, previouslyApprovedId: previouslyApproved?.id ?? null },
    };
  }
}

@Injectable()
export class RejectCreativeDirectionCommand implements CommandDefinition<'RejectCreativeDirection'> {
  readonly type = 'RejectCreativeDirection' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  async preconditions(ctx: CommandContext, p: CommandPayload<'RejectCreativeDirection'>): Promise<void> {
    const d = await loadDirection(ctx, p.directionId);
    if (d.status !== 'PROPOSED') throw AppError.precondition('Only proposed directions can be rejected');
  }

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'RejectCreativeDirection'>): Promise<AppliedCommand> {
    const d = await loadDirection(ctx, p.directionId);
    await ctx.tx.creativeDirection.update({ where: { id: d.id }, data: { status: 'REJECTED' } });
    return {
      result: {},
      summary: `Rejected direction "${d.title}"`,
      reversible: true,
      inverse: { directionId: d.id, previousStatus: 'PROPOSED' },
    };
  }
}
