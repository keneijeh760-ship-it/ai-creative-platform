import { describe, expect, it } from 'vitest';
import { resolveTimelineActions, validateTimelineActions } from './timeline-actions';
import { planTimelineEdit } from './timeline-planner';
import { SOUND_EFFECTS } from './sound-effects';
import type { ProjectMediaMap, TimelineAction, TimelineClip, TimelineSummary } from './types';
import { FILTERS, MOTIONS, TRANSITIONS } from './visual-effects';

const assets: ProjectMediaMap['assets'] = [
  { id: 'a', fileName: 'interview.mp4', kind: 'VIDEO', durationSeconds: 20, index: null },
  { id: 'b', fileName: 'beach.mov', kind: 'VIDEO', durationSeconds: 6, index: null },
  { id: 'p', fileName: 'logo.png', kind: 'IMAGE', durationSeconds: null, index: null },
  { id: 'w', fileName: 'Whoosh.wav', kind: 'AUDIO', durationSeconds: 0.8, index: null },
];
const clip = (id: string, assetId: string, startSeconds: number, durationSeconds: number, extra: Partial<TimelineClip> = {}): TimelineClip => ({ id, assetId, linkedClipId: null, startSeconds, durationSeconds, inPointSeconds: 0, label: null, ...extra });
const state = { muted: false, locked: false };
const make = (main: TimelineClip[], top: TimelineClip[] = [], texts?: TimelineSummary['texts']): TimelineSummary => ({
  frameRate: 30,
  tracks: [
    { id: 'v1', kind: 'VIDEO', role: 'PRIMARY_VIDEO', name: 'V1', sortIndex: 0, ...state, clips: main },
    { id: 'a1', kind: 'AUDIO', role: 'PRIMARY_AUDIO', name: 'A1', sortIndex: 1, ...state, clips: [] },
    { id: 'v2', kind: 'VIDEO', role: 'BROLL', name: 'V2', sortIndex: 2, ...state, clips: top },
  ],
  ...(texts ? { texts } : {}),
});
const base = make([clip('c1', 'a', 0, 10), clip('c2', 'b', 10, 6)]);
function plan(instruction: string, { on = base, selected = null as string | null, playhead = 3 } = {}): TimelineAction[] {
  const { actions } = planTimelineEdit({ instruction, timeline: on, assets, range: { playheadSeconds: playhead, selectedClipId: selected } });
  validateTimelineActions(actions, on, assets);
  return actions;
}
const effects = (clipId: string, value: object) => ({ type: 'SetEffects', clipId, effects: value });

describe('effects in plain words', () => {
  it('puts filters on one clip or on all, and takes them off', () => {
    expect(plan('add the sepia filter', { selected: 'c1' })).toEqual([effects('c1', { look: { id: 'sepia' } })]);
    expect(plan('apply golden hour to all clips at 50%')).toEqual([effects('c1', { look: { id: 'golden', strength: 0.5 } }), effects('c2', { look: { id: 'golden', strength: 0.5 } })]);
    const on = make([clip('c1', 'a', 0, 10, { effects: { look: { id: 'sepia' } } })]);
    expect(plan('remove the filter', { on })).toEqual([effects('c1', { look: null })]);
    expect(() => plan('add a filter', { selected: 'c1' })).toThrow(/which filter/);
  });

  it('knows every filter, transition, movement and sound by its name', () => {
    for (const { id, label } of FILTERS) expect(plan(`add the ${label} filter`, { selected: 'c1' }), label).toEqual([effects('c1', { look: { id } })]);
    for (const { id, label } of TRANSITIONS) expect(plan(`add a ${label} transition`), label).toEqual([effects('c2', { transitionIn: { id, seconds: 0.5 } })]);
    for (const { id, label } of MOTIONS) expect(plan(`add the ${label} motion`, { selected: 'c1' }), label).toEqual([effects('c1', { motion: id })]);
    for (const { id, label } of SOUND_EFFECTS) expect(plan(`add the ${label} sound at 2s`), label).toEqual([{ type: 'AddSound', soundId: id, startSeconds: 2 }]);
  });

  it('puts transitions only where two clips touch', () => {
    expect(plan('add a 1 second crossfade between the clips')).toEqual([effects('c2', { transitionIn: { id: 'dissolve', seconds: 1 } })]);
    expect(plan('add a transition after this clip', { selected: 'c1' })).toEqual([effects('c2', { transitionIn: { id: 'dissolve', seconds: 0.5 } })]);
    expect(() => plan('add a transition', { on: make([clip('c1', 'a', 0, 5), clip('c2', 'b', 7, 5)]) })).toThrow(/two clips that touch/);
    expect(() => plan('add a transition before this clip', { selected: 'c1' })).toThrow(/no clip that touches/);
  });

  it('fades and moves the picture', () => {
    expect(plan('fade in and fade out')).toEqual([effects('c1', { fadeInSeconds: 1 }), effects('c2', { fadeOutSeconds: 1 })]);
    expect(plan('fade to black over 2 seconds')).toEqual([effects('c2', { fadeOutSeconds: 2 })]);
    expect(plan('slowly zoom in on this clip', { selected: 'c1' })).toEqual([effects('c1', { motion: 'zoom_in' })]);
    expect(plan('shake this clip and add dark edges', { selected: 'c1' })).toEqual([effects('c1', { motion: 'shake', videoEffects: [{ id: 'vignette', amount: 0.6 }] })]);
    expect(() => plan('fade out the music')).toThrow(/Inspector/);
    expect(() => plan('slowly zoom in on her face', { selected: 'c1' })).toThrow(/cannot find people/);
  });

  it('adds text as it was typed, with place, color and time', () => {
    expect(plan('Add the title "Mi Día, and more" at the top in yellow at 2s for 4 seconds')).toEqual([
      { type: 'AddText', startSeconds: 2, durationSeconds: 4, text: 'Mi Día, and more', style: { size: 1.8, color: '#ffe14d', position: { x: 0.5, y: 0.15 } } },
    ]);
    expect(plan('write “Never give up” on a black box')).toMatchObject([{ text: 'Never give up', startSeconds: 3, style: { box: { color: '#111111' } } }]);
    expect(plan('add text "The end" at the end')).toMatchObject([{ startSeconds: 13, durationSeconds: 3 }]);
    expect(() => plan('add a title')).toThrow(/in quotes/);
    const on = make([clip('c1', 'a', 0, 10)], [], [{ id: 't1', startSeconds: 0, durationSeconds: 2, text: 'Hi' }, { id: 't2', startSeconds: 2, durationSeconds: 2, text: 'Bye' }]);
    expect(plan('remove the text', { on })).toEqual([{ type: 'RemoveText', textId: 't2' }]);
    expect(plan('remove all text', { on })).toHaveLength(2);
    expect(plan('delete the text "hi"', { on })).toEqual([{ type: 'RemoveText', textId: 't1' }]);
  });

  it('puts a picture on top', () => {
    expect(plan('put logo.png in the top right corner for 5 seconds')).toEqual([
      { type: 'InsertOnTop', assetId: 'p', startSeconds: 3, inSeconds: 0, outSeconds: 5, layout: { x: 0.76, y: 0.24, scale: 0.4 } },
    ]);
    expect(plan('put logo.png in the bottom left corner, small, for the whole video')).toMatchObject([{ startSeconds: 0, outSeconds: 16, layout: { x: 0.165, y: 0.835, scale: 0.25 } }]);
    const on = make([clip('c1', 'a', 0, 10)], [clip('c3', 'b', 1, 3)]);
    expect(plan('make this clip picture in picture in the bottom right corner', { on, selected: 'c3' })).toMatchObject([effects('c3', { layout: { x: 0.76, y: 0.76, scale: 0.4 } })]);
    expect(() => plan('make this clip picture in picture', { on, selected: 'c1' })).toThrow(/main track/);
    expect(plan('remove the green screen from this clip', { on, selected: 'c3' })).toMatchObject([{ effects: { videoEffects: [{ id: 'key_green' }], layout: { scale: 1 } } }]);
    expect(() => plan('remove the green screen', { selected: 'c1' })).toThrow(/track above/);
  });

  it('adds sounds, also ones that are in the project already', () => {
    expect(plan('add a whoosh')).toEqual([{ type: 'AddSound', soundId: 'whoosh', startSeconds: 3 }]);
    expect(plan('add a whoosh at every cut')).toEqual([{ type: 'AddSound', soundId: 'whoosh', startSeconds: 10 }]);
    expect(plan('add applause at the end')).toEqual([{ type: 'AddSound', soundId: 'applause', startSeconds: 12.5 }]);
    expect(plan('add a bass drop and a pop at 4s')).toEqual([{ type: 'AddSound', soundId: 'drop', startSeconds: 4 }, { type: 'AddSound', soundId: 'pop', startSeconds: 4 }]);
    expect(() => plan('add a sound effect')).toThrow(/which sound/);
    expect(() => plan('make it pop')).toThrow(/did not understand/);
  });

  it('joins what fits together and refuses what would land at the wrong time', () => {
    expect(plan('add the sepia filter and add dark edges and add cinema bars', { selected: 'c1' })).toEqual([
      effects('c1', { look: { id: 'sepia' }, videoEffects: [{ id: 'vignette', amount: 0.6 }, { id: 'bars', amount: 0.5 }] }),
    ]);
    expect(plan('add the title "Hi" at 0s and add a pop at 0s')).toHaveLength(2);
    expect(plan('add the sepia filter and split at the playhead', { selected: 'c1' }).map((action) => action.type)).toEqual(['SetEffects', 'SplitClip']);
    expect(() => plan('delete this clip and add a pop at 12s', { selected: 'c1' })).toThrow(/one at a time/);
  });

  it('refuses names a model made up', () => {
    const bad: TimelineAction[] = [
      { type: 'SetEffects', clipId: 'c1', effects: { look: { id: 'dreamy' } } },
      { type: 'SetEffects', clipId: 'c2', effects: { transitionIn: { id: 'star', seconds: 1 } } },
      { type: 'SetEffects', clipId: 'c1', effects: { transitionIn: { id: 'dissolve', seconds: 1 } } },
      { type: 'AddSound', soundId: 'quack', startSeconds: 0 },
      { type: 'AddText', text: 'x', startSeconds: 40, durationSeconds: 1 },
      { type: 'RemoveText', textId: 'nope' },
    ];
    for (const action of bad) expect(() => validateTimelineActions(resolveTimelineActions([action], base, assets), base, assets), JSON.stringify(action)).toThrow(/Step 1/);
  });
});
