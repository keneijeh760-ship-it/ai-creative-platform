import type { AiModel } from '@prisma/client';
import { loadEnv } from '../config/env';
import { MODEL_CATALOG } from './model-catalog';
import { ModelRegistryService } from './model-registry.service';

const baseEnv = {
  DATABASE_URL: 'postgresql://x/y',
  JWT_ACCESS_SECRET: 'x'.repeat(40),
  SMTP_HOST: 'localhost',
  SMTP_PORT: '1025',
  SMTP_FROM: 'noreply@test',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_PUBLIC_ENDPOINT: 'http://localhost:9000',
  S3_REGION: 'us-east-1',
  S3_BUCKET: 'bucket',
  S3_ACCESS_KEY_ID: 'a',
  S3_SECRET_ACCESS_KEY: 'b',
};

function models(): AiModel[] {
  return MODEL_CATALOG.map((m, i) => ({
    id: `id-${i}`,
    enabled: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...m,
  })) as unknown as AiModel[];
}

function service(overrides: Record<string, string> = {}, extra: Partial<AiModel>[] = []) {
  const env = loadEnv({ ...baseEnv, ...overrides });
  const all = [...models(), ...(extra as AiModel[])];
  const db = { aiModel: { findMany: async () => all } };
  return { svc: new ModelRegistryService(db as never, env), db: db as never };
}

describe('ModelRegistryService.route', () => {
  it('excludes unverified real providers by default and routes AUTO to the mock', async () => {
    const { svc, db } = service({ OPENAI_API_KEY: 'sk-test' });
    const r = await svc.route({ operation: 'TEXT_TO_IMAGE', aspectRatio: '1:1', variations: 2, mode: 'AUTO', modelKey: null, locked: false }, db);
    expect(r.candidates.map((m) => m.key)).toEqual(['mock-image-v1']);
  });

  it('includes unverified providers only when explicitly allowed and configured', async () => {
    const { svc, db } = service({ OPENAI_API_KEY: 'sk-test', ALLOW_UNVERIFIED_MODELS: 'true' });
    const r = await svc.route({ operation: 'TEXT_TO_IMAGE', aspectRatio: '1:1', variations: 1, mode: 'AUTO', modelKey: null, locked: false }, db);
    expect(r.candidates.map((m) => m.key)).toEqual(['openai-image', 'mock-image-v1']);

    const noKey = service({ ALLOW_UNVERIFIED_MODELS: 'true' });
    const r2 = await noKey.svc.route({ operation: 'TEXT_TO_IMAGE', aspectRatio: '1:1', variations: 1, mode: 'AUTO', modelKey: null, locked: false }, noKey.db);
    expect(r2.candidates.map((m) => m.key)).toEqual(['mock-image-v1']);
  });

  it('applies capability filters as hard constraints', async () => {
    const { svc, db } = service({ OPENAI_API_KEY: 'sk-test', ALLOW_UNVERIFIED_MODELS: 'true' });
    const r = await svc.route({ operation: 'TEXT_TO_IMAGE', aspectRatio: '16:9', variations: 1, mode: 'AUTO', modelKey: null, locked: false }, db);
    expect(r.candidates.map((m) => m.key)).toEqual(['mock-image-v1']);
    await expect(
      svc.route({ operation: 'TEXT_TO_IMAGE', aspectRatio: '16:9', variations: 1, mode: 'MANUAL', modelKey: 'openai-image', locked: true }, db),
    ).rejects.toMatchObject({ code: 'NO_COMPATIBLE_MODEL' });
  });

  it('never adds fallbacks to a locked model, but does for an unlocked manual choice', async () => {
    const extra: Partial<AiModel> = { ...models()[0]!, id: 'alt', key: 'mock-image-alt', qualityScore: 0.1 };
    const { svc, db } = service({}, [extra]);
    const locked = await svc.route({ operation: 'TEXT_TO_IMAGE', aspectRatio: '1:1', variations: 1, mode: 'MANUAL', modelKey: 'mock-image-alt', locked: true }, db);
    expect(locked.candidates.map((m) => m.key)).toEqual(['mock-image-alt']);
    const unlocked = await svc.route({ operation: 'TEXT_TO_IMAGE', aspectRatio: '1:1', variations: 1, mode: 'MANUAL', modelKey: 'mock-image-alt', locked: false }, db);
    expect(unlocked.candidates.map((m) => m.key)).toEqual(['mock-image-alt', 'mock-image-v1']);
  });

  it('rejects variation counts above model limits', async () => {
    const { svc, db } = service();
    await expect(
      svc.route({ operation: 'BRIEF_INTERPRETATION', variations: 2, mode: 'AUTO', modelKey: null, locked: false }, db),
    ).rejects.toMatchObject({ code: 'NO_COMPATIBLE_MODEL' });
  });
});

describe('loadEnv', () => {
  it('refuses development credit grants in production', () => {
    expect(() => loadEnv({ ...baseEnv, NODE_ENV: 'production', DEV_CREDIT_GRANT: '10', JWT_ACCESS_SECRET: 'p'.repeat(40) })).toThrow(/DEV_CREDIT_GRANT/);
  });
});
