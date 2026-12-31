import { DEFAULT_MODELS } from '@acp/agent-runtime';

export interface MainConfig {
  /** Empty when there is no server to sign in to, as in an installed app without a hosted service. */
  apiBaseUrl: string;
  /** Origins presigned download URLs may point at (object storage). Anything else is refused. */
  storageOrigins: string[];
  /** Vite dev server URL in development; unset in production, where the renderer is served from app://acp. */
  rendererDevUrl: string | null;
  /** Our server for AI, which holds the provider key. Null in builds without one. */
  aiServerUrl: string | null;
  director: {
    mode: 'mock' | 'vision';
    /** Use the model as soon as the user has a licence. Off in tests and when rules were asked for by name. */
    followLicence: boolean;
    modelKey: string;
    /** Asked only after the cheaper model failed the checks. */
    strongModelKey: string;
    fallbackToMock: boolean;
  };
}

function origin(value: string, name: string): string {
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('protocol');
    return url.origin;
  } catch {
    throw new Error(`${name} must be an http(s) URL, got "${value}"`);
  }
}

/** Written into the build by scripts/build-main.mjs, because a packaged app has no environment of its own. */
const BUILT_IN_AI_SERVER = process.env.ACP_BUILD_AI_SERVER_URL;

/** The licence key goes to this address, so it must be encrypted on the way unless it is on this computer. */
function aiServer(value: string): string | null {
  if (!value) return null;
  const url = new URL(origin(value, 'ACP_AI_SERVER_URL'));
  if (url.protocol !== 'https:' && url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') throw new Error('ACP_AI_SERVER_URL must start with https');
  return url.origin;
}

export function loadMainConfig(env: NodeJS.ProcessEnv = process.env, packaged = false): MainConfig {
  // The local addresses are for development. An installed app must not offer a sign-in that cannot work.
  const apiUrl = env.ACP_API_URL ?? (packaged ? '' : 'http://localhost:4000');
  const apiBaseUrl = apiUrl ? origin(apiUrl, 'ACP_API_URL') : '';
  const storageOrigins = (env.ACP_STORAGE_ORIGINS ?? (packaged ? '' : 'http://localhost:19000'))
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => origin(s, 'ACP_STORAGE_ORIGINS'));
  const rendererDevUrl = env.ACP_RENDERER_URL && !packaged ? origin(env.ACP_RENDERER_URL, 'ACP_RENDERER_URL') : null;
  const requestedMode: 'mock' | 'vision' = env.ACP_LOCAL_DIRECTOR_MODE === 'vision' ? 'vision' : 'mock';
  const director: MainConfig['director'] = {
    mode: env.CI === 'true' ? 'mock' : requestedMode,
    followLicence: env.CI !== 'true' && env.ACP_LOCAL_DIRECTOR_MODE !== 'mock',
    modelKey: env.ACP_LOCAL_DIRECTOR_MODEL ?? DEFAULT_MODELS.small,
    strongModelKey: env.ACP_LOCAL_DIRECTOR_STRONG_MODEL ?? DEFAULT_MODELS.strong,
    fallbackToMock: env.ACP_LOCAL_DIRECTOR_FALLBACK !== 'false',
  };
  const aiServerUrl = aiServer((env.ACP_AI_SERVER_URL ?? BUILT_IN_AI_SERVER ?? '').trim());
  return { apiBaseUrl, storageOrigins, rendererDevUrl, aiServerUrl, director };
}

export function contentSecurityPolicy(config: MainConfig): string {
  const dev = config.rendererDevUrl;
  const storage = config.storageOrigins.join(' ');
  const devWs = dev ? ` ${dev.replace(/^http/, 'ws')}` : '';
  return [
    "default-src 'self'",
    // WebAssembly runs the model that cuts a person out. Code made from text stays blocked.
    // Vite injects an inline React Refresh preamble in development only.
    `script-src 'self' 'wasm-unsafe-eval'${dev ? " 'unsafe-inline'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: acplocal: ${storage}`,
    `media-src 'self' blob: acplocal: ${storage}`,
    `connect-src 'self' ${config.apiBaseUrl}${devWs}`,
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'none'",
  ].join('; ');
}
