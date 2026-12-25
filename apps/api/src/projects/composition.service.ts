import { Injectable } from '@nestjs/common';
import type { Clip, Composition, Track } from '@prisma/client';
import {
  ClipEffects,
  DEFAULT_COMPOSITION_FPS,
  DEFAULT_STILL_DURATION,
  type ClipView,
  type CompositionView,
  type RationalTime,
  type TrackView,
  compareRational,
  rationalToSeconds,
} from '@acp/contracts';
import type { Tx } from '../prisma/prisma.service';
import { addRational } from './rational';

type TrackWithClips = Track & { clips: Clip[] };
type CompositionWithTracks = Composition & { tracks: TrackWithClips[] };

export function toRational(numerator: number, denominator: number): RationalTime {
  return { numerator, denominator };
}

export function fromRational(t: RationalTime): { numerator: number; denominator: number } {
  return { numerator: t.numerator, denominator: t.denominator };
}

export function parseClipEffects(raw: unknown): ClipEffects | null {
  if (raw == null) return null;
  const parsed = ClipEffects.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export function toClipView(clip: Clip): ClipView {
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

export function toCompositionView(c: CompositionWithTracks): CompositionView {
  return {
    id: c.id,
    name: c.name,
    frameRate: toRational(c.frameRateNumerator, c.frameRateDenominator),
    width: c.width,
    height: c.height,
    tracks: c.tracks
      .slice()
      .sort((a, b) => a.sortIndex - b.sortIndex)
      .map(
        (t): TrackView => ({
          id: t.id,
          kind: t.kind,
          role: t.role,
          name: t.name,
          sortIndex: t.sortIndex,
          muted: t.muted,
          locked: t.locked,
          clips: t.clips
            .slice()
            .sort((a, b) => a.sortIndex - b.sortIndex)
            .map(toClipView),
        }),
      ),
  };
}

@Injectable()
export class CompositionService {
  /** Ensures a primary composition with V1, A1 and V2/B-roll tracks exists (graph schema v3). */
  async ensure(tx: Tx, projectId: string): Promise<CompositionWithTracks> {
    const existing = await tx.composition.findUnique({
      where: { projectId },
      include: { tracks: { include: { clips: true }, orderBy: { sortIndex: 'asc' } } },
    });
    if (existing) {
      if (!existing.tracks.some((track) => track.role === 'BROLL')) {
        const nextSortIndex = existing.tracks.length === 0 ? 0 : Math.max(...existing.tracks.map((track) => track.sortIndex)) + 1;
        await tx.track.create({
          data: {
            compositionId: existing.id,
            kind: 'VIDEO',
            role: 'BROLL',
            name: 'V2 · B-roll',
            sortIndex: nextSortIndex,
          },
        });
        await tx.project.update({ where: { id: projectId }, data: { graphSchemaVersion: 3 } });
        return (await this.load(tx, projectId))!;
      }
      return existing;
    }

    const created = await tx.composition.create({
      data: {
        projectId,
        name: 'Main',
        frameRateNumerator: DEFAULT_COMPOSITION_FPS.numerator,
        frameRateDenominator: DEFAULT_COMPOSITION_FPS.denominator,
        width: 1920,
        height: 1080,
        tracks: {
          create: [
            { kind: 'VIDEO', role: 'PRIMARY_VIDEO', name: 'V1', sortIndex: 0 },
            { kind: 'AUDIO', role: 'PRIMARY_AUDIO', name: 'A1', sortIndex: 1 },
            { kind: 'VIDEO', role: 'BROLL', name: 'V2 · B-roll', sortIndex: 2 },
          ],
        },
      },
      include: { tracks: { include: { clips: true }, orderBy: { sortIndex: 'asc' } } },
    });
    await tx.project.update({ where: { id: projectId }, data: { graphSchemaVersion: 3 } });
    return created;
  }

  async load(tx: Tx, projectId: string): Promise<CompositionWithTracks | null> {
    return tx.composition.findUnique({
      where: { projectId },
      include: { tracks: { include: { clips: true }, orderBy: { sortIndex: 'asc' } } },
    });
  }

  videoTrack(composition: CompositionWithTracks): TrackWithClips {
    const track = composition.tracks.find((t) => t.kind === 'VIDEO') ?? composition.tracks[0];
    if (!track) throw new Error('Composition has no tracks');
    return track;
  }

  trackByKind(composition: CompositionWithTracks, kind: 'VIDEO' | 'AUDIO'): TrackWithClips {
    const track = composition.tracks.find((t) => t.kind === kind);
    if (!track) throw new Error(`Composition has no ${kind} track`);
    return track;
  }

  trackByRole(composition: CompositionWithTracks, role: Track['role']): TrackWithClips {
    const track = composition.tracks.find((candidate) => candidate.role === role);
    if (!track) throw new Error(`Composition has no ${role} track`);
    return track;
  }

  /** End of the last clip on a track (or zero). */
  trackEnd(track: TrackWithClips): RationalTime {
    let end: RationalTime = { numerator: 0, denominator: 1 };
    for (const clip of track.clips) {
      const clipEnd = addRational(
        toRational(clip.startNumerator, clip.startDenominator),
        toRational(clip.durationNumerator, clip.durationDenominator),
      );
      if (compareRational(clipEnd, end) > 0) end = clipEnd;
    }
    return end;
  }

  defaultDurationForAsset(kind: string): RationalTime {
    if (kind === 'IMAGE' || kind === 'OTHER') return DEFAULT_STILL_DURATION;
    return DEFAULT_STILL_DURATION;
  }

  timelineDurationSeconds(composition: CompositionWithTracks): number {
    let max = 0;
    for (const track of composition.tracks) {
      max = Math.max(max, rationalToSeconds(this.trackEnd(track)));
    }
    return max;
  }
}
