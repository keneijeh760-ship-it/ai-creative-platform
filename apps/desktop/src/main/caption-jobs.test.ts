import assert from 'node:assert/strict';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import type { CaptionJobInput, CaptionJobView } from '@acp/ui';
import { parseCaptionId, parseCaptionJobInput, parseRecording, parseSrt } from '../shared/caption-ipc';
import { CaptionJobs } from './caption-jobs';
import { type LocalProjectContent, LocalProjectContentStore } from './local-project-content';
import { LocalProjectStore } from './local-projects';

const PROJECT = '11111111-1111-4111-8111-111111111111';
const TALK = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const QUIET = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PHOTO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const word = (text: string, startSeconds: number, endSeconds: number) => ({ text, startSeconds, endSeconds });
const WORDS = [word('Save', 1, 1.5), word('data.', 1.5, 2), word('Every', 5, 5.5), word('day.', 5.5, 6)];
const at = (seconds: number) => ({ numerator: seconds, denominator: 1 });
const ALL: CaptionJobInput = { clipIds: null, preset: 'clean_lower' };
type Listen = (assetId: string, opts: { signal?: AbortSignal; onProgress?: (fraction: number) => void }) => Promise<typeof WORDS>;

async function setup(listen: Listen = async (id) => (id === TALK ? WORDS : []), ready = true) {
  const root = await mkdtemp(join(tmpdir(), 'acp-captions-'));
  const projects = new LocalProjectStore(root);
  await projects.createAt(PROJECT, 'Talk');
  const content = new LocalProjectContentStore(projects, root);
  const asset = (id: string, kind: 'VIDEO' | 'IMAGE', fileName: string) => ({ id, kind, fileName, mimeType: 'x/y', sha256: id, durationSeconds: 10, width: 640, height: 360 });
  await content.recordImportedAssets(PROJECT, [asset(TALK, 'VIDEO', 'talk.mp4'), asset(QUIET, 'VIDEO', 'quiet.mp4'), asset(PHOTO, 'IMAGE', 'photo.png')]);
  const heard: string[] = [];
  const jobs = new CaptionJobs({
    content,
    media: { getTranscript: (_projectId, assetId, opts = {}) => (heard.push(assetId), listen(assetId, opts)) },
    isReady: async () => ({ ready }),
  });
  const add = async (assetId: string, start: number, inPoint: number, duration: number) =>
    (await content.addClip(PROJECT, { assetId, start: at(start), inPoint: at(inPoint), duration: at(duration) })).clipId;
  const finish = async (id: string): Promise<CaptionJobView> => {
    for (;;) {
      const view = jobs.get(id)!;
      if (view.status !== 'RUNNING') return view;
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
  };
  const make = async (input: CaptionJobInput = ALL) => finish((await jobs.start(PROJECT, input)).id);
  return { content, jobs, heard, add, make, finish };
}

const captionsOf = (content: LocalProjectContent, id: string) =>
  content.composition.tracks.flatMap((track) => track.clips).find((clip) => clip.id === id)!.effects?.captions;

describe('making captions from speech', () => {
  it('captions every clip as one undo step and listens to each file once', async () => {
    const { content, heard, add, make } = await setup();
    const first = await add(TALK, 0, 0, 4);
    const second = await add(TALK, 4, 4, 4);
    await add(QUIET, 8, 0, 2);
    await add(PHOTO, 10, 0, 2);
    const { undoCount } = await content.history(PROJECT);
    const done = await make();
    assert.deepEqual([done.status, done.progress, done.captions, done.clips, done.error], ['SUCCEEDED', 100, 2, 2, null]);
    assert.deepEqual(heard.sort(), [TALK, QUIET]);
    const after = await content.open(PROJECT);
    assert.deepEqual(captionsOf(after, first)?.cues.map((cue) => [cue.text, cue.startSeconds]), [['Save data.', 1]]);
    assert.deepEqual(captionsOf(after, second)?.cues.map((cue) => [cue.text, cue.startSeconds]), [['Every day.', 1]]);
    assert.equal(captionsOf(after, first)?.preset, 'clean_lower');
    assert.equal((await content.history(PROJECT)).undoCount, undoCount + 1);
    assert.equal(captionsOf(await content.undo(PROJECT), second), undefined);
  });

  it('captions only the selected clip', async () => {
    const { content, heard, add, make } = await setup();
    const first = await add(TALK, 0, 0, 4);
    const second = await add(TALK, 4, 4, 4);
    await add(QUIET, 8, 0, 2);
    assert.equal((await make({ clipIds: [second], preset: 'hormozi_pop' })).clips, 1);
    assert.deepEqual(heard, [TALK]);
    assert.equal(captionsOf(await content.open(PROJECT), first), undefined);
  });

  it('times the captions to the clips as they are when it finishes', async () => {
    let release!: () => void;
    const { content, jobs, add, finish } = await setup(() => new Promise((done) => (release = () => done(WORDS))));
    const clipId = await add(TALK, 0, 0, 4);
    const { id } = await jobs.start(PROJECT, ALL);
    while (!release) await new Promise((resolve) => setTimeout(resolve, 5));
    await content.trimClip(PROJECT, { clipId, start: at(1), inPoint: at(1), duration: at(3) });
    release();
    assert.equal((await finish(id)).status, 'SUCCEEDED');
    assert.equal(captionsOf(await content.open(PROJECT), clipId)?.cues[0]?.startSeconds, 0);
  });

  it('shows progress, refuses a second run, and changes nothing when it is cancelled', async () => {
    const { content, jobs, add, finish } = await setup(
      (_id, { signal, onProgress }) =>
        new Promise((_, reject) => {
          onProgress?.(0.5);
          signal?.addEventListener('abort', () => reject(new Error('Cancelled')));
        }),
    );
    await add(TALK, 0, 0, 4);
    const { revision } = await content.open(PROJECT);
    const { id } = await jobs.start(PROJECT, ALL);
    while (!jobs.get(id)!.progress) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.deepEqual([jobs.get(id)!.progress, jobs.get(id)!.fileName], [50, 'talk.mp4']);
    await assert.rejects(() => jobs.start(PROJECT, ALL), /already being made/);
    jobs.cancel(id);
    assert.deepEqual([(await finish(id)).status, jobs.get(id)!.error], ['CANCELLED', null]);
    assert.equal((await content.open(PROJECT)).revision, revision);
    assert.equal((await jobs.start(PROJECT, ALL)).status, 'RUNNING');
  });

  it('says plainly why there are no captions', async () => {
    const missing = await setup(undefined, false);
    await missing.add(TALK, 0, 0, 4);
    assert.match((await missing.make()).error!, /not set up on this computer/);
    assert.deepEqual(missing.heard, []);

    const app = await setup();
    assert.match((await app.make()).error!, /no video clips/);
    await app.add(QUIET, 0, 0, 2);
    const { revision, composition } = await app.content.open(PROJECT);
    const silent = await app.make();
    assert.deepEqual([silent.status, silent.captions], ['SUCCEEDED', 0]);
    assert.equal((await app.content.open(PROJECT)).revision, revision);
    await app.content.setTrackState(PROJECT, { trackId: composition.tracks.find((track) => track.kind === 'VIDEO')!.id, locked: true });
    assert.match((await app.make()).error!, /locked/);
  });

  it('checks what the window sends', () => {
    assert.throws(() => parseCaptionId('../x'), /Invalid caption request/);
    for (const input of [null, {}, { clipIds: null, preset: 'other' }, { clipIds: [], preset: 'clean_lower' }, { clipIds: ['x'], preset: 'clean_lower' }])
      assert.throws(() => parseCaptionJobInput(input), /Invalid caption request/);
    assert.deepEqual(parseCaptionJobInput({ ...ALL, more: 1 }), ALL);
    const recording = new Uint8Array(200);
    assert.throws(() => parseRecording(recording), /Invalid caption request/);
    recording.set([0x1a, 0x45, 0xdf, 0xa3]);
    assert.equal(parseRecording(recording), recording);
    for (const wrong of [null, 'text', recording.slice(0, 50), new Uint8Array(5_000_000).fill(0x1a)]) assert.throws(() => parseRecording(wrong), /Invalid caption request/);
    assert.throws(() => parseSrt(' '), /Invalid caption request/);
  });
});
