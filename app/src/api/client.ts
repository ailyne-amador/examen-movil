import type { AuthSession } from '../auth/session';

export interface ApiErrorBody {
  code: string;
  message: string;
  fields: Record<string, string[]>;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string[]> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiRequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
  auth?: boolean;
  accessToken?: string;
}

interface ApiClientDependencies {
  getSession: () => AuthSession | null;
  saveSession: (session: AuthSession) => Promise<void>;
  clearSession: () => Promise<void>;
}

export interface ApiClient {
  request<T>(path: string, options?: ApiRequestOptions): Promise<T>;
}

interface TokenResponse {
  accessToken: string;
}

function getApiBaseUrl(): string {
  const value = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!value) {
    throw new ApiError(
      0,
      'API_URL_NOT_CONFIGURED',
      'Configura EXPO_PUBLIC_API_URL en app/.env con la IP local del computador.',
    );
  }
  return value.replace(/\/+$/, '');
}

async function readError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as { error?: Partial<ApiErrorBody> };
    const error = body?.error;
    return new ApiError(
      response.status,
      error?.code ?? 'HTTP_ERROR',
      error?.message ?? 'La solicitud no pudo completarse.',
      error?.fields ?? {},
    );
  } catch {
    return new ApiError(response.status, 'HTTP_ERROR', 'La solicitud no pudo completarse.');
  }
}

async function readJson<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'La API devolvió una respuesta inválida.');
  }
}

export function createApiClient(
  dependencies: ApiClientDependencies,
  fetcher: typeof fetch = fetch,
): ApiClient {
  let refreshFlight: { refreshToken: string; promise: Promise<AuthSession | null> } | null = null;

  async function send(
    path: string,
    options: ApiRequestOptions,
    accessToken?: string,
  ): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    return fetcher(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    });
  }

  function refreshSession(session: AuthSession): Promise<AuthSession | null> {
    if (refreshFlight?.refreshToken === session.refreshToken) return refreshFlight.promise;

    const promise = (async (): Promise<AuthSession | null> => {
      const response = await send('/auth/refresh', {
        method: 'POST',
        body: { refreshToken: session.refreshToken },
      });

      if (response.status === 401) {
        if (dependencies.getSession()?.refreshToken === session.refreshToken) {
          await dependencies.clearSession();
        }
        return null;
      }
      if (!response.ok) throw await readError(response);

      const result = await readJson<TokenResponse>(response);
      if (typeof result.accessToken !== 'string' || result.accessToken.length === 0) {
        throw new ApiError(response.status, 'INVALID_RESPONSE', 'La API devolvió una respuesta inválida.');
      }

      const current = dependencies.getSession();
      if (!current || current.refreshToken !== session.refreshToken) return null;

      const updated = { ...current, accessToken: result.accessToken };
      await dependencies.saveSession(updated);
      return updated;
    })();

    refreshFlight = { refreshToken: session.refreshToken, promise };
    void promise.finally(() => {
      if (refreshFlight?.promise === promise) refreshFlight = null;
    }).catch(() => undefined);
    return promise;
  }

  async function request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    const session = options.auth ? dependencies.getSession() : null;
    const accessToken = options.accessToken ?? session?.accessToken;
    const response = await send(path, options, accessToken);

    if (!options.auth || !session || response.status !== 401) {
      if (!response.ok) throw await readError(response);
      return readJson<T>(response);
    }

    const current = dependencies.getSession();
    let nextSession: AuthSession | null = null;
    if (current?.refreshToken === session.refreshToken) {
      nextSession =
        current.accessToken !== session.accessToken
          ? current
          : await refreshSession(current);
    }
    if (!nextSession) throw await readError(response);

    const retried = await send(path, options, nextSession.accessToken);
    if (!retried.ok) throw await readError(retried);
    return readJson<T>(retried);
  }

  return { request };
}
