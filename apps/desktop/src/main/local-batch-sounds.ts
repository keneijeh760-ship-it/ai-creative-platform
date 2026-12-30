import type { LocalTimelineEditAction } from '@acp/contracts';
import type { LocalProjectContent } from './local-project-content';

interface Batch {
  baseRevision: number;
  actions: LocalTimelineEditAction[];
}

/**
 * Brings the sounds a batch asks for into the project and names them in it. This happens only once the user has said
 * yes. Bringing media in raises the revision, so the batch is moved on to the new one, but only when nothing else in
 * the project changed: otherwise the store refuses it as an edit for an older timeline.
 */
export async function bringSounds(
  batch: Batch,
  project: { open(): Promise<LocalProjectContent>; addSound(soundId: string): Promise<{ id: string }> },
): Promise<Batch> {
  const wanted = new Set(batch.actions.flatMap((action) => (action.type === 'AddSound' && !action.assetId ? [action.soundId] : [])));
  if (wanted.size === 0) return batch;
  const before = await project.open();
  if (before.revision !== batch.baseRevision) return batch;
  const media = new Map<string, string>();
  for (const soundId of wanted) media.set(soundId, (await project.addSound(soundId)).id);
  const after = await project.open();
  const same = JSON.stringify([after.composition, after.linkGroups]) === JSON.stringify([before.composition, before.linkGroups]);
  return {
    baseRevision: same ? after.revision : batch.baseRevision,
    actions: batch.actions.map((action) => (action.type === 'AddSound' && !action.assetId ? { ...action, assetId: media.get(action.soundId)! } : action)),
  };
}
