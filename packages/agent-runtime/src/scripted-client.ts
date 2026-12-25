import { type ModelClient, type ModelReply, type ModelRequest, ModelCallError, type ToolCall } from './model';
import type { ModelPrice } from './prices';
import { estimateInputTokens, estimateTextTokens } from './tokens';

export const SCRIPTED_MODEL = 'test/scripted';

/** Costs the same as the small model, so budget screens behave as they would for real. Nothing is charged. */
export const SCRIPTED_PRICE: ModelPrice = {
  model: SCRIPTED_MODEL,
  vendor: 'Scripted test model',
  input: 0.1,
  cachedInput: 0.01,
  cacheWrite: 0.125,
  output: 0.5,
  maxInputTokens: 200_000,
  batchFactor: null,
  vision: true,
  source: 'none, test only',
  checkedOn: '2026-12-25',
};

export interface ScriptedTurn {
  text?: string;
  toolCalls?: { name: string; input: unknown }[];
  object?: unknown;
  error?: { message: string; retryable?: boolean; billable?: boolean };
  delayMs?: number;
}

/**
 * Plays back prepared turns for tests and development. It is not AI and says so through `scripted`.
 * `pick` chooses the script from the first user message, so parallel tasks can follow different scripts.
 */
export class ScriptedModelClient implements ModelClient {
  readonly provider = 'Scripted test model';
  readonly scripted = true;
  readonly requests: ModelRequest[] = [];

  constructor(private readonly pick: (firstUserText: string) => readonly ScriptedTurn[]) {}

  configured(): boolean {
    return true;
  }

  async generate(request: ModelRequest): Promise<ModelReply> {
    this.requests.push(request);
    const first = request.messages.find((message) => message.role === 'user');
    const script = this.pick(first?.role === 'user' ? first.text : '');
    // The position comes from the conversation, so a resumed task continues where it stopped.
    const turnIndex = request.messages.filter((message) => message.role === 'assistant').length;
    const turn = script[turnIndex];
    if (!turn) throw new ModelCallError('The test script has no more turns.', { retryable: false, billable: false });
    if (turn.delayMs) {
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(resolve, turn.delayMs);
        request.signal?.addEventListener('abort', () => (clearTimeout(timer), reject(new Error('Cancelled'))), { once: true });
      });
    }
    if (turn.error) {
      throw new ModelCallError(turn.error.message, { retryable: turn.error.retryable ?? false, billable: turn.error.billable ?? false });
    }
    const toolCalls: ToolCall[] = (turn.toolCalls ?? []).map((call, i) => ({ id: `t${turnIndex}-${i}`, name: call.name, input: call.input }));
    const outputTokens = estimateTextTokens(JSON.stringify([turn.text ?? '', toolCalls, turn.object ?? null]));
    return {
      text: turn.text ?? '',
      object: turn.object,
      toolCalls,
      usage: { inputTokens: estimateInputTokens(request), cachedInputTokens: 0, cacheWriteTokens: 0, outputTokens },
    };
  }
}
