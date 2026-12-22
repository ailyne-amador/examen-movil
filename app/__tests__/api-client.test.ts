import { createApiClient } from '../src/api/client';
import type { AuthSession } from '../src/auth/session';

function response(status: number, body: unknown): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
  } as Response;
}

function mockFetch(
  handler: (url: string, init?: RequestInit) => Promise<Response>,
): typeof fetch {
  return jest.fn((input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init),
  ) as unknown as typeof fetch;
}

function session(): AuthSession {
  return {
    accessToken: 'access-old',
    refreshToken: 'refresh-token',
    user: { id: 'user-id', email: 'user@example.com' },
  };
}

const unauthorized = {
  error: { code: 'UNAUTHORIZED', message: 'No autorizado.', fields: {} },
};

describe('cliente API móvil', () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
  });

  it('comparte una sola renovación entre solicitudes simultáneas y reintenta cada una', async () => {
    let currentSession: AuthSession | null = session();
    let refreshCalls = 0;
    let protectedCalls = 0;
    const fetcher = mockFetch(async (url, init) => {
      const authorization = (init?.headers as Record<string, string>).Authorization;
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return response(200, { accessToken: 'access-new' });
      }
      if (url.endsWith('/private')) {
        protectedCalls += 1;
        return authorization === 'Bearer access-old'
          ? response(401, unauthorized)
          : response(200, { ok: true });
      }
      throw new Error(`Solicitud inesperada: ${url}`);
    });
    const api = createApiClient(
      {
        getSession: () => currentSession,
        saveSession: async (updated) => {
          currentSession = updated;
        },
        clearSession: async () => {
          currentSession = null;
        },
      },
      fetcher,
    );

    const results = await Promise.all([
      api.request<{ ok: boolean }>('/private', { auth: true }),
      api.request<{ ok: boolean }>('/private', { auth: true }),
    ]);

    expect(results).toEqual([{ ok: true }, { ok: true }]);
    expect(refreshCalls).toBe(1);
    expect(protectedCalls).toBe(4);
    expect(currentSession?.accessToken).toBe('access-new');
  });

  it('no intenta renovar un 401 de login', async () => {
    let currentSession: AuthSession | null = session();
    const fetcher = mockFetch(async () => response(401, unauthorized));
    const api = createApiClient(
      {
        getSession: () => currentSession,
        saveSession: async (updated) => {
          currentSession = updated;
        },
        clearSession: async () => {
          currentSession = null;
        },
      },
      fetcher,
    );

    await expect(
      api.request('/auth/login', {
        method: 'POST',
        body: { email: 'user@example.com', password: 'wrong-password' },
      }),
    ).rejects.toMatchObject({ status: 401 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('borra la sesión si el refresh token es rechazado', async () => {
    let currentSession: AuthSession | null = session();
    let refreshCalls = 0;
    const fetcher = mockFetch(async (url) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        return response(401, unauthorized);
      }
      return response(401, unauthorized);
    });
    const api = createApiClient(
      {
        getSession: () => currentSession,
        saveSession: async (updated) => {
          currentSession = updated;
        },
        clearSession: async () => {
          currentSession = null;
        },
      },
      fetcher,
    );

    await expect(api.request('/private', { auth: true })).rejects.toMatchObject({
      status: 401,
    });
    expect(refreshCalls).toBe(1);
    expect(currentSession).toBeNull();
  });

  it('mantiene la sesión cuando falla la red', async () => {
    const currentSession = session();
    const clearSession = jest.fn(async () => undefined);
    const api = createApiClient(
      {
        getSession: () => currentSession,
        saveSession: async () => undefined,
        clearSession,
      },
      jest.fn().mockRejectedValue(new TypeError('Network request failed')) as typeof fetch,
    );

    await expect(api.request('/private', { auth: true })).rejects.toThrow(
      'Network request failed',
    );
    expect(clearSession).not.toHaveBeenCalled();
  });
});
