import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { RationalTime } from '@acp/contracts';
import { LocalProjectContentStore } from './local-project-content';
import { LocalProjectStore } from './local-projects';
import { makeShorts } from './local-shorts';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const TALK = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const SONG = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TITLE = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const at = (seconds: number): RationalTime => ({ numerator: Math.round(seconds * 30_000), denominator: 30_000 });
const value = (time: RationalTime) => time.numerator / time.denominator;

async function setup() {
  const root = await mkdtemp(join(tmpdir(), 'acp-shorts-'));
  const projects = new LocalProjectStore(root);
  await projects.createAt(PROJECT, 'Long talk');
  const contents = new LocalProjectContentStore(projects, root);
  await contents.recordImportedAssets(PROJECT, [
    { id: TALK, kind: 'VIDEO', fileName: 'talk.mp4', mimeType: 'video/mp4', sha256: 'a', durationSeconds: 300, width: 1920, height: 1080 },
    { id: SONG, kind: 'AUDIO', fileName: 'song.mp3', mimeType: 'audio/mpeg', sha256: 'b', durationSeconds: 300, width: null, height: null },
  ]);
  const revision = async () => (await contents.open(PROJECT)).revision;
  await contents.addClip(PROJECT, { assetId: TALK, inPoint: at(10), outPoint: at(110) });
  await contents.addClip(PROJECT, { assetId: TALK, inPoint: at(200), outPoint: at(260) });
  await contents.addClip(PROJECT, { assetId: SONG, trackKind: 'AUDIO', start: at(0), inPoint: at(0), outPoint: at(160) });
  const before = await contents.setVisuals(PROJECT, { baseRevision: await revision(), titles: [{ id: TITLE, startSeconds: 95, durationSeconds: 10, text: 'Look' }] });
  return { projects, contents, before };
}
const parts = [
  { name: 'First', start: 20, end: 50 },
  { name: 'Across the cut', start: 90, end: 120 },
];

describe('new projects from parts of a video', () => {
  it('holds just that part, starting at zero, in a project of its own, and leaves the original alone', async () => {
    const { projects, contents, before } = await setup();
    const media = { copyProject: async () => undefined };
    const made = await makeShorts(PROJECT, { parts, tall: true }, { projects, contents, media });
    assert.deepEqual(await contents.open(PROJECT), before);
    const [first, across] = await Promise.all(made.map((project) => contents.open(project.projectId)));
    const spans = (content: typeof before, kind: string) =>
      content.composition.tracks.filter((track) => track.kind === kind).flatMap((track) => track.clips.map((clip) => [value(clip.start), value(clip.duration), value(clip.inPoint)].map((time) => Math.round(time * 1000) / 1000)));
    assert.deepEqual(spans(first!, 'VIDEO'), [[0, 30, 30]]);
    assert.deepEqual(spans(across!, 'VIDEO'), [[0, 10, 100], [10, 20, 200]]);
    assert.equal(across!.composition.titles![0]!.startSeconds, 5);
    assert.equal(first!.composition.titles?.length ?? 0, 0);
    assert.ok(first!.composition.height > first!.composition.width);
    assert.deepEqual(spans(first!, 'AUDIO').map(([start, length]) => [start, length]), [[0, 30]]);
    // It can be edited on its own right away.
    await contents.setVisuals(made[0]!.projectId, { baseRevision: first!.revision, titles: [] });
  });

  it('makes all of them or none', async () => {
    const { projects, contents } = await setup();
    let calls = 0;
    const media = {
      copyProject: async () => {
        if (++calls === 2) throw new Error('disk full');
      },
    };
    await assert.rejects(makeShorts(PROJECT, { parts, tall: false }, { projects, contents, media }), /disk full/);
    assert.equal((await projects.list()).projects.length, 1);
  });
});
