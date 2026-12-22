import * as SecureStore from 'expo-secure-store';

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
  };
}

const SESSION_KEY = 'eventos.auth-session';

function isAuthSession(value: unknown): value is AuthSession {
  if (typeof value !== 'object' || value === null) return false;

  const candidate = value as Partial<AuthSession>;
  return (
    typeof candidate.accessToken === 'string' &&
    candidate.accessToken.length > 0 &&
    typeof candidate.refreshToken === 'string' &&
    candidate.refreshToken.length > 0 &&
    typeof candidate.user?.id === 'string' &&
    candidate.user.id.length > 0 &&
    typeof candidate.user.email === 'string' &&
    candidate.user.email.length > 0
  );
}

export async function getStoredSession(): Promise<AuthSession | null> {
  const stored = await SecureStore.getItemAsync(SESSION_KEY);
  if (stored === null) return null;

  try {
    const parsed: unknown = JSON.parse(stored);
    if (isAuthSession(parsed)) return parsed;
  } catch {
    // Remove data left by an interrupted write or an older incompatible format.
  }

  await SecureStore.deleteItemAsync(SESSION_KEY);
  return null;
}

export async function storeSession(session: AuthSession): Promise<void> {
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
}

export async function clearStoredSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY);
}
