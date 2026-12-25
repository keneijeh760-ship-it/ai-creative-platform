import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseLocalProjectId, parseLocalProjectList, parseLocalProjectName, parseLocalProjectView } from '../shared/local-project-view';

const ID = '11111111-1111-4111-8111-111111111111';

describe('local project IPC validation', () => {
  it('rejects invalid create and get inputs', () => {
    assert.throws(() => parseLocalProjectName(''), /required/);
    assert.throws(() => parseLocalProjectName(null), /required/);
    assert.throws(() => parseLocalProjectId('../Projects'), /Invalid local project id/);
    assert.throws(() => parseLocalProjectId('C:\\\\Users\\\\me'), /Invalid local project id/);
    assert.equal(parseLocalProjectId(ID.toUpperCase()), ID);
    assert.equal(parseLocalProjectName('  Cut  '), 'Cut');
  });

  it('rejects returned projects that include filesystem paths or unexpected shapes', () => {
    assert.throws(
      () =>
        parseLocalProjectView({
          schemaVersion: 1,
          projectId: ID,
          name: 'Cut',
          createdAt: '2026-12-21T00:00:00.000Z',
          updatedAt: '2026-12-21T00:00:00.000Z',
          path: 'C:\\\\secret',
        }),
      /invalid local project/,
    );
    const view = parseLocalProjectView({
      schemaVersion: 1,
      projectId: ID,
      name: 'Cut',
      createdAt: '2026-12-21T00:00:00.000Z',
      updatedAt: '2026-12-21T00:00:00.000Z',
    });
    assert.deepEqual(Object.keys(view).sort(), ['createdAt', 'name', 'projectId', 'schemaVersion', 'updatedAt']);
    assert.throws(() => parseLocalProjectList({ projects: [], issues: [{ projectId: ID, reason: 'deleted', message: 'no' }] }), /invalid local project list/);
  });
});
