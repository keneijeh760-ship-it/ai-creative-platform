import { execFileSync } from 'node:child_process';

const composeArgs = ['compose', '-f', 'infra/local/docker-compose.yml'];

function runDocker(args, failureMessage) {
  try {
    return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    const detail = error?.stderr?.toString().trim();
    throw new Error(`${failureMessage}${detail ? `\n${detail}` : ''}`);
  }
}

runDocker(['info'], 'Docker Desktop is not running. Start it, then retry `pnpm services:up`.');

const config = JSON.parse(
  runDocker(
    [...composeArgs, 'config', '--format', 'json'],
    'Could not validate infra/local/docker-compose.yml.',
  ),
);

const publishedPorts = Object.entries(config.services ?? {}).flatMap(([service, definition]) =>
  (definition.ports ?? []).map((port) => ({
    service,
    published: Number(port.published),
  })),
);

const invalid = publishedPorts.filter(
  ({ published }) => !Number.isInteger(published) || published <= 0 || published >= 49_152,
);

if (invalid.length > 0) {
  const list = invalid.map(({ service, published }) => `${service}:${published}`).join(', ');
  throw new Error(
    `Local dependency ports must be fixed ports below the Windows dynamic range (49152+): ${list}`,
  );
}

console.log(
  `Local infrastructure preflight passed (${publishedPorts.map(({ published }) => published).join(', ')}).`,
);
