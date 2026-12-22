import * as SecureStore from 'expo-secure-store';
import {
  clearStoredSession,
  getStoredSession,
  storeSession,
  type AuthSession,
} from '../src/auth/session';

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

const getItemAsync = jest.mocked(SecureStore.getItemAsync);
const setItemAsync = jest.mocked(SecureStore.setItemAsync);
const deleteItemAsync = jest.mocked(SecureStore.deleteItemAsync);

const storedSession: AuthSession = {
  accessToken: 'access-token',
  refreshToken: 'refresh-token',
  user: { id: 'user-id', email: 'user@example.com' },
};

beforeEach(() => {
  jest.clearAllMocks();
});

test('restaura la sesión guardada sin consultar la red', async () => {
  getItemAsync.mockResolvedValue(JSON.stringify(storedSession));

  await expect(getStoredSession()).resolves.toEqual(storedSession);
  expect(getItemAsync).toHaveBeenCalledTimes(1);
});

test('guarda solamente tokens e identidad, nunca la contraseña', async () => {
  await storeSession(storedSession);

  expect(setItemAsync).toHaveBeenCalledWith(
    'eventos.auth-session',
    JSON.stringify(storedSession),
  );
});

test('elimina datos corruptos y permite cerrar la sesión localmente', async () => {
  getItemAsync.mockResolvedValue('{not-json');

  await expect(getStoredSession()).resolves.toBeNull();
  expect(deleteItemAsync).toHaveBeenCalledWith('eventos.auth-session');

  await clearStoredSession();
  expect(deleteItemAsync).toHaveBeenCalledTimes(2);
});
