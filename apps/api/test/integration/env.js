const { testDatabaseUrl } = require('./test-db-url');

process.env.DATABASE_URL = testDatabaseUrl();
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = process.env.TEST_LOG_LEVEL ?? 'silent';
process.env.DEV_CREDIT_GRANT = '20';
process.env.AUTH_RATE_LIMIT_PER_MINUTE = '10000';
process.env.ALLOW_UNVERIFIED_MODELS = 'false';
process.env.OPENAI_API_KEY = '';
