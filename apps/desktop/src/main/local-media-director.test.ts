import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coveredFiles } from './local-media-director';
import type { LocalProjectContent } from './local-project-content';

const project = (...clips: { assetId: string; effects: unknown }[]) =>
  ({ composition: { tracks: [{ clips: clips.slice(0, 1) }, { clips: clips.slice(1) }] } }) as unknown as LocalProjectContent;

test('a file with a cover counts, together with the file its faces were searched in', () => {
  const hide = { style: 'blur', assetId: 'original', covers: [] };
  const content = project({ assetId: 'plain', effects: null }, { assetId: 'reversed-copy', effects: { hide } }, { assetId: 'speeded', effects: { speed: 2 } });
  assert.deepEqual([...coveredFiles(content)].sort(), ['original', 'reversed-copy']);
});

test('nothing is held back without covers', () => {
  assert.equal(coveredFiles(project({ assetId: 'plain', effects: null })).size, 0);
});
