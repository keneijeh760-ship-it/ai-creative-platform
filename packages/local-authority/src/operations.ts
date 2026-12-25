import { SQLiteDB } from './db';
import { randomUUID } from 'node:crypto';

export { recordStagedOperation, getStagedOperations, cleanupStagedOperation } from './migrate';

export async function createBackup(projectDir: string, backupDir: string): Promise<string> {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = path.join(backupDir, `backup-${timestamp}`);
  await fs.mkdir(dest, { recursive: true });
  // Copy all files in projectDir to dest
  const entries = await fs.readdir(projectDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(projectDir, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await fs.cp(srcPath, destPath, { recursive: true });
    } else {
      await fs.copyFile(srcPath, destPath);
    }
  }
  return dest;
}

export function validateJSONSchemaVersion(version: number): boolean {
  return version === 1;
}

export function validateUUID(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
