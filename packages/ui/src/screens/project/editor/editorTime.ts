import type { ClipView, CompositionView } from '@acp/contracts';
import { rationalToSeconds } from '@acp/contracts';

export function compositionDuration(composition: CompositionView | null): number {
  if (!composition) return 0;
  let max = 0;
  for (const track of composition.tracks) {
    for (const clip of track.clips) {
      max = Math.max(max, rationalToSeconds(clip.start) + rationalToSeconds(clip.duration));
    }
  }
  return max;
}

export function findClip(
  composition: CompositionView | null,
  clipId: string | null,
): { trackId: string; clip: ClipView } | null {
  if (!composition || !clipId) return null;
  for (const track of composition.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { trackId: track.id, clip };
  }
  return null;
}

export function snapSeconds(value: number, playhead: number, threshold = 0.12): number {
  const snapped = Math.max(0, value);
  if (Math.abs(snapped - playhead) <= threshold) return playhead;
  return snapped;
}

export function formatTimecode(seconds: number, fps = 30): string {
  const totalFrames = Math.max(0, Math.round(seconds * fps));
  const frames = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const s = totalSeconds % 60;
  const m = Math.floor(totalSeconds / 60) % 60;
  const h = Math.floor(totalSeconds / 3600);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}
