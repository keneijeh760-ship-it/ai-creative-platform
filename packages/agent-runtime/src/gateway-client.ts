import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  APICallError,
  type AssistantModelMessage,
  createGateway,
  generateText,
  jsonSchema,
  type LanguageModel,
  type ModelMessage,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
  tool,
  type LanguageModelUsage,
} from 'ai';
import { type ChatMessage, ModelCallError, type ModelClient, type ModelReply, type ModelRequest } from './model';
import type { Usage } from './prices';

const isOpenRouterKey = (key: string) => key.startsWith('sk-or-');

/** An OpenRouter key saved under the older name still goes to OpenRouter, never to another company. */
function openRouterKey(env: NodeJS.ProcessEnv): string | null {
  const older = env.AI_GATEWAY_API_KEY?.trim() ?? '';
  return env.OPENROUTER_API_KEY?.trim() || (isOpenRouterKey(older) ? older : null);
}

function gatewayKey(env: NodeJS.ProcessEnv): string | null {
  const key = env.AI_GATEWAY_API_KEY?.trim() || env.VERCEL_OIDC_TOKEN?.trim() || '';
  return key && !isOpenRouterKey(key) ? key : null;
}

/** Whether the environment holds a key for one of the companies we can reach models through. */
export function providerKeyPresent(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(openRouterKey(env) ?? gatewayKey(env));
}

function toUsage(usage: LanguageModelUsage | undefined): Usage | undefined {
  if (!usage || usage.inputTokens === undefined || usage.outputTokens === undefined) return undefined;
  return {
    inputTokens: usage.inputTokens,
    cachedInputTokens: usage.inputTokenDetails?.cacheReadTokens ?? 0,
    cacheWriteTokens: usage.inputTokenDetails?.cacheWriteTokens ?? 0,
    outputTokens: usage.outputTokens,
  };
}

function toModelMessages(message: ChatMessage, model: string): ModelMessage[] {
  if (message.role === 'user') {
    const images = (message.images ?? []).flatMap((image) => [
      { type: 'text' as const, text: image.caption },
      { type: 'file' as const, data: image.bytes, mediaType: 'image/jpeg' },
    ]);
    return [{ role: 'user', content: [{ type: 'text', text: message.text }, ...images] }];
  }
  if (message.role === 'tool') {
    return [
      {
        role: 'tool',
        content: message.results.map((result) => ({
          type: 'tool-result' as const,
          toolCallId: result.callId,
          toolName: result.toolName,
          output: { type: 'text' as const, value: result.text },
        })),
      },
    ];
  }
  if (message.raw && message.model === model) return message.raw as AssistantModelMessage[];
  return [
    {
      role: 'assistant',
      content: [
        ...(message.text ? [{ type: 'text' as const, text: message.text }] : []),
        ...message.toolCalls.map((call) => ({ type: 'tool-call' as const, toolCallId: call.id, toolName: call.name, input: call.input })),
      ],
    },
  ];
}

function statusOf(error: unknown): number | undefined {
  const status = (error as { statusCode?: unknown }).statusCode;
  return typeof status === 'number' ? status : undefined;
}

/** Messages are written here, because vendor text can repeat parts of the prompt. */
function describe(status: number | undefined): string {
  if (status === 401 || status === 403) return 'The AI provider did not accept the key.';
  if (status === 402) return 'The AI provider account has no credit left or reached its own limit.';
  if (status === 429) return 'The AI provider is busy or a rate limit was reached.';
  if (status !== undefined && status >= 500) return 'The AI provider had a problem.';
  if (status !== undefined) return `The AI provider refused the request (code ${status}).`;
  return 'The AI provider could not be reached.';
}

function retryAfter(error: unknown): number | undefined {
  const cause = APICallError.isInstance(error) ? error : (error as { cause?: unknown }).cause;
  const seconds = APICallError.isInstance(cause) ? Number(cause.responseHeaders?.['retry-after']) : NaN;
  return Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : undefined;
}

/** These refuse a call that demands one tool. They choose for themselves, and the agent loop still insists on a plan first. */
const CHOOSES_ITS_TOOLS = new Set(['anthropic/claude-sonnet-5.6']);

export interface RemoteClientOptions {
  fetch?: typeof fetch;
  apiKey?: string;
  baseURL?: string;
  env?: NodeJS.ProcessEnv;
}

/** Never retries by itself: each attempt is budgeted. */
abstract class RemoteModelClient implements ModelClient {
  abstract readonly provider: string;
  readonly scripted = false;

  constructor(protected readonly options: RemoteClientOptions = {}) {}

  abstract configured(): boolean;
  protected abstract connect(model: string): { model: LanguageModel; providerOptions?: Record<string, Record<string, string | boolean>> };

  async generate(request: ModelRequest): Promise<ModelReply> {
    const timeout = AbortSignal.timeout(request.timeoutMs);
    const abortSignal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    const tools = request.tools
      ? Object.fromEntries(
          request.tools.map((spec) => [spec.name, tool({ description: spec.description, inputSchema: jsonSchema<unknown>(spec.inputSchema) })]),
        )
      : undefined;
    const common = {
      ...this.connect(request.model),
      instructions: request.system,
      messages: request.messages.flatMap((message) => toModelMessages(message, request.model)),
      maxOutputTokens: request.maxOutputTokens,
      maxRetries: 0,
      reasoning: 'low' as const,
      abortSignal,
    };
    try {
      if (request.output) {
        const result = await generateText({ ...common, output: Output.object({ schema: request.output.schema ?? jsonSchema<unknown>(request.output.jsonSchema as Record<string, unknown>) }) });
        return { text: result.text, object: result.output, toolCalls: [], usage: this.usageOrFail(result.usage) };
      }
      const result = await generateText({ ...common, tools, ...(request.mustCall && !CHOOSES_ITS_TOOLS.has(request.model) ? { toolChoice: { type: 'tool' as const, toolName: request.mustCall } } : {}) });
      return {
        text: result.text,
        toolCalls: result.toolCalls.map((call) => ({ id: call.toolCallId, name: call.toolName, input: call.input as unknown })),
        usage: this.usageOrFail(result.usage),
        raw: result.response.messages,
      };
    } catch (error) {
      if (error instanceof ModelCallError) throw error;
      if (request.signal?.aborted) throw new ModelCallError('Cancelled', { retryable: false, billable: true });
      if (timeout.aborted) throw new ModelCallError('The AI model took too long to answer.', { retryable: false, billable: true });
      if (NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error)) {
        const usage = NoObjectGeneratedError.isInstance(error) ? toUsage(error.usage) : undefined;
        throw new ModelCallError('the answer did not match the required format', { retryable: false, billable: true, usage, invalidOutput: true });
      }
      const status = statusOf(error);
      const refused = status !== undefined && status >= 400 && status < 500;
      throw new ModelCallError(describe(status), {
        retryable: status === 429 || (status !== undefined && status >= 500),
        billable: !refused,
        retryAfterMs: retryAfter(error),
      });
    }
  }

  private usageOrFail(usage: LanguageModelUsage): Usage {
    const known = toUsage(usage);
    if (!known) throw new ModelCallError('The AI provider did not report usage, so the answer was not used.', { retryable: false, billable: true });
    return known;
  }
}

export class GatewayModelClient extends RemoteModelClient {
  readonly provider = 'Vercel AI Gateway';

  configured(): boolean {
    return Boolean(this.options.apiKey ?? gatewayKey(this.options.env ?? process.env));
  }

  protected connect(model: string) {
    const { apiKey, baseURL, fetch } = this.options;
    return {
      model: createGateway({ apiKey, baseURL, fetch })(model),
      // Pay for a repeated prefix once, and only use vendors that do not train on what users send.
      providerOptions: { gateway: { caching: 'auto', disallowPromptTraining: true } },
    };
  }
}

/** The model ids and list prices are the same as at the gateway. OpenRouter earns its share when credit is bought. */
export class OpenRouterModelClient extends RemoteModelClient {
  readonly provider = 'OpenRouter';

  private key(): string | null {
    return this.options.apiKey ?? openRouterKey(this.options.env ?? process.env);
  }

  configured(): boolean {
    return Boolean(this.key());
  }

  protected connect(model: string) {
    const { baseURL = 'https://openrouter.ai/api/v1', fetch } = this.options;
    const openRouter = createOpenAICompatible({
      name: 'openrouter',
      baseURL,
      apiKey: this.key() ?? '',
      fetch,
      supportsStructuredOutputs: true,
      transformRequestBody: ({ reasoning_effort: _dropped, ...body }) => ({
        ...body,
        reasoning: { effort: 'low' },
        // Straight to the company that made the model, so the app can name who gets the data, and never one that trains on it.
        // `require_parameters` is left out: it refuses Claude when one tool is demanded, although Claude supports that.
        provider: { data_collection: 'deny', only: [model.split('/')[0]] },
      }),
    });
    return { model: openRouter(model) };
  }
}

/** The client for whichever key is there. OpenRouter comes first when both are. */
export function createRemoteClient(options: { fetch?: typeof fetch; env?: NodeJS.ProcessEnv } = {}): ModelClient {
  return openRouterKey(options.env ?? process.env) ? new OpenRouterModelClient(options) : new GatewayModelClient(options);
}
