import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = join(process.cwd(), 'tmp', 'backups');
await fs.mkdir(outDir, { recursive: true });
const outFile = join(outDir, `creative_platform-${stamp}.sql`);

const url = process.env.DATABASE_URL ?? 'postgresql://creative:creative_local_only@localhost:15432/creative_platform?schema=public';
const parsed = new URL(url.replace(/^postgresql:/, 'http:'));
const user = decodeURIComponent(parsed.username);
const database = parsed.pathname.replace(/^\//, '').split('?')[0];

const dump = execFileSync(
  'docker',
  [
    'compose',
    '-f',
    'infra/local/docker-compose.yml',
    'exec',
    '-T',
    'postgres',
    'pg_dump',
    '-U',
    user,
    '-d',
    database,
    '--no-owner',
    '--no-acl',
  ],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);

await fs.writeFile(outFile, dump, 'utf8');
console.log(`Backup written: ${outFile}`);
