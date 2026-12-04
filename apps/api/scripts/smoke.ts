/**
 * End-to-end smoke test against a running local stack (API, control-plane worker, Python AI worker, services).
 * Walks the core journey over HTTP: register, verify via Mailpit, project, brief, interpret, approve, generate,
 * download. Uses the mock providers unless real ones are configured. Run: `pnpm smoke` from the repository root.
 */
import { randomUUID } from 'node:crypto';

const API = process.env.ACP_API_URL ?? 'http://localhost:4000';
const MAILPIT = process.env.ACP_MAILPIT_URL ?? 'http://localhost:58025';

let token = '';

async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; body: T }> {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}

async function ok<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await call<T>(method, path, body);
  if (r.status >= 300) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.body)}`);
  return r.body;
}

async function until<T>(what: string, fn: () => Promise<T | null>, timeoutMs = 120_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v !== null) return v;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 750));
  }
}

function step(message: string): void {
  console.log(`- ${message}`);
}

interface Detail {
  revision: number;
  agentRuns: { id: string; status: string; isMock: boolean; errorMessage: string | null }[];
  directions: { id: string; title: string; status: string; promptSeed: string }[];
  generations: { id: string; status: string; progressMessage: string | null; settledCredits: number | null; isMock: boolean }[];
  assets: { id: string; sizeBytes: number; provenance: { generationId: string; isMock: boolean } }[];
}

async function main(): Promise<void> {
  const health = await fetch(`${API}/health`).catch(() => null);
  if (!health?.ok) throw new Error(`API not reachable at ${API}`);

  const email = `smoke-${Date.now()}@example.test`;
  const reg = await ok<{ accessToken: string }>('POST', '/v1/auth/register', { email, password: 'correct horse battery staple', displayName: 'Smoke Test' });
  token = reg.accessToken;
  step(`registered ${email}`);

  const link = await until('verification email', async () => {
    const search = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()) as { messages?: { ID: string }[] };
    const id = search.messages?.[0]?.ID;
    if (!id) return null;
    const msg = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as { Text: string };
    return /https?:\/\/\S+verify-email\?token=[\w-]+/.exec(msg.Text)?.[0] ?? null;
  }, 30_000);
  await fetch(link);
  step('verified email via Mailpit');

  const project = await ok<{ id: string }>('POST', '/v1/projects', { name: 'Smoke project', idempotencyKey: randomUUID() });
  const { leaseToken } = await ok<{ leaseToken: string }>('POST', `/v1/projects/${project.id}/lease`, { sessionId: randomUUID() });
  const detail = () => ok<Detail>('GET', `/v1/projects/${project.id}`);
  const command = async (type: string, payload: unknown, confirmed = false, idempotencyKey = randomUUID()) =>
    call<{ result: Record<string, unknown>; error?: { code: string; details: unknown } }>('POST', `/v1/projects/${project.id}/commands`, {
      type, version: 1, idempotencyKey, expectedRevision: (await detail()).revision, leaseToken, confirmed, payload,
    });
  const mustRun = async (type: string, payload: unknown) => {
    const r = await command(type, payload);
    if (r.status !== 200) throw new Error(`${type} -> ${r.status} ${JSON.stringify(r.body)}`);
    return r.body.result;
  };

  await mustRun('UpdateBrief', {
    text: 'A launch visual for a solar-powered phone charger aimed at students in Lagos. Bright, optimistic, outdoors.',
    aspectRatio: '1:1', mustInclude: ['the charger'], avoid: ['clutter'],
  });
  step('created project and saved brief');

  const { agentRunId } = (await mustRun('InterpretBrief', { directionCount: 3 })) as { agentRunId: string };
  const run = await until('interpretation', async () => {
    const r = (await detail()).agentRuns.find((a) => a.id === agentRunId);
    return r && (r.status === 'SUCCEEDED' || r.status === 'FAILED') ? r : null;
  });
  if (run.status !== 'SUCCEEDED') throw new Error(`Interpretation failed: ${run.errorMessage}`);
  const directions = (await detail()).directions.filter((d) => d.status === 'PROPOSED');
  step(`Creative Director proposed ${directions.length} directions${run.isMock ? ' (MOCK provider)' : ''}: ${directions.map((d) => d.title).join(', ')}`);

  const chosen = directions[0]!;
  await mustRun('ApproveCreativeDirection', { directionId: chosen.id });
  step(`approved "${chosen.title}"`);

  const payload = { prompt: chosen.promptSeed, aspectRatio: '1:1', variations: 2, creativeDirectionId: chosen.id, model: { mode: 'AUTO' } };
  const key = randomUUID();
  let gen = await command('GenerateImage', payload, false, key);
  if (gen.status === 428) {
    step(`confirmation required: ${JSON.stringify(gen.body.error?.details)}`);
    gen = await command('GenerateImage', payload, true, key);
  }
  if (gen.status !== 200) throw new Error(`GenerateImage -> ${gen.status} ${JSON.stringify(gen.body)}`);
  const generationId = gen.body.result.generationId as string;
  const g = await until('generation', async () => {
    const x = (await detail()).generations.find((y) => y.id === generationId);
    return x && ['SUCCEEDED', 'PARTIALLY_SUCCEEDED', 'FAILED', 'CANCELED'].includes(x.status) ? x : null;
  });
  if (g.status !== 'SUCCEEDED') throw new Error(`Generation ${g.status}: ${g.progressMessage}`);
  const assets = (await detail()).assets.filter((a) => a.provenance.generationId === generationId);
  step(`generated ${assets.length} images, charged ${g.settledCredits} credits${g.isMock ? ' (MOCK provider)' : ''}`);

  const { url } = await ok<{ url: string }>('GET', `/v1/projects/${project.id}/assets/${assets[0]!.id}/download-url`);
  const file = await fetch(url);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!file.ok || bytes.length !== assets[0]!.sizeBytes) throw new Error(`Download failed: ${file.status}, ${bytes.length} bytes`);
  const png = bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  step(`downloaded ${bytes.length} bytes (${png ? 'PNG' : 'unknown format'})`);
  console.log('Smoke test passed.');
}

main().catch((err: unknown) => {
  console.error('Smoke test FAILED:', err instanceof Error ? err.message : err);
  process.exit(1);
});
