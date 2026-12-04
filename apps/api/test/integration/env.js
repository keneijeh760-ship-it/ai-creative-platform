const { testDatabaseUrl } = require('./test-db-url');

process.env.DATABASE_URL = testDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = process.env.TEST_LOG_LEVEL ?? 'silent';
process.env.DEV_CREDIT_GRANT = '20';
process.env.AUTH_RATE_LIMIT_PER_MINUTE = '10000';
process.env.ALLOW_UNVERIFIED_MODELS = 'false';
process.env.OPENAI_API_KEY = '';
// Unique per test file so tests never pick up tasks from a running dev worker (or vice versa).
const suffix = `${process.pid}-${Date.now()}`;
process.env.TEMPORAL_CONTROL_TASK_QUEUE = `it-control-${suffix}`;
process.env.TEMPORAL_AI_TASK_QUEUE = `it-ai-${suffix}`;
