import { cleanup, render, waitFor } from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { createLocalEvent, initializeEventDatabase, listLocalEvents, type RemoteEvent } from '../src/db/events';
import { EventSyncProvider } from '../src/sync/EventSyncProvider';
import { createTestSQLiteDatabase } from './utils/sqlite';

let mockDatabase: SQLiteDatabase;
const mockApiRequest = jest.fn();
const mockApi = { request: mockApiRequest };
const mockAccessibilityAnnouncement = jest.fn();

jest.mock('expo-sqlite', () => ({
  useSQLiteContext: () => mockDatabase,
}));

jest.mock('../src/auth/AuthProvider', () => ({
  useAuth: () => ({
    api: mockApi,
    session: { user: { id: 'user-a' } },
  }),
}));

jest.mock('../src/network/NetworkStatusProvider', () => ({
  useNetworkStatus: () => ({ isOnline: true }),
}));

jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native');
  return new Proxy(actual, {
    get(target, property, receiver) {
      if (property === 'AppState') {
        return {
          currentState: 'active',
          addEventListener: () => ({ remove: () => undefined }),
        };
      }
      if (property === 'AccessibilityInfo') {
        return { announceForAccessibility: mockAccessibilityAnnouncement };
      }
      return Reflect.get(target, property, receiver);
    },
  });
});

const remoteEvent: RemoteEvent = {
  id: 'event-retry',
  title: 'Evento pendiente',
  description: null,
  address: null,
  latitude: null,
  longitude: null,
  placeId: null,
  createdAt: '2026-03-01T10:00:00.000Z',
  updatedAt: '2026-03-01T10:00:00.000Z',
};

describe('reintento automático de sincronización', () => {
  it('sube un pendiente cuando el servidor vuelve a responder', async () => {
    const fixture = createTestSQLiteDatabase();
    mockDatabase = fixture.database;
    await initializeEventDatabase(mockDatabase);
    await createLocalEvent(mockDatabase, {
      ...remoteEvent,
      userId: 'user-a',
    });
    mockApiRequest
      .mockReset()
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce(remoteEvent)
      .mockResolvedValueOnce([remoteEvent]);

    try {
      await render(
        <EventSyncProvider>
          <></>
        </EventSyncProvider>,
      );
      await waitFor(() => expect(mockApiRequest).toHaveBeenCalledTimes(1));
      expect((await listLocalEvents(mockDatabase, 'user-a'))[0]?.syncStatus).toBe('pending');
      await waitFor(() => expect(mockApiRequest).toHaveBeenCalledTimes(3), { timeout: 4000 });
      expect((await listLocalEvents(mockDatabase, 'user-a'))[0]).toMatchObject({
        id: remoteEvent.id,
        syncStatus: 'synced',
        syncError: null,
      });
      expect(mockAccessibilityAnnouncement).not.toHaveBeenCalled();
    } finally {
      await cleanup();
      fixture.raw.close();
    }
  });
});
