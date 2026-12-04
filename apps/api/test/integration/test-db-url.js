const { existsSync } = require('node:fs');
const { join } = require('node:path');

/** Integration tests use a dedicated `<db>_test` database next to the development database. */
function testDatabaseUrl() {
  const rootEnv = join(__dirname, '..', '..', '..', '..', '.env');
  if (existsSync(rootEnv)) require('dotenv').config({ path: rootEnv, quiet: true });
  const base = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!base) throw new Error('DATABASE_URL is required for integration tests');
  if (process.env.TEST_DATABASE_URL) return base;
  const url = new URL(base);
  url.pathname = url.pathname.replace(/\/?$/, '').replace(/(_test)?$/, '_test');
  return url.toString();
}

module.exports = { testDatabaseUrl };
