import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ClipView, CompositionView } from '@acp/contracts';
import type { LocalProjectContentView } from '../platform';
import { LocalTimelinePanel } from './LocalTimelinePanel';

const VIDEO_CLIP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const AUDIO_CLIP = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const BROLL_CLIP = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const GROUP_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

function clip(partial: Pick<ClipView, 'id' | 'trackId' | 'assetId' | 'label'> & { linkedClipId: string | null }): ClipView {
  return {
    sortIndex: 0,
    start: { numerator: 0, denominator: 1 },
    duration: { numerator: 4, denominator: 1 },
    inPoint: { numerator: 0, denominator: 1 },
    outPoint: null,
    effects: null,
    ...partial,
  };
}

const composition: CompositionView = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Main',
  frameRate: { numerator: 30, denominator: 1 },
  width: 1920,
  height: 1080,
  tracks: [
    {
      id: '21111111-1111-4111-8111-111111111111',
      kind: 'VIDEO',
      role: 'PRIMARY_VIDEO',
      name: 'V1',
      sortIndex: 0,
      muted: false,
      locked: false,
      clips: [clip({ id: VIDEO_CLIP, trackId: '21111111-1111-4111-8111-111111111111', assetId: '31111111-1111-4111-8111-111111111111', label: 'Picture', linkedClipId: AUDIO_CLIP })],
    },
    {
      id: '22222222-2222-4222-8222-222222222222',
      kind: 'AUDIO',
      role: 'PRIMARY_AUDIO',
      name: 'A1',
      sortIndex: 1,
      muted: false,
      locked: false,
      clips: [clip({ id: AUDIO_CLIP, trackId: '22222222-2222-4222-8222-222222222222', assetId: '32222222-2222-4222-8222-222222222222', label: 'Sound', linkedClipId: VIDEO_CLIP })],
    },
    {
      id: '23333333-3333-4333-8333-333333333333',
      kind: 'VIDEO',
      role: 'BROLL',
      name: 'V2',
      sortIndex: 2,
      muted: false,
      locked: false,
      clips: [clip({ id: BROLL_CLIP, trackId: '23333333-3333-4333-8333-333333333333', assetId: '33333333-3333-4333-8333-333333333333', label: 'B-roll', linkedClipId: VIDEO_CLIP })],
    },
  ],
};

const content: LocalProjectContentView = {
  schemaVersion: 1,
  projectId: '44444444-4444-4444-8444-444444444444',
  revision: 3,
  composition,
  assets: [],
  linkGroups: [{ id: GROUP_ID, clipIds: [VIDEO_CLIP, AUDIO_CLIP, BROLL_CLIP] }],
};

const assets = [
  { id: '31111111-1111-4111-8111-111111111111', fileName: 'picture.mp4' },
  { id: '32222222-2222-4222-8222-222222222222', fileName: 'sound.wav' },
  { id: '33333333-3333-4333-8333-333333333333', fileName: 'broll.mp4' },
];

function renderTimeline(selectedClipIds: string[]): string {
  return renderToStaticMarkup(
    createElement(LocalTimelinePanel, {
      content,
      assets,
      playheadSeconds: 1,
      selectedClipIds,
      onSelectClips: () => undefined,
      onPlayheadChange: () => undefined,
      onMove: async () => undefined,
      onTrim: async () => undefined,
      onSplit: async () => undefined,
      onRemove: async () => undefined,
      onAddTrack: async () => undefined,
      onRenameTrack: async () => undefined,
      onReorderTracks: async () => undefined,
      onRemoveTrack: async () => undefined,
      onLink: async () => undefined,
      onUnlink: async () => undefined,
    }),
  );
}

describe('LocalTimelinePanel three-member link groups', () => {
  it('labels every member from the complete link group rather than a single linkedClipId partner', () => {
    const markup = renderTimeline([]);
    expect(markup).toContain('aria-label="picture.mp4 linked group of 3"');
    expect(markup).toContain('aria-label="sound.wav linked group of 3"');
    expect(markup).toContain('aria-label="broll.mp4 linked group of 3"');
    expect(markup.match(/linked group of 3/g)).toHaveLength(3);
    expect(markup.match(/>Link</g)).toHaveLength(3);
    expect(markup).not.toContain('linked group of 2');
  });

  it('keeps the full group representation when one member is selected', () => {
    const markup = renderTimeline([BROLL_CLIP]);
    expect(markup).toContain('aria-label="picture.mp4 linked group of 3"');
    expect(markup).toContain('aria-label="sound.wav linked group of 3"');
    expect(markup).toContain('aria-label="broll.mp4 linked group of 3"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('>Unlink</button>');
    expect(markup.match(/linked group of 3/g)).toHaveLength(3);
  });
});
