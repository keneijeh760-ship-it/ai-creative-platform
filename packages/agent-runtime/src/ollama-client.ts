import { type ChatMessage, ModelCallError, type ModelClient, type ModelReply, type ModelRequest, type ToolSpec } from './model';
import type { ModelPrice } from './prices';

/** A model that runs on this computer costs nothing per call. */
export function localPrice(model: string): ModelPrice {
  return {
    model,
    vendor: `${model} on this computer`,
    input: 0,
    cachedInput: 0,
    cacheWrite: 0,
    output: 0,
    maxInputTokens: 32_000,
    batchFactor: null,
    vision: false,
    source: 'runs locally',
    checkedOn: new Date().toISOString().slice(0, 10),
  };
}

type Schema = Record<string, unknown>;
const KEPT = new Set(['type', 'properties', 'required', 'items', 'enum', 'const', 'anyOf', 'minItems', 'maxItems', 'pattern']);

/** Only what the grammar of a small local model can hold the answer to. The tool still checks everything else. */
function plainSchema(schema: Schema): Schema {
  return Object.fromEntries(
    Object.entries(schema)
      .filter(([key]) => KEPT.has(key))
      .map(([key, value]) => {
        if (key === 'properties') return [key, Object.fromEntries(Object.entries(value as Record<string, Schema>).map(([name, item]) => [name, plainSchema(item)]))];
        if (key === 'items') return [key, plainSchema(value as Schema)];
        if (key === 'anyOf') return [key, (value as Schema[]).map(plainSchema)];
        return [key, value];
      }),
  );
}

function shape(schema: Schema): string {
  if (Array.isArray(schema.enum)) return schema.enum.map((item) => JSON.stringify(item)).join(' | ');
  if (Array.isArray(schema.anyOf)) return (schema.anyOf as Schema[]).map(shape).join(' | ');
  if (schema.type === 'array') return `[${shape(schema.items as Schema)}]`;
  if (schema.type === 'object') return `{${Object.entries((schema.properties ?? {}) as Record<string, Schema>).map(([name, item]) => `${name}: ${shape(item)}`).join(', ')}}`;
  return String(schema.type ?? 'any');
}

export function describeTools(tools: readonly ToolSpec[]): string {
  return [
    'Answer with exactly one JSON object: {"tool": name, "input": {...}}. Your tools:',
    ...tools.map((tool) => `- ${tool.name} ${shape(tool.inputSchema)}: ${tool.description}`),
  ].join('\n');
}

export function answerSchema(tools: readonly ToolSpec[]): Schema {
  return {
    anyOf: tools.map((tool) => ({
      type: 'object',
      properties: { tool: { type: 'string', const: tool.name }, input: plainSchema(tool.inputSchema) },
      required: ['tool', 'input'],
    })),
  };
}

/** A small model can ask for the same thing for ever. After an exact repeat it must choose another tool. */
function allowedNow({ mustCall, messages }: ModelRequest, tools: readonly ToolSpec[]): readonly ToolSpec[] {
  if (mustCall) return tools.filter((tool) => tool.name === mustCall);
  const [before, last] = messages.flatMap((message) => (message.role === 'assistant' ? message.toolCalls : [])).slice(-2);
  const repeated = before && last && before.name === last.name && JSON.stringify(before.input) === JSON.stringify(last.input);
  return repeated ? tools.filter((tool) => tool.name !== last.name) : tools;
}

function toOllama(message: ChatMessage): { role: string; content: string } {
  if (message.role === 'user') return { role: 'user', content: message.text };
  if (message.role === 'tool') return { role: 'user', content: `${message.results.map((result) => `Result of ${result.toolName}: ${result.text}`).join('\n\n')}\n\nThat call is finished. Do not repeat it. Call the tool for the next step.` };
  const [call] = message.toolCalls;
  return { role: 'assistant', content: call ? JSON.stringify({ tool: call.name, input: call.input }) : message.text };
}

export interface OllamaOptions {
  baseURL?: string;
  fetch?: typeof fetch;
  contextTokens?: number;
}

/**
 * Runs the agent on a model in Ollama on this computer. The answer is held to the tools' own schema while it is written,
 * because small models often get tool calls wrong when they are only asked nicely.
 */
export class OllamaModelClient implements ModelClient {
  readonly provider = 'Ollama on this computer';
  readonly scripted = false;
  private readonly url: URL;
  private calls = 0;

  constructor(private readonly options: OllamaOptions = {}) {
    this.url = new URL('/api/chat', options.baseURL ?? 'http://127.0.0.1:11434');
    // The window promises that nothing leaves the computer, so no other address is accepted.
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(this.url.hostname)) throw new Error('A local model must run on this computer.');
  }

  configured(): boolean {
    return true;
  }

  async generate(request: ModelRequest): Promise<ModelReply> {
    if (/cloud$/i.test(request.model)) throw new ModelCallError('That model runs on a server, not on this computer.', { retryable: false, billable: false });
    const tools = request.tools ?? [];
    const timeout = AbortSignal.timeout(request.timeoutMs);
    const signal = request.signal ? AbortSignal.any([request.signal, timeout]) : timeout;
    let body: { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number };
    try {
      const response = await (this.options.fetch ?? fetch)(this.url, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: request.model,
          stream: false,
          keep_alive: '30m',
          messages: [{ role: 'system', content: tools.length > 0 ? `${request.system}\n\n${describeTools(tools)}` : request.system }, ...request.messages.map(toOllama)],
          ...(tools.length > 0 ? { format: answerSchema(allowedNow(request, tools)) } : {}),
          options: { temperature: 0, num_ctx: this.options.contextTokens ?? 8_192, num_predict: request.maxOutputTokens },
        }),
      });
      if (!response.ok) throw new ModelCallError(response.status === 404 ? 'The local model is not installed.' : `The local model could not answer (code ${response.status}).`, { retryable: false, billable: false });
      body = (await response.json()) as typeof body;
    } catch (error) {
      if (error instanceof ModelCallError) throw error;
      if (request.signal?.aborted) throw new ModelCallError('Cancelled', { retryable: false, billable: false });
      if (timeout.aborted) throw new ModelCallError('The local model took too long to answer.', { retryable: false, billable: false });
      throw new ModelCallError('The local model could not be reached. Start Ollama and try again.', { retryable: false, billable: false });
    }
    const text = body.message?.content ?? '';
    const usage = { inputTokens: body.prompt_eval_count ?? 0, cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens: body.eval_count ?? 0 };
    if (tools.length === 0) return { text, toolCalls: [], usage };
    try {
      const call = JSON.parse(text) as { tool?: unknown; input?: unknown };
      if (typeof call.tool === 'string') return { text: '', toolCalls: [{ id: `local-${Date.now().toString(36)}-${++this.calls}`, name: call.tool, input: call.input }], usage };
    } catch {
      // Cut off at the output limit. Reported below.
    }
    throw new ModelCallError('the answer did not match the required format', { retryable: true, billable: false, invalidOutput: true });
  }
}
