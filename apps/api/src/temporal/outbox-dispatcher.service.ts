import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import type { OutboxEvent } from '@prisma/client';
import { type Client, WorkflowExecutionAlreadyStartedError } from '@temporalio/client';
import { StorageService } from '../assets/storage.service';
import { BillingService } from '../billing/billing.service';
import { ENV, type Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import type { generateImageWorkflow, interpretBriefWorkflow } from './workflows';

export const TEMPORAL_CLIENT = Symbol('TEMPORAL_CLIENT');

const BATCH_SIZE = 20;
const MAX_ATTEMPTS = 8;
const CLAIM_SECONDS = 60;

/**
 * Delivers committed outbox events (written in the same transaction as the command that caused them) to Temporal
 * and storage. At-least-once: rows are claimed with SKIP LOCKED, and handlers are idempotent (deterministic
 * workflow ids; deleting an already-deleted object is a no-op).
 */
@Injectable()
export class OutboxDispatcher implements OnModuleDestroy {
  private readonly logger = new Logger(OutboxDispatcher.name);
  private timer: NodeJS.Timeout | null = null;
  private running: Promise<void> | null = null;
  private stopped = true;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly billing: BillingService,
    @Inject(TEMPORAL_CLIENT) private readonly temporal: Client,
    @Inject(ENV) private readonly env: Env,
  ) {}

  start(): void {
    this.stopped = false;
    const loop = async () => {
      if (this.stopped) return;
      this.running = this.drain().then(
        () => undefined,
        (err: unknown) => this.logger.error({ err }, 'outbox tick failed'),
      );
      await this.running;
      if (!this.stopped) this.timer = setTimeout(() => void loop(), this.env.OUTBOX_POLL_INTERVAL_MS);
    };
    void loop();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.running;
  }

  onModuleDestroy(): Promise<void> {
    return this.stop();
  }

  /** Processes every currently due event. Exposed for tests. */
  async drain(): Promise<number> {
    let total = 0;
    for (;;) {
      const batch = await this.claim();
      if (batch.length === 0) return total;
      for (const event of batch) await this.process(event);
      total += batch.length;
    }
  }

  private claim(): Promise<OutboxEvent[]> {
    return this.prisma.$queryRaw<OutboxEvent[]>`
      UPDATE outbox_events SET attempts = attempts + 1, available_at = now() + make_interval(secs => ${CLAIM_SECONDS})
      WHERE id IN (
        SELECT id FROM outbox_events WHERE status = 'PENDING' AND available_at <= now()
        ORDER BY created_at LIMIT ${BATCH_SIZE} FOR UPDATE SKIP LOCKED
      )
      RETURNING id, type, payload, status, attempts, available_at AS "availableAt", processed_at AS "processedAt",
        last_error AS "lastError", created_at AS "createdAt"`;
  }

  private async process(event: OutboxEvent): Promise<void> {
    try {
      await this.handle(event);
      await this.prisma.outboxEvent.update({ where: { id: event.id }, data: { status: 'PROCESSED', processedAt: new Date(), lastError: null } });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (event.attempts >= MAX_ATTEMPTS) {
        this.logger.error({ eventId: event.id, type: event.type, err }, 'outbox event failed permanently');
        await this.prisma.outboxEvent.update({ where: { id: event.id }, data: { status: 'FAILED', lastError: message.slice(0, 2000) } });
        await this.onPermanentFailure(event).catch((e: unknown) => this.logger.error({ err: e, eventId: event.id }, 'compensation failed'));
      } else {
        const backoffSeconds = Math.min(300, 2 ** event.attempts);
        this.logger.warn({ eventId: event.id, type: event.type, attempts: event.attempts, err: message }, 'outbox event will retry');
        await this.prisma.$executeRaw`
          UPDATE outbox_events SET last_error = ${message.slice(0, 2000)}, available_at = now() + make_interval(secs => ${backoffSeconds})
          WHERE id = ${event.id}::uuid`;
      }
    }
  }

  private async handle(event: OutboxEvent): Promise<void> {
    const payload = event.payload as Record<string, string>;
    const taskQueues = { ai: this.env.TEMPORAL_AI_TASK_QUEUE };
    switch (event.type) {
      case 'agent_run.start': {
        const workflowId = `agent-run-${payload.agentRunId}`;
        await this.startOnce(() =>
          this.temporal.workflow.start<typeof interpretBriefWorkflow>('interpretBriefWorkflow', {
            workflowId,
            taskQueue: this.env.TEMPORAL_CONTROL_TASK_QUEUE,
            args: [{ agentRunId: payload.agentRunId!, taskQueues }],
          }),
        );
        await this.prisma.agentRun.update({ where: { id: payload.agentRunId }, data: { workflowId } });
        return;
      }
      case 'generation.start': {
        const g = await this.prisma.generation.findUniqueOrThrow({ where: { id: payload.generationId }, select: { workflowId: true } });
        await this.startOnce(() =>
          this.temporal.workflow.start<typeof generateImageWorkflow>('generateImageWorkflow', {
            workflowId: g.workflowId ?? `generation-${payload.generationId}`,
            taskQueue: this.env.TEMPORAL_CONTROL_TASK_QUEUE,
            args: [{ generationId: payload.generationId!, taskQueues }],
          }),
        );
        return;
      }
      case 'asset.purge':
        await this.storage.deleteObject(payload.objectKey!);
        return;
      default:
        throw new Error(`Unknown outbox event type ${event.type}`);
    }
  }

  private async startOnce(start: () => Promise<unknown>): Promise<void> {
    try {
      await start();
    } catch (err) {
      if (!(err instanceof WorkflowExecutionAlreadyStartedError)) throw err;
    }
  }

  /** If a job can never be started, close it out so the user sees a failure and reserved credits are released. */
  private async onPermanentFailure(event: OutboxEvent): Promise<void> {
    const payload = event.payload as Record<string, string>;
    const errorMessage = 'The job could not be started. No credits were charged.';
    if (event.type === 'agent_run.start') {
      await this.prisma.agentRun.updateMany({
        where: { id: payload.agentRunId, status: { in: ['QUEUED', 'RUNNING'] } },
        data: { status: 'FAILED', errorCode: 'DISPATCH_FAILED', errorMessage, completedAt: new Date() },
      });
    } else if (event.type === 'generation.start') {
      await this.billing.finalize({ generationId: payload.generationId!, consumedCredits: 0, description: 'Generation could not be started' });
      await this.prisma.generation.updateMany({
        where: { id: payload.generationId, status: { in: ['QUEUED', 'RUNNING'] } },
        data: { status: 'FAILED', errorCode: 'DISPATCH_FAILED', errorMessage, progress: 100, completedAt: new Date() },
      });
    }
  }
}
