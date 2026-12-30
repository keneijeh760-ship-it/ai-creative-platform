import { ClipEffects, ClipSpeed, type CompositionView, TextTitles } from '@acp/contracts';
import type { LocalProjectContent } from './local-project-content';
import { LocalProjectError } from './local-projects';
import { applyFreeze, applySpeed } from './local-speed';
import { applySetClipEffects, compactEffects, restoreInverse, withTitles } from './local-timeline-ops';

export interface LocalSetVisualsPayload {
  baseRevision: number;
  /** All the text of the project. Leave out to keep it. */
  titles?: NonNullable<CompositionView['titles']>;
  /** New effects of these clips, such as one filter for all of them. */
  clips?: { clipId: string; effects: ClipEffects | null }[];
  /** A new speed of a clip and the clips linked to it, or a held frame put in at a moment of the timeline. */
  timing?: { clipId: string; speed: number } | { clipId: string; freezeAtSeconds: number; seconds: number };
}

export function parseSetVisualsPayload(value: unknown): LocalSetVisualsPayload {
  const invalid = (): never => {
    throw new LocalProjectError('Those settings are out of range.', 'INVALID_INPUT');
  };
  const { baseRevision, titles, clips, timing } = (value ?? {}) as Record<string, unknown>;
  if (!Number.isSafeInteger(baseRevision) || (titles === undefined && clips === undefined && timing === undefined)) return invalid();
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
  if (timing !== undefined) {
    const { clipId, speed, freezeAtSeconds, seconds } = (timing ?? {}) as Record<string, unknown>;
    if (typeof clipId !== 'string') return invalid();
    if (speed !== undefined) {
      const parsed = ClipSpeed.safeParse(speed);
      if (!parsed.success || parsed.data === 0) return invalid();
      payload.timing = { clipId, speed: Math.round(parsed.data * 1000) / 1000 };
    } else {
      if (typeof freezeAtSeconds !== 'number' || !(freezeAtSeconds >= 0 && freezeAtSeconds <= 86_400) || typeof seconds !== 'number' || !(seconds >= 0.1 && seconds <= 60)) return invalid();
      payload.timing = { clipId, freezeAtSeconds, seconds };
    }
  }
  return payload;
}

export function applySetVisuals(current: LocalProjectContent, payload: LocalSetVisualsPayload, createId: () => string): { content: LocalProjectContent; inverse: Record<string, unknown> } {
  let content = current;
  for (const clip of payload.clips ?? []) content = applySetClipEffects(content, clip).content;
  const { timing } = payload;
  if (timing) content = 'speed' in timing ? applySpeed(content, timing) : applyFreeze(content, timing, createId);
  if (payload.titles) content = withTitles(content, payload.titles);
  const inverse = restoreInverse(current);
  return {
    content: { ...content, revision: current.revision + 1 },
    inverse: payload.titles ? { ...inverse, payload: { ...(inverse.payload as object), titles: current.composition.titles ?? [] } } : inverse,
  };
}
