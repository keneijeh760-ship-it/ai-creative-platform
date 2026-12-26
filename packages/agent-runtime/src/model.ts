import type { z } from 'zod';
import { type BudgetLedger, BudgetExceededError, type SpendContext } from './budget';
import { costOfUsage, type PriceTable, type Usage, worstCaseCost } from './prices';
import { estimateInputTokens, maxInputTokens } from './tokens';

export interface ImagePart {
  bytes: Uint8Array;
  width: number;
  height: number;
  caption: string;
}

export interface ToolCall {
  id: string;
  name: string;
  /** Unchecked model output. The tool validates it. */
  input: unknown;
}

export type ChatMessage =
  | { role: 'user'; text: string; images?: ImagePart[] }
  | { role: 'assistant'; text: string; toolCalls: ToolCall[]; model?: string; /** Vendor form of this turn, replayed only to the same model. */ raw?: unknown }
  | { role: 'tool'; results: { callId: string; toolName: string; text: string }[] };

export interface ToolSpec {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ModelRequest {
  model: string;
  /** Kept identical between calls so vendors can reuse their prompt cache. Anything that changes goes in messages. */
  system: string;
  messages: ChatMessage[];
  tools?: ToolSpec[];
  /** The answer must be a call of this tool. The other tools stay listed, so the prompt cache still fits. */
  mustCall?: string;
  /** Our server gets only the JSON schema. The app then does the full check. */
  output?: { schema?: z.ZodType; jsonSchema: unknown };
  maxOutputTokens: number;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface ModelReply {
  text: string;
  object?: unknown;
  toolCalls: ToolCall[];
  usage: Usage;
  raw?: unknown;
}

export interface ModelClient {
  /** Who receives the data, for example "Vercel AI Gateway". */
  readonly provider: string;
  /** True only for the test model. Its output must never be shown as AI. */
  readonly scripted: boolean;
  configured(): boolean;
  generate(request: ModelRequest): Promise<ModelReply>;
}

/** A call that failed. `billable` says whether the vendor may still charge for it. */
export class ModelCallError extends Error {
  constructor(
    message: string,
    readonly details: { retryable: boolean; billable: boolean; usage?: Usage; retryAfterMs?: number; invalidOutput?: boolean },
  ) {
    super(message);
    this.name = 'ModelCallError';
  }
}

export class NotConfiguredError extends Error {
  constructor() {
    super('AI is not set up on this computer.');
    this.name = 'NotConfiguredError';
  }
}

export interface CallRecord {
  at: string;
  taskId: string;
  purpose: string;
  model: string;
  outcome: 'ok' | 'failed';
  usage: Usage | null;
  costNano: number;
  error: string | null;
}

export interface BudgetedReply extends ModelReply {
  model: string;
  costNano: number;
}

const MAX_RETRIES = 2;

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal!.reason instanceof Error ? signal!.reason : new Error('Cancelled'));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, ms);
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
  });
}

/** The only way to reach a model. Every attempt, retries included, is reserved before it starts and settled after. */
export class BudgetedModel {
  constructor(
    readonly client: ModelClient,
    readonly prices: PriceTable,
    readonly ledger: BudgetLedger,
    private readonly options: { onCall?: (record: CallRecord) => void; retryDelayMs?: number } = {},
  ) {}

  /** The likely cost before cache discounts. For display, not for the cap. */
  estimate(request: ModelRequest): number {
    const usage: Usage = {
      inputTokens: estimateInputTokens(request),
      cachedInputTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: Math.ceil(request.maxOutputTokens / 2),
    };
    return costOfUsage(this.prices.get(request.model), usage);
  }

  async call(request: ModelRequest, context: SpendContext & { purpose: string }): Promise<BudgetedReply> {
    if (!this.client.configured()) throw new NotConfiguredError();
    const price = this.prices.get(request.model);
    const limit = maxInputTokens(request);
    if (limit > price.maxInputTokens * 2 || estimateInputTokens(request) > price.maxInputTokens) {
      throw new ModelCallError('The request is too long for this model.', { retryable: false, billable: false });
    }
    const worst = worstCaseCost(price, limit, request.maxOutputTokens);
    for (let attempt = 0; ; attempt++) {
      if (request.signal?.aborted) throw new Error('Cancelled');
      const reservation = await this.ledger.reserve(worst, context);
      let settled = false;
      const settle = async (costNano: number, usage: Usage | null, error: string | null) => {
        settled = true;
        await this.ledger.settle(reservation, costNano);
        this.options.onCall?.({
          at: new Date().toISOString(),
          taskId: context.taskId,
          purpose: context.purpose,
          model: request.model,
          outcome: error === null ? 'ok' : 'failed',
          usage,
          costNano,
          error,
        });
      };
      try {
        const reply = await this.client.generate(request);
        const costNano = costOfUsage(price, reply.usage);
        await settle(costNano, reply.usage, null);
        return { ...reply, model: request.model, costNano };
      } catch (error) {
        if (settled) throw error;
        const details = error instanceof ModelCallError ? error.details : { retryable: false, billable: true };
        // Without a usage report the vendor may still have charged, so the whole reservation counts as spent.
        const costNano = details.usage ? costOfUsage(price, details.usage) : details.billable ? worst : 0;
        await settle(costNano, details.usage ?? null, error instanceof Error ? error.name : 'Error');
        if (error instanceof BudgetExceededError || !details.retryable || attempt >= MAX_RETRIES) throw error;
        await wait(Math.min(30_000, details.retryAfterMs ?? (this.options.retryDelayMs ?? 1_000) * 2 ** attempt), request.signal);
      }
    }
  }
}
