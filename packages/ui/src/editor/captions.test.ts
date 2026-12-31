import type { CaptionCue, ClipView, TrackView } from '@acp/contracts';
import { describe, expect, it } from 'vitest';
import { captionTarget, fromSrt, joinCues, listCaptions, moveCueEdge, placeCaptions, removeCue, setCueText, splitCue, toSrt } from './captions';

const time = (seconds: number) => ({ numerator: Math.round(seconds * 1000), denominator: 1000 });
const cue = (startSeconds: number, endSeconds: number, text: string): CaptionCue => ({ startSeconds, endSeconds, text });

function clip(id: string, start: number, duration: number, cues: CaptionCue[] = [], assetId = 'video'): ClipView {
  return {
    id,
    trackId: 't',
    assetId,
    linkedClipId: null,
    sortIndex: 0,
    start: time(start),
    duration: time(duration),
    inPoint: time(0),
    outPoint: null,
    label: null,
    effects: cues.length > 0 ? { captions: { preset: 'clean_lower', cues } } : null,
  };
}
const track = (id: string, kind: 'VIDEO' | 'AUDIO', clips: ClipView[], extra: Partial<TrackView> = {}): TrackView => ({
  id,
  kind,
  role: kind === 'VIDEO' ? 'PRIMARY_VIDEO' : 'PRIMARY_AUDIO',
  name: id,
  sortIndex: 0,
  muted: false,
  locked: false,
  clips,
  ...extra,
});

describe('captions on the timeline', () => {
  it('lists them in timeline order with timeline times, whatever the order of the clips', () => {
    const tracks = [track('v', 'VIDEO', [clip('late', 10, 5, [cue(1, 2, 'third')]), clip('early', 2, 4, [cue(0, 1, 'first'), cue(1, 3, 'second')])])];
    expect(listCaptions({ tracks }).map(({ clipId, index, text, start, end, joinsNext }) => [clipId, index, text, start, end, joinsNext])).toEqual([
      ['early', 0, 'first', 2, 3, true],
      ['early', 1, 'second', 3, 5, false],
      ['late', 0, 'third', 11, 12, false],
    ]);
  });

  it('leaves out what a trim put outside the clip, and ends the last caption with the clip', () => {
    const tracks = [track('v', 'VIDEO', [clip('a', 0, 2, [cue(0, 1, 'in'), cue(1, 3, 'cut'), cue(3, 4, 'out')])])];
    expect(listCaptions({ tracks }).map(({ text, end, joinsNext }) => [text, end, joinsNext])).toEqual([
      ['in', 1, true],
      ['cut', 2, false],
    ]);
  });

  it('writes an SRT file that players can read', () => {
    const srt = toSrt([
      { start: 0, end: 1.9996, text: 'First' },
      { start: 3661.5, end: 3662, text: 'Two\n\nlines --> here' },
      { start: 4000, end: 4000.0001, text: 'too short to show' },
      { start: 4001, end: 4002, text: 'Ẹ káàbọ̀' },
    ]);
    expect(srt).toBe(
      '1\r\n00:00:00,000 --> 00:00:02,000\r\nFirst\r\n\r\n2\r\n01:01:01,500 --> 01:01:02,000\r\nTwo\r\nlines -> here\r\n\r\n3\r\n01:06:41,000 --> 01:06:42,000\r\nẸ káàbọ̀\r\n',
    );
  });

  it('keeps captions of hidden tracks out of the file', () => {
    const tracks = [track('v', 'VIDEO', [clip('a', 0, 2, [cue(0, 1, 'hidden')])], { muted: true })];
    expect(listCaptions({ tracks })).toHaveLength(1);
    expect(listCaptions({ tracks }, 'shown')).toEqual([]);
  });

  it('finds the picture that belongs to a selected sound clip', () => {
    const [picture, sound, photo] = [clip('p', 0, 2), clip('s', 0, 2), clip('i', 3, 2, [], 'image')];
    const tracks = [track('v', 'VIDEO', [picture, photo]), track('a', 'AUDIO', [sound])];
    const assets = [
      { id: 'video', kind: 'VIDEO' as const },
      { id: 'image', kind: 'IMAGE' as const },
    ];
    const target = (selected: ClipView, on: TrackView, groups: { clipIds: string[] }[] = []) => captionTarget({ clip: selected, track: on }, { tracks }, groups, assets);
    expect(target(picture, tracks[0]!)).toBe('p');
    expect(target(sound, tracks[1]!, [{ clipIds: ['p', 's'] }])).toBe('p');
    expect(target(sound, tracks[1]!)).toBeNull();
    expect(target(photo, tracks[0]!)).toBeNull();
    expect(captionTarget(undefined, { tracks }, [], assets)).toBeNull();
  });
});

describe('correcting captions', () => {
  const cues = [cue(0, 2, 'one two three four'), cue(2, 3, 'five'), cue(4, 5, 'six')];

  it('changes, removes and joins', () => {
    expect(setCueText(cues, 1, ' 5 ')?.[1]).toEqual(cue(2, 3, '5'));
    expect(setCueText(cues, 1, 'five')).toBeNull();
    expect(setCueText(cues, 1, '  ')).toBeNull();
    expect(removeCue(cues, 1)?.map(({ text }) => text)).toEqual(['one two three four', 'six']);
    expect(joinCues(cues, 1)?.[1]).toEqual(cue(2, 5, 'five six'));
    expect(joinCues(cues, 2)).toBeNull();
    expect(joinCues([cue(0, 1, 'a'.repeat(150)), cue(1, 2, 'b'.repeat(60))], 0)).toBeNull();
  });

  it('splits at the cursor, or near the middle when there is none', () => {
    expect(splitCue(cues, 0, 3)?.slice(0, 2)).toEqual([cue(0, (2 * 3) / 17, 'one'), cue((2 * 3) / 17, 2, 'two three four')]);
    for (const cursor of [null, 0, 18]) expect(splitCue(cues, 0, cursor)?.map(({ text }) => text).slice(0, 2)).toEqual(['one two', 'three four']);
    expect(splitCue(cues, 1)).toBeNull();
    expect(splitCue([cue(0, 0.15, 'a b')], 0)).toBeNull();
  });

  it('moves an edge, and a neighbour that touches it gives way', () => {
    expect(moveCueEdge(cues, 1, 'start', 1.5, 6)).toEqual([cue(0, 1.5, 'one two three four'), cue(1.5, 3, 'five'), cues[2]]);
    expect(moveCueEdge(cues, 1, 'end', 4.5, 6)).toEqual([cues[0], cue(2, 4.5, 'five'), cue(4.5, 5, 'six')]);
    expect(moveCueEdge(cues, 1, 'start', 2.5, 6)).toEqual([cues[0], cue(2.5, 3, 'five'), cues[2]]);
    expect(moveCueEdge(cues, 1, 'start', 3, 6)).toMatch(/before it ends/);
    expect(moveCueEdge(cues, 1, 'start', 0, 6)).toMatch(/before this one/);
    expect(moveCueEdge(cues, 1, 'end', 5, 6)).toMatch(/next caption/);
    expect(moveCueEdge(cues, 2, 'end', 7, 6)).toMatch(/clip ends/);
    expect(moveCueEdge(cues, 0, 'start', -1, 6)).toMatch(/clip starts/);
  });
});

describe('opening a caption file', () => {
  const composition = { tracks: [track('v', 'VIDEO', [clip('a', 0, 4), clip('b', 4, 4)])] };

  it('reads its own files, other line ends, tags and short times', () => {
    const own = [{ start: 1, end: 2.5, text: 'Ẹ káàárọ̀' }, { start: 3, end: 4, text: 'Two\nlines' }];
    expect(fromSrt(toSrt(own))).toEqual([own[0], { ...own[1], text: 'Two lines' }]);
    expect(fromSrt('\uFEFFWEBVTT\n\n00:01.000 --> 00:02.000 align:start\n<i>Hello</i> {\\an8}there\n')).toEqual([{ start: 1, end: 2, text: 'Hello there' }]);
    expect(fromSrt('not a caption file')).toEqual([]);
  });

  it('gives each caption to the clip that shows most of it', () => {
    const cues = [{ start: 1, end: 2, text: 'one' }, { start: 3.8, end: 5, text: 'two' }, { start: 20, end: 21, text: 'late' }];
    expect(placeCaptions(cues, composition)).toEqual([
      { clipId: 'a', cues: [{ startSeconds: 1, endSeconds: 2, text: 'one' }] },
      { clipId: 'b', cues: [{ startSeconds: 0, endSeconds: 1, text: 'two' }] },
    ]);
  });
});
