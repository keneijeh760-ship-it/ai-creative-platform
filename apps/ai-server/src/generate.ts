import { type ChatMessage, costOfUsage, estimateInputTokens, jpegSize, maxInputTokens, type ModelClient, ModelCallError, type ModelReply, type ModelRequest, PriceTable, worstCaseCost } from '@acp/agent-runtime';
import { z } from 'zod';
import { type Config, REQUEST } from './config';
import { hex, hmac, seal, sha256, unseal } from './crypto';
import type { Database } from './db';
import { json, parseJson, readBody, Refusal } from './http';
import { type Licence, licenceState, requireLicence } from './licences';
import { limitsFor, reserve, settle } from './spend';

const text = z.string();
const name = z.string().min(1).max(200);
const Call = z.strictObject({ id: name, name, input: z.unknown() });
const Message = z.discriminatedUnion('role', [
  z.strictObject({ role: z.literal('user'), text, images: z.array(z.strictObject({ data: text, caption: z.string().max(500) })).max(REQUEST.maxImages).optional() }),
  z.strictObject({ role: z.literal('assistant'), text, toolCalls: z.array(Call).max(50), model: name.optional(), raw: z.unknown().optional() }),
  z.strictObject({ role: z.literal('tool'), results: z.array(z.strictObject({ callId: name, toolName: name, text })).max(50) }),
]);
const Body = z.strictObject({
  model: name,
  system: text,
  messages: z.array(Message).min(1).max(REQUEST.maxMessages),
  tools: z.array(z.strictObject({ name, description: text, inputSchema: z.record(z.string(), z.unknown()) })).max(REQUEST.maxTools).optional(),
  mustCall: name.optional(),
  output: z.strictObject({ jsonSchema: z.record(z.string(), z.unknown()) }).optional(),
  maxOutputTokens: z.number().int().min(1),
  timeoutMs: z.number().int().min(1_000),
});

const RawPart = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text'), text, providerOptions: z.record(z.string(), z.unknown()).optional() }),
  z.strictObject({ type: z.literal('reasoning'), text, providerOptions: z.record(z.string(), z.unknown()).optional() }),
  z.strictObject({ type: z.literal('tool-call'), toolCallId: name, toolName: name, input: z.unknown(), providerOptions: z.record(z.string(), z.unknown()).optional() }),
]);
const Raw = z.array(z.strictObject({ role: z.literal('assistant'), content: z.union([text, z.array(RawPart)]) })).min(1).max(4);

/**
 * The provider's own form of an earlier answer goes back unread, so it may hold nothing that could cost extra: no
 * files, no links and no cache orders. Anything unusual is dropped and the plain form is sent instead.
 */
function safeRaw(raw: unknown): unknown {
  const parsed = Raw.safeParse(raw);
  return parsed.success && !/"cache_?control"/i.test(JSON.stringify(parsed.data)) ? parsed.data : undefined;
}

export function toModelRequest(value: unknown, config: Config): ModelRequest {
  const parsed = Body.safeParse(value);
  if (!parsed.success) throw new Refusal('bad_request', 'The request is not valid.');
  const body = parsed.data;
  if (!config.models.includes(body.model)) throw new Refusal('model_not_allowed', 'This AI model is not offered.');
  let images = 0;
  const messages = body.messages.map((message): ChatMessage => {
    if (message.role === 'assistant') return { ...message, raw: safeRaw(message.raw) };
    if (message.role === 'tool') return message;
    return {
      role: 'user',
      text: message.text,
      images: message.images?.map(({ data, caption }) => {
        const bytes = new Uint8Array(Buffer.from(data, 'base64'));
        // The size is read from the picture itself, because it decides the price.
        const size = jpegSize(bytes);
        if (++images > REQUEST.maxImages || !size || Math.max(size.width, size.height) > REQUEST.maxImageSide || Math.min(size.width, size.height) < 1) throw new Refusal('bad_request', 'A picture in the request is not valid.');
        return { bytes, ...size, caption };
      }),
    };
  });
  return { ...body, messages, maxOutputTokens: Math.min(body.maxOutputTokens, REQUEST.maxOutputTokens), timeoutMs: Math.min(body.timeoutMs, REQUEST.maxTimeoutMs) };
}

const prices = new PriceTable();
/** After this long a call without a result belongs to a server that stopped. */
const LOST_AFTER_MS = REQUEST.maxTimeoutMs + 60_000;
const MAX_KEPT_REPLY = 200_000;

export async function aiSwitchedOn(db: Database, config: Config): Promise<boolean> {
  if (!config.aiEnabled || !config.providerKey) return false;
  const row = await db.prepare("SELECT value FROM settings WHERE name = 'ai'").first<{ value: string }>();
  return row?.value !== 'off';
}

export function refuseLicence(licence: Licence, now: number): Refusal | null {
  const state = licenceState(licence, now);
  if (state === 'off') return new Refusal('licence_off', 'This licence was switched off, so AI is not available. Editing and export still work.');
  if (state === 'ended') return new Refusal('licence_ended', 'Your plan has ended, so AI is not available. Your projects, editing and export still work.');
  return null;
}

/** What an earlier request with the same id led to. Never asks the provider again. */
async function earlier(db: Database, id: string, requestHash: string, key: string, now: number): Promise<Response> {
  const call = (await db.prepare('SELECT state, request_hash, created_at, reply FROM calls WHERE id = ?').bind(id).first<{ state: string; request_hash: string; created_at: number; reply: string | null }>())!;
  if (call.request_hash !== requestHash) throw new Refusal('bad_request', 'This request id was used for something else.');
  if (call.state === 'reserved' && now - call.created_at < LOST_AFTER_MS) throw new Refusal('in_progress', 'The answer is on its way.', { retryable: true, retryAfterMs: 2_000 });
  if (!call.reply) throw new Refusal('answer_lost', 'The answer was lost on the way. Ask again.', { billable: true });
  const { status, body } = JSON.parse(await unseal(key, id, call.reply)) as { status: number; body: unknown };
  return json(body, status);
}

export async function generate(request: Request, options: { db: Database; config: Config; provider: ModelClient; now: () => number; keepAlive: (work: Promise<unknown>) => void }): Promise<Response> {
  const { db, config, provider, now, keepAlive } = options;
  const { licence, key } = await requireLicence(db, request);
  const callKey = request.headers.get('idempotency-key') ?? '';
  if (!/^[\w-]{16,80}$/.test(callKey)) throw new Refusal('bad_request', 'The request needs an id.');
  const body = await readBody(request, REQUEST.maxBytes);
  const id = await sha256(`${licence.id}:${callKey}`);
  // Keyed with the licence, so the hash cannot be used to guess what was asked.
  const requestHash = hex(await hmac(key, body));
  if (await db.prepare('SELECT 1 FROM calls WHERE id = ?').bind(id).first()) return earlier(db, id, requestHash, key, now());

  const refusal = refuseLicence(licence, now());
  if (refusal) throw refusal;
  if (!(await aiSwitchedOn(db, config))) throw new Refusal('ai_off', 'AI is switched off for everyone at the moment. Editing and export still work.');
  const modelRequest = toModelRequest(parseJson(body), config);
  const price = prices.get(modelRequest.model);
  const limit = maxInputTokens(modelRequest);
  if (estimateInputTokens(modelRequest) > price.maxInputTokens || limit > price.maxInputTokens * 2) throw new Refusal('too_large', 'The request is too long for this model.');
  const worst = worstCaseCost(price, limit, modelRequest.maxOutputTokens);
  if (!(await reserve(db, limitsFor(config, licence, now()), { id, licenceId: licence.id, model: modelRequest.model, nano: worst, requestHash, now: now() }))) return earlier(db, id, requestHash, key, now());

  const work = (async () => {
    let status = 200;
    let answer: unknown;
    let nano = worst;
    let reply: ModelReply | null = null;
    try {
      reply = await provider.generate(modelRequest);
      nano = costOfUsage(price, reply.usage);
      answer = reply;
    } catch (error) {
      const known = error instanceof ModelCallError ? error : null;
      // Without a usage report the provider may still charge, so the whole reservation counts.
      const details = known?.details ?? { retryable: false, billable: true };
      nano = details.usage ? costOfUsage(price, details.usage) : details.billable ? worst : 0;
      const refused = new Refusal('provider', known?.message ?? 'The AI provider had a problem.', details);
      status = refused.status;
      answer = { error: refused.error };
      if (!known) console.error('Model call failed', error instanceof Error ? error.name : 'unknown');
    }
    const sealed = JSON.stringify({ status, body: answer });
    await settle(db, id, { nano, inputTokens: reply?.usage.inputTokens ?? null, outputTokens: reply?.usage.outputTokens ?? null, reply: sealed.length > MAX_KEPT_REPLY ? null : await seal(key, id, sealed) });
    return json(answer, status);
  })();
  // When the user's connection drops, the call still finishes, is counted at its real cost and can be fetched again.
  keepAlive(work.catch(() => undefined));
  return work;
}
