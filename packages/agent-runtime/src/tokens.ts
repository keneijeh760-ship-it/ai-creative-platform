import type { ModelRequest } from './model';

const encoder = new TextEncoder();
const PATCH = 28;
/** Image tokens per patch across the vendors we use: Anthropic bills 1 per 28 px patch, OpenAI 1.2 per 32 px patch. */
const IMAGE_FACTOR = 1.2;
/** Hidden text vendors add for tool use and structured output. Anthropic documents 286 to 406 tokens for Haiku 5.5. */
const VENDOR_OVERHEAD = 1_000;

/** For planning and for telling the user. English and JSON land near 2.5 to 4 bytes per token, so this leans high. */
export function estimateTextTokens(text: string): number {
  return Math.ceil(encoder.encode(text).length / 2.5);
}

/** Tokenisers work on bytes, so text can never become more tokens than it has bytes. */
export function maxTextTokens(text: string): number {
  return encoder.encode(text).length;
}

export function imageTokens(width: number, height: number): number {
  return Math.ceil(Math.ceil(width / PATCH) * Math.ceil(height / PATCH) * IMAGE_FACTOR);
}

/** Every piece of text in the request, the way it goes over the wire. */
function requestText(request: ModelRequest): string {
  const parts = [request.system];
  for (const message of request.messages) {
    if (message.role === 'user') parts.push(message.text, ...(message.images ?? []).map((image) => image.caption));
    else if (message.role === 'assistant') parts.push(message.raw ? JSON.stringify(message.raw) : message.text, JSON.stringify(message.toolCalls));
    else parts.push(...message.results.map((result) => `${result.callId}${result.toolName}${result.text}`));
  }
  if (request.tools) parts.push(JSON.stringify(request.tools));
  if (request.output) parts.push(JSON.stringify(request.output.jsonSchema));
  return parts.join('\n');
}

function requestImageTokens(request: ModelRequest): number {
  return request.messages
    .flatMap((message) => (message.role === 'user' ? (message.images ?? []) : []))
    .reduce((sum, image) => sum + imageTokens(image.width, image.height), 0);
}

export function estimateInputTokens(request: ModelRequest): number {
  return estimateTextTokens(requestText(request)) + requestImageTokens(request);
}

/** An upper limit, used for reservations so the spending cap holds even when the estimate is wrong. */
export function maxInputTokens(request: ModelRequest): number {
  return maxTextTokens(requestText(request)) + requestImageTokens(request) * 2 + VENDOR_OVERHEAD;
}
