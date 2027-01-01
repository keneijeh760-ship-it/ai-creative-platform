import type { ClipView } from '@acp/contracts';
import { clipSpeed, DEFAULT_STILL_DURATION, rationalToSeconds } from '@acp/contracts';
import {
  type CSSProperties,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Icon } from '../components/icons';
import { Button, Modal, Select } from '../components/primitives';
import type { LocalMediaAsset, LocalProjectContentView } from '../platform';
import {
  clampZoom,
  collectSnapTargets,
  DEFAULT_PX_PER_SEC,
  fitPxPerSec,
  MAX_PX_PER_SEC,
  MIN_PX_PER_SEC,
  type SnapTarget,
  snapTimelineSeconds,
  zoomBy,
} from '../screens/localTimelineMath';
import {
  clipEnd,
  clipStart,
  displayTracks,
  framesPerSecond,
  MIN_CLIP_SECONDS,
  nearestFreeShift,
  nearestFreeStart,
  neighbourLimits,
  onePerGroup,
  rulerSteps,
  longestFrom,
  timecode,
  toFrame,
  toTime,
  trackSpans,
} from './composition';
import { IconButton, LiveText, MenuButton, MoreButton, type MenuItem, MenuPopover } from './controls';
import { useEditorView } from './simpleView';
import { MarkerFlags, type Markers } from './markers';
import { ASSET_DRAG_TYPE } from './MediaPool';
import { type PlaybackClock, useAtPlayhead } from './playback';
import { TimelineClip } from './TimelineClip';
import { VolumeLine } from './VolumePoints';
import { type BeatMarks, BeatTicks, useBeatMarks } from './beatMarks';
import { TextLane } from './TextLane';
import { TrackHeader } from './TrackHeader';
import type { Visuals } from './useVisuals';
import { type TimelineActions, withGroups } from './useTimelineActions';
import type { LocalEditorCommands } from './useLocalEditor';

export type TimelineTool = 'select' | 'blade';
export interface TimelineHandle {
  zoom: (direction: 1 | -1) => void;
  fit: () => void;
}

const HEAD = 148;
const RULER = 26;
const CHUNK = 400;
const DRAG_THRESHOLD = 4;
const EDGE = 48;
const STILL_SECONDS = rationalToSeconds(DEFAULT_STILL_DURATION);

type DragMode = 'move' | 'trim-in' | 'trim-out';
interface Draft {
  mode: DragMode;
  clipId: string;
  ids: ReadonlySet<string>;
  shift: number;
  trackId: string;
}
interface Ghost {
  trackId: string;
  start: number;
  duration: number;
}
type Box = { left: number; top: number; width: number; height: number };

export function Timeline({
  content,
  assets,
  clock,
  selectedIds,
  tool,
  snap,
  commands,
  actions,
  dragAsset,
  handle,
  onTool,
  onSnap,
  onSelect,
  onDropAsset,
  onNotice,
  onReplace,
  onGroup,
  onFindCuts,
  markers,
  visuals,
}: {
  content: LocalProjectContentView;
  assets: LocalMediaAsset[];
  clock: PlaybackClock;
  selectedIds: string[];
  tool: TimelineTool;
  snap: boolean;
  commands: LocalEditorCommands;
  actions: TimelineActions;
  dragAsset: RefObject<LocalMediaAsset | null>;
  handle: RefObject<TimelineHandle | null>;
  onTool: (tool: TimelineTool) => void;
  onSnap: (on: boolean) => void;
  onSelect: (ids: string[]) => void;
  onDropAsset: (asset: LocalMediaAsset, trackId: string, start: number) => void;
  onNotice: (text: string) => void;
  onReplace: () => void;
  onGroup: () => void;
  onFindCuts: () => void;
  markers: Markers;
  visuals: Visuals;
}) {
  const { composition } = content;
  const fps = framesPerSecond(composition);
  const tracks = useMemo(() => displayTracks(composition), [composition]);
  const clips = useMemo(
    () => new Map(tracks.flatMap((track) => track.clips.map((clip) => [clip.id, { clip, track }] as const))),
    [tracks],
  );
  const assetById = useMemo(() => new Map(assets.map((asset) => [asset.id, asset])), [assets]);
  const allClips = useMemo(() => [...clips.values()].map((item) => item.clip), [clips]);
  const beats = useBeatMarks({ projectId: content.projectId, clips: allClips, assets, selectedIds, onNotice });
  const groups = useMemo(() => content.linkGroups ?? [], [content.linkGroups]);
  const groupOf = useMemo(
    () => new Map(groups.flatMap((group) => group.clipIds.map((id) => [id, group.clipIds] as const))),
    [groups],
  );
  const duration = useMemo(
    () => [...clips.values()].reduce((end, { clip }) => Math.max(end, clipEnd(clip)), 0),
    [clips],
  );

  const scroll = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const playheadGrip = useRef<HTMLDivElement>(null);
  const bladeLine = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 1200, height: 320 });
  const [chunk, setChunk] = useState(0);
  const [pxPerSec, setPxPerSec] = useState(DEFAULT_PX_PER_SEC);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [guide, setGuide] = useState<number | null>(null);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const pendingScroll = useRef<number | null>(null);
  const fitted = useRef(false);
  const latest = useRef({ pxPerSec, viewport, duration, selectedIds });
  latest.current = { pxPerSec, viewport, duration, selectedIds };

  const laneWidth = Math.max(viewport.width - HEAD, (duration + 8) * pxPerSec);
  const windowFrom = Math.max(0, (chunk - 1) * CHUNK);
  const windowTo = (chunk + 2) * CHUNK + viewport.width;

  const simple = useEditorView() === 'simple';
  const [more, setMore] = useState(false);
  const [dropping, setDropping] = useState(false);
  const less = simple && !more;
  /** The simple view leaves out tracks that hold nothing, except while a file is dragged in. */
  const rows = useMemo(() => {
    if (!less || dropping) return tracks;
    const filled = tracks.filter((track) => track.clips.length > 0);
    return filled.length > 0 ? filled : tracks.filter((track) => track.kind === 'VIDEO').slice(-1);
  }, [dropping, less, tracks]);

  // Tracks share the height they are given, within readable limits.
  const videoTracks = rows.filter((track) => track.kind === 'VIDEO').length;
  const weight = videoTracks * 1.3 + (rows.length - videoTracks);
  const unit = (viewport.height - RULER - 14) / Math.max(1, weight);
  const heightOf = (kind: 'VIDEO' | 'AUDIO') =>
    Math.round(kind === 'VIDEO' ? Math.min(104, Math.max(58, unit * 1.3)) : Math.min(80, Math.max(48, unit)));

  // Viewport -----------------------------------------------------------------------------------------------------
  useLayoutEffect(() => {
    const node = scroll.current!;
    const measure = () => setViewport({ width: node.clientWidth, height: node.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    const onScroll = () => setChunk(Math.floor(node.scrollLeft / CHUNK));
    node.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      observer.disconnect();
      node.removeEventListener('scroll', onScroll);
    };
  }, []);

  /** Zooms while keeping the time at `anchorX` (pixels from the start of the visible lane) in place. */
  const zoomTo = useCallback(
    (next: number, anchorX?: number) => {
      const node = scroll.current!;
      const current = latest.current.pxPerSec;
      const target = clampZoom(next);
      const visible = node.clientWidth - HEAD;
      const playheadX = clock.getTime() * current - node.scrollLeft;
      const anchor = anchorX ?? (playheadX >= 0 && playheadX <= visible ? playheadX : visible / 2);
      pendingScroll.current = Math.max(0, ((node.scrollLeft + anchor) / current) * target - anchor);
      setPxPerSec(target);
    },
    [clock],
  );

  const fit = useCallback(() => {
    pendingScroll.current = 0;
    setPxPerSec(fitPxPerSec(Math.max(latest.current.duration, 1), scroll.current!.clientWidth - HEAD));
  }, []);
  useImperativeHandle(
    handle,
    () => ({ zoom: (direction) => zoomTo(zoomBy(latest.current.pxPerSec, direction)), fit }),
    [fit, zoomTo],
  );

  useLayoutEffect(() => {
    if (pendingScroll.current === null) return;
    scroll.current!.scrollLeft = pendingScroll.current;
    pendingScroll.current = null;
  }, [pxPerSec]);

  // Opens with the whole cut in view, but never so far in that a short clip fills the screen.
  useLayoutEffect(() => {
    if (fitted.current || duration <= 0) return;
    fitted.current = true;
    setPxPerSec(Math.min(96, fitPxPerSec(duration, scroll.current!.clientWidth - HEAD)));
  }, [duration]);

  useEffect(() => {
    const node = scroll.current!;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const x = e.clientX - node.getBoundingClientRect().left - HEAD;
      zoomTo(
        latest.current.pxPerSec * Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.004),
        Math.max(0, x),
      );
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [zoomTo]);

  // Playhead: written straight to the DOM, so playback renders nothing here.
  useLayoutEffect(() => {
    const write = () => {
      const transform = `translateX(${clock.getTime() * pxPerSec}px)`;
      if (playhead.current) playhead.current.style.transform = transform;
      if (playheadGrip.current) playheadGrip.current.style.transform = transform;
    };
    write();
    return clock.subscribeTime(() => {
      write();
      const node = scroll.current;
      if (!node || node.dataset.scrubbing) return;
      const x = clock.getTime() * pxPerSec;
      const visible = node.clientWidth - HEAD;
      if (x > node.scrollLeft + visible - 8)
        node.scrollLeft = clock.getState().playing ? x - 48 : x - visible + 48;
      else if (x < node.scrollLeft) node.scrollLeft = Math.max(0, x - 48);
    });
  }, [clock, pxPerSec]);

  // Geometry -----------------------------------------------------------------------------------------------------
  const secondsAt = (clientX: number) => {
    const node = scroll.current!;
    return Math.max(
      0,
      (clientX - node.getBoundingClientRect().left - HEAD + node.scrollLeft) / latest.current.pxPerSec,
    );
  };
  const trackAt = (clientY: number, kind: 'VIDEO' | 'AUDIO') => {
    let best: { id: string; distance: number } | null = null;
    for (const row of scroll.current!.querySelectorAll<HTMLElement>('[data-track]')) {
      const track = tracks.find((item) => item.id === row.dataset.track);
      if (!track || track.kind !== kind || track.locked) continue;
      const box = row.getBoundingClientRect();
      const distance =
        clientY < box.top ? box.top - clientY : clientY > box.bottom ? clientY - box.bottom : 0;
      if (!best || distance < best.distance) best = { id: track.id, distance };
    }
    return best?.id ?? null;
  };

  /** Runs a pointer gesture, scrolling when the pointer rests near an edge. Escape abandons it. */
  const gesture = (
    origin: { clientX: number; clientY: number },
    onMove: (x: number, y: number, e: { altKey: boolean }) => void,
    onEnd: (cancelled: boolean) => void,
  ) => {
    const node = scroll.current!;
    let last = { clientX: origin.clientX, clientY: origin.clientY, altKey: false };
    let frame = 0;
    const drift = () => {
      frame = 0;
      const box = node.getBoundingClientRect();
      const left = box.left + HEAD + EDGE - last.clientX;
      const right = last.clientX - (box.right - EDGE);
      const push =
        right > 0 ? Math.min(20, right / 2) : left > 0 && node.scrollLeft > 0 ? -Math.min(20, left / 2) : 0;
      if (push === 0) return;
      node.scrollLeft += push;
      onMove(last.clientX, last.clientY, last);
      frame = requestAnimationFrame(drift);
    };
    const move = (e: PointerEvent) => {
      last = { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey };
      onMove(e.clientX, e.clientY, e);
      frame ||= requestAnimationFrame(drift);
    };
    const finish = (cancelled: boolean) => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      onEnd(cancelled);
    };
    const up = () => finish(false);
    const cancel = () => finish(true);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      finish(true);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
  };

  const scrub = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const node = scroll.current!;
    node.dataset.scrubbing = 'true';
    clock.pause();
    clock.seek(secondsAt(e.clientX));
    gesture(
      e,
      (x) => clock.seek(secondsAt(x)),
      () => delete node.dataset.scrubbing,
    );
  };

  const membersOf = (id: string) => groupOf.get(id) ?? [id];

  const startClipDrag = (e: ReactPointerEvent, clip: ClipView, target: HTMLElement) => {
    const track = clips.get(clip.id)!.track;
    const additive = e.ctrlKey || e.metaKey || e.shiftKey;
    const wasSelected = selectedIds.includes(clip.id);
    if (additive) {
      onSelect(wasSelected ? selectedIds.filter((id) => id !== clip.id) : [...selectedIds, clip.id]);
      return;
    }
    if (!wasSelected) onSelect(withGroups([clip.id], allClips));
    if (track.locked) return;

    const box = target.getBoundingClientRect();
    const grab = Math.min(8, box.width / 4);
    const offset = e.clientX - box.left;
    const mode: DragMode = offset <= grab ? 'trim-in' : offset >= box.width - grab ? 'trim-out' : 'move';
    const origin = e.clientX;
    const originY = e.clientY;
    const originSeconds = secondsAt(origin);
    const start = clipStart(clip);
    const end = clipEnd(clip);
    const moving = mode === 'move' ? withGroups(wasSelected ? selectedIds : [clip.id], allClips) : [clip.id];
    // Trims reach only the partners that share the dragged edge; moves carry every partner.
    const ids = new Set(
      moving.flatMap(membersOf).filter((id) => {
        if (mode === 'move' || id === clip.id) return clips.has(id);
        const other = clips.get(id)?.clip;
        return (
          other !== undefined &&
          Math.abs(mode === 'trim-in' ? clipStart(other) - start : clipEnd(other) - end) < 1e-3
        );
      }),
    );
    if ([...ids].some((id) => clips.get(id)!.track.locked)) return;
    const ignored = new Set([...ids, ...membersOf(clip.id)]);
    const targets = [...collectSnapTargets(composition, clock.getTime(), ignored), ...beats.snapTargets(ignored), ...markers.snapTargets];
    let previous: SnapTarget | null = null;
    let current: Draft | null = null;

    const snapped = (seconds: number, on: boolean) => {
      const result = snapTimelineSeconds({
        seconds,
        pxPerSec: latest.current.pxPerSec,
        targets,
        enabled: on,
        previous,
      });
      return {
        time: result.target ? result.seconds : toFrame(seconds, fps),
        target: result.target,
        gap: Math.abs(result.seconds - seconds),
      };
    };

    const onMove = (x: number, y: number, ev: { altKey: boolean }) => {
      if (
        !current &&
        Math.abs(x - origin) < DRAG_THRESHOLD &&
        (mode !== 'move' || Math.abs(y - originY) < DRAG_THRESHOLD)
      )
        return;
      const on = snap && !ev.altKey;
      const wanted = secondsAt(x) - originSeconds;
      let shift: number;
      let trackId = track.id;
      if (mode === 'move') {
        const head = snapped(start + wanted, on);
        const tail = snapped(end + wanted, on);
        const useTail = tail.target && (!head.target || tail.gap < head.gap);
        previous = useTail ? tail.target : head.target;
        shift = useTail ? tail.time - end : head.time - start;
        // Changing track is for one clip at a time; its linked partners stay on theirs.
        if (moving.length === 1) trackId = trackAt(y, track.kind) ?? track.id;
        shift = nearestFreeShift(
          [...ids].map((id) => {
            const item = clips.get(id)!;
            const home = id === clip.id ? tracks.find((candidate) => candidate.id === trackId)! : item.track;
            return { start: clipStart(item.clip), end: clipEnd(item.clip), obstacles: trackSpans(home, ids) };
          }),
          shift,
        );
      } else {
        const edge = mode === 'trim-in' ? start : end;
        const at = snapped(edge + wanted, on);
        previous = at.target;
        let min = Number.NEGATIVE_INFINITY;
        let max = Number.POSITIVE_INFINITY;
        for (const id of ids) {
          const item = clips.get(id)!;
          const from = clipStart(item.clip);
          const to = clipEnd(item.clip);
          const inPoint = rationalToSeconds(item.clip.inPoint);
          const speed = clipSpeed(item.clip);
          const asset = assetById.get(item.clip.assetId);
          const room = neighbourLimits(trackSpans(item.track, ids), from, to);
          if (mode === 'trim-in') {
            min = Math.max(min, room.min - from, asset?.kind === 'IMAGE' || speed === 0 ? -from : -inPoint / speed);
            max = Math.min(max, to - from - MIN_CLIP_SECONDS);
          } else {
            min = Math.max(min, from + MIN_CLIP_SECONDS - to);
            max = Math.min(max, room.max - to, longestFrom(asset, inPoint, speed) - (to - from));
          }
        }
        shift = Math.min(max, Math.max(min, at.time - edge));
      }
      current = { mode, clipId: clip.id, ids, shift, trackId };
      setDraft(current);
      const landed = mode === 'trim-out' ? end + shift : start + shift;
      const tailLanded = end + shift;
      setGuide(
        previous &&
          (Math.abs(previous.time - landed) < 1e-3 ||
            (mode === 'move' && Math.abs(previous.time - tailLanded) < 1e-3))
          ? previous.time
          : null,
      );
    };

    gesture(e, onMove, (cancelled) => {
      setGuide(null);
      const result = current;
      if (!result) {
        // A plain click on one of several selected clips narrows the selection to it.
        if (!cancelled && wasSelected && selectedIds.length > 1) onSelect([clip.id]);
        return;
      }
      if (cancelled || (Math.abs(result.shift) < 1e-4 && result.trackId === track.id)) {
        setDraft(null);
        return;
      }
      // The draft stays until the store answers, so the clip does not jump back for a moment.
      void commitDrag(result, moving, clip, start, end).finally(() => setDraft(null));
    });
  };

  const commitDrag = (
    result: Draft,
    moving: string[],
    clip: ClipView,
    start: number,
    end: number,
  ): Promise<unknown> => {
    const { mode, shift, trackId } = result;
    if (mode === 'move') {
      const heads = onePerGroup(moving, groups);
      if (heads.length === 1)
        return commands.moveClip(
          clip.id,
          toTime(start + shift, fps),
          trackId === clip.trackId ? undefined : trackId,
        );
      return commands.setVisuals(() => ({
        cut: { type: 'Move', moves: heads.map((id) => ({ clipId: id, start: toTime(clipStart(clips.get(id)!.clip) + shift, fps) })) },
      }));
    }
    if (mode === 'trim-out')
      return commands.trimClip({ clipId: clip.id, duration: toTime(end + shift - start, fps) });
    const still = assetById.get(clip.assetId)?.kind === 'IMAGE';
    return commands.trimClip({
      clipId: clip.id,
      start: toTime(start + shift, fps),
      duration: toTime(end - start - shift, fps),
      ...(still ? {} : { inPoint: toTime(rationalToSeconds(clip.inPoint) + shift * clipSpeed(clip), fps) }),
    });
  };

  const onLanesPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-clip]');
    const item = target ? clips.get(target.dataset.clip!) : undefined;
    if (target && item) {
      if (tool === 'blade') {
        e.preventDefault();
        if (!item.track.locked) actions.splitAt(item.clip.id, secondsAt(e.clientX));
        return;
      }
      startClipDrag(e, item.clip, target);
      return;
    }
    if ((e.target as HTMLElement).closest('.tl-head')) return;
    e.preventDefault();
    // An empty area: a click places the playhead, a drag selects what it touches.
    const node = scroll.current!;
    const canvas = node.firstElementChild!.getBoundingClientRect();
    const fromX = e.clientX - canvas.left;
    const fromY = e.clientY - canvas.top;
    const before = e.ctrlKey || e.metaKey || e.shiftKey ? selectedIds : [];
    let dragging = false;
    gesture(
      e,
      (x, y) => {
        const now = node.firstElementChild!.getBoundingClientRect();
        const toX = x - now.left;
        const toY = y - now.top;
        if (!dragging && Math.hypot(toX - fromX, toY - fromY) < DRAG_THRESHOLD) return;
        dragging = true;
        const box = {
          left: Math.max(HEAD, Math.min(fromX, toX)),
          top: Math.min(fromY, toY),
          width: Math.abs(toX - fromX),
          height: Math.abs(toY - fromY),
        };
        setMarquee(box);
        const hits: string[] = [];
        for (const row of node.querySelectorAll<HTMLElement>('[data-track]')) {
          const rowBox = row.getBoundingClientRect();
          const top = rowBox.top - now.top;
          if (top > box.top + box.height || top + rowBox.height < box.top) continue;
          for (const clip of tracks.find((track) => track.id === row.dataset.track)?.clips ?? []) {
            const left = HEAD + clipStart(clip) * latest.current.pxPerSec;
            const right = HEAD + clipEnd(clip) * latest.current.pxPerSec;
            if (right > box.left && left < box.left + box.width) hits.push(clip.id);
          }
        }
        onSelect([...new Set([...before, ...hits])]);
      },
      (cancelled) => {
        setMarquee(null);
        if (dragging || cancelled) return;
        clock.pause();
        clock.seek((fromX - HEAD) / latest.current.pxPerSec);
        onSelect([]);
      },
    );
  };

  // Drop from the media pool ---------------------------------------------------------------------------------------
  const placeAsset = (e: DragEvent): Ghost | null => {
    const asset = dragAsset.current;
    if (!asset) return null;
    const trackId = trackAt(e.clientY, asset.kind === 'AUDIO' ? 'AUDIO' : 'VIDEO');
    const track = tracks.find((item) => item.id === trackId);
    if (!track) return null;
    const length = asset.kind === 'IMAGE' ? STILL_SECONDS : (asset.durationSeconds ?? STILL_SECONDS);
    const targets = [...collectSnapTargets(composition, clock.getTime()), ...beats.snapTargets(new Set()), ...markers.snapTargets];
    const at = snapTimelineSeconds({
      seconds: secondsAt(e.clientX),
      pxPerSec,
      targets,
      enabled: snap && !e.altKey,
    });
    const start = nearestFreeStart(
      trackSpans(track, new Set()),
      at.target ? at.seconds : toFrame(at.seconds, fps),
      length,
    );
    return { trackId: track.id, start, duration: length };
  };
  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(ASSET_DRAG_TYPE)) return;
    setDropping(true);
    const next = placeAsset(e);
    if (next) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
    setGhost((current) =>
      current && next && current.trackId === next.trackId && current.start === next.start ? current : next,
    );
  };
  const onDrop = (e: DragEvent) => {
    const place = placeAsset(e);
    const asset = dragAsset.current;
    setGhost(null);
    setDropping(false);
    if (!place || !asset) return;
    e.preventDefault();
    onDropAsset(asset, place.trackId, place.start);
  };

  // Tracks ---------------------------------------------------------------------------------------------------------
  const moveTrack = useCallback(
    (trackId: string, direction: -1 | 1) => {
      const index = tracks.findIndex((track) => track.id === trackId);
      const other = tracks[index + direction];
      if (!other || other.kind !== tracks[index]!.kind) return;
      const order = [...composition.tracks]
        .sort((a, b) => a.sortIndex - b.sortIndex)
        .map((track) => track.id);
      const a = order.indexOf(trackId);
      const b = order.indexOf(other.id);
      [order[a], order[b]] = [order[b]!, order[a]!];
      void commands.reorderTracks(order);
    },
    [commands, composition.tracks, tracks],
  );
  const askRemove = useCallback(
    (trackId: string) => {
      const track = tracks.find((item) => item.id === trackId);
      if (track && track.clips.length === 0) void commands.removeTrack(trackId);
      else setRemoving(trackId);
    },
    [commands, tracks],
  );

  /** Everything that can be done with the selection, for the menu of the toolbar and the one at the pointer. */
  const clipMenu = (): MenuItem[] => [
    { label: 'Cut', shortcut: 'Ctrl+X', disabled: !actions.canEdit, onSelect: actions.cut },
    { label: 'Copy', icon: 'copy', shortcut: 'Ctrl+C', disabled: !actions.canCopy, onSelect: actions.copy },
    { label: 'Paste at playhead', shortcut: 'Ctrl+V', disabled: !actions.canPaste, onSelect: () => void actions.paste() },
    { label: 'Duplicate', shortcut: 'Ctrl+D', disabled: !actions.canEdit, onSelect: () => void actions.duplicate() },
    { label: 'Replace with another file', shortcut: 'R', disabled: !actions.replaceable, onSelect: onReplace },
    { label: 'Take the sound out', icon: 'audio', separated: true, disabled: !actions.canDetachSound, onSelect: () => void actions.detachSound() },
    { label: 'Group clips', shortcut: 'Ctrl+G', disabled: !actions.canGroup, onSelect: onGroup },
    { label: 'Ungroup clips', shortcut: 'Ctrl+Shift+G', disabled: !actions.canUngroup, onSelect: actions.ungroup },
    { label: 'Split every track at playhead', icon: 'split', shortcut: 'Ctrl+Shift+B', separated: true, disabled: clips.size === 0, onSelect: actions.splitAll },
    { label: 'Find the cuts in this video', disabled: !actions.searchable, onSelect: onFindCuts },
    { label: 'Select everything after playhead', shortcut: 'A', disabled: clips.size === 0, onSelect: actions.selectAfter },
    { label: 'Go to next marker', icon: 'marker', shortcut: 'Shift+M', separated: true, disabled: markers.list.length === 0, onSelect: () => markers.jump(1) },
    { label: 'Go to previous marker', shortcut: 'Shift+N', disabled: markers.list.length === 0, onSelect: () => markers.jump(-1) },
  ];

  const partners = new Set(selectedIds.flatMap(membersOf));
  const clipCount = clips.size;
  const removingTrack = removing ? tracks.find((track) => track.id === removing) : undefined;

  return (
    <section className="ed-panel ed-timeline" aria-label="Timeline">
      {less && clipCount === 0 && visuals.titles.length === 0 ? null : <TimelineToolbar
        simple={simple}
        more={more}
        onMore={() => setMore(!more)}
        clock={clock}
        fps={fps}
        clipCount={clipCount}
        tool={tool}
        snap={snap}
        pxPerSec={pxPerSec}
        selectedIds={selectedIds}
        actions={actions}
        beats={beats}
        markers={markers}
        menu={clipMenu()}
        onTool={onTool}
        onSnap={onSnap}
        onZoom={zoomTo}
        onFit={fit}
      />}
      <div
        ref={scroll}
        className={`tl-scroll${tool === 'blade' ? ' is-blade' : ''}${draft ? ' is-dragging' : ''}`}
        onDragOver={onDragOver}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && (setGhost(null), setDropping(false))}
        onDrop={onDrop}
        onPointerMove={(e) => {
          if (tool !== 'blade' || !bladeLine.current) return;
          const x = toFrame(secondsAt(e.clientX), fps) * pxPerSec;
          bladeLine.current.style.transform = `translateX(${x}px)`;
        }}
      >
        <div
          className="tl-canvas"
          style={{ width: HEAD + laneWidth, '--head': `${HEAD}px` } as CSSProperties}
        >
          <div className="tl-ruler-row">
            <div className="tl-corner">
              {less ? null : <MenuButton
                label="Add track"
                className="tl-add-track"
                items={[
                  { label: 'Video track', icon: 'film', onSelect: () => void commands.addTrack('VIDEO') },
                  { label: 'Audio track', icon: 'audio', onSelect: () => void commands.addTrack('AUDIO') },
                ]}
              >
                <Icon name="plus" size={12} />
                Track
              </MenuButton>}
            </div>
            <div className="tl-ruler" onPointerDown={scrub}>
              <Ruler pxPerSec={pxPerSec} fps={fps} from={windowFrom} to={Math.min(windowTo, laneWidth)} />
              <MarkerFlags markers={markers} clock={clock} pxPerSec={pxPerSec} from={windowFrom} to={windowTo} />
              <div ref={playheadGrip} className="tl-playhead-grip" />
            </div>
          </div>
          {visuals.titles.length > 0 ? <TextLane visuals={visuals} pxPerSec={pxPerSec} fps={fps} /> : null}
          <div
            className="tl-lanes"
            onPointerDown={onLanesPointerDown}
            onContextMenu={(e) => {
              const id = (e.target as HTMLElement).closest<HTMLElement>('[data-clip]')?.dataset.clip;
              if ((e.target as HTMLElement).closest('.tl-head')) return;
              e.preventDefault();
              if (id && !selectedIds.includes(id)) onSelect(withGroups([id], allClips));
              setMenuAt({ x: e.clientX, y: e.clientY });
            }}
          >
            {rows.map((track, row) => {
              const index = tracks.indexOf(track);
              const height = heightOf(track.kind);
              return (
                <div
                  key={track.id}
                  data-track={track.id}
                  className={`tl-track${track.kind === 'AUDIO' ? ' is-audio' : ' is-video'}${track.muted ? ' is-muted' : ''}${track.locked ? ' is-locked' : ''}${draft?.mode === 'move' && draft.trackId === track.id ? ' is-target' : ''}`}
                  style={{ height }}
                >
                  <TrackHeader
                    track={track}
                    canMoveUp={tracks[index - 1]?.kind === track.kind}
                    canMoveDown={tracks[index + 1]?.kind === track.kind}
                    canRemove={tracks.filter((item) => item.kind === track.kind).length > 1}
                    less={less}
                    commands={commands}
                    onMove={moveTrack}
                    onRemove={askRemove}
                  />
                  <div className="tl-lane">
                    {clipCount === 0 && row === Math.max(0, videoTracks - 1) ? (
                      <p className="tl-hint">{less && assets.length === 0 ? 'Your video goes here.' : less ? 'Press the plus on your file, or drag it here.' : 'Drag media here, or select a file and press Add to timeline.'}</p>
                    ) : null}
                    {tracks
                      .flatMap((home) => home.clips)
                      .filter(
                        (clip) =>
                          (draft?.mode === 'move' && draft.clipId === clip.id
                            ? draft.trackId
                            : clip.trackId) === track.id,
                      )
                      .map((clip) => {
                        const active = draft?.ids.has(clip.id) ? draft : null;
                        const shift = active?.shift ?? 0;
                        const mode = active?.mode;
                        const still = assetById.get(clip.assetId)?.kind === 'IMAGE';
                        const start = clipStart(clip) + (mode === 'trim-out' ? 0 : shift);
                        const end = clipEnd(clip) + (mode === 'trim-in' ? 0 : shift);
                        const left = start * pxPerSec;
                        const width = (end - start) * pxPerSec;
                        if (!active && (left > windowTo || left + width < windowFrom)) return null;
                        const members = groupOf.get(clip.id);
                        return (
                          <TimelineClip
                            key={clip.id}
                            clip={clip}
                            asset={assetById.get(clip.assetId) ?? null}
                            audioTrack={track.kind === 'AUDIO'}
                            selected={selectedIds.includes(clip.id)}
                            partner={!selectedIds.includes(clip.id) && partners.has(clip.id)}
                            locked={track.locked}
                            groupSize={members?.length ?? 1}
                            showSound={!members}
                            left={left}
                            width={width}
                            start={start}
                            inPoint={
                              rationalToSeconds(clip.inPoint) + (mode === 'trim-in' && !still ? shift * clipSpeed(clip) : 0)
                            }
                            fps={fps}
                            pxPerSec={pxPerSec}
                            windowFrom={windowFrom}
                            windowTo={windowTo}
                            moving={active !== null}
                          />
                        );
                      })}
                    {track.clips
                      .filter((clip) => !draft?.ids.has(clip.id))
                      .map((clip) => (
                        <BeatTicks key={`beats-${clip.id}`} times={beats.timesOf(clip)} start={clipStart(clip)} pxPerSec={pxPerSec} from={windowFrom} to={windowTo} />
                      ))}
                    {track.clips
                      .filter((clip) => selectedIds.includes(clip.id) && !draft?.ids.has(clip.id))
                      .map((clip) => (
                        <VolumeLine key={`volume-${clip.id}`} clip={clip} pxPerSec={pxPerSec} locked={track.locked} commands={commands} />
                      ))}
                    {ghost?.trackId === track.id ? (
                      <div
                        className="tl-ghost"
                        style={{ left: ghost.start * pxPerSec, width: ghost.duration * pxPerSec }}
                      >
                        {timecode(ghost.start, fps)}
                      </div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
          <div ref={playhead} className="tl-playhead" aria-hidden="true" />
          {guide !== null ? (
            <div className="tl-guide" style={{ transform: `translateX(${guide * pxPerSec}px)` }} />
          ) : null}
          {tool === 'blade' ? <div ref={bladeLine} className="tl-blade-line" /> : null}
          {marquee ? <div className="tl-marquee" style={marquee} /> : null}
        </div>
      </div>
      {draft ? <DragReadout draft={draft} clip={clips.get(draft.clipId)?.clip} fps={fps} /> : null}
      {menuAt ? (
        <MenuPopover
          key={`${menuAt.x} ${menuAt.y}`}
          label="Clip"
          items={[
            ...clipMenu().slice(0, 8),
            { label: 'Delete', icon: 'trash', shortcut: 'Delete', separated: true, disabled: !actions.canEdit, onSelect: actions.remove },
            { label: 'Delete and close the gap', icon: 'deleteGap', shortcut: 'Shift+Delete', disabled: !actions.canEdit, onSelect: actions.removeGap },
          ]}
          anchor={{ getBoundingClientRect: () => new DOMRect(menuAt.x, menuAt.y, 0, 0), contains: () => false }}
          align="start"
          onClose={() => setMenuAt(null)}
          onDismiss={() => setMenuAt(null)}
        />
      ) : null}
      {removingTrack ? (
        <RemoveTrackDialog
          name={removingTrack.name}
          clipCount={removingTrack.clips.length}
          options={tracks.filter(
            (track) => track.kind === removingTrack.kind && track.id !== removingTrack.id && !track.locked,
          )}
          onClose={() => setRemoving(null)}
          onConfirm={(target) => {
            setRemoving(null);
            void commands.removeTrack(removingTrack.id, target);
          }}
        />
      ) : null}
    </section>
  );
}

function DragReadout({ draft, clip, fps }: { draft: Draft; clip: ClipView | undefined; fps: number }) {
  if (!clip) return null;
  const start = clipStart(clip) + (draft.mode === 'trim-out' ? 0 : draft.shift);
  const end = clipEnd(clip) + (draft.mode === 'trim-in' ? 0 : draft.shift);
  const sign = draft.shift < 0 ? '-' : '+';
  return (
    <div className="tl-readout ed-timecode" role="status">
      {draft.mode === 'move' ? `Start ${timecode(start, fps)}` : `Length ${timecode(end - start, fps)}`}
      <span>
        {sign}
        {timecode(Math.abs(draft.shift), fps)}
      </span>
    </div>
  );
}

function Ruler({ pxPerSec, fps, from, to }: { pxPerSec: number; fps: number; from: number; to: number }) {
  const { major, minor } = rulerSteps(pxPerSec, fps);
  const labels: number[] = [];
  for (let i = Math.floor(from / pxPerSec / major); i * major * pxPerSec <= to; i += 1)
    labels.push(i * major);
  let path = '';
  const perMajor = Math.round(major / minor);
  for (let i = Math.floor(from / pxPerSec / minor); i * minor * pxPerSec <= to; i += 1) {
    const x = Math.round(i * minor * pxPerSec) + 0.5;
    path += `M${x} ${i % perMajor === 0 ? 14 : 21}V${RULER}`;
  }
  return (
    <>
      <svg className="tl-ticks" width="100%" height={RULER} aria-hidden="true">
        <path d={path} />
      </svg>
      {labels.map((seconds) => (
        <span key={seconds} className="tl-tick-label" style={{ left: seconds * pxPerSec }}>
          {major < 1
            ? timecode(seconds, fps).slice(3)
            : timecode(seconds, fps).slice(seconds >= 3600 ? 0 : 3, -3)}
        </span>
      ))}
    </>
  );
}

function TimelineToolbar({
  simple,
  more,
  onMore,
  clock,
  fps,
  clipCount,
  tool,
  snap,
  pxPerSec,
  selectedIds,
  actions,
  beats,
  markers,
  menu,
  onTool,
  onSnap,
  onZoom,
  onFit,
}: {
  simple: boolean;
  more: boolean;
  onMore: () => void;
  clock: PlaybackClock;
  fps: number;
  clipCount: number;
  tool: TimelineTool;
  snap: boolean;
  pxPerSec: number;
  selectedIds: string[];
  actions: TimelineActions;
  beats: BeatMarks;
  markers: Markers;
  menu: MenuItem[];
  onTool: (tool: TimelineTool) => void;
  onSnap: (on: boolean) => void;
  onZoom: (pxPerSec: number) => void;
  onFit: () => void;
}) {
  const canSplit = useAtPlayhead(clock, actions.canSplitAt);
  const less = simple && !more;
  const linkState = actions.linkState;
  const range = Math.log(MAX_PX_PER_SEC / MIN_PX_PER_SEC);
  const zoom = (Math.log(pxPerSec / MIN_PX_PER_SEC) / range) * 100;
  return (
    <div className="tl-toolbar" role="toolbar" aria-label="Timeline tools">
      {less && tool === 'select' ? null : <><div className="tl-tools">
        <IconButton
          icon="cursor"
          label="Select tool"
          shortcut="V"
          pressed={tool === 'select'}
          onClick={() => onTool('select')}
        />
        <IconButton
          icon="blade"
          label="Blade tool"
          shortcut="B"
          pressed={tool === 'blade'}
          onClick={() => onTool('blade')}
        />
      </div>
      <span className="tl-rule" /></>}
      <div className="tl-tools">
        <IconButton
          icon="split"
          label="Split"
          tip="Split at playhead"
          shortcut="S"
          disabled={!canSplit}
          onClick={actions.split}
        />
        <IconButton
          icon="trash"
          label="Delete"
          shortcut="Delete"
          disabled={selectedIds.length === 0}
          onClick={actions.remove}
        />
        {less ? null : <><IconButton
          icon="deleteGap"
          label="Delete and close the gap"
          shortcut="Shift+Delete"
          disabled={!actions.canEdit}
          onClick={actions.removeGap}
        />
        <IconButton
          icon={linkState === 'linked' ? 'unlink' : 'link'}
          label={linkState === 'linked' ? 'Unlink' : 'Link'}
          tip={
            linkState === 'linked'
              ? 'Unlink clips'
              : linkState === 'ready'
                ? 'Link clips'
                : 'Select a video and an audio clip to link them'
          }
          disabled={linkState === 'none'}
          onClick={actions.toggleLink}
        />
        <IconButton
          icon="closeGaps"
          label="Close gaps"
          tip="Take out empty time between clips"
          disabled={!actions.hasGaps}
          onClick={actions.closeGaps}
        /></>}
        {less && beats.state !== 'on' && beats.state !== 'busy' ? null : <IconButton
          icon="audio"
          label="Beats"
          tip={beats.state === null ? 'Select a clip with music to mark its beats' : beats.state === 'busy' ? 'Finding the beats' : beats.state === 'on' ? 'Hide the beats' : 'Mark the beats, so that clips snap to them'}
          pressed={beats.state === 'on' || beats.state === 'busy'}
          disabled={beats.state === null}
          onClick={beats.toggle}
        />}
        {less ? null : <IconButton icon="marker" label="Add a marker" tip="Mark this place, so that clips snap to it" shortcut="M" onClick={markers.add} />}
        {less && snap ? null : <IconButton
          icon="magnet"
          label="Snap"
          tip={snap ? 'Snapping on' : 'Snapping off'}
          shortcut="N"
          pressed={snap}
          onClick={() => onSnap(!snap)}
        />}
        {less ? null : <MenuButton label="More for clips" items={menu}>
          <Icon name="more" />
        </MenuButton>}
        {simple ? <MoreButton open={more} label="timeline tools" onToggle={onMore} /> : null}
      </div>
      <LiveText
        className="ed-timecode tl-time"
        label="Timeline position"
        subscribe={clock.subscribeTime}
        read={() => timecode(clock.getTime(), fps)}
      />
      <div className="tl-tools is-end">
        <span className="tl-count">{`${clipCount} ${clipCount === 1 ? 'clip' : 'clips'}`}</span>
        {less ? null : <IconButton
          icon="zoomOut"
          label="Zoom out"
          shortcut="-"
          onClick={() => onZoom(zoomBy(pxPerSec, -1))}
        />}
        <input
          type="range"
          className="ed-range tl-zoom"
          aria-label="Timeline zoom"
          min={0}
          max={100}
          step={1}
          value={zoom}
          style={{ '--fill': `${zoom}%` } as CSSProperties}
          onChange={(e) => onZoom(MIN_PX_PER_SEC * Math.exp((Number(e.target.value) / 100) * range))}
        />
        {less ? null : <IconButton icon="zoomIn" label="Zoom in" shortcut="+" onClick={() => onZoom(zoomBy(pxPerSec, 1))} />}
        <IconButton icon="fit" label="Fit" tip="Fit timeline" shortcut="Shift+Z" onClick={onFit} />
      </div>
    </div>
  );
}

function RemoveTrackDialog({
  name,
  clipCount,
  options,
  onClose,
  onConfirm,
}: {
  name: string;
  clipCount: number;
  options: { id: string; name: string }[];
  onClose: () => void;
  onConfirm: (targetId: string) => void;
}) {
  const [target, setTarget] = useState(options[0]?.id ?? '');
  return (
    <Modal
      title={`Delete ${name}?`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!target} onClick={() => onConfirm(target)}>
            Move clips and delete track
          </Button>
        </>
      }
    >
      <p>
        {name} has {clipCount} {clipCount === 1 ? 'clip' : 'clips'}. Choose where{' '}
        {clipCount === 1 ? 'it should' : 'they should'} go.
      </p>
      {options.length > 0 ? (
        <Select aria-label="Move clips to track" value={target} onChange={(e) => setTarget(e.target.value)}>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </Select>
      ) : (
        <p>Unlock another track of the same kind first.</p>
      )}
    </Modal>
  );
}
