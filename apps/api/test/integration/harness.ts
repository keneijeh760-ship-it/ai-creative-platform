import { randomUUID } from 'node:crypto';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import type { AuthTokensResponse, CommandEnvelopeInput, CommandType } from '@acp/contracts';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { MailService } from '../../src/identity/mail.service';
import { seedReferenceData } from '../../src/seed';

/** Captures verification tokens instead of sending email. */
export class CapturingMailService {
  readonly tokens = new Map<string, string>();
  async sendVerificationEmail(to: string, _name: string, token: string): Promise<boolean> {
    this.tokens.set(to, token);
    return true;
  }
}

export interface Harness {
  app: INestApplication;
  prisma: PrismaClient;
  mail: CapturingMailService;
  http: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

export async function createHarness(opts: { imports?: Type[] } = {}): Promise<Harness> {
  const mail = new CapturingMailService();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule, ...(opts.imports ?? [])] })
    .overrideProvider(MailService)
    .useValue(mail)
    .compile();
  const app = moduleRef.createNestApplication({ logger: process.env.TEST_LOG_LEVEL ? ['error', 'warn'] : false });
  await app.init();
  const prisma = new PrismaClient();
  await seedReferenceData(prisma);
  return {
    app,
    prisma,
    mail,
    http: () => request(app.getHttpServer()),
    close: async () => {
      await prisma.$disconnect();
      await app.close();
    },
  };
}

export interface TestUser {
  id: string;
  email: string;
  token: string;
  refreshToken: string;
}

export async function registerUser(h: Harness, opts: { verified?: boolean } = {}): Promise<TestUser> {
  const email = `user-${randomUUID().slice(0, 8)}@example.test`;
  const res = await h.http().post('/v1/auth/register').send({ email, password: 'correct horse battery', displayName: 'Test User' });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  const body = res.body as AuthTokensResponse;
  if (opts.verified !== false) {
    const token = h.mail.tokens.get(email);
    await h.http().get(`/v1/auth/verify-email?token=${encodeURIComponent(token ?? '')}`).expect(200);
  }
  return { id: body.user.id, email, token: body.accessToken, refreshToken: body.refreshToken };
}

export const auth = (u: TestUser) => ({ Authorization: `Bearer ${u.token}` });

export async function createProject(h: Harness, u: TestUser, name = 'Test project'): Promise<{ id: string; revision: number }> {
  const res = await h.http().post('/v1/projects').set(auth(u)).send({ name, idempotencyKey: randomUUID() });
  if (res.status !== 201) throw new Error(`create project failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { id: res.body.id, revision: res.body.revision };
}

export async function acquireLease(h: Harness, u: TestUser, projectId: string, sessionId: string = randomUUID()): Promise<string> {
  const res = await h.http().post(`/v1/projects/${projectId}/lease`).set(auth(u)).send({ sessionId });
  if (res.status !== 201) throw new Error(`lease failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.leaseToken;
}

export async function currentRevision(h: Harness, projectId: string): Promise<number> {
  return (await h.prisma.project.findUniqueOrThrow({ where: { id: projectId } })).revision;
}

export function command<T extends CommandType>(
  type: T,
  payload: unknown,
  opts: { expectedRevision: number; leaseToken: string | null; confirmed?: boolean; idempotencyKey?: string },
): CommandEnvelopeInput {
  return {
    type,
    version: 1,
    idempotencyKey: opts.idempotencyKey ?? randomUUID(),
    expectedRevision: opts.expectedRevision,
    leaseToken: opts.leaseToken,
    confirmed: opts.confirmed ?? false,
    payload,
  };
}

export const SAMPLE_BRIEF = {
  text: 'A launch visual for a solar-powered phone charger aimed at students in Lagos. Bright, optimistic, outdoors.',
  audience: 'University students',
  tone: 'Optimistic',
  format: 'Social post',
  aspectRatio: '1:1',
  mustInclude: ['the charger'],
  avoid: ['clutter'],
};
