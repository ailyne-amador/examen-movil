import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react-native';
import type { SQLiteDatabase } from 'expo-sqlite';
import { ApiError, type ApiClient } from '../src/api/client';
import {
  createLocalEvent,
  getLocalEvent,
  initializeEventDatabase,
  type NewLocalEvent,
} from '../src/db/events';
import EventDetailScreen from '../app/(app)/events/[id]';
import { createTestSQLiteDatabase, type TestSQLiteFixture } from './utils/sqlite';

let mockDatabase: SQLiteDatabase;
let mockIsOnline = true;
let mockHardwareBack: (() => boolean) | null = null;
const mockRouter = { back: jest.fn() };
const mockAlert = jest.fn();
const mockOpenURL = jest.fn().mockResolvedValue(undefined);
const mockAccessibilityAnnouncement = jest.fn();
const mockApiRequest = jest.fn();
const mockApi = { request: mockApiRequest } as unknown as ApiClient;
const mockSyncNow = jest.fn();

jest.mock('expo-sqlite', () => ({
  useSQLiteContext: () => mockDatabase,
}));

jest.mock('expo-router', () => {
  const React = require('react');
  return {
    useFocusEffect: (callback: () => void | (() => void)) =>
      React.useEffect(callback, [callback]),
    useLocalSearchParams: () => ({ id: 'event-one' }),
    useRouter: () => mockRouter,
  };
});

jest.mock('../src/auth/AuthProvider', () => ({
  useAuth: () => ({
    api: mockApi,
    session: { user: { id: 'user-a' } },
  }),
}));

jest.mock('../src/network/NetworkStatusProvider', () => ({
  useNetworkStatus: () => ({ isOnline: mockIsOnline }),
}));

jest.mock('../src/sync/EventSyncProvider', () => ({
  useEventSync: () => ({ syncNow: mockSyncNow, syncVersion: 0 }),
}));

jest.mock('react-native', () => {
  const actual = jest.requireActual('react-native');
  return new Proxy(actual, {
    get(target, property, receiver) {
      if (property === 'Alert') return { alert: mockAlert };
      if (property === 'Linking') return { openURL: mockOpenURL };
      if (property === 'AccessibilityInfo') {
        return { announceForAccessibility: mockAccessibilityAnnouncement };
      }
      if (property === 'BackHandler') {
        return {
          addEventListener: (_event: string, listener: () => boolean) => {
            mockHardwareBack = listener;
            return { remove: jest.fn() };
          },
        };
      }
      return Reflect.get(target, property, receiver);
    },
  });
});

const timestamp = '2026-03-01T10:00:00.000Z';
const baseEvent: NewLocalEvent = {
  id: 'event-one',
  userId: 'user-a',
  title: 'Taller original',
  description: null,
  address: null,
  latitude: null,
  longitude: null,
  placeId: null,
  createdAt: timestamp,
  updatedAt: timestamp,
};

let fixture: TestSQLiteFixture;

async function seedEvent(
  syncStatus: 'pending' | 'synced' = 'pending',
  overrides: Partial<NewLocalEvent> = {},
): Promise<NewLocalEvent> {
  const event = { ...baseEvent, ...overrides };
  await createLocalEvent(mockDatabase, event);
  if (syncStatus === 'synced') {
    await mockDatabase.runAsync(
      "UPDATE events SET sync_status = 'synced' WHERE id = ? AND user_id = ?",
      event.id,
      event.userId,
    );
  }
  return event;
}

async function renderDetail() {
  await render(<EventDetailScreen />);
  await screen.findByText('Taller original');
}

beforeEach(async () => {
  fixture = createTestSQLiteDatabase();
  mockDatabase = fixture.database;
  await initializeEventDatabase(mockDatabase);
  mockIsOnline = true;
  mockHardwareBack = null;
  mockRouter.back.mockReset();
  mockAlert.mockReset();
  mockOpenURL.mockReset().mockResolvedValue(undefined);
  mockAccessibilityAnnouncement.mockReset();
  mockApiRequest.mockReset().mockResolvedValue([]);
  mockSyncNow.mockReset().mockResolvedValue(null);
});

afterEach(async () => {
  await cleanup();
  fixture.raw.close();
});

describe('detalle de eventos', () => {
  it('muestra Guardar cambios solo mientras hay una edición distinta y guarda el título en la API', async () => {
    const event = await seedEvent('synced');
    const remote = {
      ...event,
      title: 'Taller actualizado',
      description: 'Detalles actualizados',
      updatedAt: '2026-03-02T10:00:00.000Z',
    };
    mockApiRequest.mockResolvedValueOnce(remote);
    await renderDetail();

    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull();
    await fireEvent.press(
      screen.getByRole('button', { name: /Toca para editar el título/ }),
    );
    const titleInput = screen.getByLabelText('Título del evento');
    await fireEvent.changeText(titleInput, 'Temporal');
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeTruthy();
    await fireEvent.changeText(titleInput, event.title);
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull();
    await fireEvent.changeText(titleInput, '  Taller actualizado  ');
    await fireEvent.press(screen.getByRole('button', { name: 'Añadir descripción' }));
    await fireEvent.changeText(
      screen.getByLabelText('Descripción del evento'),
      'Detalles actualizados',
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(() => expect(mockApiRequest).toHaveBeenCalledWith(
      '/events/event-one',
      {
        method: 'PATCH',
        auth: true,
        body: {
          title: 'Taller actualizado',
          description: 'Detalles actualizados',
          address: null,
          latitude: null,
          longitude: null,
          placeId: null,
        },
      },
    ));
    expect(await getLocalEvent(mockDatabase, 'user-a', event.id)).toMatchObject({
      title: 'Taller actualizado',
      description: 'Detalles actualizados',
      syncStatus: 'synced',
    });
  });

  it('rechaza un título vacío sin guardar cambios', async () => {
    await seedEvent();
    await renderDetail();

    await fireEvent.press(
      screen.getByRole('button', { name: /Toca para editar el título/ }),
    );
    await fireEvent.changeText(screen.getByLabelText('Título del evento'), '   ');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(screen.getByText('Escribe un título para el evento.')).toBeTruthy();
    expect(await getLocalEvent(mockDatabase, 'user-a', 'event-one')).toMatchObject({
      title: 'Taller original',
    });
    expect(mockApiRequest).not.toHaveBeenCalled();
  });

  it('conserva el borrador cuando falla el guardado remoto', async () => {
    await seedEvent('synced');
    mockApiRequest.mockRejectedValueOnce(new ApiError(500, 'SERVER_ERROR', 'Falla del servidor.'));
    await renderDetail();

    await fireEvent.press(
      screen.getByRole('button', { name: /Toca para editar el título/ }),
    );
    const titleInput = screen.getByLabelText('Título del evento');
    await fireEvent.changeText(titleInput, 'Cambio que se conserva');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(await screen.findByText('Falla del servidor.')).toBeTruthy();
    expect(screen.getByLabelText('Título del evento').props.value).toBe('Cambio que se conserva');
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeTruthy();
    expect(await getLocalEvent(mockDatabase, 'user-a', 'event-one')).toMatchObject({
      title: 'Taller original',
    });
  });

  it('bloquea texto de dirección si no se elige una sugerencia', async () => {
    await seedEvent();
    await renderDetail();

    await fireEvent.press(screen.getByRole('button', { name: 'Añadir dirección' }));
    await fireEvent.changeText(screen.getByLabelText('Dirección'), 'Calle escrita a mano');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    expect(screen.getByText('Elige una sugerencia o borra el texto de dirección.')).toBeTruthy();
    expect(await getLocalEvent(mockDatabase, 'user-a', 'event-one')).toMatchObject({
      address: null,
      title: 'Taller original',
    });
    expect(mockApiRequest.mock.calls.some(([path]) => path === '/events/event-one')).toBe(false);
  });

  it('edita eventos pendientes sin conexión y los deja pendientes para sincronizar', async () => {
    await seedEvent();
    mockIsOnline = false;
    await renderDetail();

    await fireEvent.press(
      screen.getByRole('button', { name: /Toca para editar el título/ }),
    );
    await fireEvent.changeText(screen.getByLabelText('Título del evento'), 'Cambio local');
    await fireEvent.press(screen.getByRole('button', { name: 'Guardar cambios' }));

    await waitFor(async () => expect(await getLocalEvent(
      mockDatabase,
      'user-a',
      'event-one',
    )).toMatchObject({ title: 'Cambio local', syncStatus: 'pending' }));
    expect(mockApiRequest).not.toHaveBeenCalled();
    expect(mockSyncNow).toHaveBeenCalled();
  });

  it('mantiene en solo lectura un evento sincronizado sin conexión', async () => {
    await seedEvent('synced');
    mockIsOnline = false;
    await renderDetail();

    expect(screen.getByText(/está en solo lectura/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Toca para editar el título/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Eliminar evento' })).toBeNull();
  });

  it('cancelar la edición de dirección restaura el valor y oculta Guardar cambios', async () => {
    const event = await seedEvent('synced', {
      address: 'Avenida Libertador 123, Santiago, Chile',
      latitude: -33.4372,
      longitude: -70.6506,
      placeId: 'place-123',
    });
    await renderDetail();

    await fireEvent.press(screen.getByRole('button', { name: 'Editar dirección' }));
    expect(screen.queryByRole('button', { name: 'Ver ubicación en el mapa' })).toBeNull();
    const addressInput = screen.getByLabelText('Dirección');
    await fireEvent.changeText(addressInput, 'Calle nueva, Santiago');
    expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancelar edición de dirección' }));

    expect(screen.getByText('Avenida Libertador 123, Santiago, Chile')).toBeTruthy();
    expect(screen.queryByLabelText('Dirección')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Guardar cambios' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ver ubicación en el mapa' })).toBeTruthy();
  });

  it('abre Google Maps con las coordenadas guardadas', async () => {
    await seedEvent('synced', {
      address: 'Avenida Libertador 123, Santiago, Chile',
      latitude: -33.4372,
      longitude: -70.6506,
      placeId: 'place-123',
    });
    await renderDetail();

    await fireEvent.press(screen.getByRole('button', { name: 'Ver ubicación en el mapa' }));
    await waitFor(() => expect(mockOpenURL).toHaveBeenCalledWith(
      'https://www.google.com/maps/search/?api=1&query=-33.4372,-70.6506',
    ));
  });

  it('solicita confirmación y elimina el evento al confirmar', async () => {
    const event = await seedEvent('synced');
    await renderDetail();

    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar evento' }));
    expect(mockAlert).toHaveBeenCalledWith(
      'Eliminar evento',
      expect.stringContaining(event.title),
      expect.any(Array),
    );
    const actions = mockAlert.mock.calls[0]?.[2] as Array<{ onPress?: () => void }>;
    actions[0]?.onPress?.();
    expect(mockApiRequest).not.toHaveBeenCalled();
    expect(mockRouter.back).not.toHaveBeenCalled();
    await act(async () => actions[1]?.onPress?.());

    await waitFor(() => expect(mockApiRequest).toHaveBeenCalledWith(
      '/events/event-one',
      { method: 'DELETE', auth: true },
    ));
    await waitFor(async () => expect(await getLocalEvent(
      mockDatabase,
      'user-a',
      event.id,
    )).toBeNull());
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('considera 404 como eliminación confirmada', async () => {
    const event = await seedEvent('synced');
    mockApiRequest.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'No encontrado.'));
    await renderDetail();

    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar evento' }));
    const actions = mockAlert.mock.calls[0]?.[2] as Array<{ onPress?: () => void }>;
    await act(async () => actions[1]?.onPress?.());

    await waitFor(async () => expect(await getLocalEvent(
      mockDatabase,
      'user-a',
      event.id,
    )).toBeNull());
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('mantiene el evento si falla el DELETE remoto', async () => {
    await seedEvent('synced');
    mockApiRequest.mockRejectedValueOnce(new ApiError(500, 'SERVER_ERROR', 'Falla del servidor.'));
    await renderDetail();

    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar evento' }));
    const actions = mockAlert.mock.calls[0]?.[2] as Array<{ onPress?: () => void }>;
    await act(async () => actions[1]?.onPress?.());

    expect(await screen.findByText('Falla del servidor.')).toBeTruthy();
    expect(await getLocalEvent(mockDatabase, 'user-a', 'event-one')).toMatchObject({
      title: 'Taller original',
      syncStatus: 'synced',
    });
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it('conserva como tombstone la eliminación pendiente sin conexión', async () => {
    const event = await seedEvent();
    await mockDatabase.runAsync(
      'UPDATE events SET sync_attempted = 1 WHERE id = ? AND user_id = ?',
      event.id,
      event.userId,
    );
    mockIsOnline = false;
    await renderDetail();

    await fireEvent.press(screen.getByRole('button', { name: 'Eliminar evento' }));
    const actions = mockAlert.mock.calls[0]?.[2] as Array<{ onPress?: () => void }>;
    await act(async () => actions[1]?.onPress?.());

    await waitFor(async () => expect(await mockDatabase.getFirstAsync<{ sync_status: string }>(
      'SELECT sync_status FROM events WHERE id = ?',
      event.id,
    )).toMatchObject({ sync_status: 'deleted' }));
    expect(mockApiRequest).not.toHaveBeenCalled();
    expect(mockSyncNow).not.toHaveBeenCalled();
  });


  it('intercepta el botón atrás de Android y advierte si hay cambios sin guardar', async () => {
    await seedEvent();
    await renderDetail();
    await fireEvent.press(
      screen.getByRole('button', { name: /Toca para editar el título/ }),
    );
    await fireEvent.changeText(screen.getByLabelText('Título del evento'), 'Cambio sin guardar');

    expect(mockHardwareBack?.()).toBe(true);
    expect(mockAlert).toHaveBeenCalledWith(
      'Cambios sin guardar',
      expect.any(String),
      expect.any(Array),
    );
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});
