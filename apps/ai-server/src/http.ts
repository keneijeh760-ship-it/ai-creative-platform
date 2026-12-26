import type { ServerCode, ServerError } from '@acp/agent-runtime';

export const json = (value: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers } });

const STATUS: Record<ServerCode, number> = {
  licence_missing: 401, licence_unknown: 401, licence_off: 403, licence_ended: 403, ai_off: 503, month_used: 402, day_used: 429, service_used: 503,
  too_fast: 429, bad_request: 400, too_large: 413, model_not_allowed: 400, in_progress: 409, answer_lost: 410, provider: 502, server: 500,
};

/** A refusal the caller is meant to read. */
export class Refusal extends Error {
  readonly error: ServerError;
  constructor(code: ServerCode, message: string, details: Partial<Omit<ServerError, 'code' | 'message'>> = {}) {
    super(message);
    this.error = { code, message, retryable: false, billable: false, ...details };
  }
  get status(): number {
    return STATUS[this.error.code];
  }
}

/** Stops reading as soon as the body is too long, whatever its header says. */
export async function readBody(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  const tooLarge = () => new Refusal('too_large', 'The request is too large.');
  if (Number(request.headers.get('content-length') ?? 0) > maxBytes) throw tooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    body.set(chunk, at);
    at += chunk.byteLength;
  }
  return body;
}

export function parseJson(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body)) as unknown;
  } catch {
    throw new Refusal('bad_request', 'The request is not valid.');
  }
}

export const bearer = (request: Request): string => /^Bearer (.{1,300})$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? '';
