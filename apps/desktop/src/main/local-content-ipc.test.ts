import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseAddClipInput, parseConfirmFlag, parseLocalAddClipResult, parseLocalAssetId, parseLocalCheckpointResult, parseLocalEditInput, parseLocalHistoryView, parseLocalProjectContentView } from '../shared/local-content-view';
import { parseLocalProjectId } from '../shared/local-project-view';

const ID = '11111111-1111-4111-8111-111111111111';

describe('local content IPC validation', () => {
  it('rejects invalid project ids and payloads', () => {
    assert.throws(() => parseLocalProjectId('../secret'), /Invalid local project id/);
    assert.throws(() => parseAddClipInput(null), /Invalid AddClip payload/);
    assert.throws(() => parseLocalProjectContentView({ schemaVersion: 2 }), /invalid local project content/);
    assert.throws(() => parseLocalAddClipResult({ clipId: ID }), /invalid local project content/);
    assert.throws(() => parseLocalEditInput(null, 'MoveClip'), /Invalid MoveClip payload/);
    assert.throws(() => parseLocalHistoryView({ canUndo: true }), /invalid local history/);
    assert.throws(() => parseLocalCheckpointResult({ id: ID }), /invalid local checkpoint/);
    assert.throws(() => parseLocalAssetId('../secret'), /Invalid local project id/);
    assert.throws(() => parseConfirmFlag('yes'), /Invalid relink confirmation/);
  });
});
