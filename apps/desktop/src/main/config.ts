export interface MainConfig {
  apiBaseUrl: string;
  /** Origins presigned download URLs may point at (object storage). Anything else is refused. */
  storageOrigins: string[];
  /** Vite dev server URL in development; unset in production, where the renderer is served from app://acp. */
  rendererDevUrl: string | null;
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

export function loadMainConfig(env: NodeJS.ProcessEnv = process.env): MainConfig {
  const apiBaseUrl = origin(env.ACP_API_URL ?? 'http://localhost:4000', 'ACP_API_URL');
  const storageOrigins = (env.ACP_STORAGE_ORIGINS ?? 'http://localhost:59000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => origin(s, 'ACP_STORAGE_ORIGINS'));
  const rendererDevUrl = env.ACP_RENDERER_URL ? origin(env.ACP_RENDERER_URL, 'ACP_RENDERER_URL') : null;
  return { apiBaseUrl, storageOrigins, rendererDevUrl };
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
    `img-src 'self' data: blob: ${storage}`,
    `connect-src 'self' ${config.apiBaseUrl}${devWs}`,
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'none'",
  ].join('; ');
}
