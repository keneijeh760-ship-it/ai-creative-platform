import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

const bool = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().positive().default(4000),
    API_PUBLIC_URL: z.url().default('http://localhost:4000'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    CORS_ORIGINS: z.string().default('http://localhost:5173,app://acp'),

    DATABASE_URL: z.string().min(1),
    TEMPORAL_ADDRESS: z.string().min(1).default('localhost:57233'),
    TEMPORAL_NAMESPACE: z.string().min(1).default('default'),
    /** Task queues are configurable so tests and parallel environments never steal each other's work. */
    TEMPORAL_CONTROL_TASK_QUEUE: z.string().min(1).default('control-plane'),
    TEMPORAL_AI_TASK_QUEUE: z.string().min(1).default('ai-python'),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).default(20),

    SMTP_HOST: z.string().min(1),
    SMTP_PORT: z.coerce.number().int().positive(),
    SMTP_FROM: z.string().min(3),

    S3_ENDPOINT: z.url(),
    S3_PUBLIC_ENDPOINT: z.url(),
    S3_REGION: z.string().min(1),
    S3_BUCKET: z.string().min(3),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    S3_FORCE_PATH_STYLE: bool,
    S3_AUTO_CREATE_BUCKET: bool,
    DOWNLOAD_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),

    DEV_CREDIT_GRANT: z.coerce.number().int().min(0).default(0),
    OPENAI_API_KEY: z.string().optional().default(''),
    /** Unverified real-provider adapters stay unavailable unless explicitly allowed. */
    ALLOW_UNVERIFIED_MODELS: bool,

    OUTBOX_POLL_INTERVAL_MS: z.coerce.number().int().min(100).default(1000),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.DEV_CREDIT_GRANT > 0) {
      ctx.addIssue({ code: 'custom', path: ['DEV_CREDIT_GRANT'], message: 'DEV_CREDIT_GRANT must be 0 in production' });
    }
    if (env.NODE_ENV === 'production' && env.ALLOW_UNVERIFIED_MODELS) {
      ctx.addIssue({ code: 'custom', path: ['ALLOW_UNVERIFIED_MODELS'], message: 'Unverified models cannot be enabled in production' });
    }
    if (env.NODE_ENV === 'production' && env.JWT_ACCESS_SECRET.startsWith('local-dev-only')) {
      ctx.addIssue({ code: 'custom', path: ['JWT_ACCESS_SECRET'], message: 'Use a real secret in production' });
    }
  });

export type Env = z.infer<typeof EnvSchema>;

export const ENV = Symbol('ENV');

let cached: Env | null = null;

/** Loads `.env` from the repository root (if present) and validates the environment. Fails fast on invalid config. */
export function loadEnv(overrides: Record<string, string | undefined> = {}): Env {
  if (cached && Object.keys(overrides).length === 0) return cached;
  const rootEnv = resolve(__dirname, '..', '..', '..', '..', '.env');
  if (existsSync(rootEnv)) loadDotenv({ path: rootEnv, quiet: true });
  const parsed = EnvSchema.safeParse({ ...process.env, ...overrides });
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n  ');
    throw new Error(`Invalid environment configuration:\n  ${issues}`);
  }
  if (Object.keys(overrides).length === 0) cached = parsed.data;
  return parsed.data;
}
