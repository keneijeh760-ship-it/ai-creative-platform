import type { ClipView, CompositionView } from '@acp/contracts';
import { compareRational, rationalSeconds, rationalToSeconds } from '@acp/contracts';
import { useRef, useState } from 'react';
import { Button, EmptyState } from '../../../components/primitives';
import type { ProjectCommands } from '../../../hooks/useProjectCommands';
import { compositionDuration, formatTimecode, snapSeconds } from './editorTime';

const PX_PER_SEC = 48;
const HANDLE_PX = 8;
const MIN_CLIP = 0.1;

type DragMode = 'move' | 'trim-in' | 'trim-out';

export interface TimelineProjectView {
  composition: CompositionView | null;
  assets: Array<{ id: string; kind: string; fileName: string | null }>;
}

export function TimelinePanel({
  project,
  playheadSeconds,
  selectedClipId,
  canEdit,
  commands,
  onSelectClip,
  onPlayheadChange,
  clipEditing = true,
  rippleDelete = true,
  showRemove = false,
  requireInteriorSplit = false,
}: {
  project: TimelineProjectView;
  playheadSeconds: number;
  selectedClipId: string | null;
  canEdit: boolean;
  commands: ProjectCommands;
  onSelectClip: (clipId: string | null) => void;
  onPlayheadChange: (t: number) => void;
  clipEditing?: boolean;
  rippleDelete?: boolean;
  showRemove?: boolean;
  requireInteriorSplit?: boolean;
}) {
  const composition = project.composition;
  const duration = Math.max(10, compositionDuration(composition), playheadSeconds + 1);
  const [draft, setDraft] = useState<{ clipId: string; start: number; duration: number } | null>(null);
  const drag = useRef<{
    clip: ClipView;
    mode: DragMode;
    originX: number;
    start: number;
    duration: number;
    inPoint: number;
  } | null>(null);

  const onDropAsset = async (assetId: string) => {
    if (!canEdit) return;
    const asset = project.assets.find((a) => a.id === assetId);
    await commands.run('AddClip', {
      assetId,
      trackKind: asset?.kind === 'AUDIO' ? 'AUDIO' : 'VIDEO',
      start: rationalSeconds(playheadSeconds),
    });
  };

  const clipCount = composition ? composition.tracks.reduce((n, t) => n + t.clips.length, 0) : 0;
  const selectedClip = selectedClipId && composition ? composition.tracks.flatMap((track) => track.clips).find((clip) => clip.id === selectedClipId) : undefined;
  const splitAt = rationalSeconds(playheadSeconds);
  const canSplit =
    !!selectedClip &&
    (!requireInteriorSplit ||
      (compareRational(splitAt, selectedClip.start) > 0 && compareRational(splitAt, {
        numerator: selectedClip.start.numerator * selectedClip.duration.denominator + selectedClip.duration.numerator * selectedClip.start.denominator,
        denominator: selectedClip.start.denominator * selectedClip.duration.denominator,
      }) < 0));
  const tracks = composition
    ? [...composition.tracks].sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'VIDEO' ? -1 : 1;
        return b.sortIndex - a.sortIndex;
      })
    : [];

  return (
    <section
      className="editor-panel timeline-panel"
      aria-label="Timeline"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-acp-asset')) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        const assetId = e.dataTransfer.getData('application/x-acp-asset');
        if (assetId) void onDropAsset(assetId);
      }}
    >
      <div className="timeline-toolbar">
        <span className="timeline-tool active">Select</span>
        <span className="timeline-tool">Trim</span>
        <span className="timeline-tool">Blade</span>
        <span className="timeline-timecode">{formatTimecode(playheadSeconds)}</span>
        <span className="panel-meta">{composition ? `${clipCount} ${clipCount === 1 ? 'clip' : 'clips'}` : 'No composition yet'}</span>
        {canEdit && clipEditing && selectedClipId ? (
          <>
            <Button
              variant="ghost"
              busy={commands.busy === 'SplitClip'}
              disabled={!canSplit}
              onClick={() => void commands.run('SplitClip', { clipId: selectedClipId, at: rationalSeconds(playheadSeconds) })}
            >
              Split
            </Button>
            {rippleDelete ? (
              <Button
                variant="ghost"
                busy={commands.busy === 'RippleDeleteRange'}
                onClick={() => void rippleSelected(composition, selectedClipId, commands, onSelectClip)}
              >
                Ripple delete
              </Button>
            ) : null}
            {showRemove ? (
              <Button
                variant="ghost"
                busy={commands.busy === 'RemoveClip'}
                onClick={() =>
                  void commands.run('RemoveClip', { clipId: selectedClipId }).then((result) => {
                    if (result) onSelectClip(null);
                  })
                }
              >
                Remove
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
      {!composition ? (
        <EmptyState title="Empty timeline">Drag media here or ask the AI agent to place clips.</EmptyState>
      ) : (
        <div className="timeline-scroll">
          <div className="timeline-ruler" style={{ width: duration * PX_PER_SEC }}>
            {Array.from({ length: Math.ceil(duration) + 1 }, (_, i) => (
              <span key={i} className="timeline-tick" style={{ left: i * PX_PER_SEC }}>
                {formatTimecode(i).slice(3)}
              </span>
            ))}
            <button
              type="button"
              className="timeline-playhead"
              style={{ left: playheadSeconds * PX_PER_SEC }}
              aria-label="Playhead"
              onMouseDown={(e) => {
                const track = e.currentTarget.parentElement;
                if (!track) return;
                const move = (ev: MouseEvent) => {
                  const rect = track.getBoundingClientRect();
                  onPlayheadChange(Math.max(0, (ev.clientX - rect.left) / PX_PER_SEC));
                };
                const up = () => {
                  window.removeEventListener('mousemove', move);
                  window.removeEventListener('mouseup', up);
                };
                window.addEventListener('mousemove', move);
                window.addEventListener('mouseup', up);
              }}
            />
          </div>
          {tracks.map((track) => (
            <div key={track.id} className="timeline-track" style={{ width: duration * PX_PER_SEC }}>
              <div
                className={`timeline-track-label${track.kind === 'AUDIO' ? ' audio' : ''}`}
                title={track.name ?? undefined}
              >
                <span className="track-kind">
                  {track.kind === 'AUDIO' ? 'A' : 'V'}
                  {track.kind === 'AUDIO'
                    ? composition.tracks.filter((t) => t.kind === 'AUDIO' && t.sortIndex <= track.sortIndex).length
                    : composition.tracks.filter((t) => t.kind === 'VIDEO' && t.sortIndex <= track.sortIndex).length}
                </span>
                <span className="track-flags">
                  <span className={`track-flag${track.muted ? ' on' : ''}`}>M</span>
                  <span className={`track-flag${track.locked ? ' on' : ''}`}>L</span>
                </span>
              </div>
              <div
                className="timeline-track-lane"
                onMouseDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  onPlayheadChange(Math.max(0, (e.clientX - rect.left) / PX_PER_SEC));
                  onSelectClip(null);
                }}
              >
                {track.clips.map((clip) => {
                  const start = draft?.clipId === clip.id ? draft.start : rationalToSeconds(clip.start);
                  const dur = draft?.clipId === clip.id ? draft.duration : rationalToSeconds(clip.duration);
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      className={`timeline-clip${track.kind === 'AUDIO' ? ' audio' : ''}${clip.id === selectedClipId ? ' selected' : ''}${clip.linkedClipId ? ' linked' : ''}`}
                      style={{ left: start * PX_PER_SEC, width: Math.max(24, dur * PX_PER_SEC) }}
                      aria-pressed={clip.id === selectedClipId}
                      onClick={() => onSelectClip(clip.id)}
                      onMouseDown={(e) => {
                        if (!canEdit || !clipEditing || track.locked) return;
                        e.preventDefault();
                        e.stopPropagation();
                        onSelectClip(clip.id);
                        const rect = e.currentTarget.getBoundingClientRect();
                        const offset = e.clientX - rect.left;
                        const mode: DragMode = offset <= HANDLE_PX ? 'trim-in' : offset >= rect.width - HANDLE_PX ? 'trim-out' : 'move';
                        drag.current = {
                          clip,
                          mode,
                          originX: e.clientX,
                          start: rationalToSeconds(clip.start),
                          duration: rationalToSeconds(clip.duration),
                          inPoint: rationalToSeconds(clip.inPoint),
                        };
                        const move = (ev: MouseEvent) => {
                          const current = drag.current;
                          if (!current) return;
                          const delta = (ev.clientX - current.originX) / PX_PER_SEC;
                          if (current.mode === 'move') {
                            setDraft({
                              clipId: current.clip.id,
                              start: snapSeconds(current.start + delta, playheadSeconds),
                              duration: current.duration,
                            });
                          } else if (current.mode === 'trim-in') {
                            const nextDur = Math.max(MIN_CLIP, current.duration - delta);
                            const used = current.duration - nextDur;
                            setDraft({
                              clipId: current.clip.id,
                              start: Math.max(0, current.start + used),
                              duration: nextDur,
                            });
                          } else {
                            setDraft({
                              clipId: current.clip.id,
                              start: current.start,
                              duration: Math.max(MIN_CLIP, current.duration + delta),
                            });
                          }
                        };
                        const up = () => {
                          window.removeEventListener('mousemove', move);
                          window.removeEventListener('mouseup', up);
                          const current = drag.current;
                          drag.current = null;
                          setDraft((value) => {
                            if (!current || !value) return null;
                            if (current.mode === 'move' && Math.abs(value.start - current.start) > 0.02) {
                              void commands.run('MoveClip', { clipId: current.clip.id, start: rationalSeconds(value.start) });
                            } else if (current.mode === 'trim-in' && Math.abs(value.duration - current.duration) > 0.02) {
                              const used = current.duration - value.duration;
                              void commands.run('TrimClip', {
                                clipId: current.clip.id,
                                start: rationalSeconds(value.start),
                                duration: rationalSeconds(value.duration),
                                inPoint: rationalSeconds(Math.max(0, current.inPoint + used)),
                              });
                            } else if (current.mode === 'trim-out' && Math.abs(value.duration - current.duration) > 0.02) {
                              void commands.run('TrimClip', {
                                clipId: current.clip.id,
                                duration: rationalSeconds(value.duration),
                              });
                            }
                            return null;
                          });
                        };
                        window.addEventListener('mousemove', move);
                        window.addEventListener('mouseup', up);
                      }}
                    >
                      <span className="trim-handle in" aria-hidden="true" />
                      {clip.label ?? project.assets.find((asset) => asset.id === clip.assetId)?.fileName ?? (track.kind === 'AUDIO' ? 'Audio' : 'Clip')}
                      {clip.linkedClipId ? <span className="clip-link">A/V</span> : null}
                      <span className="trim-handle out" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

async function rippleSelected(
  composition: CompositionView | null,
  clipId: string,
  commands: ProjectCommands,
  onSelectClip: (clipId: string | null) => void,
) {
  if (!composition) return;
  for (const track of composition.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (!clip) continue;
    const ok = await commands.run('RippleDeleteRange', {
      trackId: track.id,
      start: clip.start,
      duration: clip.duration,
    });
    if (ok) onSelectClip(null);
    return;
  }
}
