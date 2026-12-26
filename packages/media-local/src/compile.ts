import { promises as fs } from 'node:fs';
import { dirname } from 'node:path';
import { compileComposition, type CompositionRenderSnapshot } from './compile-composition';
import type { LocalEditAction, LocalEditProposal } from './types';

export interface CompileInput {
  proposal: LocalEditProposal;
  /** localAssetId → absolute path */
  paths: Record<string, string>;
  outFile: string;
  workDir: string;
  signal?: AbortSignal;
}

function snapshotFromProposal(proposal: LocalEditProposal): CompositionRenderSnapshot {
  const orderedIds = proposal.actions.find((a): a is Extract<LocalEditAction, { type: 'OrderClips' }> => a.type === 'OrderClips')?.localAssetIds;
  const keeps = proposal.actions.filter((a): a is Extract<LocalEditAction, { type: 'KeepSegment' }> => a.type === 'KeepSegment');
  const brolls = proposal.actions.filter((a): a is Extract<LocalEditAction, { type: 'InsertBroll' }> => a.type === 'InsertBroll');

  const primaryClips = [];
  let cursor = 0;
  for (const keep of keeps) {
    const duration = Math.max(0.2, keep.outSeconds - keep.inSeconds);
    primaryClips.push({
      id: `keep-${keep.localAssetId}-${cursor}`,
      assetId: keep.localAssetId,
      sourceKind: 'VIDEO' as const,
      startSeconds: cursor,
      durationSeconds: duration,
      inPointSeconds: keep.inSeconds,
    });
    cursor += duration;
  }
  if (orderedIds && primaryClips.length === 0) {
    for (const id of orderedIds) {
      primaryClips.push({
        id: `order-${id}-${cursor}`,
        assetId: id,
        sourceKind: 'VIDEO' as const,
        startSeconds: cursor,
        durationSeconds: 3,
        inPointSeconds: 0,
      });
      cursor += 3;
    }
  }

  const overlayClips = brolls.map((broll, index) => ({
    id: `broll-${broll.localAssetId}-${index}`,
    assetId: broll.localAssetId,
    sourceKind: 'VIDEO' as const,
    startSeconds: broll.atTimelineSeconds,
    durationSeconds: Math.max(0.2, broll.outSeconds - broll.inSeconds),
    inPointSeconds: broll.inSeconds,
  }));

  return {
    revision: 1,
    width: 1280,
    height: 720,
    frameRate: 30,
    tracks: [
      { kind: 'VIDEO', clips: primaryClips },
      { kind: 'VIDEO', clips: overlayClips },
    ],
  };
}

/** Proposal preview/export compiles through the authoritative composition renderer so B-roll overlays land on-timeline. */
export async function compileLocalPreview(input: CompileInput): Promise<{ outFile: string; segmentCount: number }> {
  await fs.mkdir(dirname(input.outFile), { recursive: true });
  await fs.mkdir(input.workDir, { recursive: true });
  const snapshot = snapshotFromProposal(input.proposal);
  const segmentCount = snapshot.tracks.reduce((count, track) => count + track.clips.length, 0);
  if (segmentCount === 0) throw new Error('This edit changes the existing timeline. Apply it to see the result.');
  await compileComposition({
    snapshot,
    paths: input.paths,
    outFile: input.outFile,
    signal: input.signal,
  });
  return { outFile: input.outFile, segmentCount };
}
