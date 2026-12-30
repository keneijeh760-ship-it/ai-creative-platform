import { ClipEffects, type CompositionView, TextTitles } from '@acp/contracts';
import type { LocalProjectContent } from './local-project-content';
import { LocalProjectError } from './local-projects';
import { applySetClipEffects, compactEffects, restoreInverse, withTitles } from './local-timeline-ops';

export interface LocalSetVisualsPayload {
  baseRevision: number;
  /** All the text of the project. Leave out to keep it. */
  titles?: NonNullable<CompositionView['titles']>;
  /** New effects of these clips, such as one filter for all of them. */
  clips?: { clipId: string; effects: ClipEffects | null }[];
}

export function parseSetVisualsPayload(value: unknown): LocalSetVisualsPayload {
  const invalid = (): never => {
    throw new LocalProjectError('Those settings are out of range.', 'INVALID_INPUT');
  };
  const { baseRevision, titles, clips } = (value ?? {}) as Record<string, unknown>;
  if (!Number.isSafeInteger(baseRevision) || (titles === undefined && clips === undefined)) return invalid();
  const payload: LocalSetVisualsPayload = { baseRevision: baseRevision as number };
  if (titles !== undefined) {
    const parsed = TextTitles.safeParse(titles);
    if (!parsed.success) return invalid();
    payload.titles = parsed.data;
  }
  if (clips !== undefined) {
    if (!Array.isArray(clips) || clips.length > 5000) return invalid();
    payload.clips = clips.map((item) => {
      const { clipId, effects } = (item ?? {}) as Record<string, unknown>;
      if (typeof clipId !== 'string') return invalid();
      if (effects === null) return { clipId, effects: null };
      const parsed = ClipEffects.safeParse(effects);
      return parsed.success ? { clipId, effects: compactEffects(parsed.data) } : invalid();
    });
  }
  return payload;
}

export function applySetVisuals(current: LocalProjectContent, payload: LocalSetVisualsPayload): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  let content = current;
  for (const clip of payload.clips ?? []) content = applySetClipEffects(content, clip).content;
  if (payload.titles) content = withTitles(content, payload.titles);
  const inverse = restoreInverse(current);
  return {
    content: { ...content, revision: current.revision + 1 },
    inverse: payload.titles ? { ...inverse, payload: { ...(inverse.payload as object), titles: current.composition.titles ?? [] } } : inverse,
  };
}
