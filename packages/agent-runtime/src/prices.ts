/**
 * Prices as data. All money is counted in whole nano-dollars (1e-9 USD), so sums never drift.
 * One dollar per million tokens is exactly 1000 nano-dollars per token.
 */

export const NANO_PER_USD = 1_000_000_000;

export interface Usage {
  /** Everything sent, including the cached part. */
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteTokens: number;
  /** Everything generated, including hidden reasoning. */
  outputTokens: number;
}

export interface ModelPrice {
  model: string;
  /** Shown to the user, for example "OpenAI". */
  vendor: string;
  /** Dollars per million tokens. */
  input: number;
  cachedInput: number;
  cacheWrite: number;
  output: number;
  /** Prompts longer than this cost more. They are refused, so one long prompt can never surprise anyone. */
  maxInputTokens: number;
  /** Share of the normal price charged by the batch endpoint, or null when there is none. */
  batchFactor: number | null;
  vision: boolean;
  source: string;
  checkedOn: string;
}

const OPENAI = 'https://developers.openai.com/api/docs/pricing';
const ANTHROPIC = 'https://platform.claude.com/docs/en/about-claude/pricing';
const GATEWAY = 'https://ai-gateway.vercel.sh/v1/models';
const CHECKED = '2026-12-25';

/** The ids are the same at OpenRouter and Vercel AI Gateway. Both charge the vendor's list price; OpenRouter adds a fee when credit is bought. */
export const MODEL_PRICES: readonly ModelPrice[] = [
  { model: 'openai/gpt-6-luna', vendor: 'OpenAI', input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5, maxInputTokens: 272_000, batchFactor: 0.5, vision: true, source: OPENAI, checkedOn: CHECKED },
  { model: 'anthropic/claude-haiku-5.5', vendor: 'Anthropic', input: 0.1, cachedInput: 0.01, cacheWrite: 0.125, output: 0.5, maxInputTokens: 100_000, batchFactor: 0.5, vision: true, source: ANTHROPIC, checkedOn: CHECKED },
  { model: 'google/gemini-2.5-flash-lite', vendor: 'Google', input: 0.1, cachedInput: 0.01, cacheWrite: 0.1, output: 0.4, maxInputTokens: 200_000, batchFactor: 0.5, vision: true, source: GATEWAY, checkedOn: CHECKED },
  { model: 'openai/gpt-6.1-terra', vendor: 'OpenAI', input: 1, cachedInput: 0.05, cacheWrite: 1.25, output: 5, maxInputTokens: 272_000, batchFactor: 0.5, vision: true, source: OPENAI, checkedOn: CHECKED },
  { model: 'anthropic/claude-sonnet-5.6', vendor: 'Anthropic', input: 2, cachedInput: 0.1, cacheWrite: 2.5, output: 10, maxInputTokens: 200_000, batchFactor: 0.5, vision: true, source: ANTHROPIC, checkedOn: CHECKED },
  { model: 'anthropic/claude-opus-5.5', vendor: 'Anthropic', input: 4, cachedInput: 0.2, cacheWrite: 5, output: 20, maxInputTokens: 200_000, batchFactor: 0.5, vision: true, source: ANTHROPIC, checkedOn: CHECKED },
];

/** Defaults from docs/ai/MODEL_AND_BUDGET.md. */
export const DEFAULT_MODELS = {
  small: 'openai/gpt-6-luna',
  fallback: 'anthropic/claude-haiku-5.5',
  strong: 'anthropic/claude-sonnet-5.6',
} as const;

export class UnknownPriceError extends Error {
  constructor(readonly model: string) {
    super(`There is no checked price for the model ${model}, so it was not called.`);
    this.name = 'UnknownPriceError';
  }
}

export class PriceTable {
  private readonly byModel: Map<string, ModelPrice>;

  constructor(prices: readonly ModelPrice[] = MODEL_PRICES) {
    for (const price of prices) {
      const numbers = [price.input, price.cachedInput, price.cacheWrite, price.output, price.maxInputTokens];
      if (numbers.some((value) => !Number.isFinite(value) || value < 0) || price.maxInputTokens <= 0) {
        throw new Error(`The price entry for ${price.model} is not valid.`);
      }
    }
    this.byModel = new Map(prices.map((price) => [price.model, price]));
  }

  get(model: string): ModelPrice {
    const price = this.byModel.get(model);
    if (!price) throw new UnknownPriceError(model);
    return price;
  }

  /** Days since the price was checked. The user interface warns when this gets large. */
  ageInDays(model: string, now = Date.now()): number {
    return Math.floor((now - Date.parse(this.get(model).checkedOn)) / 86_400_000);
  }
}

const nanoPerToken = (dollarsPerMillion: number): number => dollarsPerMillion * 1000;

/** What a finished call cost, rounded up. */
export function costOfUsage(price: ModelPrice, usage: Usage, options: { batch?: boolean } = {}): number {
  const cached = Math.min(usage.cachedInputTokens, usage.inputTokens);
  const written = Math.min(usage.cacheWriteTokens, usage.inputTokens - cached);
  const fresh = usage.inputTokens - cached - written;
  const full =
    fresh * nanoPerToken(price.input) +
    cached * nanoPerToken(price.cachedInput) +
    written * nanoPerToken(price.cacheWrite) +
    usage.outputTokens * nanoPerToken(price.output);
  return Math.ceil(full * (options.batch && price.batchFactor !== null ? price.batchFactor : 1) - 1e-6);
}

/** The most a call can cost: no cache hits, everything written to the cache, and the whole output allowance used. */
export function worstCaseCost(price: ModelPrice, maxInputTokens: number, maxOutputTokens: number): number {
  return Math.ceil(
    maxInputTokens * nanoPerToken(Math.max(price.input, price.cacheWrite)) + maxOutputTokens * nanoPerToken(price.output),
  );
}

export function usdToNano(usd: number): number {
  return Math.round(usd * NANO_PER_USD);
}

/** Small amounts keep enough digits to be told apart from zero. */
export function formatUsd(nano: number): string {
  const usd = nano / NANO_PER_USD;
  if (usd === 0) return '$0.00';
  if (usd < 0.0001) return 'under $0.0001';
  if (usd < 0.01) return `$${Number(usd.toPrecision(2))}`;
  return `$${usd < 0.1 ? usd.toFixed(3) : usd.toFixed(2)}`;
}
