const { execSync } = require('node:child_process');
const { join } = require('node:path');
const { testDatabaseUrl } = require('./test-db-url');

module.exports = async function globalSetup() {
  const url = testDatabaseUrl();
  execSync('pnpm exec prisma migrate deploy', {
    cwd: join(__dirname, '..', '..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });
};
