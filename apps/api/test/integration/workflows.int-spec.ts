import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { GenerateImageActivityInput, GenerateImageActivityOutput, InterpretBriefActivityInput, InterpretBriefActivityOutput } from '@acp/contracts';
import type { Client } from '@temporalio/client';
import { ApplicationFailure } from '@temporalio/common';
import { DefaultLogger, NativeConnection, Runtime, Worker } from '@temporalio/worker';
import { StorageService } from '../../src/assets/storage.service';
import { loadEnv } from '../../src/config/env';
import { ControlPlaneActivitiesService } from '../../src/temporal/control-plane.activities';
import { OutboxDispatcher, TEMPORAL_CLIENT } from '../../src/temporal/outbox-dispatcher.service';
import { TemporalModule } from '../../src/temporal/temporal.module';
import { acquireLease, auth, command, createHarness, createProject, type Harness, registerUser, SAMPLE_BRIEF, type TestUser } from './harness';

/**
 * Runs the real TypeScript workflows and control-plane activities against the local Temporal server. The Python
 * activities are replaced by in-process fakes on the AI task queue, so failures can be injected deterministically.
 * The Python side has its own contract and activity tests.
 */
type ImageBehaviour = 'ok' | 'ContentPolicy' | 'ProviderUnavailable' | 'slow';

const fakeAi = {
  interpret: 'ok' as 'ok' | 'invalid' | 'ContentPolicy',
  image: new Map<string, ImageBehaviour>(),
  imageCalls: [] as GenerateImageActivityInput[],
};

const activities = {
  async interpret_brief(input: InterpretBriefActivityInput): Promise<InterpretBriefActivityOutput> {
    if (fakeAi.interpret === 'ContentPolicy') throw ApplicationFailure.create({ type: 'ContentPolicy', message: 'blocked', nonRetryable: true });
    const output: InterpretBriefActivityOutput = {
      provider: input.provider,
      modelKey: input.modelKey,
      isMock: true,
      providerRequestId: null,
      interpretation: {
        summary: 'A bright outdoor launch visual.',
        objective: 'Launch the charger',
        audience: input.brief.audience ?? '',
        tone: ['optimistic'],
        keyElements: ['the charger'],
        constraints: input.brief.avoid.map((a) => `Avoid ${a}`),
        openQuestions: [],
      },
      directions: Array.from({ length: input.directionCount }, (_, i) => ({
        title: `Direction ${i + 1}`,
        summary: 'Summary',
        visualStyle: 'Graphic',
        mood: 'Upbeat',
        palette: ['#FFAA00'],
        composition: 'Centered',
        promptSeed: `Prompt seed ${i + 1}`,
        rationaleSummary: 'Because the brief asks for optimism.',
      })),
      usage: { inputTokens: null, outputTokens: null, providerCostMicros: null, currency: null },
    };
    // Simulates a provider returning something that violates the contract.
    if (fakeAi.interpret === 'invalid') return { ...output, directions: [] };
    return output;
  },

  async generate_image(input: GenerateImageActivityInput): Promise<GenerateImageActivityOutput> {
    fakeAi.imageCalls.push(input);
    const behaviour = fakeAi.image.get(`${input.modelKey}:${input.variationIndex}`) ?? fakeAi.image.get(input.modelKey) ?? 'ok';
    if (behaviour === 'ContentPolicy') throw ApplicationFailure.create({ type: 'ContentPolicy', message: 'blocked', nonRetryable: true });
    if (behaviour === 'ProviderUnavailable') throw ApplicationFailure.create({ type: 'ProviderUnavailable', message: 'down', nonRetryable: true });
    if (behaviour === 'slow') await new Promise((r) => setTimeout(r, 1500));
    const bytes = Buffer.from(`${input.generationId}:${input.variationIndex}`);
    return {
      provider: input.provider,
      modelKey: input.modelKey,
      isMock: true,
      providerRequestId: null,
      objectKey: input.storage.objectKey,
      mimeType: 'image/png',
      sizeBytes: bytes.length,
      width: input.width,
      height: input.height,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      revisedPrompt: null,
      usage: { inputTokens: null, outputTokens: null, providerCostMicros: null, currency: null },
    };
  },
};

async function waitFor<T>(what: string, fn: () => Promise<T | null | undefined | false>, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 200));
  }
}

describe('Temporal workflows: interpretation and generation', () => {
  let h: Harness;
  let connection: NativeConnection;
  let workers: { stop: () => Promise<void> } | null = null;
  let dispatcher: OutboxDispatcher;

  /** Starts fresh control-plane and AI workers, as a process restart would. */
  async function startWorkers(): Promise<{ stop: () => Promise<void> }> {
    const env = loadEnv();
    const control = await Worker.create({
      connection,
      namespace: env.TEMPORAL_NAMESPACE,
      taskQueue: env.TEMPORAL_CONTROL_TASK_QUEUE,
      workflowBundle: { codePath: join(__dirname, '..', '..', '.test-cache', 'workflow-bundle.js') },
      activities: h.app.get(ControlPlaneActivitiesService).activities(),
    });
    const ai = await Worker.create({ connection, namespace: env.TEMPORAL_NAMESPACE, taskQueue: env.TEMPORAL_AI_TASK_QUEUE, activities });
    const running = Promise.all([control.run(), ai.run()]);
    return {
      stop: async () => {
        control.shutdown();
        ai.shutdown();
        await running;
      },
    };
  }

  beforeAll(async () => {
    Runtime.install({ logger: new DefaultLogger(process.env.TEST_LOG_LEVEL ? 'WARN' : 'ERROR') });
    h = await createHarness({ imports: [TemporalModule] });
    // Events left by other suites belong to no worker in this run; keep them out of this suite's dispatcher.
    await h.prisma.outboxEvent.updateMany({ where: { status: 'PENDING' }, data: { status: 'FAILED', lastError: 'Skipped by integration test setup' } });
    connection = await NativeConnection.connect({ address: loadEnv().TEMPORAL_ADDRESS });
    workers = await startWorkers();
    dispatcher = h.app.get(OutboxDispatcher);
  }, 120_000);

  afterAll(async () => {
    await workers?.stop();
    await connection?.close();
    await h?.close();
  });

  beforeEach(() => {
    fakeAi.interpret = 'ok';
    fakeAi.image.clear();
    fakeAi.imageCalls.length = 0;
  });

  async function setup(): Promise<{ u: TestUser; projectId: string; lease: string; revision: () => Promise<number> }> {
    const u = await registerUser(h);
    const p = await createProject(h, u);
    const lease = await acquireLease(h, u, p.id);
    const revision = async () => (await h.prisma.project.findUniqueOrThrow({ where: { id: p.id } })).revision;
    await h.http().post(`/v1/projects/${p.id}/commands`).set(auth(u))
      .send(command('UpdateBrief', SAMPLE_BRIEF, { expectedRevision: await revision(), leaseToken: lease })).expect(200);
    return { u, projectId: p.id, lease, revision };
  }

  async function run(s: Awaited<ReturnType<typeof setup>>, type: Parameters<typeof command>[0], payload: unknown, confirmed = false) {
    return h.http().post(`/v1/projects/${s.projectId}/commands`).set(auth(s.u))
      .send(command(type, payload, { expectedRevision: await s.revision(), leaseToken: s.lease, confirmed }));
  }

  /** Mirrors the client: an over-limit request is answered with CONFIRMATION_REQUIRED, then resent confirmed. */
  async function generate(s: Awaited<ReturnType<typeof setup>>, payload: { prompt: string; variations: number }) {
    const full = { aspectRatio: '1:1', model: { mode: 'AUTO' }, ...payload };
    const idempotencyKey = randomUUID();
    const send = async (confirmed: boolean) =>
      h.http().post(`/v1/projects/${s.projectId}/commands`).set(auth(s.u))
        .send(command('GenerateImage', full, { expectedRevision: await s.revision(), leaseToken: s.lease, confirmed, idempotencyKey }));
    const first = await send(false);
    if (first.status !== 428) return first;
    expect(first.body.error).toMatchObject({ code: 'CONFIRMATION_REQUIRED', details: { risk: 'HIGH' } });
    expect(await h.prisma.generation.count({ where: { projectId: s.projectId, prompt: full.prompt } })).toBe(0);
    const confirmed = await send(true);
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.result.estimatedCredits).toBe(first.body.error.details.estimatedCredits);
    return confirmed;
  }

  async function account(userId: string) {
    return h.prisma.billingAccount.findFirstOrThrow({ where: { ownerUserId: userId } });
  }

  it('interprets a brief through the outbox and records directions as an agent operation', async () => {
    const s = await setup();
    const res = await run(s, 'InterpretBrief', { directionCount: 3 });
    expect(res.status).toBe(200);
    const agentRunId: string = res.body.result.agentRunId;
    expect(res.body.result.isMock).toBe(true);

    // Drained twice: a second delivery of the same event must not start a second workflow.
    await dispatcher.drain();
    await h.prisma.$executeRaw`UPDATE outbox_events SET status = 'PENDING', available_at = now() WHERE payload->>'agentRunId' = ${agentRunId}`;
    expect(await dispatcher.drain()).toBe(1);

    const runRow = await waitFor('agent run to finish', async () => {
      const r = await h.prisma.agentRun.findUniqueOrThrow({ where: { id: agentRunId } });
      return r.status === 'SUCCEEDED' || r.status === 'FAILED' ? r : null;
    });
    expect(runRow).toMatchObject({ status: 'SUCCEEDED', workflowId: `agent-run-${agentRunId}` });

    const detail = await h.http().get(`/v1/projects/${s.projectId}`).set(auth(s.u)).expect(200);
    expect(detail.body.directions).toHaveLength(3);
    expect(detail.body.directions.every((d: { status: string }) => d.status === 'PROPOSED')).toBe(true);
    expect(detail.body.latestInterpretation.interpretation.constraints).toEqual(['Avoid clutter']);
    expect(detail.body.agentRuns[0]).toMatchObject({ id: agentRunId, status: 'SUCCEEDED', isMock: true });

    const ops = await h.http().get(`/v1/projects/${s.projectId}/operations`).set(auth(s.u)).expect(200);
    const recorded = ops.body.filter((o: { commandType: string }) => o.commandType === 'RecordBriefInterpretation');
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ actorType: 'AGENT' });

    // Directions are proposals until a human approves one.
    const [first, second] = detail.body.directions as { id: string }[];
    await run(s, 'ApproveCreativeDirection', { directionId: first!.id }).then((r) => expect(r.status).toBe(200));
    await run(s, 'RejectCreativeDirection', { directionId: second!.id }).then((r) => expect(r.status).toBe(200));
    const after = await h.http().get(`/v1/projects/${s.projectId}`).set(auth(s.u)).expect(200);
    const byId = new Map((after.body.directions as { id: string; status: string }[]).map((d) => [d.id, d.status]));
    expect(byId.get(first!.id)).toBe('APPROVED');
    expect(byId.get(second!.id)).toBe('REJECTED');
  });

  it('fails the agent run with a user-facing message when the provider output violates the contract', async () => {
    fakeAi.interpret = 'invalid';
    const s = await setup();
    const res = await run(s, 'InterpretBrief', { directionCount: 2 });
    await dispatcher.drain();
    const r = await waitFor('agent run to fail', async () => {
      const row = await h.prisma.agentRun.findUniqueOrThrow({ where: { id: res.body.result.agentRunId } });
      return row.status === 'FAILED' ? row : null;
    });
    expect(r.errorMessage).toBeTruthy();
    expect(await h.prisma.creativeDirection.count({ where: { projectId: s.projectId } })).toBe(0);
  });

  it('generates images, charges only delivered outputs, and is idempotent per variation', async () => {
    const s = await setup();
    const before = await account(s.u.id);
    const res = await generate(s, { prompt: 'A charger in the sun', variations: 2 });
    expect(res.status).toBe(200);
    const generationId: string = res.body.result.generationId;
    const reserved = await account(s.u.id);
    expect(reserved.reservedCredits - before.reservedCredits).toBe(res.body.result.estimatedCredits);

    await dispatcher.drain();
    const g = await waitFor('generation to finish', async () => {
      const row = await h.prisma.generation.findUniqueOrThrow({ where: { id: generationId } });
      return row.status === 'SUCCEEDED' || row.status === 'FAILED' ? row : null;
    });
    expect(g).toMatchObject({ status: 'SUCCEEDED', progress: 100, settledCredits: 2 });

    const assets = await h.prisma.asset.findMany({ where: { generationId }, orderBy: { variationIndex: 'asc' } });
    expect(assets.map((a) => a.variationIndex)).toEqual([0, 1]);
    expect(assets[0]!.objectKey).toEqual(expect.stringContaining(`/${generationId}/v0`));
    expect(fakeAi.imageCalls.map((c) => c.seed)).toEqual([fakeAi.imageCalls[0]!.seed, fakeAi.imageCalls[0]!.seed + 1]);

    const settled = await account(s.u.id);
    expect(settled.reservedCredits).toBe(before.reservedCredits);
    expect(before.availableCredits - settled.availableCredits).toBe(2);
    const entries = await h.prisma.creditLedgerEntry.findMany({ where: { generationId }, orderBy: { createdAt: 'asc' } });
    expect(res.body.result.estimatedCredits).toBe(2);
    expect(entries.map((e) => [e.type, e.amount])).toEqual([['RESERVE', 2], ['SETTLE', 2]]);

    const detail = await h.http().get(`/v1/projects/${s.projectId}`).set(auth(s.u)).expect(200);
    expect(detail.body.assets.filter((a: { provenance: { generationId: string } }) => a.provenance.generationId === generationId)).toHaveLength(2);
    expect(detail.body.assets[0].provenance).toMatchObject({ isMock: true, creditsCharged: 1 });
  });

  it('stops on a content policy error without failover and releases all reserved credits', async () => {
    fakeAi.image.set('mock-image-v1', 'ContentPolicy');
    const s = await setup();
    const before = await account(s.u.id);
    const res = await generate(s, { prompt: 'Blocked prompt', variations: 3 });
    await dispatcher.drain();
    const g = await waitFor('generation to fail', async () => {
      const row = await h.prisma.generation.findUniqueOrThrow({ where: { id: res.body.result.generationId } });
      return row.completedAt ? row : null;
    });
    expect(g).toMatchObject({ status: 'FAILED', errorCode: 'ContentPolicy', settledCredits: 0 });
    expect(fakeAi.imageCalls).toHaveLength(1);
    const after = await account(s.u.id);
    expect(after.availableCredits).toBe(before.availableCredits);
    expect(after.reservedCredits).toBe(before.reservedCredits);
  });

  it('keeps delivered images and releases the rest when a later variation fails', async () => {
    fakeAi.image.set('mock-image-v1:1', 'ProviderUnavailable');
    const s = await setup();
    const res = await generate(s, { prompt: 'Partial', variations: 2 });
    await dispatcher.drain();
    const g = await waitFor('generation to finish', async () => {
      const row = await h.prisma.generation.findUniqueOrThrow({ where: { id: res.body.result.generationId } });
      return row.completedAt ? row : null;
    });
    expect(g).toMatchObject({ status: 'PARTIALLY_SUCCEEDED', settledCredits: 1 });
    const attempts = await h.prisma.generationAttempt.findMany({ where: { generationId: g.id, variationIndex: 1 } });
    expect(attempts.every((a) => a.status === 'FAILED')).toBe(true);
  });

  it('cancels before the next variation, keeping finished images and charging only for them', async () => {
    fakeAi.image.set('mock-image-v1', 'slow');
    const s = await setup();
    const before = await account(s.u.id);
    const res = await generate(s, { prompt: 'Cancel me', variations: 4 });
    const generationId: string = res.body.result.generationId;
    await dispatcher.drain();
    await waitFor('first image', async () => (await h.prisma.asset.count({ where: { generationId } })) >= 1);
    await run(s, 'CancelGeneration', { generationId }).then((r) => expect(r.status).toBe(200));
    const g = await waitFor('generation to cancel', async () => {
      const row = await h.prisma.generation.findUniqueOrThrow({ where: { id: generationId } });
      return row.completedAt ? row : null;
    });
    expect(g.status).toBe('CANCELED');
    const delivered = await h.prisma.asset.count({ where: { generationId } });
    expect(delivered).toBeGreaterThanOrEqual(1);
    expect(delivered).toBeLessThan(4);
    expect(g.settledCredits).toBe(delivered);
    const after = await account(s.u.id);
    expect(before.availableCredits - after.availableCredits).toBe(delivered);
    expect(after.reservedCredits).toBe(before.reservedCredits);
  });

  it('issues download URLs only to authorised users and deletes assets with confirmation and storage purge', async () => {
    const s = await setup();
    const res = await generate(s, { prompt: 'Delete me', variations: 1 });
    const generationId: string = res.body.result.generationId;
    await dispatcher.drain();
    await waitFor('generation', async () => (await h.prisma.generation.findUniqueOrThrow({ where: { id: generationId } })).completedAt);
    const asset = await h.prisma.asset.findFirstOrThrow({ where: { generationId } });

    const signed = await h.http().get(`/v1/projects/${s.projectId}/assets/${asset.id}/download-url`).set(auth(s.u)).expect(200);
    expect(signed.body.url).toContain(asset.objectKey);
    expect(signed.body.fileName).toMatch(/\.png$/);
    const stranger = await registerUser(h);
    await h.http().get(`/v1/projects/${s.projectId}/assets/${asset.id}/download-url`).set(auth(stranger)).expect(404);

    const unconfirmed = await run(s, 'DeleteAsset', { assetId: asset.id });
    expect(unconfirmed.status).toBe(428);
    expect(unconfirmed.body.error.details.risk).toBe('HIGH');
    expect((await h.prisma.asset.findUniqueOrThrow({ where: { id: asset.id } })).status).toBe('READY');

    const storage = h.app.get(StorageService);
    const purge = jest.spyOn(storage, 'deleteObject').mockResolvedValue();
    try {
      await run(s, 'DeleteAsset', { assetId: asset.id }, true).then((r) => expect(r.status).toBe(200));
      expect((await h.prisma.asset.findUniqueOrThrow({ where: { id: asset.id } })).status).toBe('DELETED');
      await dispatcher.drain();
      expect(purge).toHaveBeenCalledWith(asset.objectKey);
    } finally {
      purge.mockRestore();
    }
    await h.http().get(`/v1/projects/${s.projectId}/assets/${asset.id}/download-url`).set(auth(s.u)).expect(404);
    const detail = await h.http().get(`/v1/projects/${s.projectId}`).set(auth(s.u)).expect(200);
    expect(detail.body.assets.map((a: { id: string }) => a.id)).not.toContain(asset.id);
  });

  it('treats duplicate generation requests, including concurrent ones, as one job with one reservation', async () => {
    const s = await setup();
    const before = await account(s.u.id);
    const payload = { prompt: 'Only once', aspectRatio: '1:1', variations: 2, model: { mode: 'AUTO' } };
    const idempotencyKey = randomUUID();
    const expectedRevision = await s.revision();
    const send = () =>
      h.http().post(`/v1/projects/${s.projectId}/commands`).set(auth(s.u))
        .send(command('GenerateImage', payload, { expectedRevision, leaseToken: s.lease, confirmed: true, idempotencyKey }));
    const [a, b] = await Promise.all([send(), send()]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(a.body.result.generationId).toBe(b.body.result.generationId);
    expect([a.body.replayed, b.body.replayed].sort()).toEqual([false, true]);
    const retry = await send();
    expect(retry.body).toMatchObject({ replayed: true, result: { generationId: a.body.result.generationId } });

    expect(await h.prisma.generation.count({ where: { projectId: s.projectId } })).toBe(1);
    expect(await h.prisma.outboxEvent.count({ where: { payload: { path: ['generationId'], equals: a.body.result.generationId } } })).toBe(1);
    expect((await account(s.u.id)).reservedCredits - before.reservedCredits).toBe(2);
    await dispatcher.drain();
    await waitFor('generation', async () => (await h.prisma.generation.findUniqueOrThrow({ where: { id: a.body.result.generationId } })).completedAt);
  });

  it('refuses a generation the account cannot fund without changing any balance', async () => {
    const s = await setup();
    const before = await account(s.u.id);
    const affordable = Math.floor(before.availableCredits / 4);
    const started: string[] = [];
    for (let i = 0; i < affordable; i++) started.push((await generate(s, { prompt: `Batch ${i}`, variations: 4 })).body.result.generationId);
    const drained = await account(s.u.id);
    expect(drained.availableCredits).toBe(before.availableCredits - affordable * 4);

    const refused = await run(s, 'GenerateImage', { prompt: 'One too many', aspectRatio: '1:1', variations: 4, model: { mode: 'AUTO' } }, true);
    expect(refused.body.error.code).toBe('INSUFFICIENT_CREDITS');
    expect(await h.prisma.generation.count({ where: { projectId: s.projectId, prompt: 'One too many' } })).toBe(0);
    expect(await account(s.u.id)).toMatchObject({ availableCredits: drained.availableCredits, reservedCredits: drained.reservedCredits });

    await dispatcher.drain();
    for (const id of started) await waitFor('batch', async () => (await h.prisma.generation.findUniqueOrThrow({ where: { id } })).completedAt, 60_000);
    expect(await account(s.u.id)).toMatchObject({ availableCredits: drained.availableCredits, reservedCredits: before.reservedCredits });
  });

  it('resumes a generation after both workers restart, without duplicating outputs or charges', async () => {
    fakeAi.image.set('mock-image-v1', 'slow');
    const s = await setup();
    const before = await account(s.u.id);
    const res = await generate(s, { prompt: 'Survives restarts', variations: 3 });
    const generationId: string = res.body.result.generationId;
    await dispatcher.drain();
    await waitFor('first image', async () => (await h.prisma.asset.count({ where: { generationId } })) >= 1);

    await workers!.stop();
    workers = null;
    const pausedAt = await h.prisma.asset.count({ where: { generationId } });
    await new Promise((r) => setTimeout(r, 2500));
    expect(await h.prisma.asset.count({ where: { generationId } })).toBe(pausedAt);
    expect((await h.prisma.generation.findUniqueOrThrow({ where: { id: generationId } })).status).toBe('RUNNING');

    workers = await startWorkers();
    const g = await waitFor('generation to finish after restart', async () => {
      const row = await h.prisma.generation.findUniqueOrThrow({ where: { id: generationId } });
      return row.completedAt ? row : null;
    }, 60_000);
    expect(g).toMatchObject({ status: 'SUCCEEDED', settledCredits: 3 });
    const assets = await h.prisma.asset.findMany({ where: { generationId }, orderBy: { variationIndex: 'asc' } });
    expect(assets.map((a) => a.variationIndex)).toEqual([0, 1, 2]);
    const entries = await h.prisma.creditLedgerEntry.findMany({ where: { generationId } });
    expect(entries.map((e) => e.type).sort()).toEqual(['RESERVE', 'SETTLE']);
    const after = await account(s.u.id);
    expect(before.availableCredits - after.availableCredits).toBe(3);
    expect(after.reservedCredits).toBe(before.reservedCredits);
  });

  it('records each delivered variation once even if the activity is retried', async () => {
    const s = await setup();
    const res = await generate(s, { prompt: 'Retried activity', variations: 1 });
    const generationId: string = res.body.result.generationId;
    await dispatcher.drain();
    await waitFor('generation', async () => (await h.prisma.generation.findUniqueOrThrow({ where: { id: generationId } })).completedAt);
    const svc = h.app.get(ControlPlaneActivitiesService);
    const plan = fakeAi.imageCalls.find((c) => c.generationId === generationId)!;
    const output = await activities.generate_image(plan);
    await svc.recordGeneratedAsset({ generationId, variationIndex: 0, output });
    await svc.finishGeneration({ generationId, outcome: 'SUCCEEDED' });
    expect(await h.prisma.asset.count({ where: { generationId } })).toBe(1);
    expect(await h.prisma.creditLedgerEntry.count({ where: { generationId, type: 'SETTLE' } })).toBe(1);
  });

  it('compensates when an outbox event can never be delivered', async () => {
    const s = await setup();
    const before = await account(s.u.id);
    const res = await generate(s, { prompt: 'Never starts', variations: 1 });
    const generationId: string = res.body.result.generationId;
    const client = h.app.get<Client>(TEMPORAL_CLIENT);
    const start = jest.spyOn(client.workflow, 'start').mockRejectedValue(new Error('Temporal unavailable'));
    try {
      expect(await dispatcher.drain()).toBe(1);
      const event = await h.prisma.outboxEvent.findFirstOrThrow({ where: { payload: { path: ['generationId'], equals: generationId } } });
      expect(event).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'Temporal unavailable' });
      // Fast-forward to the last attempt.
      await h.prisma.$executeRaw`UPDATE outbox_events SET attempts = 7, available_at = now() WHERE id = ${event.id}::uuid`;
      expect(await dispatcher.drain()).toBe(1);
    } finally {
      start.mockRestore();
    }
    const g = await h.prisma.generation.findUniqueOrThrow({ where: { id: generationId } });
    expect(g).toMatchObject({ status: 'FAILED', errorCode: 'DISPATCH_FAILED' });
    expect((await h.prisma.outboxEvent.findFirstOrThrow({ where: { payload: { path: ['generationId'], equals: generationId } } })).status).toBe('FAILED');
    const after = await account(s.u.id);
    expect(after.availableCredits).toBe(before.availableCredits);
    expect(after.reservedCredits).toBe(before.reservedCredits);
  });
});
