import { type ProjectMediaMap, runLocalEditAgentLoop } from '@acp/media-local';
import type { LocalProjectContent } from '../../../desktop/src/main/local-project-content';
import { timelineSummary, toTimelineEditActions } from '../../../desktop/src/main/local-media-director';
import type { LocalEditProposalView, LocalMediaAsset, PlatformAdapter } from '../../../../packages/ui/src/platform';
import type { MediaStore } from './media-store';

export type EditRange = Parameters<NonNullable<PlatformAdapter['runLocalEditAgent']>>[2];

/**
 * Turns a request into proposed edits. `RulePlanner` is the only one today. A model behind our own server would be a
 * second one: see docs/web/AI_PROXY.md. No planner may hold a provider key, because anyone can read this code.
 */
export interface EditPlanner {
  propose(input: {
    instruction: string;
    range: EditRange;
    content: LocalProjectContent;
    assets: LocalMediaAsset[];
    signal: AbortSignal;
  }): Promise<LocalEditProposalView>;
}

const EDIT_CANCELLED = 'Edit request cancelled';

/** The desktop app's built-in rules, unchanged. They are not AI, and every proposal says so. */
export class RulePlanner implements EditPlanner {
  constructor(private readonly media: MediaStore) {}

  async propose({ instruction, range, content, assets, signal }: Parameters<EditPlanner['propose']>[0]): Promise<LocalEditProposalView> {
    if (assets.length === 0) throw new Error('Import media before asking for an edit.');
    const timeline = timelineSummary(content);
    const used = new Set(timeline.tracks.flatMap((track) => track.clips.map((clip) => clip.assetId)));
    const mapped: ProjectMediaMap['assets'] = [];
    for (const asset of assets) {
      if (signal.aborted) throw new Error(EDIT_CANCELLED);
      const online = asset.bindingStatus === 'available';
      if (!online && !used.has(asset.id)) continue;
      const view = online && used.has(asset.id) && asset.kind !== 'IMAGE' ? await this.media.index(asset.id).catch(() => null) : null;
      mapped.push({
        id: asset.id,
        fileName: asset.fileName,
        kind: asset.kind,
        durationSeconds: asset.kind === 'IMAGE' ? null : asset.durationSeconds,
        index: view && { ...view.portableIndex, absolutePath: '', frames: [] },
      });
    }
    if (signal.aborted) throw new Error(EDIT_CANCELLED);
    const clips = timeline.tracks.reduce((count, track) => count + track.clips.length, 0);
    const proposal = await runLocalEditAgentLoop({
      instruction,
      range,
      map: { assets: mapped, compositionSummary: `${clips} clips on ${timeline.tracks.length} tracks`, timeline },
    });
    return { ...proposal, actions: toTimelineEditActions(proposal.actions, content), previewUrl: null };
  }
}
