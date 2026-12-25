import assert from 'node:assert/strict';
import { mkdtemp, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { cleanIpcErrorMessage } from '../shared/ipc-error';
import {
  assertIpcUuid,
  parseEditRange,
  parseInstruction,
  parseRenderComposition,
  userFacingError,
} from './ipc-validation';
import { emptyContent } from './local-project-content';
import { LocalProjectError, LocalProjectStore } from './local-projects';

const ID = '11111111-1111-4111-8111-111111111111';

describe('IPC input validation', () => {
  it('refuses ids that could become a path', () => {
    assert.equal(assertIpcUuid(ID, 'bad'), ID);
    for (const id of ['../../../secret', `${ID}/..`, '', null])
      assert.throws(() => assertIpcUuid(id, 'bad'), /bad/);
  });

  it('checks the edit range and instruction', () => {
    assert.equal(parseEditRange(null), null);
    assert.deepEqual(parseEditRange({ playheadSeconds: 1, selectedClipId: ID, extra: true }), {
      playheadSeconds: 1,
      selectedClipId: ID,
    });
    for (const range of [
      {},
      { playheadSeconds: Number.NaN },
      { playheadSeconds: -1 },
      { playheadSeconds: 0, selectionStartSeconds: 4, selectionEndSeconds: 2 },
      'x',
    ]) {
      assert.throws(() => parseEditRange(range), /Invalid edit range/);
    }
    assert.equal(parseInstruction('  cut  '), 'cut');
    assert.throws(() => parseInstruction(' '), /Describe/);
    assert.throws(() => parseInstruction('x'.repeat(2001)), /2000/);
  });

  it('accepts real compositions and refuses malformed ones before they reach FFmpeg', () => {
    const { composition } = emptyContent(ID);
    const clip = {
      id: ID,
      trackId: ID,
      assetId: ID,
      linkedClipId: null,
      sortIndex: 0,
      label: null,
      effects: null,
      outPoint: null,
      start: { numerator: 0, denominator: 1 },
      duration: { numerator: 1, denominator: 1 },
      inPoint: { numerator: 0, denominator: 1 },
    };
    const withClip = (patch: object) => ({
      ...composition,
      tracks: [{ ...composition.tracks[0]!, clips: [{ ...clip, ...patch }] }],
    });
    assert.deepEqual(parseRenderComposition(composition), composition);
    assert.deepEqual(parseRenderComposition(withClip({})), withClip({}));
    for (const bad of [
      null,
      {},
      { ...composition, width: '1920;x' },
      { ...composition, frameRate: { numerator: 0, denominator: 1 } },
      withClip({ duration: { numerator: 0, denominator: 1 } }),
      withClip({ effects: { audio: { gainDb: 99 } } }),
    ]) {
      assert.throws(() => parseRenderComposition(bad), /^Error: Invalid composition snapshot$/);
    }
  });

  it('turns failures into plain messages without paths or IPC prefixes', () => {
    assert.equal(
      userFacingError(new LocalProjectError('That track is locked', 'INVALID_INPUT')).message,
      'That track is locked',
    );
    const denied = Object.assign(
      new Error("EPERM: operation not permitted, open 'C:\\Users\\Ann Lee\\x.json'"),
      { code: 'EPERM' },
    );
    assert.doesNotMatch(userFacingError(denied).message, /Users|EPERM/);
    assert.doesNotMatch(userFacingError(new Error('ffmpeg failed: D:\\clips\\a.mp4')).message, /clips/);
    assert.equal(userFacingError(new Error('Edit request cancelled')).message, 'Edit request cancelled');
    assert.equal(
      cleanIpcErrorMessage("Error invoking remote method 'acp:x': Error: That track is locked"),
      'That track is locked',
    );
    assert.equal(cleanIpcErrorMessage("Error invoking remote method 'acp:x': TypeError: nope"), 'nope');
  });

  it('dates a project by its last timeline edit in the project list', async () => {
    const root = await mkdtemp(join(tmpdir(), 'acp-list-'));
    const store = new LocalProjectStore(root);
    const older = await store.create('Older');
    await store.create('Newer');
    const contentPath = join(root, older.projectId, 'content.json');
    await writeFile(contentPath, '{}');
    const edited = new Date(Date.now() + 60_000);
    await utimes(contentPath, edited, edited);
    assert.equal((await store.list()).projects[0]?.name, 'Older');
  });
});
