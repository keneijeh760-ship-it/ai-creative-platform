const { execSync } = require('node:child_process');
const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { testDatabaseUrl } = require('./test-db-url');

const WORKFLOW_BUNDLE_PATH = join(__dirname, '..', '..', '.test-cache', 'workflow-bundle.js');

module.exports = async function globalSetup() {
  const url = testDatabaseUrl();
  execSync('pnpm exec prisma migrate deploy', {
    cwd: join(__dirname, '..', '..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'inherit',
  });

  // Temporal's bundler uses dynamic import(), which Jest's VM sandbox does not support, so bundle here in plain Node.
  const { bundleWorkflowCode } = require('@temporalio/worker');
  const { code } = await bundleWorkflowCode({
    workflowsPath: require.resolve('../../src/temporal/workflows/index.ts'),
    logger: { log() {}, trace() {}, debug() {}, info() {}, warn() {}, error: console.error },
  });
  mkdirSync(join(WORKFLOW_BUNDLE_PATH, '..'), { recursive: true });
  writeFileSync(WORKFLOW_BUNDLE_PATH, code);
};

module.exports.WORKFLOW_BUNDLE_PATH = WORKFLOW_BUNDLE_PATH;
