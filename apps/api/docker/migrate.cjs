// Applies the waiting database migrations, then exits. Run it before starting a new version of the API.
const { spawnSync } = require('node:child_process');
const { dirname, join } = require('node:path');

// Prisma's command line tool arrives as a dependency of @prisma/client, so it is not in the top level of node_modules.
const client = require.resolve('@prisma/client/package.json');
const cli = join(dirname(require.resolve('prisma/package.json', { paths: [client] })), 'build/index.js');
const args = process.argv.length > 2 ? process.argv.slice(2) : ['migrate', 'deploy'];
const { status } = spawnSync(process.execPath, [cli, ...args, '--schema', join(__dirname, '../prisma/schema.prisma')], { stdio: 'inherit' });
process.exit(status ?? 1);
