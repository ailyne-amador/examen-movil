import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { createApiClient, type ApiClient } from '../api/client';
import {
  clearStoredSession,
  getStoredSession,
  storeSession,
  type AuthSession,
} from './session';

interface User {
  id: string;
  email: string;
}

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
}

interface AuthContextValue {
  session: AuthSession | null;
  isRestoringSession: boolean;
  restoreError: string | null;
  api: ApiClient;
  register: (email: string, password: string) => Promise<User>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isRestoringSession, setIsRestoringSession] = useState(true);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const sessionRef = useRef<AuthSession | null>(null);

  const saveCurrentSession = useCallback(async (next: AuthSession) => {
    await storeSession(next);
    sessionRef.current = next;
    setSession(next);
  }, []);

  const clearCurrentSession = useCallback(async () => {
    await clearStoredSession();
    sessionRef.current = null;
    setSession(null);
  }, []);

  const api = useMemo(
    () =>
      createApiClient({
        getSession: () => sessionRef.current,
        saveSession: saveCurrentSession,
        clearSession: clearCurrentSession,
      }),
    [clearCurrentSession, saveCurrentSession],
  );

  useEffect(() => {
    let mounted = true;
    getStoredSession()
      .then((stored) => {
        if (!mounted) return;
        sessionRef.current = stored;
        setSession(stored);
      })
      .catch(() => {
        if (mounted) setRestoreError('No se pudo leer la sesión guardada en este dispositivo.');
      })
      .finally(() => {
        if (mounted) setIsRestoringSession(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const register = useCallback(
    (email: string, password: string) =>
      api.request<User>('/auth/register', {
        method: 'POST',
        body: { email, password },
      }),
    [api],
  );

  const login = useCallback(
    async (email: string, password: string) => {
      const tokens = await api.request<LoginResponse>('/auth/login', {
        method: 'POST',
        body: { email, password },
      });

      try {
        const user = await api.request<User>('/auth/me', {
          accessToken: tokens.accessToken,
        });
        await saveCurrentSession({ ...tokens, user });
      } catch (error) {
        void api
          .request<void>('/auth/logout', {
            method: 'POST',
            body: { refreshToken: tokens.refreshToken },
          })
          .catch(() => undefined);
        throw error;
      }
    },
    [api, saveCurrentSession],
  );

  const logout = useCallback(async () => {
    const current = sessionRef.current;
    await clearCurrentSession();
    if (current) {
      void api
        .request<void>('/auth/logout', {
          method: 'POST',
          body: { refreshToken: current.refreshToken },
        })
        .catch(() => undefined);
    }
  }, [api, clearCurrentSession]);

  const value = useMemo(
    () => ({
      session,
      isRestoringSession,
      restoreError,
      api,
      register,
      login,
      logout,
    }),
    [api, isRestoringSession, login, logout, register, restoreError, session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth debe usarse dentro de AuthProvider.');
  return value;
}
