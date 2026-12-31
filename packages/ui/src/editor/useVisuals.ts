import type { ClipEffects, ClipView, CompositionView, TextGraphic, TextStyle, TextTitle, TrackView } from '@acp/contracts';
import { useCallback, useMemo, useState } from 'react';
import { DEFAULT_TRANSITION_SECONDS, isKey, VIDEO_EFFECTS, type VideoEffectId } from '../../../media-local/src/visual-effects';
import { hasGraphic } from '../../../media-local/src/graphics';
import type { LocalMediaAsset } from '../platform';
import { withLook, withTextStyle } from '../project/savedLooks';
import type { LogoCorner, SavedLook } from '../project/types';
import { clipEnd, clipStart, framesPerSecond, normaliseEffects, type PlaybackPlan, toTime, visibleLayers } from './composition';
import type { Filled } from './fillTemplates';
import { withMove } from './keyframes';
import { sharedChange } from './manyClips';
import { gridActions } from './photoGrid';
import type { PlaybackClock } from './playback';
import { type Template, templateChange } from './templates';
import type { LocalEditorCommands } from './useLocalEditor';

type Item = { clip: ClipView; track: TrackView };
/** How long a held frame starts out. Its edges can be dragged. */
const HOLD_SECONDS = 1.5;
const GRID_SECONDS = 3;
export type Scope = 'chosen' | 'all';

/** The clip that touches the start of this one on its own track. A transition goes between the two. */
export function clipBefore({ clip, track }: Item): ClipView | undefined {
  return track.clips.find((other) => other.id !== clip.id && Math.abs(clipEnd(other) - clipStart(clip)) < 0.02);
}

export type Visuals = ReturnType<typeof useVisuals>;

/** Filters, transitions, effects and text, for the shelves of the media panel and the inspector. */
export function useVisuals({
  projectId,
  composition,
  plan,
  clock,
  selectedIds,
  commands,
  onSelect,
  onNotice,
}: {
  projectId: string;
  composition: CompositionView | undefined;
  plan: PlaybackPlan;
  clock: PlaybackClock;
  selectedIds: string[];
  commands: LocalEditorCommands;
  onSelect: (ids: string[]) => void;
  onNotice: (text: string) => void;
}) {
  const [chosenTitle, setChosenTitle] = useState<string | null>(null);
  const [copied, setCopied] = useState<ClipEffects | null>(null);
  const titles = useMemo(() => composition?.titles ?? [], [composition]);
  const items = useMemo<Item[]>(
    () => (composition?.tracks ?? []).filter((track) => track.kind === 'VIDEO' && !track.locked).flatMap((track) => track.clips.map((clip) => ({ clip, track }))),
    [composition],
  );
  const selected = useMemo(() => items.filter(({ clip }) => selectedIds.includes(clip.id)), [items, selectedIds]);
  const title = titles.find((item) => item.id === chosenTitle) ?? null;

  /** The selected pictures, or the one under the playhead. */
  const chosen = useCallback((): Item[] => {
    if (selected.length > 0) return selected;
    const shown = visibleLayers(plan, clock.getTime()).at(-1)?.entry.clip.id;
    return items.filter(({ clip }) => clip.id === shown);
  }, [clock, items, plan, selected]);

  const change = useCallback(
    async (targets: Item[], edit: (effects: ClipEffects) => ClipEffects) => {
      if (targets.length === 0) return onNotice('Select a video or picture on the timeline first.');
      const done = await commands.setVisuals((now) => {
        const ids = new Set(targets.map(({ clip }) => clip.id));
        const clips = now.tracks.flatMap((track) => track.clips).filter((clip) => ids.has(clip.id));
        return { clips: clips.map((clip) => ({ clipId: clip.id, effects: normaliseEffects(edit(clip.effects ?? {})) })) };
      });
      // What was just changed is what the inspector should show.
      if (done && selected.length === 0 && targets.length === 1) onSelect([targets[0]!.clip.id]);
    },
    [commands, onNotice, onSelect, selected.length],
  );
  const pool = useCallback((scope: Scope) => (scope === 'all' ? items : chosen()), [chosen, items]);

  const setFilter = useCallback(
    (id: string | null, scope: Scope) =>
      change(pool(scope), (effects) => {
        const look = { ...effects.look };
        if (id) look.id = id;
        else {
          delete look.id;
          delete look.strength;
        }
        return { ...effects, look };
      }),
    [change, pool],
  );
  const setTransition = useCallback(
    (id: string | null, scope: Scope) => {
      const cuts = items.filter((item) => clipBefore(item));
      const at = clock.getTime();
      const nearest = [...cuts].sort((a, b) => Math.abs(clipStart(a.clip) - at) - Math.abs(clipStart(b.clip) - at)).slice(0, 1);
      const targets = scope === 'all' ? cuts : selected.length > 0 ? selected : nearest;
      if (targets.length === 0) return onNotice('A transition goes between two clips that touch. Split a clip or add another one first.');
      return change(targets, ({ transitionIn, ...effects }) => (id ? { ...effects, transitionIn: { id, seconds: transitionIn?.seconds ?? DEFAULT_TRANSITION_SECONDS } } : effects));
    },
    [change, clock, items, onNotice, selected],
  );
  const setMotion = useCallback(
    (id: string | null, scope: Scope) => change(pool(scope), ({ motion: _motion, ...effects }) => (id ? { ...effects, motion: id } : effects)),
    [change, pool],
  );
  const setMove = useCallback((part: 'in' | 'out' | 'loop', id: string | null) => change(chosen(), (effects) => withMove(effects, part, id)), [change, chosen]);
  /** What was changed on one clip, for every selected one, as one undo step. False when it belongs to that clip only. */
  const changeTogether = useCallback(
    (clipId: string, before: ClipEffects, after: ClipEffects): false | Promise<unknown> => {
      const edit = sharedChange(before, after);
      const ids = new Set(selected.map(({ clip }) => clip.id));
      if (!edit || ids.size < 2 || !ids.has(clipId)) return false;
      return commands.setVisuals((now) => ({
        clips: now.tracks
          .flatMap((track) => track.clips)
          .filter((clip) => ids.has(clip.id))
          .map((clip) => ({ clipId: clip.id, effects: clip.id === clipId ? normaliseEffects(after) : normaliseEffects(edit(clip.effects ?? {})) })),
      }));
    },
    [commands, selected],
  );
  const toggleEffect = useCallback(
    (id: VideoEffectId) => {
      const targets = chosen();
      const on = !targets.every(({ clip }) => clip.effects?.videoEffects?.some((item) => item.id === id));
      return change(targets, (now) => {
        // Taking a screen out only makes sense with something behind the clip.
        const effects = on && isKey(id) ? { ...now, layout: now.layout ?? { x: 0.5, y: 0.5, scale: 1 } } : now;
        const rest = effects.videoEffects?.filter((item) => item.id !== id && !(isKey(id) && isKey(item.id))) ?? [];
        return { ...effects, videoEffects: on ? [...rest, { id, amount: VIDEO_EFFECTS.find((item) => item.id === id)!.amount }] : rest };
      });
    },
    [change, chosen],
  );

  const setSpeed = useCallback((clipId: string, speed: number) => commands.setVisuals(() => ({ timing: { clipId, speed } })), [commands]);
  const holdFrame = useCallback(
    (clip: ClipView) => {
      const at = clock.getTime();
      if (at < clipStart(clip) - 1e-6 || at > clipEnd(clip) + 1e-6) return onNotice('Move the playhead to the frame you want to hold.');
      return commands.setVisuals(() => ({ timing: { clipId: clip.id, freezeAtSeconds: Math.max(clipStart(clip), at), seconds: HOLD_SECONDS } }));
    },
    [clock, commands, onNotice],
  );

  const copyEffects = useCallback((effects: ClipEffects) => {
    // Words, loudness and covers belong to the one clip.
    const { cutout: _cutout, hide: _hide, captions: _captions, audio: _audio, transitionIn: _transition, speed: _speed, retimed: _retimed, ...look } = effects;
    setCopied(look);
    onNotice('Copied. Select other clips, then Paste.');
  }, [onNotice]);
  const pasteEffects = useCallback(
    () =>
      copied &&
      void change(selected, ({ captions, audio, transitionIn, hide }) => ({ ...copied, ...(hide ? { hide } : {}), ...(captions ? { captions } : {}), ...(audio ? { audio } : {}), ...(transitionIn ? { transitionIn } : {}) })),
    [change, copied, selected],
  );

  const applyTemplate = useCallback(
    async (template: Template) => {
      if (!composition || !templateChange(template, composition)) return onNotice('Put a video or picture on the timeline first.');
      if (await commands.setVisuals((now) => templateChange(template, now) ?? {})) onNotice(`${template.label} is on your video. Undo takes it off.`);
    },
    [commands, composition, onNotice],
  );

  /** Puts the clips, words and music of a filled-in template on the timeline as one step. */
  const applyFilled = useCallback(
    async (make: (now: CompositionView) => Filled | null): Promise<boolean> => {
      const done = await commands.setVisuals((now) => {
        const filled = make(now);
        return filled ? { fill: filled.fill, titles: filled.titles } : {};
      });
      if (done) onNotice('Your video is on the timeline. Undo takes it off.');
      return Boolean(done);
    },
    [commands, onNotice],
  );

  const selectTitle = useCallback(
    (id: string | null) => {
      if (id) onSelect([]);
      setChosenTitle(id);
    },
    [onSelect],
  );
  const saveTitles = useCallback((change: (now: TextTitle[]) => TextTitle[]) => commands.setVisuals((now) => ({ titles: change(now.titles ?? []) })), [commands]);
  const addTitle = useCallback(
    async (text: string, style: TextStyle, { graphic, seconds = 3 }: { graphic?: TextGraphic; seconds?: number } = {}) => {
      if (plan.duration <= 0) return onNotice('Put a video or picture on the timeline first.');
      const length = Math.min(seconds, plan.duration);
      const added: TextTitle = { id: crypto.randomUUID(), startSeconds: Math.max(0, Math.min(clock.getTime(), plan.duration - length)), durationSeconds: Math.max(0.1, length), text, style, ...(graphic ? { graphic } : {}) };
      if (await saveTitles((now) => [...now, added])) selectTitle(added.id);
    },
    [clock, onNotice, plan.duration, saveTitles, selectTitle],
  );
  /** Two to four pictures next to each other, over everything that is there, as one step. */
  const addGrid = useCallback(
    async (assets: readonly LocalMediaAsset[]): Promise<boolean> => {
      if (!composition || plan.duration <= 0) {
        onNotice('Put a video or picture on the timeline first.');
        return false;
      }
      const fps = framesPerSecond(composition);
      const videos = assets.flatMap((asset) => (asset.kind === 'VIDEO' && asset.durationSeconds ? [asset.durationSeconds] : []));
      const length = Math.max(1 / fps, Math.floor(Math.min(GRID_SECONDS, ...videos) * fps) / fps);
      return Boolean(await commands.batch(gridActions(assets, composition, toTime(clock.getTime(), fps), toTime(length, fps))));
    },
    [clock, commands, composition, onNotice, plan.duration],
  );
  const updateTitle = useCallback(
    (id: string, part: Partial<TextTitle>) => saveTitles((now) => now.map((item) => (item.id === id ? { ...item, ...part } : item))),
    [saveTitles],
  );
  const removeTitle = useCallback(
    async (id: string) => {
      if (await saveTitles((now) => now.filter((item) => item.id !== id))) setChosenTitle(null);
    },
    [saveTitles],
  );
  const copyTitle = useCallback(
    async (id: string) => {
      const from = titles.find((item) => item.id === id);
      if (!from) return;
      const start = Math.max(0, Math.min(from.startSeconds + from.durationSeconds, plan.duration - from.durationSeconds));
      const added = { ...from, id: crypto.randomUUID(), startSeconds: start };
      if (await saveTitles((now) => [...now, added])) setChosenTitle(added.id);
    },
    [plan.duration, saveTitles, titles],
  );

  /** A saved look on the selected clips, or a saved text style on the selected text. Without a text it makes one. */
  const applyLook = useCallback(
    (look: SavedLook) => {
      if (look.kind === 'clip') return change(chosen(), (effects) => withLook(effects, look.effects));
      return title && !hasGraphic(title) ? updateTitle(title.id, { style: withTextStyle(title.style, look.style) }) : addTitle('Your text', look.style);
    },
    [addTitle, change, chosen, title, updateTitle],
  );
  const placeLogo = useCallback(
    async (corner: LogoCorner) => {
      if (await commands.placeLogo(corner)) onNotice('Your logo is on the whole video. Undo takes it off.');
    },
    [commands, onNotice],
  );

  return useMemo(
    () => ({ projectId, composition, applyFilled, clock, shown: selected[0]?.clip ?? null, setFilter, setTransition, setMotion, setMove, changeTogether, toggleEffect, setSpeed, holdFrame, applyTemplate, applyLook, placeLogo, copyEffects, pasteEffects, canPaste: copied !== null, titles, title, selectTitle, addTitle, addGrid, updateTitle, removeTitle, copyTitle }),
    [projectId, composition, applyFilled, addTitle, addGrid, clock, copied, holdFrame, setSpeed, copyEffects, pasteEffects, copyTitle, removeTitle, selectTitle, selected, setFilter, setMotion, setMove, changeTogether, setTransition, title, titles, toggleEffect, updateTitle, applyTemplate, applyLook, placeLogo],
  );
}
