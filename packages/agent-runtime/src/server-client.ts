import { type ChatMessage, ModelCallError, type ModelClient, type ModelReply, type ModelRequest, type ToolSpec } from './model';
import type { Usage } from './prices';

/** What the app sends to our own server: a ModelRequest with pictures as base64 and without functions. */
export type WireMessage =
  | { role: 'user'; text: string; images?: { data: string; caption: string }[] }
  | Exclude<ChatMessage, { role: 'user' }>;

export interface WireRequest {
  model: string;
  system: string;
  messages: WireMessage[];
  tools?: ToolSpec[];
  mustCall?: string;
  output?: { jsonSchema: unknown };
  maxOutputTokens: number;
  timeoutMs: number;
}

export function toWire(request: ModelRequest): WireRequest {
  const { model, system, tools, mustCall, output, maxOutputTokens, timeoutMs } = request;
  return {
    model,
    system,
    messages: request.messages.map((message) =>
      message.role === 'user'
        ? { role: 'user', text: message.text, ...(message.images?.length ? { images: message.images.map(({ bytes, caption }) => ({ data: Buffer.from(bytes).toString('base64'), caption })) } : {}) }
        : message,
    ),
    tools,
    mustCall,
    output: output && { jsonSchema: output.jsonSchema },
    maxOutputTokens,
    timeoutMs,
  };
}

/** Reasons the server gives. The first group means "AI is not available", whatever model is asked. */
export const UNAVAILABLE_CODES = ['licence_missing', 'licence_unknown', 'licence_off', 'licence_ended', 'ai_off', 'month_used', 'day_used', 'service_used'] as const;
export type UnavailableCode = (typeof UNAVAILABLE_CODES)[number];
export type ServerCode = UnavailableCode | 'too_fast' | 'bad_request' | 'too_large' | 'model_not_allowed' | 'in_progress' | 'answer_lost' | 'provider' | 'server';

export interface ServerError {
  code: ServerCode;
  message: string;
  retryable: boolean;
  billable: boolean;
  retryAfterMs?: number;
  usage?: Usage;
  invalidOutput?: boolean;
}

/** AI is off, used up or not paid for. Another model would get the same answer, so nothing tries one. */
export class AiUnavailableError extends ModelCallError {
  constructor(
    readonly code: UnavailableCode,
    message: string,
  ) {
    super(message, { retryable: false, billable: false });
    this.name = 'AiUnavailableError';
  }

  /** What is left may still be enough for a cheaper model. */
  get isLimit(): boolean {
    return this.code === 'month_used' || this.code === 'day_used' || this.code === 'service_used';
  }
}

export interface ServerClientOptions {
  baseURL: string;
  /** Read before each call, so a changed or removed key works at once. */
  key: () => string | null;
  fetch?: typeof fetch;
  retryDelayMs?: number;
}

const MAX_SENDS = 4;
/** Time for the way there and back on a slow connection, on top of the time the model may take. */
const NETWORK_MS = 30_000;

const cancelled = () => new ModelCallError('Cancelled', { retryable: false, billable: true });

/**
 * Asks our own server, which holds the provider key. Each call has an id. When the connection drops, the same id is sent
 * again: the server then returns the first answer and neither asks the provider nor charges a second time.
 */
export class ServerModelClient implements ModelClient {
  readonly provider = 'our own server and OpenRouter';
  readonly scripted = false;

  constructor(private readonly options: ServerClientOptions) {}

  configured(): boolean {
    return Boolean(this.options.key());
  }

  async generate(request: ModelRequest): Promise<ModelReply> {
    const key = this.options.key();
    if (!key) throw new AiUnavailableError('licence_missing', 'There is no licence key in this app.');
    const id = crypto.randomUUID();
    const body = JSON.stringify(toWire(request));
    const deadline = Date.now() + request.timeoutMs + NETWORK_MS;
    const timeout = AbortSignal.timeout(request.timeoutMs + NETWORK_MS);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        const done = () => (clearTimeout(timer), signal.removeEventListener('abort', done), resolve());
        const timer = setTimeout(done, ms);
        signal.addEventListener('abort', done, { once: true });
      });
    let failures = 0;
    for (;;) {
      if (request.signal?.aborted) throw cancelled();
      if (timeout.aborted || Date.now() > deadline) throw new ModelCallError('The AI model took too long to answer.', { retryable: false, billable: true });
      let status: number;
      let answer: { error?: ServerError } & Partial<ModelReply>;
      try {
        const response = await (this.options.fetch ?? fetch)(new URL('/v1/generate', this.options.baseURL), {
          method: 'POST',
          signal,
          redirect: 'error',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}`, 'idempotency-key': id },
          body,
        });
        status = response.status;
        answer = (await response.json()) as typeof answer;
      } catch {
        if (signal.aborted) continue;
        if (++failures >= MAX_SENDS) throw new ModelCallError('The AI server could not be reached. Check the internet connection. Editing and export work without it.', { retryable: false, billable: false });
        await wait((this.options.retryDelayMs ?? 1_000) * 2 ** (failures - 1));
        continue;
      }
      if (status === 200 && answer.usage && Array.isArray(answer.toolCalls)) return this.check(request, answer as ModelReply);
      const error = answer.error;
      if (error?.code === 'in_progress') {
        await wait(error.retryAfterMs ?? 2_000);
        continue;
      }
      if (error && (UNAVAILABLE_CODES as readonly string[]).includes(error.code)) throw new AiUnavailableError(error.code as UnavailableCode, error.message);
      if (error && typeof error.message === 'string') {
        const { retryable, billable, retryAfterMs, usage, invalidOutput } = error;
        throw new ModelCallError(error.message, { retryable, billable, retryAfterMs, usage, invalidOutput });
      }
      throw new ModelCallError(`The AI server had a problem (code ${status}).`, { retryable: false, billable: false });
    }
  }

  /** The server only knows the JSON schema, so the full check happens here. */
  private check(request: ModelRequest, { text, object, toolCalls, usage, raw }: ModelReply): ModelReply {
    if (!request.output) return { text, toolCalls, usage, raw };
    const parsed = request.output.schema?.safeParse(object);
    if (parsed && !parsed.success) throw new ModelCallError('the answer did not match the required format', { retryable: false, billable: true, usage, invalidOutput: true });
    return { text, object: parsed ? parsed.data : object, toolCalls, usage };
  }
}

/** What the server says about a licence. Amounts are nano-dollars, times are milliseconds since 1970. */
export interface LicenceStatus {
  state: 'active' | 'grace' | 'ended' | 'off';
  paidUntil: number;
  renews: boolean;
  /** Paystack has a page where the card can be changed or the plan cancelled. */
  canManage: boolean;
  ai: { on: boolean; /** Why AI is not available, in words for the user. */ problem: string | null };
  usage: { month: { used: number; limit: number; resetsAt: number }; day: { used: number; limit: number } };
  /** Set when nothing more can be asked now. Answers saved by an older app do not have it, and neither `credits`. */
  limit?: ReachedLimit | null;
  credits?: { left: number; /** What can be bought. `months` says how many months of the plan's AI it is worth. */ pack: { price: string; months: number } | null };
}

/** `service` is the limit of all users together. Buying does not help then. */
export interface ReachedLimit {
  kind: 'month' | 'day' | 'service';
  resetsAt: number;
}
