import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  type CommandPayload,
  type EditProposalPayload,
  type TimelineEditAction,
  rationalSeconds,
  ErrorCode,
  EditProposalPayload as EditProposalSchema,
} from '@acp/contracts';
import { AppError } from '../../common/app-error';
import { ModelRegistryService } from '../../models/model-registry.service';
import { CompositionService } from '../../projects/composition.service';
import { type AppliedCommand, type CommandContext, type CommandDefinition, LOW_RISK } from '../command.types';
import { AddClipCommand, MoveClipCommand, RemoveClipCommand, ReorderClipsCommand, SplitClipCommand, TrimClipCommand } from './timeline.commands';

export const EDIT_AGENT = 'edit-agent';
export const PROPOSE_TIMELINE_EDITS_TASK = 'propose-timeline-edits';

function subtractRational(
  end: { numerator: number; denominator: number },
  start: { numerator: number; denominator: number },
) {
  return {
    numerator: end.numerator * start.denominator - start.numerator * end.denominator,
    denominator: end.denominator * start.denominator,
  };
}

function flattenInverse(inverse: Record<string, unknown>): Record<string, unknown>[] {
  const commands = inverse.commands;
  return Array.isArray(commands) ? commands.flatMap((command) => flattenInverse(command as Record<string, unknown>)) : [inverse];
}

async function assertVerified(ctx: CommandContext): Promise<void> {
  const user = await ctx.tx.user.findUniqueOrThrow({ where: { id: ctx.authorityUserId }, select: { emailVerifiedAt: true } });
  if (!user.emailVerifiedAt) {
    throw new AppError(ErrorCode.EMAIL_NOT_VERIFIED, 'Verify your email address before starting AI work');
  }
}

/** Deterministic mock edit planner (labelled). Mirrors what the Python mock will do. */
export function mockProposeTimelineEdits(input: {
  instruction: string;
  clips: { id: string; trackId: string; assetId: string; sortIndex: number; startNum: number; startDen: number; durNum: number; durDen: number }[];
  assetIds: string[];
}): EditProposalPayload {
  const text = input.instruction.toLowerCase();
  const actions: TimelineEditAction[] = [];

  if ((text.includes('add') || text.includes('place') || text.includes('sequence')) && input.assetIds.length > 0) {
    const onTimeline = new Set(input.clips.map((c) => c.assetId));
    for (const assetId of input.assetIds) {
      if (!onTimeline.has(assetId)) {
        actions.push({ type: 'AddClip', assetId, trackKind: 'VIDEO' });
        if (actions.length >= 4) break;
      }
    }
  }

  if (text.includes('remove') || text.includes('delete')) {
    const last = input.clips[input.clips.length - 1];
    if (last) actions.push({ type: 'RemoveClip', clipId: last.id });
  }

  if (text.includes('reorder') || text.includes('reverse') || text.includes('shuffle')) {
    const byTrack = new Map<string, typeof input.clips>();
    for (const c of input.clips) {
      const list = byTrack.get(c.trackId) ?? [];
      list.push(c);
      byTrack.set(c.trackId, list);
    }
    for (const [trackId, clips] of byTrack) {
      if (clips.length < 2) continue;
      const ordered = clips.slice().sort((a, b) => a.sortIndex - b.sortIndex);
      const reversed = text.includes('reverse') ? ordered.slice().reverse() : ordered.slice().sort((a, b) => b.sortIndex - a.sortIndex);
      actions.push({ type: 'ReorderClips', trackId, clipIds: reversed.map((c) => c.id) });
    }
  }

  if (text.includes('trim') || text.includes('shorten')) {
    const first = input.clips[0];
    if (first) {
      actions.push({
        type: 'TrimClip',
        clipId: first.id,
        duration: rationalSeconds(Math.max(0.5, (first.durNum / first.durDen) * 0.5)),
      });
    }
  }

  if (actions.length === 0 && input.assetIds.length > 0) {
    const onTimeline = new Set(input.clips.map((c) => c.assetId));
    const next = input.assetIds.find((id) => !onTimeline.has(id)) ?? input.assetIds[0]!;
    actions.push({ type: 'AddClip', assetId: next, trackKind: 'VIDEO' });
  }

  if (actions.length === 0) {
    throw AppError.precondition('Add media to the project before asking the edit agent for changes');
  }

  return {
    rationaleSummary: `Mock edit plan for: "${input.instruction.slice(0, 120)}". Review each action before applying.`,
    actions,
  };
}

@Injectable()
export class ProposeTimelineEditsCommand implements CommandDefinition<'ProposeTimelineEdits'> {
  readonly type = 'ProposeTimelineEdits' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(
    private readonly models: ModelRegistryService,
    private readonly compositions: CompositionService,
  ) {}

  async preconditions(ctx: CommandContext): Promise<void> {
    await assertVerified(ctx);
    const active = await ctx.tx.agentRun.count({
      where: { projectId: ctx.project.id, task: PROPOSE_TIMELINE_EDITS_TASK, status: { in: ['QUEUED', 'RUNNING'] } },
    });
    if (active > 0) throw AppError.precondition('The edit agent is already working on a proposal');
  }

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'ProposeTimelineEdits'>): Promise<AppliedCommand> {
    const { candidates } = await this.models.route(
      { operation: 'TIMELINE_EDIT', mode: 'AUTO', modelKey: null, locked: false },
      ctx.tx,
    );
    const model = candidates[0]!;
    if (!model.isMock) {
      throw AppError.precondition('Cloud timeline editing is not enabled yet; use the on-device editor');
    }
    const composition = await this.compositions.ensure(ctx.tx, ctx.project.id);
    const assets = await ctx.tx.asset.findMany({
      where: { projectId: ctx.project.id, status: 'READY' },
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    const clips = composition.tracks.flatMap((t) =>
      t.clips.map((c) => ({
        id: c.id,
        trackId: c.trackId,
        assetId: c.assetId,
        sortIndex: c.sortIndex,
        startNum: c.startNumerator,
        startDen: c.startDenominator,
        durNum: c.durationNumerator,
        durDen: c.durationDenominator,
      })),
    );

    const run = await ctx.tx.agentRun.create({
      data: {
        projectId: ctx.project.id,
        requestedById: ctx.authorityUserId,
        agent: EDIT_AGENT,
        task: PROPOSE_TIMELINE_EDITS_TASK,
        provider: model.provider,
        modelKey: model.key,
        isMock: model.isMock,
        status: 'RUNNING',
        startedAt: new Date(),
        input: { instruction: p.instruction } as Prisma.InputJsonValue,
      },
    });

    const proposal = mockProposeTimelineEdits({
      instruction: p.instruction,
      clips,
      assetIds: assets.map((a) => a.id),
    });
    await ctx.tx.agentRun.update({
      where: { id: run.id },
      data: {
        status: 'SUCCEEDED',
        completedAt: new Date(),
        output: proposal as unknown as Prisma.InputJsonValue,
        rationaleSummary: proposal.rationaleSummary,
      },
    });
    return {
      result: { agentRunId: run.id, modelKey: model.key, isMock: true, proposal },
      summary: `Edit agent proposed ${proposal.actions.length} change(s) (mock)`,
      reversible: false,
      inverse: null,
    };
  }
}

@Injectable()
export class PersistLocalEditProposalCommand implements CommandDefinition<'PersistLocalEditProposal'> {
  readonly type = 'PersistLocalEditProposal' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'PersistLocalEditProposal'>): Promise<AppliedCommand> {
    const referencedAssetIds = [
      ...new Set(p.proposal.actions.flatMap((action) => ('assetId' in action ? [action.assetId] : []))),
    ];
    if (referencedAssetIds.length > 0) {
      const count = await ctx.tx.asset.count({
        where: { id: { in: referencedAssetIds }, projectId: ctx.project.id, deletedAt: null, status: 'READY' },
      });
      if (count !== referencedAssetIds.length) throw AppError.precondition('Proposal references unavailable project media');
    }
    const run = await ctx.tx.agentRun.create({
      data: {
        projectId: ctx.project.id,
        requestedById: ctx.authorityUserId,
        agent: EDIT_AGENT,
        task: PROPOSE_TIMELINE_EDITS_TASK,
        provider: p.director.provider,
        modelKey: p.director.modelKey,
        isMock: p.director.isMock,
        status: 'SUCCEEDED',
        startedAt: new Date(),
        completedAt: new Date(),
        input: { instruction: p.instruction, toolTrace: p.toolTrace, director: p.director } as Prisma.InputJsonValue,
        output: p.proposal as unknown as Prisma.InputJsonValue,
        rationaleSummary: p.proposal.rationaleSummary,
      },
    });
    return {
      result: { agentRunId: run.id, isMock: p.director.isMock, proposal: p.proposal },
      summary: `Saved ${p.proposal.actions.length} on-device edit proposal action(s)`,
      reversible: false,
      inverse: null,
    };
  }
}

@Injectable()
export class RecordEditProposalCommand implements CommandDefinition<'RecordEditProposal'> {
  readonly type = 'RecordEditProposal' as const;
  readonly version = 1;
  readonly allowedActors = ['AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = false;

  async preconditions(ctx: CommandContext, p: CommandPayload<'RecordEditProposal'>): Promise<void> {
    if (ctx.actor.agentRunId !== p.agentRunId) {
      throw new AppError(ErrorCode.ACTOR_NOT_ALLOWED, 'Agents may only record results for their own run');
    }
  }

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'RecordEditProposal'>): Promise<AppliedCommand> {
    await ctx.tx.agentRun.update({
      where: { id: p.agentRunId },
      data: {
        status: 'SUCCEEDED',
        completedAt: new Date(),
        output: p.proposal as unknown as Prisma.InputJsonValue,
        rationaleSummary: p.proposal.rationaleSummary,
      },
    });
    return {
      result: { agentRunId: p.agentRunId, actionCount: p.proposal.actions.length },
      summary: `Edit agent proposed ${p.proposal.actions.length} change(s)`,
      reversible: false,
      inverse: null,
    };
  }
}

@Injectable()
export class ApplyEditProposalCommand implements CommandDefinition<'ApplyEditProposal'> {
  readonly type = 'ApplyEditProposal' as const;
  readonly version = 1;
  readonly allowedActors = ['USER'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(
    private readonly addClip: AddClipCommand,
    private readonly trimClip: TrimClipCommand,
    private readonly moveClip: MoveClipCommand,
    private readonly removeClip: RemoveClipCommand,
    private readonly reorderClips: ReorderClipsCommand,
    private readonly splitClip: SplitClipCommand,
  ) {}

  async preconditions(ctx: CommandContext, p: CommandPayload<'ApplyEditProposal'>): Promise<void> {
    const run = await ctx.tx.agentRun.findUnique({ where: { id: p.agentRunId } });
    if (!run || run.projectId !== ctx.project.id) throw AppError.notFound('Edit proposal');
    if (run.task !== PROPOSE_TIMELINE_EDITS_TASK || run.status !== 'SUCCEEDED' || !run.output) {
      throw AppError.precondition('No successful edit proposal to apply');
    }
  }

  assessRisk() {
    return {
      level: 'MEDIUM' as const,
      reasons: ['Applies AI-proposed timeline changes to your composition'],
      requiresConfirmation: true,
    };
  }

  async apply(ctx: CommandContext, p: CommandPayload<'ApplyEditProposal'>): Promise<AppliedCommand> {
    const run = await ctx.tx.agentRun.findUniqueOrThrow({ where: { id: p.agentRunId } });
    const proposal = EditProposalSchema.parse(run.output);
    const applied: string[] = [];
    const inverses: Record<string, unknown>[] = [];
    for (const action of proposal.actions) {
      let nested: AppliedCommand;
      switch (action.type) {
        case 'AddClip':
          nested = await ctx.applyNested('AddClip', {
            assetId: action.assetId,
            trackKind: action.trackKind ?? 'VIDEO',
            trackRole: action.trackRole,
            start: action.start,
            duration: action.duration,
          });
          applied.push('AddClip');
          break;
        case 'TrimClip':
          nested = await ctx.applyNested('TrimClip', {
            clipId: action.clipId,
            inPoint: action.inPoint,
            outPoint: action.outPoint,
            duration: action.duration,
          });
          applied.push('TrimClip');
          break;
        case 'MoveClip':
          nested = await ctx.applyNested('MoveClip', { clipId: action.clipId, start: action.start });
          applied.push('MoveClip');
          break;
        case 'RemoveClip':
          nested = await ctx.applyNested('RemoveClip', { clipId: action.clipId });
          applied.push('RemoveClip');
          break;
        case 'ReorderClips':
          nested = await ctx.applyNested('ReorderClips', { trackId: action.trackId, clipIds: action.clipIds });
          applied.push('ReorderClips');
          break;
        case 'SplitClip':
          nested = await ctx.applyNested('SplitClip', { clipId: action.clipId, at: action.at });
          applied.push('SplitClip');
          break;
        case 'InsertClipSegment':
          nested = await ctx.applyNested('AddClip', {
            assetId: action.assetId,
            trackKind: action.trackKind,
            trackRole: action.trackRole,
            start: action.start,
            inPoint: action.inPoint,
            outPoint: action.outPoint,
            duration: subtractRational(action.outPoint, action.inPoint),
          });
          applied.push('InsertClipSegment');
          break;
        case 'RippleDeleteRange':
          nested = await ctx.applyNested('RippleDeleteRange', {
            trackId: action.trackId,
            start: action.start,
            duration: action.duration,
          });
          applied.push('RippleDeleteRange');
          break;
        case 'SetJCut':
          nested = await ctx.applyNested('SetJCut', { clipId: action.clipId, lead: action.lead });
          applied.push('SetJCut');
          break;
        case 'SetLCut':
          nested = await ctx.applyNested('SetLCut', { clipId: action.clipId, lag: action.lag });
          applied.push('SetLCut');
          break;
        case 'ApplyPrimitive':
          nested = await ctx.applyNested('ApplyPrimitive', {
            name: action.name,
            clipId: action.clipId,
            params: action.params,
          });
          applied.push('ApplyPrimitive');
          break;
        default:
          continue;
      }
      if (nested.inverse) inverses.unshift(...flattenInverse(nested.inverse));
    }
    return {
      result: { agentRunId: p.agentRunId, applied },
      summary: `Applied ${applied.length} edit agent change(s)`,
      reversible: inverses.length === applied.length,
      inverse: inverses.length === applied.length ? { commands: inverses } : null,
    };
  }
}
