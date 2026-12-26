import { execFileSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = join(root, 'tmp', 'diagnostics', stamp);
await fs.mkdir(outDir, { recursive: true });

function redact(text) {
  return String(text)
    .replace(/[A-Za-z]:\\[^\s"']+/g, '[REDACTED_PATH]')
    .replace(/\/(?:Users|home)\/[^\s"']+/g, '[REDACTED_PATH]')
    .replace(/(API_KEY|TOKEN|PASSWORD|SECRET|DATABASE_URL)=([^\s]+)/gi, '$1=[REDACTED]');
}

function safe(command, args) {
  try {
    return redact(execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  } catch (error) {
    return redact(error?.stderr?.toString() || error?.message || String(error));
  }
}

const report = {
  createdAt: new Date().toISOString(),
  platform: process.platform,
  arch: process.arch,
  node: process.version,
  pnpm: safe('pnpm', ['--version']).trim(),
  ffmpeg: safe('ffmpeg', ['-version']).split('\n').slice(0, 3).join('\n'),
  ffprobe: safe('ffprobe', ['-version']).split('\n').slice(0, 2).join('\n'),
  docker: safe('docker', ['version', '--format', '{{.Server.Version}}']).trim(),
  gitHead: safe('git', ['rev-parse', '--short', 'HEAD']).trim(),
  envFlags: {
    ACP_LOCAL_DIRECTOR_MODE: process.env.ACP_LOCAL_DIRECTOR_MODE ?? null,
    ACP_HW_ENCODE: process.env.ACP_HW_ENCODE ?? null,
    CI: process.env.CI ?? null,
    hasGatewayKey: Boolean(process.env.OPENROUTER_API_KEY || process.env.AI_GATEWAY_API_KEY),
    hasOpenAiKey: Boolean(process.env.OPENAI_API_KEY),
  },
};

await fs.writeFile(join(outDir, 'report.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
await fs.writeFile(
  join(outDir, 'compose-ps.txt'),
  `${safe('docker', ['compose', '-f', 'infra/local/docker-compose.yml', 'ps'])}\n`,
  'utf8',
);

console.log(`Diagnostics bundle (redacted): ${outDir}`);
console.log('Zip that folder for support. Secrets and absolute media paths are redacted.');
