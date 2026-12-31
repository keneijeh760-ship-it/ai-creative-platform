import type { CompositionView, LocalTimelineEditAction } from '@acp/contracts';
import { describe, expect, it, vi } from 'vitest';
import type { LocalMediaAsset } from '../platform';
import { modesFor } from './assistantMode';
import { describeDirector, newSpeech, suggestionsFor } from './AssistantPanel';
import { assistantThreads } from './assistantThread';
import { describeAction } from './describeAction';
import { defaultLayout, fitLayout, PANEL_LIMITS } from './layout';
import { filmFrames, frameAt } from './mediaArtwork';
import { filterMedia } from './MediaPool';
import { COMMANDS, commandFor, DEFAULT_KEYS, isReserved, keyOf, withKey } from './keys';
import { markerFrom } from './markers';
import { withGroups } from './useTimelineActions';
import { ownedByControl, resolveShortcut, type ShortcutHandlers } from './shortcuts';
import { peakBetween } from './timelineArt';

const ASSET = '0f3c2cde-8907-4f6c-ae55-e826dbade89d';
const CLIP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TRACK = '22222222-2222-4222-8222-222222222222';
const time = (seconds: number) => ({ numerator: seconds * 10, denominator: 10 });
const composition: CompositionView = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Main',
  frameRate: { numerator: 30, denominator: 1 },
  width: 1920,
  height: 1080,
  tracks: [
    {
      id: TRACK,
      kind: 'VIDEO',
      role: 'PRIMARY_VIDEO',
      name: 'V1',
      sortIndex: 0,
      muted: false,
      locked: false,
      clips: [
        {
          id: CLIP,
          trackId: TRACK,
          assetId: ASSET,
          linkedClipId: null,
          sortIndex: 0,
          start: time(4),
          duration: time(2),
          inPoint: time(0),
          outPoint: null,
          label: null,
          effects: null,
        },
      ],
    },
  ],
};
const assets = [{ id: ASSET, fileName: 'interview.mp4' }] as LocalMediaAsset[];

describe('describeAction', () => {
  const actions: LocalTimelineEditAction[] = [
    { type: 'AddClip', assetId: ASSET, trackKind: 'VIDEO' },
    {
      type: 'InsertClipSegment',
      assetId: ASSET,
      trackKind: 'VIDEO',
      start: time(1),
      inPoint: time(2),
      outPoint: time(3),
    },
    { type: 'TrimClip', clipId: CLIP, duration: time(1) },
    { type: 'MoveClip', clipId: CLIP, start: time(9) },
    { type: 'RemoveClip', clipId: CLIP },
    { type: 'RemoveClip', clipId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
    { type: 'SplitClip', clipId: CLIP, at: time(5) },
    { type: 'ReorderClips', trackId: TRACK, clipIds: [CLIP] },
    { type: 'RippleDeleteRange', trackId: TRACK, start: time(1), duration: time(2) },
    { type: 'SetJCut', clipId: CLIP, lead: time(0.5) },
    { type: 'SetLCut', clipId: CLIP, lag: time(0.5) },
    { type: 'ApplyPrimitive', name: 'punch_in', clipId: CLIP, params: { scale: 1.5 } },
    { type: 'ApplyPrimitive', name: 'duck', clipId: CLIP, params: { gainDb: -12 } },
    { type: 'SetEffects', clipId: CLIP, effects: { look: { id: 'sepia', strength: 0.5 } } },
    { type: 'SetEffects', clipId: CLIP, effects: { look: null, transitionIn: { id: 'dissolve', seconds: 0.5 }, motion: null, fadeInSeconds: 1, videoEffects: null } },
    { type: 'InsertOnTop', assetId: ASSET, start: time(1), inPoint: time(0), outPoint: time(2), layout: { x: 0.7, y: 0.2, scale: 0.4 } },
    { type: 'AddText', startSeconds: 1, durationSeconds: 2, text: 'Hello' },
    { type: 'RemoveText', textId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb' },
    { type: 'AddSound', soundId: 'crowdlaugh', start: time(2) },
  ];
  it('never shows an id, for any kind of edit', () => {
    for (const action of actions) {
      const line = describeAction(action, composition, assets);
      expect(`${line.verb} ${line.target} ${line.detail}`).not.toMatch(
        /[0-9a-f]{8}-[0-9a-f]{4}|undefined|NaN/,
      );
      expect(line.verb).not.toBe('');
    }
  });
  it('names files and timecodes', () => {
    expect(describeAction(actions[4]!, composition, assets)).toEqual({
      verb: 'Remove',
      target: 'interview.mp4',
      detail: '00:00:04:00 to 00:00:06:00',
    });
    expect(describeAction(actions[3]!, composition, assets).detail).toBe('from 00:00:04:00 to 00:00:09:00');
    expect(describeAction(actions[13]!, composition, assets)).toEqual({ verb: 'Add filter', target: 'interview.mp4', detail: 'Sepia at 50%, 00:00:04:00 to 00:00:06:00' });
    expect(describeAction(actions[18]!, composition, assets)).toEqual({ verb: 'Add sound', target: 'Crowd laugh', detail: 'at 00:00:02:00' });
  });
});

describe('assistant', () => {
  it('never presents the rule-based planner as a model', () => {
    const base = { modelKey: 'vendor/model', credentialsConfigured: true, fallbackToMock: true };
    expect(describeDirector({ ...base, mode: 'mock' })).toEqual({ ai: false, note: expect.stringContaining('not AI') });
    expect(describeDirector({ ...base, mode: 'vision', credentialsConfigured: false }).ai).toBe(false);
    expect(describeDirector({ ...base, mode: 'vision' }).ai).toBe(true);
  });
  it('offers whole jobs only where there is an agent', () => {
    expect(modesFor(true)).toEqual(['agent', 'auto', 'edit']);
    expect(modesFor(false)).toEqual(['edit', 'auto']);
  });
  it('adds only newly spoken words to the draft', () => {
    expect(newSpeech('', 'cut here')).toBe('cut here');
    expect(newSpeech('cut here', 'cut here then stop')).toBe('then stop');
    expect(newSpeech('cut here', '')).toBe('');
    expect(newSpeech('cut here', 'again')).toBe('again');
  });
  it('keeps one conversation per project and closes unanswered proposals', () => {
    const first = assistantThreads.begin('one', 'Tighten', []);
    assistantThreads.update('one', first, { status: 'proposed' });
    assistantThreads.begin('one', 'Split', []);
    expect(assistantThreads.read('one').find((entry) => entry.id === first)).toMatchObject({
      status: 'expired',
    });
    expect(assistantThreads.read('one')).toHaveLength(4);
    expect(assistantThreads.read('two')).toEqual([]);
  });

  it('follows an applied edit through undo and redo', () => {
    const id = assistantThreads.begin('three', 'Tighten', []);
    assistantThreads.update('three', id, { status: 'applied', appliedRevision: 7 });
    const status = () => assistantThreads.read('three').find((entry) => entry.id === id);
    assistantThreads.stepped('three', 'undo', 8, 9);
    expect(status()).toMatchObject({ status: 'applied' });
    assistantThreads.stepped('three', 'undo', 7, 8);
    expect(status()).toMatchObject({ status: 'undone' });
    assistantThreads.stepped('three', 'redo', 8, 9);
    expect(status()).toMatchObject({ status: 'applied', appliedRevision: 9 });
  });
});

describe('layout', () => {
  it('keeps the viewer visible in every supported window', () => {
    for (const [width, height] of [
      [1024, 680],
      [1440, 900],
      [2560, 1440],
    ] as const) {
      const greedy = {
        ...defaultLayout(width, height),
        mediaWidth: 9999,
        inspectorWidth: 9999,
        timelineHeight: 9999,
        assistant: false,
      };
      const fitted = fitLayout(greedy, width, height);
      expect(width - fitted.mediaWidth - fitted.inspectorWidth).toBeGreaterThanOrEqual(300);
      expect(height - fitted.timelineHeight).toBeGreaterThanOrEqual(280);
      expect(fitted.mediaWidth).toBeGreaterThanOrEqual(PANEL_LIMITS.mediaWidth.min);
    }
  });
});

describe('media', () => {
  const pool = [
    { fileName: 'clip 10.mp4', kind: 'VIDEO', durationSeconds: 3, sizeBytes: 5 },
    { fileName: 'clip 2.mp4', kind: 'VIDEO', durationSeconds: 9, sizeBytes: 1 },
    { fileName: 'Score.wav', kind: 'AUDIO', durationSeconds: 40, sizeBytes: 9 },
  ] as LocalMediaAsset[];
  const names = (...args: Parameters<typeof filterMedia>) =>
    filterMedia(...args).map((asset) => asset.fileName);
  it('filters, searches and sorts without changing the source list', () => {
    expect(names(pool, 'VIDEO', '', 'name')).toEqual(['clip 2.mp4', 'clip 10.mp4']);
    expect(names(pool, 'ALL', ' SCORE', 'recent')).toEqual(['Score.wav']);
    expect(names(pool, 'ALL', '', 'duration')[0]).toBe('Score.wav');
    expect(pool[0]!.fileName).toBe('clip 10.mp4');
  });
  it('picks the sampled frame nearest to a time, not the frame with that index', () => {
    const frames = filmFrames({
      durationSeconds: 60,
      framePreviewUrls: [],
      portableIndex: {
        frames: [0, 20, 40].map((timeSeconds) => ({ timeSeconds, frameKey: `frame/${timeSeconds}` })),
      } as never,
    });
    expect(frameAt(frames, 2)?.time).toBe(0);
    expect(frameAt(frames, 29)?.time).toBe(20);
    expect(frameAt(frames, 99)?.time).toBe(40);
    expect(frameAt([], 1)).toBeNull();
  });
  it('keeps short peaks visible when many samples share a pixel', () => {
    expect(peakBetween([0, 0, 0.9, 0], 4, 0, 4)).toBe(0.9);
    expect(peakBetween([0, 0, 0.9, 0], 4, 0, 1)).toBe(0);
    expect(peakBetween([], 4, 0, 1)).toBe(0);
  });
});

describe('shortcuts', () => {
  const press = (key: string, mods: Partial<Record<'ctrlKey' | 'shiftKey' | 'altKey', boolean>> = {}) => {
    const calls: string[] = [];
    const handlers = new Proxy({} as ShortcutHandlers, {
      get: (_target, name) => vi.fn((...args: unknown[]) => calls.push([name, ...args].join(':'))),
    });
    resolveShortcut({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...mods })?.(
      handlers,
    );
    return calls[0] ?? null;
  };
  it('maps the documented keys', () => {
    expect(press(' ')).toBe('toggle');
    expect(press('S')).toBe('split');
    expect(press('b', { ctrlKey: true })).toBe('split');
    expect(press('b')).toBe('tool:blade');
    expect(press('z', { ctrlKey: true })).toBe('undo');
    expect(press('Z', { ctrlKey: true, shiftKey: true })).toBe('redo');
    expect(press('ArrowLeft', { altKey: true })).toBe('nudge:-1');
    expect(press('ArrowRight', { shiftKey: true })).toBe('jump:1');
    expect(press('Z', { shiftKey: true })).toBe('fit');
  });
  it('leaves system shortcuts alone', () => {
    expect(press('s', { ctrlKey: true })).toBeNull();
    expect(press('p', { ctrlKey: true })).toBeNull();
    expect(press('q')).toBeNull();
  });
  it('tells keys apart by Shift, and knows them on keyboards without Latin letters', () => {
    expect(press('b', { ctrlKey: true, shiftKey: true })).toBe('splitAll');
    expect(press('Delete', { shiftKey: true })).toBe('removeGap');
    expect(press('?', { shiftKey: true })).toBe('help');
    expect(keyOf({ key: 'с', code: 'KeyC', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false })).toBe('Ctrl+C');
    expect(keyOf({ key: 'Shift', ctrlKey: false, metaKey: false, shiftKey: true, altKey: false })).toBeNull();
  });
  it('gives every key to one command, also after a change', () => {
    const all = COMMANDS.flatMap(({ keys }) => [...keys]);
    expect(new Set(all).size).toBe(all.length);
    const map = withKey(DEFAULT_KEYS, 'split', 'B');
    expect([map.split, map.blade]).toEqual([['B'], []]);
    expect(commandFor('B', map)?.id).toBe('split');
    expect(isReserved('Ctrl+W')).toBe(true);
    expect(isReserved('Shift+W')).toBe(false);
  });
  it('lets Space play after a button was clicked, but not when the button was reached with Tab', () => {
    const element = (kind: string) =>
      ({
        matches: (selector: string) => selector.split(', ').some((part) => part.startsWith(kind)),
      }) as unknown as Element;
    const button = element('button');
    expect(ownedByControl(button, ' ', button)).toBe(false);
    expect(ownedByControl(button, ' ', null)).toBe(true);
    expect(ownedByControl(button, 's', null)).toBe(false);
    expect(ownedByControl(element('input[type=range]'), 'ArrowLeft', null)).toBe(true);
  });
});

describe('markers and groups', () => {
  it('jumps past the marker the playhead is on', () => {
    const markers = [5, 1, 3].map((atSeconds) => ({ id: String(atSeconds), atSeconds }));
    expect(markerFrom(markers, 3, 1)?.atSeconds).toBe(5);
    expect(markerFrom(markers, 3, -1)?.atSeconds).toBe(1);
    expect(markerFrom(markers, 5, 1)).toBeUndefined();
  });
  it('takes the whole group of a clip', () => {
    const clip = composition.tracks[0]!.clips[0]!;
    const group = { id: 'g', name: 'Intro' };
    const list = [{ ...clip, id: 'a', group }, { ...clip, id: 'b' }, { ...clip, id: 'c', group }];
    expect(withGroups(['a'], list)).toEqual(['a', 'c']);
    expect(withGroups(['b'], list)).toEqual(['b']);
  });
});

describe('suggestions', () => {
  it('fit the selection and the playhead', () => {
    const clip = { id: CLIP, name: 'interview.mp4', start: 4, end: 6, hasPicture: true, hasSound: true };
    expect(suggestionsFor(composition, null, 0)).toEqual(['Remove the silences', 'Close the gaps', 'Add the Cinema filter to every clip']);
    expect(suggestionsFor(composition, clip, 5)).toEqual([
      'Tighten this clip',
      'Split at the playhead',
      'Zoom in on this clip',
    ]);
    expect(suggestionsFor(composition, { ...clip, hasSound: false }, 0)).toEqual(['Zoom in on this clip']);
  });
});
