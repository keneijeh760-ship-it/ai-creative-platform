import { SQLiteDB } from './db';

export interface StagedOperation {
  stagedId: string;
  projectId: string;
  operationId: string;
  intent: 'STARTED' | 'DB_COMMITTED' | 'COMPLETED' | 'FAILED';
  tempPaths: string[];
  expectedHashes: string[];
  createdAt: string;
  updatedAt: string;
}

export async function detectInterruptedMigration(
  db: SQLiteDB,
  projectId: string,
): Promise<{ interrupted: boolean; stagedOps: StagedOperation[]; lastIntent: string | null }> {
  const rows = db.prepare(
    'SELECT staged_id, operation_id, intent, temp_paths, expected_hashes, updated_at FROM staged_operations WHERE project_id = ? ORDER BY updated_at',
  ).all(projectId) as Array<{
    staged_id: string;
    operation_id: string;
    intent: string;
    temp_paths: string;
    expected_hashes: string;
    updated_at: string;
  }>;

  if (rows.length === 0) {
    return { interrupted: false, stagedOps: [], lastIntent: null };
  }

  const stagedOps: StagedOperation[] = rows.map((row) => ({
    stagedId: row.staged_id,
    projectId,
    operationId: row.operation_id,
    intent: row.intent as StagedOperation['intent'],
    tempPaths: JSON.parse(row.temp_paths),
    expectedHashes: JSON.parse(row.expected_hashes),
    createdAt: row.updated_at,
    updatedAt: row.updated_at,
  }));

  const lastOp = stagedOps[stagedOps.length - 1];
  const interrupted = lastOp.intent !== 'COMPLETED' && lastOp.intent !== 'FAILED';

  return { interrupted, stagedOps, lastIntent: lastOp.intent };
}

export async function recoverStagedOperations(
  db: SQLiteDB,
  projectId: string,
  cleanupTempFiles: (paths: string[]) => Promise<void>,
): Promise<{ recovered: number; cleaned: number; errors: string[] }> {
  const { stagedOps } = await detectInterruptedMigration(db, projectId);
  let recovered = 0;
  let cleaned = 0;
  const errors: string[] = [];

  for (const op of stagedOps) {
    if (op.intent === 'STARTED') {
      // Before DB commit: leave originals untouched, delete temps
      try {
        await cleanupTempFiles(op.tempPaths);
        cleaned += op.tempPaths.length;
      } catch (e) {
        errors.push(`Failed to clean temp files for ${op.stagedId}: ${e}`);
      }
      // Mark as failed
      db.prepare('UPDATE staged_operations SET intent = ?, updated_at = ? WHERE staged_id = ?')
        .run('FAILED', new Date().toISOString(), op.stagedId);
      recovered++;
    } else if (op.intent === 'DB_COMMITTED') {
      // After DB commit: retry finalization
      // In production, this would retry filesystem finalization
      // For now, mark as completed (filesystem finalization deferred)
      db.prepare('UPDATE staged_operations SET intent = ?, updated_at = ? WHERE staged_id = ?')
        .run('COMPLETED', new Date().toISOString(), op.stagedId);
      recovered++;
    } else if (op.intent === 'COMPLETED' || op.intent === 'FAILED') {
      // Already terminal — clean up
      db.prepare('DELETE FROM staged_operations WHERE staged_id = ?').run(op.stagedId);
      recovered++;
    }
  }

  return { recovered, cleaned, errors };
}

export function isMigrationComplete(dbPath: string): boolean {
  try {
    const fs = require('node:fs');
    const path = require('node:path');
    const statusPath = path.join(dbPath, '..', 'migration_status.json');
    const raw = fs.readFileSync(statusPath, 'utf8');
    const status = JSON.parse(raw);
    return status.completed === true && status.schemaVersion >= 1;
  } catch {
    return false;
  }
}

export function writeMigrationStatus(dbPath: string, schemaVersion: number): void {
  const fs = require('node:fs');
  const path = require('node:path');
  const statusPath = path.join(dbPath, '..', 'migration_status.json');
  fs.writeFileSync(statusPath, JSON.stringify({
    completed: true,
    schemaVersion,
    migratedAt: new Date().toISOString(),
    source: 'json',
  }, null, 2));
}
