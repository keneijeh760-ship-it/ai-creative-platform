import type {
  ApiErrorBody,
  AspectRatio,
  AssetDependenciesView,
  AuthTokensResponse,
  BillingAccountView,
  CommandEnvelopeInput,
  CommandResult,
  CreateProjectRequestInput,
  CreateUploadIntentRequestInput,
  DownloadUrlView,
  ErrorCode,
  LedgerEntryView,
  MeResponse,
  ModelOperation,
  ModelView,
  OperationView,
  OrganizationView,
  ProjectDetailView,
  ProjectSummaryView,
  RoutingPreviewView,
  UpdatePreferencesRequest,
  UploadIntentView,
} from '@acp/contracts';
import type { PlatformAdapter } from '../platform';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'NETWORK_ERROR',
    message: string,
    readonly details?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const isApiError = (e: unknown, code?: ApiError['code']): e is ApiError =>
  e instanceof ApiError && (code === undefined || e.code === code);

export interface AcquiredLease {
  leaseToken: string;
  expiresAt: string;
  heartbeatIntervalMs: number;
}

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface RequestOptions {
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  auth?: boolean;
}

/**
 * Typed HTTP client for the platform API. Keeps the access token in memory only and transparently
 * refreshes it once per expiry (single-flight) using the host-stored refresh token.
 */
export class ApiClient {
  private accessToken: string | null = null;
  private refreshInFlight: Promise<boolean> | null = null;
  private sessionEndedListener: (() => void) | null = null;

  constructor(private readonly platform: PlatformAdapter) {}

  onSessionEnded(listener: () => void): void {
    this.sessionEndedListener = listener;
  }

  get hasSession(): boolean {
    return this.accessToken !== null;
  }

  async adoptTokens(tokens: AuthTokensResponse): Promise<MeResponse> {
    this.accessToken = tokens.accessToken;
    await this.platform.setRefreshToken(tokens.refreshToken);
    return tokens.user;
  }

  /** Restores a session from the stored refresh token. Returns null when there is no usable session. */
  async restoreSession(): Promise<MeResponse | null> {
    const ok = await this.refreshAccessToken();
    return ok ? this.me() : null;
  }

  async endSession(): Promise<void> {
    const refreshToken = await this.platform.getRefreshToken();
    this.accessToken = null;
    await this.platform.clearRefreshToken();
    if (refreshToken) {
      await this.request<void>('POST', '/v1/auth/logout', { body: { refreshToken }, auth: false }).catch(() => undefined);
    }
  }

  // Identity
  register = (body: { email: string; password: string; displayName: string }) =>
    this.request<AuthTokensResponse>('POST', '/v1/auth/register', { body, auth: false });
  login = (body: { email: string; password: string }) =>
    this.request<AuthTokensResponse>('POST', '/v1/auth/login', { body, auth: false });
  me = () => this.request<MeResponse>('GET', '/v1/me');
  updatePreferences = (body: UpdatePreferencesRequest) => this.request<MeResponse>('PATCH', '/v1/me/preferences', { body });
  resendVerification = () =>
    this.request<{ sent: boolean; alreadyVerified: boolean }>('POST', '/v1/auth/resend-verification', { body: {} });

  // Organisations and billing
  organizations = () => this.request<OrganizationView[]>('GET', '/v1/organizations');
  billingAccounts = () => this.request<BillingAccountView[]>('GET', '/v1/billing/accounts');
  ledger = (accountId: string) => this.request<LedgerEntryView[]>('GET', `/v1/billing/accounts/${accountId}/ledger`);

  // Models
  models = () => this.request<ModelView[]>('GET', '/v1/models');
  routePreview = (query: { operation: ModelOperation; aspectRatio?: AspectRatio; variations?: number }) =>
    this.request<RoutingPreviewView>('GET', '/v1/models/route-preview', { query });

  // Projects
  listProjects = (includeArchived = false) =>
    this.request<ProjectSummaryView[]>('GET', '/v1/projects', { query: { includeArchived } });
  createProject = (body: CreateProjectRequestInput) => this.request<ProjectDetailView>('POST', '/v1/projects', { body });
  project = (projectId: string, leaseToken: string | null) =>
    this.request<ProjectDetailView>('GET', `/v1/projects/${projectId}`, {
      headers: leaseToken ? { 'x-lease-token': leaseToken } : undefined,
    });
  operations = (projectId: string) => this.request<OperationView[]>('GET', `/v1/projects/${projectId}/operations`);
  command = <R = unknown>(projectId: string, envelope: CommandEnvelopeInput) =>
    this.request<CommandResult<R>>('POST', `/v1/projects/${projectId}/commands`, { body: envelope });

  // Leases
  acquireLease = (projectId: string, sessionId: string) =>
    this.request<AcquiredLease>('POST', `/v1/projects/${projectId}/lease`, { body: { sessionId } });
  heartbeatLease = (projectId: string, leaseToken: string) =>
    this.request<{ expiresAt: string }>('POST', `/v1/projects/${projectId}/lease/heartbeat`, { body: { leaseToken } });
  releaseLease = (projectId: string, leaseToken: string) =>
    this.request<void>('DELETE', `/v1/projects/${projectId}/lease`, { body: { leaseToken } });

  // Assets
  createUploadIntent = (projectId: string, body: CreateUploadIntentRequestInput) =>
    this.request<UploadIntentView>('POST', `/v1/projects/${projectId}/assets/upload-intents`, { body });
  downloadUrl = (projectId: string, assetId: string) =>
    this.request<DownloadUrlView>('GET', `/v1/projects/${projectId}/assets/${assetId}/download-url`);
  assetDependencies = (projectId: string, assetId: string) =>
    this.request<AssetDependenciesView>('GET', `/v1/projects/${projectId}/assets/${assetId}/dependencies`);

  async request<T>(method: Method, path: string, opts: RequestOptions = {}): Promise<T> {
    const auth = opts.auth !== false;
    try {
      return await this.send<T>(method, path, opts, auth);
    } catch (err) {
      if (auth && isApiError(err, 'UNAUTHENTICATED') && (await this.refreshAccessToken())) {
        return this.send<T>(method, path, opts, auth);
      }
      throw err;
    }
  }

  private async send<T>(method: Method, path: string, opts: RequestOptions, auth: boolean): Promise<T> {
    const url = new URL(path, this.platform.apiBaseUrl);
    for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
    const headers: Record<string, string> = { Accept: 'application/json', ...opts.headers };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (auth) {
      if (!this.accessToken) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in required');
      headers.Authorization = `Bearer ${this.accessToken}`;
    }

    let res: Response;
    try {
      res = await fetch(url, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
    } catch {
      throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection and that the API is running.');
    }
    if (res.status === 204) return undefined as T;
    const text = await res.text();
    const json: unknown = text ? safeJson(text) : undefined;
    if (!res.ok) {
      const body = json as Partial<ApiErrorBody> | undefined;
      throw new ApiError(
        res.status,
        body?.error?.code ?? 'INTERNAL',
        body?.error?.message ?? `Request failed (${res.status})`,
        body?.error?.details,
        body?.error?.requestId,
      );
    }
    return json as T;
  }

  private refreshAccessToken(): Promise<boolean> {
    this.refreshInFlight ??= (async () => {
      try {
        const refreshToken = await this.platform.getRefreshToken();
        if (!refreshToken) return false;
        try {
          const tokens = await this.send<AuthTokensResponse>('POST', '/v1/auth/refresh', { body: { refreshToken } }, false);
          await this.adoptTokens(tokens);
          return true;
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            this.accessToken = null;
            await this.platform.clearRefreshToken();
            this.sessionEndedListener?.();
          }
          return false;
        }
      } finally {
        this.refreshInFlight = null;
      }
    })();
    return this.refreshInFlight;
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
