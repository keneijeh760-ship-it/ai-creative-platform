import type { ClipView, CompositionView } from '@acp/contracts';
import type { Markers } from './markers';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { Visuals } from './useVisuals';
import type { LocalMediaAsset, LocalProjectContentView, PlatformAdapter } from '../platform';
import { SessionProvider } from '../session';
import { PlaybackClock } from './playback';
import { setEditorView } from './simpleView';
import { Timeline, type TimelineHandle } from './Timeline';
import type { LocalEditorCommands } from './useLocalEditor';
import type { TimelineActions } from './useTimelineActions';

// Every track and tool is looked at here, also the ones that the simple view leaves out.
setEditorView('full');

function clip(id: string, trackId: string, assetId: string, linkedClipId: string | null = null): ClipView {
  const zero = { numerator: 0, denominator: 1 };
  return {
    id,
    trackId,
    assetId,
    linkedClipId,
    sortIndex: 0,
    start: zero,
    duration: { numerator: 4, denominator: 1 },
    inPoint: zero,
    outPoint: null,
    label: null,
    effects: null,
  };
}
const composition: CompositionView = {
  id: 'main',
  name: 'Main',
  frameRate: { numerator: 30, denominator: 1 },
  width: 1920,
  height: 1080,
  tracks: [
    {
      id: 't1',
      kind: 'VIDEO',
      role: 'PRIMARY_VIDEO',
      name: 'V1',
      sortIndex: 0,
      muted: false,
      locked: false,
      clips: [clip('picture', 't1', 'a1', 'sound')],
    },
    {
      id: 't2',
      kind: 'AUDIO',
      role: 'PRIMARY_AUDIO',
      name: 'A1',
      sortIndex: 1,
      muted: true,
      locked: false,
      clips: [clip('sound', 't2', 'a2', 'picture')],
    },
    {
      id: 't3',
      kind: 'VIDEO',
      role: 'BROLL',
      name: 'V2',
      sortIndex: 2,
      muted: false,
      locked: true,
      clips: [clip('broll', 't3', 'a3', 'picture')],
    },
  ],
};
const content: LocalProjectContentView = {
  schemaVersion: 1,
  projectId: 'p',
  revision: 3,
  composition,
  assets: [],
  linkGroups: [{ id: 'g', clipIds: ['picture', 'sound', 'broll'] }],
};
const assets = [
  { id: 'a1', fileName: 'picture.mp4', kind: 'VIDEO', bindingStatus: 'available' },
  { id: 'a2', fileName: 'sound.wav', kind: 'AUDIO', bindingStatus: 'available' },
  { id: 'a3', fileName: 'broll.mp4', kind: 'VIDEO', bindingStatus: 'missing' },
] as LocalMediaAsset[];

function render(selectedIds: string[]): string {
  const actions = {
    linkState: selectedIds.length > 0 ? 'linked' : 'none',
    canSplitAt: () => false,
  } as unknown as TimelineActions;
  const timeline = createElement(Timeline, {
    content,
    assets,
    clock: new PlaybackClock(),
    selectedIds,
    tool: 'select',
    snap: true,
    commands: {} as LocalEditorCommands,
    actions,
    dragAsset: { current: null },
    handle: createRef<TimelineHandle>(),
    onTool: vi.fn(),
    onSnap: vi.fn(),
    onSelect: vi.fn(),
    onDropAsset: vi.fn(),
    onNotice: vi.fn(),
    onReplace: vi.fn(),
    onGroup: vi.fn(),
    onFindCuts: vi.fn(),
    markers: { list: [], fps: 30, snapTargets: [] } as unknown as Markers,
    visuals: { titles: [], title: null } as unknown as Visuals,
  });
  const session = createElement(SessionProvider, {
    platform: { kind: 'desktop', apiBaseUrl: '' } as PlatformAdapter,
    children: timeline,
  });
  return renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, session));
}

describe('Timeline', () => {
  it('labels every member of a three-clip link group with the whole group', () => {
    const markup = render([]);
    for (const name of ['picture.mp4', 'sound.wav', 'broll.mp4'])
      expect(markup).toContain(`aria-label="${name} linked group of 3`);
    expect(markup.match(/linked group of 3/g)).toHaveLength(3);
    expect(markup).toContain('>3 clips<');
  });
  it('marks the selected clip and its linked partners differently', () => {
    const markup = render(['broll']);
    expect(markup.match(/timeline-clip[^"]* is-selected/g)).toHaveLength(1);
    expect(markup.match(/timeline-clip[^"]* is-partner/g)).toHaveLength(2);
    expect(markup).toContain('aria-label="Unlink"');
  });
  it('lists the top video layer first and audio last', () => {
    const order = [...render([]).matchAll(/data-track="(t\d)"/g)].map((match) => match[1]);
    expect(order).toEqual(['t3', 't1', 't2']);
  });
  it('shows offline, muted and locked state', () => {
    const markup = render([]);
    expect(markup).toContain('broll.mp4 linked group of 3 offline');
    expect(markup).toMatch(/aria-label="Mute A1" aria-pressed="true"/);
    expect(markup).toMatch(/aria-label="Lock V2" aria-pressed="true"/);
  });
});
