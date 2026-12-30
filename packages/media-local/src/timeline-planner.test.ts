import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { resolveTimelineActions, validateTimelineActions } from './timeline-actions';
import { planTimelineEdit } from './timeline-planner';
import type { ProjectMediaMap, TimelineAction, TimelineClip, TimelineSummary } from './types';

type Asset = ProjectMediaMap['assets'][number];

function asset(
  id: string,
  fileName: string,
  durationSeconds: number | null,
  silences: [number, number][] = [],
): Asset {
  const kind = durationSeconds === null ? 'IMAGE' : /\.(mp3|wav)$/.test(fileName) ? 'AUDIO' : 'VIDEO';
  const index = {
    version: 1 as const,
    assetId: id,
    absolutePath: '',
    durationSeconds: durationSeconds ?? 0,
    width: 1,
    height: 1,
    frameRate: '30',
    codec: 'h264',
    silenceRanges: silences.map(([startSeconds, endSeconds]) => ({ startSeconds, endSeconds })),
    keepRanges: [],
    frames: [],
    indexedAt: '',
    isMockTranscript: true,
  };
  return { id, fileName, kind, durationSeconds, index };
}

const assets = [
  asset('a', 'interview.mp4', 20, [
    [4, 6],
    [10, 10.5],
    [15, 20],
  ]),
  asset('b', 'cut and move.mov', 6),
  asset('p', 'logo.png', null),
  asset('m', 'music.mp3', 30),
];

function clip(
  id: string,
  assetId: string,
  startSeconds: number,
  durationSeconds: number,
  extra: Partial<TimelineClip> = {},
): TimelineClip {
  return {
    id,
    assetId,
    linkedClipId: null,
    startSeconds,
    durationSeconds,
    inPointSeconds: 0,
    label: null,
    ...extra,
  };
}

function timeline(
  main: TimelineClip[],
  broll: TimelineClip[] = [],
  audio: TimelineClip[] = [],
): TimelineSummary {
  const state = { muted: false, locked: false };
  return {
    frameRate: 30,
    tracks: [
      { id: 'v1', kind: 'VIDEO', role: 'PRIMARY_VIDEO', name: 'V1', sortIndex: 0, ...state, clips: main },
      { id: 'a1', kind: 'AUDIO', role: 'PRIMARY_AUDIO', name: 'A1', sortIndex: 1, ...state, clips: audio },
      { id: 'v2', kind: 'VIDEO', role: 'BROLL', name: 'V2', sortIndex: 2, ...state, clips: broll },
    ],
  };
}

const base = timeline([clip('c1', 'a', 0, 10), clip('c2', 'b', 10, 6)]);

function plan(
  instruction: string,
  options: { on?: TimelineSummary; selected?: string; playhead?: number } = {},
): TimelineAction[] {
  const on = options.on ?? base;
  const range = { playheadSeconds: options.playhead ?? 3, selectedClipId: options.selected ?? null };
  const result = planTimelineEdit({ instruction, timeline: on, assets, range });
  validateTimelineActions(result.actions, on, assets);
  expect(result.summary).not.toMatch(/\bAI\b|intelligen/i);
  return result.actions;
}

describe('rule-based timeline planner', () => {
  it('removes silences as timeline ranges, last first, honouring the clip in point', () => {
    const on = timeline([clip('c1', 'a', 2, 12, { inPointSeconds: 3 })]);
    const cuts = plan('Remove the silences', { on }).map((action) =>
      action.type === 'RippleDeleteRange'
        ? [action.startSeconds, action.durationSeconds].map((n) => Number(n.toFixed(3)))
        : null,
    );
    expect(cuts).toEqual([
      [9.1, 0.3],
      [3.1, 1.8],
    ]);
    expect(plan('tighten this clip', { on, selected: 'c1' })).toHaveLength(2);
    expect(plan('remove silences from 0s to 5s', { on })).toHaveLength(1);
    expect(() => plan('remove silences', { selected: 'c2' })).toThrow(/no pauses/);
  });

  it('splits at the playhead or a time, inside the clip only', () => {
    expect(plan('split at the playhead')).toEqual([{ type: 'SplitClip', clipId: 'c1', atSeconds: 3 }]);
    expect(plan('Split the clip at 0:12')).toEqual([{ type: 'SplitClip', clipId: 'c2', atSeconds: 12 }]);
    expect(plan('cut here', { playhead: 11 })).toEqual([{ type: 'SplitClip', clipId: 'c2', atSeconds: 11 }]);
    expect(() => plan('split here', { selected: 'c2' })).toThrow(/not inside/);
    expect(() => plan('split here', { playhead: 40 })).toThrow(/no clip at/);
  });

  it('trims by length, amount and side', () => {
    const selected = 'c1';
    expect(plan('shorten the selected clip to 5 seconds', { selected })).toEqual([
      { type: 'TrimClip', clipId: 'c1', durationSeconds: 5 },
    ]);
    expect(plan('trim two seconds off the end', { selected })).toEqual([
      { type: 'TrimClip', clipId: 'c1', durationSeconds: 8 },
    ]);
    expect(plan('cut the first 1.5s', { selected })).toEqual([
      { type: 'TrimClip', clipId: 'c1', inSeconds: 1.5, durationSeconds: 8.5 },
    ]);
    expect(plan('remove the last 2 seconds of the second clip')).toEqual([
      { type: 'TrimClip', clipId: 'c2', durationSeconds: 4 },
    ]);
    expect(() => plan('trim it', { selected })).toThrow(/how much/);
    expect(() => plan('make it 5 seconds longer', { selected })).toThrow(/would cover/);
    expect(() => plan('extend it by 2 seconds', { selected: 'c2' })).toThrow(/only 0 s left/);
    expect(() => plan('trim it to 5 seconds')).toThrow(/Select the clip/);
  });

  it('deletes clips and ranges', () => {
    expect(plan('delete the selected clip', { selected: 'c2' })).toEqual([
      { type: 'RemoveClip', clipId: 'c2' },
    ]);
    expect(plan('delete the first clip')).toEqual([{ type: 'RemoveClip', clipId: 'c1' }]);
    expect(plan('remove cut and move.mov')).toEqual([{ type: 'RemoveClip', clipId: 'c2' }]);
    expect(plan('delete from 2s to 5s')).toEqual([
      { type: 'RippleDeleteRange', trackId: 'v1', startSeconds: 2, durationSeconds: 3 },
    ]);
    expect(plan('delete everything after the playhead')).toEqual([
      { type: 'RippleDeleteRange', trackId: 'v1', startSeconds: 3, durationSeconds: 13 },
    ]);
    const linked = timeline(
      [clip('c1', 'a', 0, 10, { linkedClipId: 's1' })],
      [],
      [clip('s1', 'a', 0, 10, { linkedClipId: 'c1' })],
    );
    expect(plan('delete all clips', { on: linked })).toEqual([{ type: 'RemoveClip', clipId: 'c1' }]);
    expect(() => plan('delete the selected clip')).toThrow(/No clip is selected/);
    expect(() => plan('remove the background')).toThrow(/only remove/);
  });

  it('keeps a range of the timeline, or of the selected clip only', () => {
    const cut = (startSeconds: number, durationSeconds: number) => ({
      type: 'RippleDeleteRange',
      trackId: 'v1',
      startSeconds,
      durationSeconds,
    });
    for (const request of ['Keep from 1s to 3s', 'keep 1s to 3s', 'only keep between 1 and 3 seconds']) {
      expect(plan(request)).toEqual([cut(3, 13), cut(0, 1)]);
      expect(plan(request, { selected: 'c1' })).toEqual([cut(3, 7), cut(0, 1)]);
    }
    expect(plan('keep the first 5 seconds')).toEqual([cut(5, 11)]);
    expect(plan('keep the first 5 seconds', { selected: 'c2' })).toEqual([cut(15, 1)]);
    expect(() => plan('keep from 1s to 3s', { selected: 'c2' })).toThrow(
      /runs from 10 s to 16 s on the timeline/,
    );
    expect(() => plan('keep from 0s to 60s')).toThrow(/already covers all/);
    expect(() => plan('keep the good bits')).toThrow(/which part to keep/);
  });

  it('understands every suggestion the assistant panel offers, in the selection state it is offered in', () => {
    const panel = readFileSync(new URL('../../ui/src/editor/AssistantPanel.tsx', import.meta.url), 'utf8');
    const list = /const SUGGESTIONS = \[([^\]]*)\]/.exec(panel)?.[1] ?? '';
    const offered = [...list.matchAll(/'([^']+)'/g)].map((match) => match[1]!);
    expect(offered.length).toBeGreaterThan(0);
    // A gap to close, and two clips that touch.
    const on = timeline([clip('c1', 'a', 0, 10), clip('c2', 'b', 12, 6), clip('c3', 'b', 18, 2)]);
    for (const request of [
      ...offered,
      'Remove the silent parts',
      'Tighten this clip',
      'Keep from 1s to 3s',
    ]) {
      expect(plan(request, { on, selected: 'c1' }).length, request).toBeGreaterThan(0);
      // The panel offers "this clip" requests only while a clip is selected.
      if (!request.includes('this clip')) expect(plan(request, { on }).length, request).toBeGreaterThan(0);
    }
    expect(() => plan('Zoom in on this clip', { on })).toThrow(/Select the clip/);
  });

  it('keeps its replies short and free of setup instructions', () => {
    expect(() => plan('make it feel like a dream')).toThrow(/^(?!.*(?:API_KEY|ACP_)).{20,260}$/);
  });

  it('moves and reorders', () => {
    expect(plan('move it to 20 seconds', { selected: 'c1' })).toEqual([
      { type: 'MoveClip', clipId: 'c1', startSeconds: 20 },
    ]);
    expect(plan('move the clip 2 seconds later', { selected: 'c2' })).toEqual([
      { type: 'MoveClip', clipId: 'c2', startSeconds: 12 },
    ]);
    expect(() => plan('move it to 5s', { selected: 'c2' })).toThrow(/would cover/);
    const reversed = [{ type: 'ReorderClips', trackId: 'v1', clipIds: ['c2', 'c1'] }];
    expect(plan('put cut and move first')).toEqual(reversed);
    expect(plan('move the last clip to the beginning')).toEqual(reversed);
    expect(plan('put interview.mp4 after cut and move.mov')).toEqual(reversed);
    expect(plan('reverse the clips')).toEqual(reversed);
    expect(plan('sort clips by name')).toEqual(reversed);
    expect(() => plan('order the clips longest first')).toThrow(/already in that order/);
    expect(plan('close the gaps', { on: timeline([clip('c1', 'a', 1, 4), clip('c2', 'b', 8, 6)]) })).toEqual([
      { type: 'MoveClip', clipId: 'c1', startSeconds: 0 },
      { type: 'MoveClip', clipId: 'c2', startSeconds: 4 },
    ]);
  });

  it('adds media after what is already there', () => {
    expect(plan('add all media to the timeline', { on: timeline([]) })).toEqual([
      { type: 'AddClip', assetId: 'a', trackKind: 'VIDEO', trackRole: 'PRIMARY_VIDEO', startSeconds: 0 },
      { type: 'AddClip', assetId: 'b', trackKind: 'VIDEO', trackRole: 'PRIMARY_VIDEO', startSeconds: 20 },
      { type: 'AddClip', assetId: 'p', trackKind: 'VIDEO', trackRole: 'PRIMARY_VIDEO', startSeconds: 26 },
      { type: 'AddClip', assetId: 'm', trackKind: 'AUDIO', trackRole: 'PRIMARY_AUDIO', startSeconds: 0 },
    ]);
    expect(plan('add logo.png')).toMatchObject([{ type: 'AddClip', assetId: 'p', startSeconds: 16 }]);
    expect(plan('add 2-5s of interview.mp4')).toMatchObject([
      { type: 'InsertClipSegment', startSeconds: 16, inSeconds: 2, outSeconds: 5 },
    ]);
    expect(() => plan('add logo.png at the playhead')).toThrow(/would cover/);
  });

  it('places B-roll on its own track from unused media', () => {
    expect(plan('add b-roll here')).toMatchObject([
      {
        type: 'InsertClipSegment',
        assetId: 'p',
        trackRole: 'BROLL',
        startSeconds: 3,
        inSeconds: 0,
        outSeconds: 3,
      },
    ]);
    expect(plan('put cut and move.mov as B-roll from 4s to 6s')).toMatchObject([
      { assetId: 'b', startSeconds: 4, outSeconds: 2 },
    ]);
    expect(() => plan('add b-roll', { on: timeline([]) })).toThrow(/main clip first/);
  });

  it('adjusts colour and zoom from the current values and combines them with one timeline change', () => {
    const selected = 'c1';
    const on = timeline([clip('c1', 'a', 0, 10, { color: { brightness: 0.2, contrast: 1, saturation: 1 } })]);
    expect(plan('brighten it and increase the contrast', { on, selected })).toEqual([
      {
        type: 'ApplyPrimitive',
        name: 'color',
        clipId: 'c1',
        params: { brightness: 0.3, contrast: 1.15, saturation: 1 },
      },
    ]);
    expect(plan('make everything black and white')).toMatchObject([
      { params: { saturation: 0 } },
      { params: { saturation: 0 } },
    ]);
    expect(plan('zoom in and split at the playhead', { selected })).toEqual([
      { type: 'ApplyPrimitive', name: 'punch_in', clipId: 'c1', params: { scale: 1.25, x: 0.5, y: 0.5 } },
      { type: 'SplitClip', clipId: 'c1', atSeconds: 3 },
    ]);
    expect(plan('punch in 1.5x on the left', { selected })).toMatchObject([{ params: { scale: 1.5, x: 0 } }]);
  });

  it('refuses what it cannot do instead of inventing an edit', () => {
    const refused = [
      'make it cinematic',
      'write a poem',
      'add captions',
      'zoom in on her face',
      'delete everything except the first clip',
      'do not split the clip',
      'split at the playhead and delete the selected clip',
    ];
    for (const request of refused) expect(() => plan(request, { selected: 'c1' }), request).toThrow();
    expect(() => plan('make it cinematic')).toThrow(/did not understand/);
    expect(() => plan('turn the volume up', { selected: 'c1' })).toThrow(/Inspector/);
    expect(() => plan('mute this clip', { selected: 'c1' })).toThrow(/Inspector/);
    const locked = timeline([clip('c1', 'a', 0, 10)]);
    locked.tracks[0]!.locked = true;
    expect(() => plan('split here', { on: locked })).toThrow(/locked/);
  });
});

describe('speed', () => {
  const on = timeline([clip('c1', 'a', 0, 4), clip('c2', 'b', 4, 2)]);
  it.each([
    ['slow it down', 0.5],
    ['speed this up', 1.5],
    ['make it 2x faster', 2],
    ['slow this clip down to 25%', 0.25],
    ['put it in slow motion', 0.5],
    ['speed it up by 20%', 1.2],
    ['set the speed back to normal', 1],
  ])('%s', (request, speed) => expect(plan(request, { on, selected: 'c1' })).toEqual([{ type: 'SetSpeed', clipId: 'c1', speed }]));

  it('changes every clip, and asks when it is not clear which one or how', () => {
    expect(plan('play everything at double speed', { on })).toHaveLength(2);
    expect(() => plan('slow it down', { on })).toThrow(/Select the clip/);
    expect(() => plan('change the speed', { on, selected: 'c1' })).toThrow(/how fast/);
    expect(() => validateTimelineActions([{ type: 'SetSpeed', clipId: 'c1', speed: 40 }], on, assets)).toThrow(/0\.25 to 4/);
  });
});

describe('media vocabulary on an existing timeline', () => {
  it('cuts the matching clip down instead of stacking over it', () => {
    const keep = { type: 'KeepSegment', localAssetId: 'a', inSeconds: 2, outSeconds: 5 } as const;
    const actions = resolveTimelineActions([keep], base, assets);
    expect(actions).toEqual([
      { type: 'RippleDeleteRange', trackId: 'v1', startSeconds: 5, durationSeconds: 5 },
      { type: 'RippleDeleteRange', trackId: 'v1', startSeconds: 0, durationSeconds: 2 },
    ]);
    validateTimelineActions(actions, base, assets);
    const other = resolveTimelineActions([{ ...keep, localAssetId: 'p' }], base, assets);
    expect(other).toMatchObject([{ type: 'InsertClipSegment', startSeconds: 16 }]);
  });

  it('reorders placed clips and only adds when none are placed', () => {
    const order = { type: 'OrderClips' as const, localAssetIds: ['b', 'a'] };
    expect(resolveTimelineActions([order], base, assets)).toEqual([
      { type: 'ReorderClips', trackId: 'v1', clipIds: ['c2', 'c1'] },
    ]);
    expect(resolveTimelineActions([order], timeline([]), assets)).toMatchObject([
      { type: 'AddClip', assetId: 'b', startSeconds: 0 },
      { type: 'AddClip', assetId: 'a', startSeconds: 6 },
    ]);
  });

  it('rejects unknown ids, source overruns and references to removed clips', () => {
    const invalid: TimelineAction[][] = [
      [{ type: 'RemoveClip', clipId: 'nope' }],
      [
        { type: 'RemoveClip', clipId: 'c1' },
        { type: 'SplitClip', clipId: 'c1', atSeconds: 2 },
      ],
      [{ type: 'TrimClip', clipId: 'c2', durationSeconds: 9 }],
      [{ type: 'ReorderClips', trackId: 'v1', clipIds: ['c1'] }],
      [{ type: 'AddClip', assetId: 'b', trackKind: 'VIDEO', startSeconds: 0 }],
    ];
    for (const actions of invalid)
      expect(() => validateTimelineActions(actions, base, assets)).toThrow(/Step \d/);
  });
});
