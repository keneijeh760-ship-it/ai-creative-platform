import type { ClipView, RationalTime } from '@acp/contracts';
import { compareRational, rationalSeconds, rationalToSeconds } from '@acp/contracts';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, EmptyState } from '../components/primitives';
import type { LocalProjectContentView } from '../platform';
import { compositionDuration, formatTimecode } from './project/editor/editorTime';
import {
  DEFAULT_PX_PER_SEC,
  collectSnapTargets,
  fitPxPerSec,
  scrollToKeepVisible,
  snapTimelineSeconds,
  zoomAroundPlayhead,
  zoomBy,
  type SnapTarget,
} from './localTimelineMath';

const HANDLE_PX = 8;
const MIN_CLIP = 0.1;
type DragMode = 'move' | 'trim-in' | 'trim-out';

export function LocalTimelinePanel({
  content,
  assets,
  playheadSeconds,
  selectedClipIds,
  onSelectClips,
  onPlayheadChange,
  onMove,
  onTrim,
  onSplit,
  onRemove,
  onAddTrack,
  onRenameTrack,
  onReorderTracks,
  onRemoveTrack,
  onLink,
  onUnlink,
}: {
  content: LocalProjectContentView;
  assets: Array<{ id: string; fileName: string }>;
  playheadSeconds: number;
  selectedClipIds: string[];
  onSelectClips: (clipIds: string[]) => void;
  onPlayheadChange: (t: number) => void;
  onMove: (clipId: string, start: RationalTime) => Promise<void>;
  onTrim: (payload: { clipId: string; start?: RationalTime; duration?: RationalTime; inPoint?: RationalTime }) => Promise<void>;
  onSplit: (clipId: string, at: RationalTime) => Promise<void>;
  onRemove: (clipId: string) => Promise<void>;
  onAddTrack: (kind: 'VIDEO' | 'AUDIO') => Promise<void>;
  onRenameTrack: (trackId: string, name: string) => Promise<void>;
  onReorderTracks: (trackIds: string[]) => Promise<void>;
  onRemoveTrack: (trackId: string, relocateToTrackId?: string) => Promise<void>;
  onLink: (clipIds: string[]) => Promise<void>;
  onUnlink: (clipIds: string[]) => Promise<void>;
}) {
  const composition = content.composition;
  const duration = Math.max(10, compositionDuration(composition), playheadSeconds + 1);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [pxPerSec, setPxPerSec] = useState(DEFAULT_PX_PER_SEC);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [snapGuide, setSnapGuide] = useState<number | null>(null);
  const [draft, setDraft] = useState<{ clipId: string; start: number; duration: number } | null>(null);
  const [removeTrackId, setRemoveTrackId] = useState<string | null>(null);
  const [relocateTo, setRelocateTo] = useState('');
  const drag = useRef<{
    clip: ClipView;
    mode: DragMode;
    originX: number;
    start: number;
    duration: number;
    inPoint: number;
    snap: SnapTarget | null;
  } | null>(null);

  const tracks = useMemo(
    () =>
      [...composition.tracks].sort((a, b) => {
        if (a.kind !== b.kind) return a.kind === 'VIDEO' ? -1 : 1;
        return a.sortIndex - b.sortIndex;
      }),
    [composition.tracks],
  );
  const selectedClipId = selectedClipIds[0] ?? null;
  const selectedClip = selectedClipId ? composition.tracks.flatMap((track) => track.clips).find((clip) => clip.id === selectedClipId) : undefined;
  const linkGroups = content.linkGroups ?? [];
  const linkedIds = new Set(linkGroups.flatMap((group) => group.clipIds));
  const clipCount = composition.tracks.reduce((n, t) => n + t.clips.length, 0);
  const removing = removeTrackId ? composition.tracks.find((track) => track.id === removeTrackId) : null;

  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    node.scrollLeft = scrollToKeepVisible(node.scrollLeft, node.clientWidth, playheadSeconds, pxPerSec);
  }, [playheadSeconds, pxPerSec]);

  const applyZoom = (next: number) => {
    const node = scrollRef.current;
    const zoomed = zoomAroundPlayhead({
      pxPerSec,
      nextPxPerSec: next,
      playheadSeconds,
      scrollLeft: node?.scrollLeft ?? 0,
      viewportWidth: node?.clientWidth ?? 800,
    });
    setPxPerSec(zoomed.pxPerSec);
    requestAnimationFrame(() => {
      if (scrollRef.current) scrollRef.current.scrollLeft = zoomed.scrollLeft;
    });
  };

  const moveTrack = async (trackId: string, direction: -1 | 1) => {
    const ordered = [...composition.tracks].sort((a, b) => a.sortIndex - b.sortIndex).map((track) => track.id);
    const index = ordered.indexOf(trackId);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= ordered.length) return;
    const copy = [...ordered];
    [copy[index], copy[next]] = [copy[next]!, copy[index]!];
    await onReorderTracks(copy);
  };

  return (
    <section
      className="editor-panel timeline-panel"
      aria-label="Timeline"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          applyZoom(zoomBy(pxPerSec, 1));
        } else if (e.key === '-' || e.key === '_') {
          e.preventDefault();
          applyZoom(zoomBy(pxPerSec, -1));
        } else if (e.key === 'Home') {
          e.preventDefault();
          onPlayheadChange(0);
        } else if (e.key.toLowerCase() === 'n') {
          setSnapEnabled((value) => !value);
        }
      }}
      onWheel={(e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        applyZoom(zoomBy(pxPerSec, e.deltaY < 0 ? 1 : -1));
      }}
    >
      <div className="timeline-toolbar">
        <span className="timeline-timecode">{formatTimecode(playheadSeconds)}</span>
        <span className="panel-meta">{`${clipCount} ${clipCount === 1 ? 'clip' : 'clips'}`}</span>
        <Button variant="ghost" onClick={() => applyZoom(zoomBy(pxPerSec, -1))} aria-label="Zoom out">
          −
        </Button>
        <Button variant="ghost" onClick={() => applyZoom(zoomBy(pxPerSec, 1))} aria-label="Zoom in">
          +
        </Button>
        <span className="panel-meta" title={`Zoom: ${Math.round((pxPerSec / DEFAULT_PX_PER_SEC) * 100)}%`}>
          {Math.round((pxPerSec / DEFAULT_PX_PER_SEC) * 100)}%
        </span>
        <Button
          variant="ghost"
          onClick={() => {
            const node = scrollRef.current;
            applyZoom(fitPxPerSec(duration, node?.clientWidth ?? 800));
            if (node) node.scrollLeft = 0;
          }}
        >
          Fit
        </Button>
        <Button variant={snapEnabled ? 'primary' : 'ghost'} aria-pressed={snapEnabled} onClick={() => setSnapEnabled((value) => !value)}>
          Snap
        </Button>
        <Button variant="ghost" onClick={() => void onAddTrack('VIDEO')}>
          Add video track
        </Button>
        <Button variant="ghost" onClick={() => void onAddTrack('AUDIO')}>
          Add audio track
        </Button>
        {selectedClipIds.length >= 2 ? (
          <Button variant="ghost" onClick={() => void onLink(selectedClipIds)}>
            Link
          </Button>
        ) : null}
        {selectedClipIds.some((id) => linkedIds.has(id)) ? (
          <Button variant="ghost" onClick={() => void onUnlink(selectedClipIds)}>
            Unlink
          </Button>
        ) : null}
        {selectedClip ? (
          <>
            <Button variant="ghost" onClick={() => void onSplit(selectedClip.id, rationalSeconds(playheadSeconds))}>
              Split
            </Button>
            <Button variant="ghost" onClick={() => void onRemove(selectedClip.id)}>
              Remove
            </Button>
          </>
        ) : null}
      </div>
      {removing ? (
        <div className="timeline-remove-dialog" role="dialog" aria-label="Remove track">
          <p>
            {removing.clips.length > 0
              ? `Move ${removing.clips.length} clip${removing.clips.length === 1 ? '' : 's'} before removing ${removing.name}.`
              : `Remove empty track ${removing.name}?`}
          </p>
          {removing.clips.length > 0 ? (
            <select aria-label="Move clips to track" value={relocateTo} onChange={(e) => setRelocateTo(e.target.value)}>
              <option value="">Choose a compatible track</option>
              {composition.tracks
                .filter((track) => track.id !== removing.id && track.kind === removing.kind)
                .map((track) => (
                  <option key={track.id} value={track.id}>
                    {track.name}
                  </option>
                ))}
            </select>
          ) : null}
          <Button
            variant="primary"
            disabled={removing.clips.length > 0 && !relocateTo}
            onClick={() => {
              void onRemoveTrack(removing.id, relocateTo || undefined).then(() => {
                setRemoveTrackId(null);
                setRelocateTo('');
              });
            }}
          >
            {removing.clips.length > 0 ? 'Move clips and remove' : 'Remove track'}
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              setRemoveTrackId(null);
              setRelocateTo('');
            }}
          >
            Cancel
          </Button>
        </div>
      ) : null}
      {clipCount === 0 && composition.tracks.length === 0 ? (
        <EmptyState title="Empty timeline">Import media to begin.</EmptyState>
      ) : (
        <div className="timeline-scroll" ref={scrollRef}>
          <div className="timeline-ruler" style={{ width: duration * pxPerSec }}>
            {Array.from({ length: Math.ceil(duration) + 1 }, (_, i) => (
              <span key={i} className="timeline-tick" style={{ left: i * pxPerSec }}>
                {formatTimecode(i).slice(3)}
              </span>
            ))}
            {snapGuide != null ? <span className="timeline-snap-guide" style={{ left: snapGuide * pxPerSec }} /> : null}
            <button
              type="button"
              className="timeline-playhead"
              style={{ left: playheadSeconds * pxPerSec }}
              aria-label="Playhead"
              onMouseDown={(e) => {
                const track = e.currentTarget.parentElement;
                if (!track) return;
                const move = (ev: MouseEvent) => {
                  const rect = track.getBoundingClientRect();
                  onPlayheadChange(Math.max(0, (ev.clientX - rect.left) / pxPerSec));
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
            <div key={track.id} className="timeline-track" style={{ width: Math.max(duration * pxPerSec + 48, 320) }}>
              <div className={`timeline-track-label${track.kind === 'AUDIO' ? ' audio' : ''}`} title={track.name}>
                <span className="track-kind">{track.name}</span>
                <span className="track-flags">
                  <button type="button" className="track-flag" aria-label={`Rename ${track.name}`} onClick={() => {
                    const name = window.prompt('Track name', track.name);
                    if (name) void onRenameTrack(track.id, name);
                  }}>
                    R
                  </button>
                  <button type="button" className="track-flag" aria-label={`Move ${track.name} up`} onClick={() => void moveTrack(track.id, -1)}>
                    ↑
                  </button>
                  <button type="button" className="track-flag" aria-label={`Move ${track.name} down`} onClick={() => void moveTrack(track.id, 1)}>
                    ↓
                  </button>
                  <button type="button" className="track-flag" aria-label={`Delete track ${track.name}`} onClick={() => setRemoveTrackId(track.id)}>
                    ×
                  </button>
                </span>
              </div>
              <div
                className="timeline-track-lane"
                onMouseDown={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  onPlayheadChange(Math.max(0, (e.clientX - rect.left) / pxPerSec));
                  onSelectClips([]);
                }}
              >
                {track.clips.map((clip) => {
                  const start = draft?.clipId === clip.id ? draft.start : rationalToSeconds(clip.start);
                  const dur = draft?.clipId === clip.id ? draft.duration : rationalToSeconds(clip.duration);
                  const selected = selectedClipIds.includes(clip.id);
                  const group = linkGroups.find((item) => item.clipIds.includes(clip.id));
                  return (
                    <button
                      key={clip.id}
                      type="button"
                      className={`timeline-clip${track.kind === 'AUDIO' ? ' audio' : ''}${selected ? ' selected' : ''}${group ? ' linked' : ''}`}
                      style={{ left: start * pxPerSec, width: Math.max(24, dur * pxPerSec) }}
                      aria-pressed={selected}
                      aria-label={`${assets.find((asset) => asset.id === clip.assetId)?.fileName ?? clip.label ?? 'Clip'}${group ? ` linked group of ${group.clipIds.length}` : ''}`}
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey) {
                          onSelectClips(selected ? selectedClipIds.filter((id) => id !== clip.id) : [...selectedClipIds, clip.id]);
                        } else onSelectClips([clip.id]);
                      }}
                      onMouseDown={(e) => {
                        if (track.locked) return;
                        e.preventDefault();
                        e.stopPropagation();
                        if (!(e.ctrlKey || e.metaKey)) onSelectClips(selectedClipIds.includes(clip.id) ? selectedClipIds : [clip.id]);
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
                          snap: null,
                        };
                        const ignore = new Set(selectedClipIds.includes(clip.id) ? selectedClipIds : [clip.id]);
                        const dragGroup = linkGroups.find((item) => item.clipIds.includes(clip.id));
                        if (dragGroup) for (const id of dragGroup.clipIds) ignore.add(id);
                        const move = (ev: MouseEvent) => {
                          const current = drag.current;
                          if (!current) return;
                          const delta = (ev.clientX - current.originX) / pxPerSec;
                          const snapping = snapEnabled && !ev.altKey;
                          const targets = collectSnapTargets(composition, playheadSeconds, ignore);
                          if (current.mode === 'move') {
                            const snapped = snapTimelineSeconds({
                              seconds: current.start + delta,
                              pxPerSec,
                              targets,
                              enabled: snapping,
                              previous: current.snap,
                            });
                            current.snap = snapped.target;
                            setSnapGuide(snapped.target?.time ?? null);
                            setDraft({ clipId: current.clip.id, start: snapped.seconds, duration: current.duration });
                          } else if (current.mode === 'trim-in') {
                            const snapped = snapTimelineSeconds({
                              seconds: Math.max(0, current.start + delta),
                              pxPerSec,
                              targets,
                              enabled: snapping,
                              previous: current.snap,
                            });
                            current.snap = snapped.target;
                            setSnapGuide(snapped.target?.time ?? null);
                            const nextDur = Math.max(MIN_CLIP, current.duration - (snapped.seconds - current.start));
                            setDraft({ clipId: current.clip.id, start: snapped.seconds, duration: nextDur });
                          } else {
                            const snapped = snapTimelineSeconds({
                              seconds: current.start + Math.max(MIN_CLIP, current.duration + delta),
                              pxPerSec,
                              targets,
                              enabled: snapping,
                              previous: current.snap,
                            });
                            current.snap = snapped.target;
                            setSnapGuide(snapped.target?.time ?? null);
                            setDraft({
                              clipId: current.clip.id,
                              start: current.start,
                              duration: Math.max(MIN_CLIP, snapped.seconds - current.start),
                            });
                          }
                        };
                        const up = () => {
                          window.removeEventListener('mousemove', move);
                          window.removeEventListener('mouseup', up);
                          const current = drag.current;
                          drag.current = null;
                          setSnapGuide(null);
                          setDraft((value) => {
                            if (!current || !value) return null;
                            if (current.mode === 'move' && Math.abs(value.start - current.start) > 0.02) {
                              void onMove(current.clip.id, rationalSeconds(value.start));
                            } else if (current.mode === 'trim-in' && Math.abs(value.duration - current.duration) > 0.02) {
                              const used = current.duration - value.duration;
                              void onTrim({
                                clipId: current.clip.id,
                                start: rationalSeconds(value.start),
                                duration: rationalSeconds(value.duration),
                                inPoint: rationalSeconds(Math.max(0, current.inPoint + used)),
                              });
                            } else if (current.mode === 'trim-out' && Math.abs(value.duration - current.duration) > 0.02) {
                              void onTrim({ clipId: current.clip.id, duration: rationalSeconds(value.duration) });
                            }
                            return null;
                          });
                        };
                        window.addEventListener('mousemove', move);
                        window.addEventListener('mouseup', up);
                      }}
                    >
                      <span className="trim-handle in" aria-hidden="true" />
                      {clip.label ?? assets.find((asset) => asset.id === clip.assetId)?.fileName ?? (track.kind === 'AUDIO' ? 'Audio' : 'Clip')}
                      {group ? <span className="clip-link">Link</span> : null}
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

export function interiorSplit(clip: ClipView, playheadSeconds: number): boolean {
  const at = rationalSeconds(playheadSeconds);
  const end = {
    numerator: clip.start.numerator * clip.duration.denominator + clip.duration.numerator * clip.start.denominator,
    denominator: clip.start.denominator * clip.duration.denominator,
  };
  return compareRational(at, clip.start) > 0 && compareRational(at, end) < 0;
}
