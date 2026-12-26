import { Injectable } from '@nestjs/common';
import { Prisma, type Clip } from '@prisma/client';
import {
  DEFAULT_STILL_DURATION,
  type ClipEffects,
  type CommandPayload,
  type RationalTime,
  compareRational,
  ErrorCode,
} from '@acp/contracts';
import { AppError } from '../../common/app-error';
import { CompositionService, fromRational, parseClipEffects, toRational } from '../../projects/composition.service';
import { addRational, subtractRational } from '../../projects/rational';
import { type AppliedCommand, type CommandContext, type CommandDefinition, LOW_RISK } from '../command.types';

async function loadClip(ctx: CommandContext, compositions: CompositionService, clipId: string) {
  const composition = await compositions.ensure(ctx.tx, ctx.project.id);
  for (const track of composition.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { composition, track, clip };
  }
  throw AppError.notFound('Clip');
}

function clipSnapshot(clip: Clip) {
  return {
    id: clip.id,
    trackId: clip.trackId,
    assetId: clip.assetId,
    linkedClipId: clip.linkedClipId,
    sortIndex: clip.sortIndex,
    start: toRational(clip.startNumerator, clip.startDenominator),
    duration: toRational(clip.durationNumerator, clip.durationDenominator),
    inPoint: toRational(clip.inPointNumerator, clip.inPointDenominator),
    outPoint:
      clip.outPointNumerator == null || clip.outPointDenominator == null
        ? null
        : toRational(clip.outPointNumerator, clip.outPointDenominator),
    label: clip.label,
    effects: parseClipEffects(clip.effects),
  };
}

function trackClipSnapshot(clip: Clip) {
  const { trackId: _trackId, ...snapshot } = clipSnapshot(clip);
  return snapshot;
}

function assertClipTimes(times: { start?: RationalTime; duration?: RationalTime; inPoint?: RationalTime }): void {
  if (times.start && times.start.numerator < 0) throw AppError.precondition('A clip cannot start before the timeline');
  if (times.inPoint && times.inPoint.numerator < 0) throw AppError.precondition('A clip cannot start before its source');
  if (times.duration && times.duration.numerator <= 0) throw AppError.precondition('Clip duration must be greater than zero');
}

@Injectable()
export class AddClipCommand implements CommandDefinition<'AddClip'> {
  readonly type = 'AddClip' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'AddClip'>): Promise<AppliedCommand> {
    const asset = await ctx.tx.asset.findUnique({ where: { id: p.assetId } });
    if (!asset || asset.projectId !== ctx.project.id || asset.status !== 'READY') throw AppError.notFound('Asset');
    const composition = await this.compositions.ensure(ctx.tx, ctx.project.id);
    const track = p.trackRole
      ? this.compositions.trackByRole(composition, p.trackRole)
      : this.compositions.trackByKind(composition, p.trackKind);
    if (track.kind !== p.trackKind) throw AppError.precondition(`${p.trackRole} is not a ${p.trackKind} track`);
    if (track.locked) throw AppError.precondition('That track is locked');
    const duration = p.duration ?? this.compositions.defaultDurationForAsset(asset.kind);
    const start = p.start ?? this.compositions.trackEnd(track);
    const inPoint = p.inPoint ?? { numerator: 0, denominator: 1 };
    assertClipTimes({ start, duration, inPoint });
    const sortIndex = track.clips.length === 0 ? 0 : Math.max(...track.clips.map((c) => c.sortIndex)) + 1;
    const clip = await ctx.tx.clip.create({
      data: {
        trackId: track.id,
        assetId: asset.id,
        sortIndex,
        startNumerator: start.numerator,
        startDenominator: start.denominator,
        durationNumerator: duration.numerator,
        durationDenominator: duration.denominator,
        inPointNumerator: inPoint.numerator,
        inPointDenominator: inPoint.denominator,
        outPointNumerator: p.outPoint?.numerator ?? null,
        outPointDenominator: p.outPoint?.denominator ?? null,
        label: asset.kind === 'IMAGE' ? 'Still' : null,
      },
    });
    return {
      result: { clipId: clip.id, trackId: track.id },
      summary: `Added clip to ${track.name}`,
      reversible: true,
      inverse: { type: 'RemoveClip', payload: { clipId: clip.id } },
    };
  }
}

@Injectable()
export class TrimClipCommand implements CommandDefinition<'TrimClip'> {
  readonly type = 'TrimClip' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'TrimClip'>): Promise<AppliedCommand> {
    const { clip } = await loadClip(ctx, this.compositions, p.clipId);
    assertClipTimes(p);
    const before = clipSnapshot(clip);
    const data: Record<string, number | null> = {};
    if (p.start) {
      data.startNumerator = p.start.numerator;
      data.startDenominator = p.start.denominator;
    }
    if (p.duration) {
      data.durationNumerator = p.duration.numerator;
      data.durationDenominator = p.duration.denominator;
    }
    if (p.inPoint) {
      data.inPointNumerator = p.inPoint.numerator;
      data.inPointDenominator = p.inPoint.denominator;
    }
    if (p.outPoint) {
      data.outPointNumerator = p.outPoint.numerator;
      data.outPointDenominator = p.outPoint.denominator;
    }
    await ctx.tx.clip.update({ where: { id: clip.id }, data });
    return {
      result: { clipId: clip.id },
      summary: 'Trimmed clip',
      reversible: true,
      inverse: {
        type: 'TrimClip',
        payload: {
          clipId: clip.id,
          start: before.start,
          duration: before.duration,
          inPoint: before.inPoint,
          outPoint: before.outPoint ?? undefined,
        },
      },
    };
  }
}

@Injectable()
export class MoveClipCommand implements CommandDefinition<'MoveClip'> {
  readonly type = 'MoveClip' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'MoveClip'>): Promise<AppliedCommand> {
    const { clip } = await loadClip(ctx, this.compositions, p.clipId);
    assertClipTimes(p);
    const before = toRational(clip.startNumerator, clip.startDenominator);
    await ctx.tx.clip.update({
      where: { id: clip.id },
      data: { startNumerator: p.start.numerator, startDenominator: p.start.denominator },
    });
    return {
      result: { clipId: clip.id },
      summary: 'Moved clip',
      reversible: true,
      inverse: { type: 'MoveClip', payload: { clipId: clip.id, start: before } },
    };
  }
}

@Injectable()
export class RemoveClipCommand implements CommandDefinition<'RemoveClip'> {
  readonly type = 'RemoveClip' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'RemoveClip'>): Promise<AppliedCommand> {
    const { clip, track } = await loadClip(ctx, this.compositions, p.clipId);
    const before = clipSnapshot(clip);
    const linkedId = clip.linkedClipId;
    await ctx.tx.clip.update({ where: { id: clip.id }, data: { linkedClipId: null } });
    if (linkedId) {
      await ctx.tx.clip.updateMany({ where: { id: linkedId }, data: { linkedClipId: null } });
      await ctx.tx.clip.delete({ where: { id: linkedId } }).catch(() => undefined);
    }
    await ctx.tx.clip.delete({ where: { id: clip.id } });
    const remaining = await ctx.tx.clip.findMany({ where: { trackId: track.id }, orderBy: { sortIndex: 'asc' } });
    for (let i = 0; i < remaining.length; i++) {
      if (remaining[i]!.sortIndex !== i) await ctx.tx.clip.update({ where: { id: remaining[i]!.id }, data: { sortIndex: i } });
    }
    return {
      result: { clipId: clip.id },
      summary: 'Removed clip',
      reversible: true,
      inverse: {
        type: 'AddClip',
        payload: {
          assetId: before.assetId,
          trackKind: track.kind,
          trackRole: track.role,
          start: before.start,
          duration: before.duration,
          inPoint: before.inPoint,
          outPoint: before.outPoint ?? undefined,
        },
      },
    };
  }
}

@Injectable()
export class ReorderClipsCommand implements CommandDefinition<'ReorderClips'> {
  readonly type = 'ReorderClips' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'ReorderClips'>): Promise<AppliedCommand> {
    const composition = await this.compositions.ensure(ctx.tx, ctx.project.id);
    const track = composition.tracks.find((t) => t.id === p.trackId);
    if (!track) throw AppError.notFound('Track');
    const currentIds = track.clips
      .slice()
      .sort((a, b) => a.sortIndex - b.sortIndex)
      .map((c) => c.id);
    if (currentIds.length !== p.clipIds.length || new Set(p.clipIds).size !== p.clipIds.length) {
      throw new AppError(ErrorCode.PRECONDITION_FAILED, 'Reorder must include every clip on the track exactly once');
    }
    for (const id of p.clipIds) {
      if (!currentIds.includes(id)) throw new AppError(ErrorCode.PRECONDITION_FAILED, 'Reorder list contains unknown clips');
    }
    // Two-phase update to satisfy unique (track_id, sort_index).
    for (let i = 0; i < p.clipIds.length; i++) {
      await ctx.tx.clip.update({ where: { id: p.clipIds[i]! }, data: { sortIndex: 10_000 + i } });
    }
    for (let i = 0; i < p.clipIds.length; i++) {
      await ctx.tx.clip.update({ where: { id: p.clipIds[i]! }, data: { sortIndex: i } });
    }
    // Pack starts end-to-end after reorder for a CapCut-like sequence feel.
    let cursor: RationalTime = { numerator: 0, denominator: 1 };
    for (const id of p.clipIds) {
      const clip = track.clips.find((c) => c.id === id)!;
      await ctx.tx.clip.update({
        where: { id },
        data: { startNumerator: cursor.numerator, startDenominator: cursor.denominator },
      });
      cursor = addRational(cursor, toRational(clip.durationNumerator, clip.durationDenominator));
    }
    return {
      result: { trackId: track.id, clipIds: p.clipIds },
      summary: `Reordered clips on ${track.name}`,
      reversible: true,
      inverse: { type: 'ReorderClips', payload: { trackId: track.id, clipIds: currentIds } },
    };
  }
}

@Injectable()
export class SplitClipCommand implements CommandDefinition<'SplitClip'> {
  readonly type = 'SplitClip' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'SplitClip'>): Promise<AppliedCommand> {
    const { clip, track } = await loadClip(ctx, this.compositions, p.clipId);
    const start = toRational(clip.startNumerator, clip.startDenominator);
    const duration = toRational(clip.durationNumerator, clip.durationDenominator);
    const end = addRational(start, duration);
    if (compareRational(p.at, start) <= 0 || compareRational(p.at, end) >= 0) {
      throw AppError.precondition('Split point must be inside the clip');
    }
    const leftDuration = subtractRational(p.at, start);
    const rightDuration = subtractRational(end, p.at);
    const rightInPoint = addRational(
      toRational(clip.inPointNumerator, clip.inPointDenominator),
      leftDuration,
    );
    const rightSort = clip.sortIndex + 1;
    // Caption cues are timed from the clip start, so they stay with the left half.
    const { captions: _captions, ...rightEffects } = parseClipEffects(clip.effects) ?? {};
    const later = await ctx.tx.clip.findMany({
      where: { trackId: track.id, sortIndex: { gte: rightSort } },
      orderBy: { sortIndex: 'desc' },
    });
    for (const c of later) {
      await ctx.tx.clip.update({ where: { id: c.id }, data: { sortIndex: c.sortIndex + 1 } });
    }
    await ctx.tx.clip.update({
      where: { id: clip.id },
      data: { durationNumerator: leftDuration.numerator, durationDenominator: leftDuration.denominator },
    });
    const right = await ctx.tx.clip.create({
      data: {
        trackId: track.id,
        assetId: clip.assetId,
        sortIndex: rightSort,
        startNumerator: p.at.numerator,
        startDenominator: p.at.denominator,
        durationNumerator: rightDuration.numerator,
        durationDenominator: rightDuration.denominator,
        inPointNumerator: rightInPoint.numerator,
        inPointDenominator: rightInPoint.denominator,
        outPointNumerator: clip.outPointNumerator,
        outPointDenominator: clip.outPointDenominator,
        label: clip.label,
        ...(Object.keys(rightEffects).length > 0 ? { effects: rightEffects } : {}),
      },
    });
    return {
      result: { leftClipId: clip.id, rightClipId: right.id },
      summary: 'Split clip',
      reversible: true,
      inverse: {
        commands: [
          { type: 'RemoveClip', payload: { clipId: right.id } },
          {
            type: 'TrimClip',
            payload: {
              clipId: clip.id,
              duration,
              inPoint: toRational(clip.inPointNumerator, clip.inPointDenominator),
              ...(clip.outPointNumerator === null || clip.outPointDenominator === null
                ? {}
                : { outPoint: toRational(clip.outPointNumerator, clip.outPointDenominator) }),
            },
          },
        ],
      },
    };
  }
}

@Injectable()
export class RestoreTrackSnapshotCommand implements CommandDefinition<'RestoreTrackSnapshot'> {
  readonly type = 'RestoreTrackSnapshot' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return {
      level: 'MEDIUM' as const,
      reasons: ['Replaces all clips on one timeline track'],
      requiresConfirmation: true,
    };
  }

  async apply(ctx: CommandContext, p: CommandPayload<'RestoreTrackSnapshot'>): Promise<AppliedCommand> {
    const composition = await this.compositions.ensure(ctx.tx, ctx.project.id);
    const track = composition.tracks.find((candidate) => candidate.id === p.trackId);
    if (!track) throw AppError.notFound('Track');
    if (track.locked) throw AppError.precondition('That track is locked');
    const assetCount = await ctx.tx.asset.count({
      where: { projectId: ctx.project.id, id: { in: p.clips.map((clip) => clip.assetId) } },
    });
    if (assetCount !== new Set(p.clips.map((clip) => clip.assetId)).size) {
      throw AppError.precondition('Track snapshot references media outside this project');
    }
    const before = track.clips.map(trackClipSnapshot);
    await ctx.tx.clip.deleteMany({ where: { trackId: track.id } });
    if (p.clips.length > 0) {
      await ctx.tx.clip.createMany({
        data: p.clips.map((clip) => ({
          id: clip.id,
          trackId: track.id,
          assetId: clip.assetId,
          linkedClipId: clip.linkedClipId,
          sortIndex: clip.sortIndex,
          startNumerator: clip.start.numerator,
          startDenominator: clip.start.denominator,
          durationNumerator: clip.duration.numerator,
          durationDenominator: clip.duration.denominator,
          inPointNumerator: clip.inPoint.numerator,
          inPointDenominator: clip.inPoint.denominator,
          outPointNumerator: clip.outPoint?.numerator ?? null,
          outPointDenominator: clip.outPoint?.denominator ?? null,
          label: clip.label,
          effects: clip.effects === null ? Prisma.JsonNull : clip.effects,
        })),
      });
    }
    return {
      result: { trackId: track.id, clipCount: p.clips.length },
      summary: `Restored ${track.name}`,
      reversible: true,
      inverse: { type: 'RestoreTrackSnapshot', payload: { trackId: track.id, clips: before } },
    };
  }
}

@Injectable()
export class RippleDeleteRangeCommand implements CommandDefinition<'RippleDeleteRange'> {
  readonly type = 'RippleDeleteRange' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'RippleDeleteRange'>): Promise<AppliedCommand> {
    const composition = await this.compositions.ensure(ctx.tx, ctx.project.id);
    const track = composition.tracks.find((candidate) => candidate.id === p.trackId);
    if (!track) throw AppError.notFound('Track');
    if (track.locked) throw AppError.precondition('That track is locked');
    if (p.start.numerator < 0) throw AppError.precondition('Ripple range cannot start before the timeline');

    const end = addRational(p.start, p.duration);
    const before = track.clips.map(trackClipSnapshot);
    const apply = async (type: 'SplitClip' | 'RemoveClip' | 'MoveClip', payload: Record<string, unknown>) => {
      return ctx.applyNested(type, payload);
    };
    const clips = () => ctx.tx.clip.findMany({ where: { trackId: track.id }, orderBy: { sortIndex: 'asc' } });

    // Materialize the deletion boundaries first. This turns every affected
    // section into a whole clip, including a range cut from the middle of one clip.
    for (const clip of await clips()) {
      const clipStart = toRational(clip.startNumerator, clip.startDenominator);
      const clipEnd = addRational(clipStart, toRational(clip.durationNumerator, clip.durationDenominator));
      if (compareRational(clipStart, p.start) < 0 && compareRational(clipEnd, p.start) > 0) {
        await apply('SplitClip', { clipId: clip.id, at: p.start });
      }
    }
    for (const clip of await clips()) {
      const clipStart = toRational(clip.startNumerator, clip.startDenominator);
      const clipEnd = addRational(clipStart, toRational(clip.durationNumerator, clip.durationDenominator));
      if (compareRational(clipStart, end) < 0 && compareRational(clipEnd, end) > 0) {
        await apply('SplitClip', { clipId: clip.id, at: end });
      }
    }

    const removedClipIds: string[] = [];
    for (const clip of await clips()) {
      const clipStart = toRational(clip.startNumerator, clip.startDenominator);
      const clipEnd = addRational(clipStart, toRational(clip.durationNumerator, clip.durationDenominator));
      if (compareRational(clipStart, p.start) >= 0 && compareRational(clipEnd, end) <= 0) {
        removedClipIds.push(clip.id);
        await apply('RemoveClip', { clipId: clip.id });
      }
    }

    const shiftedClipIds: string[] = [];
    for (const clip of await clips()) {
      const clipStart = toRational(clip.startNumerator, clip.startDenominator);
      if (compareRational(clipStart, end) >= 0) {
        shiftedClipIds.push(clip.id);
        await apply('MoveClip', { clipId: clip.id, start: subtractRational(clipStart, p.duration) });
      }
    }

    return {
      result: { trackId: track.id, removedClipIds, shiftedClipIds },
      summary: `Ripple deleted a range on ${track.name}`,
      reversible: true,
      inverse: { type: 'RestoreTrackSnapshot', payload: { trackId: track.id, clips: before } },
    };
  }
}

async function ensureVideoAudioPair(
  ctx: CommandContext,
  compositions: CompositionService,
  clipId: string,
): Promise<{ video: Clip; audio: Clip }> {
  const loaded = await loadClip(ctx, compositions, clipId);
  if (loaded.track.kind === 'AUDIO') {
    if (!loaded.clip.linkedClipId) throw AppError.precondition('Select the picture clip (or a linked pair) for a J/L-cut');
    const pair = await loadClip(ctx, compositions, loaded.clip.linkedClipId);
    if (pair.track.kind !== 'VIDEO') throw AppError.precondition('Linked pair is not video/audio');
    return { video: pair.clip, audio: loaded.clip };
  }
  if (loaded.track.kind !== 'VIDEO') throw AppError.precondition('J/L-cuts require a video clip');
  if (loaded.track.role !== 'PRIMARY_VIDEO') {
    throw AppError.precondition('J/L-cuts currently apply to the primary video lane');
  }
  if (loaded.clip.linkedClipId) {
    const pair = await loadClip(ctx, compositions, loaded.clip.linkedClipId);
    if (pair.track.kind !== 'AUDIO') throw AppError.precondition('Linked pair is not video/audio');
    return { video: loaded.clip, audio: pair.clip };
  }
  const composition = await compositions.ensure(ctx.tx, ctx.project.id);
  const audioTrack = compositions.trackByRole(composition, 'PRIMARY_AUDIO');
  if (audioTrack.locked) throw AppError.precondition('Primary audio track is locked');
  const audioSort =
    audioTrack.clips.length === 0 ? 0 : Math.max(...audioTrack.clips.map((candidate) => candidate.sortIndex)) + 1;
  const audio = await ctx.tx.clip.create({
    data: {
      trackId: audioTrack.id,
      assetId: loaded.clip.assetId,
      sortIndex: audioSort,
      startNumerator: loaded.clip.startNumerator,
      startDenominator: loaded.clip.startDenominator,
      durationNumerator: loaded.clip.durationNumerator,
      durationDenominator: loaded.clip.durationDenominator,
      inPointNumerator: loaded.clip.inPointNumerator,
      inPointDenominator: loaded.clip.inPointDenominator,
      outPointNumerator: loaded.clip.outPointNumerator,
      outPointDenominator: loaded.clip.outPointDenominator,
      label: null,
      linkedClipId: loaded.clip.id,
    },
  });
  const video = await ctx.tx.clip.update({
    where: { id: loaded.clip.id },
    data: { linkedClipId: audio.id },
  });
  return { video, audio };
}

@Injectable()
export class SetJCutCommand implements CommandDefinition<'SetJCut'> {
  readonly type = 'SetJCut' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'SetJCut'>): Promise<AppliedCommand> {
    const { video, audio } = await ensureVideoAudioPair(ctx, this.compositions, p.clipId);
    const videoStart = toRational(video.startNumerator, video.startDenominator);
    const videoDuration = toRational(video.durationNumerator, video.durationDenominator);
    const videoIn = toRational(video.inPointNumerator, video.inPointDenominator);
    if (compareRational(p.lead, videoStart) > 0) {
      throw AppError.precondition('J-cut lead cannot start before the timeline');
    }
    const before = clipSnapshot(audio);
    const audioStart = subtractRational(videoStart, p.lead);
    const audioDuration = addRational(videoDuration, p.lead);
    // Prefer sync-preserving in-point pullback; clamp at source start when the handle is short.
    const audioIn =
      compareRational(p.lead, videoIn) > 0 ? { numerator: 0, denominator: 1 } : subtractRational(videoIn, p.lead);
    await ctx.tx.clip.update({
      where: { id: audio.id },
      data: {
        startNumerator: audioStart.numerator,
        startDenominator: audioStart.denominator,
        durationNumerator: audioDuration.numerator,
        durationDenominator: audioDuration.denominator,
        inPointNumerator: audioIn.numerator,
        inPointDenominator: audioIn.denominator,
      },
    });
    return {
      result: { clipId: video.id, audioClipId: audio.id, lead: p.lead },
      summary: 'Applied J-cut (audio leads picture)',
      reversible: true,
      inverse: {
        type: 'TrimClip',
        payload: {
          clipId: audio.id,
          start: before.start,
          duration: before.duration,
          inPoint: before.inPoint,
          outPoint: before.outPoint ?? undefined,
        },
      },
    };
  }
}

@Injectable()
export class SetLCutCommand implements CommandDefinition<'SetLCut'> {
  readonly type = 'SetLCut' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'SetLCut'>): Promise<AppliedCommand> {
    const { video, audio } = await ensureVideoAudioPair(ctx, this.compositions, p.clipId);
    const videoStart = toRational(video.startNumerator, video.startDenominator);
    const videoDuration = toRational(video.durationNumerator, video.durationDenominator);
    const videoIn = toRational(video.inPointNumerator, video.inPointDenominator);
    const before = clipSnapshot(audio);
    // L-cut keeps picture/audio in sync through the cut, then holds audio past picture end.
    const audioDuration = addRational(videoDuration, p.lag);
    await ctx.tx.clip.update({
      where: { id: audio.id },
      data: {
        startNumerator: videoStart.numerator,
        startDenominator: videoStart.denominator,
        durationNumerator: audioDuration.numerator,
        durationDenominator: audioDuration.denominator,
        inPointNumerator: videoIn.numerator,
        inPointDenominator: videoIn.denominator,
      },
    });
    return {
      result: { clipId: video.id, audioClipId: audio.id, lag: p.lag },
      summary: 'Applied L-cut (picture leads, audio holds)',
      reversible: true,
      inverse: {
        type: 'TrimClip',
        payload: {
          clipId: audio.id,
          start: before.start,
          duration: before.duration,
          inPoint: before.inPoint,
          outPoint: before.outPoint ?? undefined,
        },
      },
    };
  }
}

@Injectable()
export class SetClipEffectsCommand implements CommandDefinition<'SetClipEffects'> {
  readonly type = 'SetClipEffects' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'SetClipEffects'>): Promise<AppliedCommand> {
    const { clip } = await loadClip(ctx, this.compositions, p.clipId);
    const before = parseClipEffects(clip.effects);
    await ctx.tx.clip.update({
      where: { id: clip.id },
      data: { effects: p.effects === null ? Prisma.JsonNull : p.effects },
    });
    return {
      result: { clipId: clip.id, effects: p.effects },
      summary: p.effects ? 'Updated clip effects' : 'Cleared clip effects',
      reversible: true,
      inverse: { type: 'SetClipEffects', payload: { clipId: clip.id, effects: before } },
    };
  }
}

@Injectable()
export class ApplyPrimitiveCommand implements CommandDefinition<'ApplyPrimitive'> {
  readonly type = 'ApplyPrimitive' as const;
  readonly version = 1;
  readonly allowedActors = ['USER', 'AGENT'] as const;
  readonly permission = 'project.edit' as const;
  readonly requiresLease = true;

  constructor(private readonly compositions: CompositionService) {}

  assessRisk() {
    return LOW_RISK;
  }

  async apply(ctx: CommandContext, p: CommandPayload<'ApplyPrimitive'>): Promise<AppliedCommand> {
    const loaded = await loadClip(ctx, this.compositions, p.clipId);
    let target = loaded.clip;
    let targetTrack = loaded.track;
    if (p.name === 'duck') {
      // Prefer the linked primary-audio clip; otherwise the first PRIMARY_AUDIO clip.
      if (loaded.track.kind === 'VIDEO' && loaded.clip.linkedClipId) {
        const pair = await loadClip(ctx, this.compositions, loaded.clip.linkedClipId);
        target = pair.clip;
        targetTrack = pair.track;
      } else if (loaded.track.kind === 'VIDEO') {
        const composition = await this.compositions.ensure(ctx.tx, ctx.project.id);
        const audioTrack = this.compositions.trackByRole(composition, 'PRIMARY_AUDIO');
        const audioClip = audioTrack.clips[0];
        if (!audioClip) throw AppError.precondition('Add audio (or a linked A/V pair) before ducking');
        target = audioClip;
        targetTrack = audioTrack;
      }
      if (targetTrack.kind !== 'AUDIO') throw AppError.precondition('Duck applies to an audio clip');
    } else if (loaded.track.kind !== 'VIDEO') {
      throw AppError.precondition('This primitive requires a video clip');
    }
    const before = parseClipEffects(target.effects);
    let next: ClipEffects;
    let summary: string;
    if (p.name === 'punch_in') {
      next = {
        ...(before ?? {}),
        transform: {
          scale: p.params.scale ?? 1.25,
          x: p.params.x ?? 0.5,
          y: p.params.y ?? 0.5,
        },
      };
      summary = `Applied punch-in (${next.transform!.scale.toFixed(2)}×)`;
    } else if (p.name === 'captions') {
      const durationSeconds =
        target.durationNumerator / target.durationDenominator || DEFAULT_STILL_DURATION.numerator;
      const preset = p.params.preset ?? 'hormozi_pop';
      next = {
        ...(before ?? {}),
        captions: {
          preset,
          cues: mockCaptionCues(durationSeconds, preset),
        },
      };
      summary = `Applied ${preset} captions (${next.captions!.cues.length} cues)`;
    } else if (p.name === 'duck') {
      const gainDb = p.params.gainDb ?? -18;
      next = {
        ...(before ?? {}),
        audio: {
          ...(before?.audio ?? {}),
          duckUnderBrollDb: gainDb,
        },
      };
      summary = `Ducking audio ${gainDb} dB under B-roll`;
    } else if (p.name === 'reframe') {
      // Deterministic mock face box until MediaIndex ships real detections.
      const face = mockFaceFocus(target.id);
      next = {
        ...(before ?? {}),
        transform: {
          scale: p.params.scale ?? 1.35,
          x: face.x,
          y: face.y,
        },
      };
      summary = `Applied face-aware reframe (${next.transform!.scale.toFixed(2)}×)`;
    } else if (p.name === 'color') {
      next = {
        ...(before ?? {}),
        color: {
          brightness: p.params.brightness ?? 0.04,
          contrast: p.params.contrast ?? 1.08,
          saturation: p.params.saturation ?? 1.12,
        },
      };
      summary = 'Applied color grade';
    } else {
      throw AppError.precondition(`Unknown primitive: ${p.name}`);
    }
    const nested = await ctx.applyNested('SetClipEffects', { clipId: target.id, effects: next });
    return {
      result: { clipId: target.id, name: p.name, effects: next },
      summary,
      reversible: nested.reversible,
      inverse: nested.inverse,
    };
  }
}

/** Stable mock face focus from clip id (stand-in for MediaPipe boxes). */
function mockFaceFocus(clipId: string): { x: number; y: number } {
  let hash = 0;
  for (let i = 0; i < clipId.length; i++) hash = (hash * 31 + clipId.charCodeAt(i)) >>> 0;
  const x = 0.35 + ((hash % 30) / 100);
  const y = 0.28 + (((hash >>> 8) % 25) / 100);
  return { x: Number(x.toFixed(3)), y: Number(y.toFixed(3)) };
}

/** Deterministic mock word timings until MediaIndex v2 ships real transcripts. */
function mockCaptionCues(durationSeconds: number, preset: 'hormozi_pop' | 'clean_lower') {
  const phrases =
    preset === 'hormozi_pop'
      ? ['STOP scrolling', 'This changes everything', 'Watch closely', 'Do this next']
      : ['Here is the idea', 'Keep it simple', 'Make it clear', 'Finish strong'];
  const slot = Math.max(0.8, durationSeconds / phrases.length);
  return phrases
    .map((text, index) => {
      const startSeconds = Number((index * slot).toFixed(3));
      const endSeconds = Number(Math.min(durationSeconds, startSeconds + slot * 0.85).toFixed(3));
      return { startSeconds, endSeconds, text };
    })
    .filter((cue) => cue.endSeconds > cue.startSeconds);
}

export { DEFAULT_STILL_DURATION, fromRational };
