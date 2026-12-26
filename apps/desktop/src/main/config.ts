import { DEFAULT_MODELS } from '@acp/agent-runtime';

export interface MainConfig {
  /** Empty when there is no server to sign in to, as in an installed app without a hosted service. */
  apiBaseUrl: string;
  /** Origins presigned download URLs may point at (object storage). Anything else is refused. */
  storageOrigins: string[];
  /** Vite dev server URL in development; unset in production, where the renderer is served from app://acp. */
  rendererDevUrl: string | null;
  director: {
    mode: 'mock' | 'vision';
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
    modelKey: env.ACP_LOCAL_DIRECTOR_MODEL ?? DEFAULT_MODELS.small,
    strongModelKey: env.ACP_LOCAL_DIRECTOR_STRONG_MODEL ?? DEFAULT_MODELS.strong,
    fallbackToMock: env.ACP_LOCAL_DIRECTOR_FALLBACK !== 'false',
  };
  return { apiBaseUrl, storageOrigins, rendererDevUrl, director };
}

export function contentSecurityPolicy(config: MainConfig): string {
  const dev = config.rendererDevUrl;
  const storage = config.storageOrigins.join(' ');
  const devWs = dev ? ` ${dev.replace(/^http/, 'ws')}` : '';
  return [
    "default-src 'self'",
    // Vite injects an inline React Refresh preamble in development only.
    `script-src 'self'${dev ? " 'unsafe-inline'" : ''}`,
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
