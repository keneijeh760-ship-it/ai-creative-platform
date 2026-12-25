import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { resolve } from 'node:path';

const backupPath = process.argv[2];
if (!backupPath) {
  console.error('Usage: pnpm db:restore -- path/to/backup.sql');
  process.exit(1);
}
const absolute = resolve(backupPath);
const sql = await fs.readFile(absolute, 'utf8');
if (!sql.includes('PostgreSQL database dump') && !sql.includes('CREATE TABLE')) {
  console.error('Refusing restore: file does not look like a pg_dump SQL backup.');
  process.exit(1);
}

const url = process.env.DATABASE_URL ?? 'postgresql://creative:creative_local_only@localhost:15432/creative_platform?schema=public';
const parsed = new URL(url.replace(/^postgresql:/, 'http:'));
const user = decodeURIComponent(parsed.username);
const database = parsed.pathname.replace(/^\//, '').split('?')[0];

console.log(`Restoring ${absolute} into ${database} (destructive for that database).`);
execFileSync(
  'docker',
  [
    'compose',
    '-f',
    'infra/local/docker-compose.yml',
    'exec',
    '-T',
    'postgres',
    'psql',
    '-U',
    user,
    '-d',
    database,
    '-v',
    'ON_ERROR_STOP=1',
  ],
  { input: sql, stdio: ['pipe', 'inherit', 'inherit'] },
);
console.log('Restore finished. Run `pnpm --filter @acp/api db:deploy` and `pnpm smoke`.');
