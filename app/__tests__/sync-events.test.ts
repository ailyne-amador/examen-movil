import { ApiError, type ApiClient } from '../src/api/client';
import {
  createLocalEvent,
  deleteSyncedLocalEvents,
  getLocalEvent,
  initializeEventDatabase,
  listLocalEvents,
  queueLocalEventDeletion,
  replaceSyncedEventsFromServer,
  type NewLocalEvent,
  type RemoteEvent,
} from '../src/db/events';
import { syncLocalEvents } from '../src/sync/events';
import { createTestSQLiteDatabase, type TestSQLiteFixture } from './utils/sqlite';

const timestamp = '2026-03-01T10:00:00.000Z';

function localEvent(id: string, userId: string, title: string): NewLocalEvent {
  return {
    id,
    userId,
    title,
    description: null,
    address: null,
    latitude: null,
    longitude: null,
    placeId: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

function remoteEvent(id: string, title: string): RemoteEvent {
  return {
    id,
    title,
    description: null,
    address: null,
    latitude: null,
    longitude: null,
    placeId: null,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

describe('sincronización local de eventos', () => {
  let fixture: TestSQLiteFixture;
  let database: TestSQLiteFixture['database'];
  const request = jest.fn();
  const api = { request } as unknown as ApiClient;

  beforeEach(async () => {
    fixture = createTestSQLiteDatabase();
    database = fixture.database;
    await initializeEventDatabase(database);
    request.mockReset();
  });

  afterEach(() => fixture.raw.close());

  it('sube pendientes con PUT y descarga el resto del usuario', async () => {
    const pending = localEvent('event-pending', 'user-a', 'Evento local');
    const remoteOnly = {
      ...remoteEvent('event-remote', 'Evento remoto'),
      createdAt: '2026-03-02T10:00:00.000Z',
      updatedAt: '2026-03-02T10:00:00.000Z',
    };
    await createLocalEvent(database, pending);
    request
      .mockResolvedValueOnce(remoteEvent(pending.id, pending.title))
      .mockResolvedValueOnce([remoteEvent(pending.id, pending.title), remoteOnly]);

    const result = await syncLocalEvents(database, api, 'user-a');
    const events = await listLocalEvents(database, 'user-a');

    expect(result).toMatchObject({ synced: 1, failed: 0, retryable: false });
    expect(request).toHaveBeenNthCalledWith(1, `/events/${pending.id}`, {
      method: 'PUT',
      auth: true,
      body: {
        title: pending.title,
        description: null,
        address: null,
        latitude: null,
        longitude: null,
        placeId: null,
        createdAt: pending.createdAt,
      },
    });
    expect(request).toHaveBeenNthCalledWith(2, '/events', { auth: true });
    expect(events.map(({ id, syncStatus }) => [id, syncStatus])).toEqual([
      [remoteOnly.id, 'synced'],
      [pending.id, 'synced'],
    ]);
    expect(await listLocalEvents(database, 'user-b')).toEqual([]);
  });

  it('conserva errores transitorios como pendientes y los puede reintentar sin duplicar', async () => {
    const pending = localEvent('event-retry', 'user-a', 'Reintento');
    await createLocalEvent(database, pending);
    request
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce(remoteEvent(pending.id, pending.title))
      .mockResolvedValueOnce([remoteEvent(pending.id, pending.title)]);

    const first = await syncLocalEvents(database, api, 'user-a');
    expect(first.retryable).toBe(true);
    expect(await listLocalEvents(database, 'user-a')).toMatchObject([
      { id: pending.id, syncStatus: 'pending', syncAttempted: 1 },
    ]);

    const second = await syncLocalEvents(database, api, 'user-a');
    const events = await listLocalEvents(database, 'user-a');
    expect(second).toMatchObject({ synced: 1, retryable: false });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ id: pending.id, syncStatus: 'synced' });
    expect(request.mock.calls.filter(([path]) => path === `/events/${pending.id}`)).toHaveLength(2);
  });

  it('deja los 400 en error y no los reintenta automáticamente', async () => {
    const pending = localEvent('event-invalid', 'user-a', 'Inválido');
    await createLocalEvent(database, pending);
    request
      .mockRejectedValueOnce(
        new ApiError(400, 'VALIDATION_ERROR', 'Revisa el título.', { title: ['Inválido'] }),
      )
      .mockResolvedValueOnce([]);

    const result = await syncLocalEvents(database, api, 'user-a');

    expect(result).toMatchObject({ failed: 1, retryable: false });
    expect(await listLocalEvents(database, 'user-a')).toMatchObject([
      { id: pending.id, syncStatus: 'error', syncError: 'Revisa el título.' },
    ]);
  });

  it('al cerrar sesión borra solo las copias sincronizadas de esa cuenta', async () => {
    const synced = localEvent('event-synced', 'user-a', 'En servidor');
    const pending = localEvent('event-pending', 'user-a', 'Pendiente');
    const otherUser = localEvent('event-other', 'user-b', 'Otra cuenta');
    await createLocalEvent(database, synced);
    await createLocalEvent(database, pending);
    await createLocalEvent(database, otherUser);
    await database.runAsync(
      "UPDATE events SET sync_status = 'synced' WHERE id = ? AND user_id = ?",
      synced.id,
      'user-a',
    );
    await database.runAsync(
      "UPDATE events SET sync_status = 'synced' WHERE id = ? AND user_id = ?",
      otherUser.id,
      'user-b',
    );

    await deleteSyncedLocalEvents(database, 'user-a');

    expect(await listLocalEvents(database, 'user-a')).toMatchObject([
      { id: pending.id, syncStatus: 'pending' },
    ]);
    expect(await listLocalEvents(database, 'user-b')).toMatchObject([
      { id: otherUser.id, syncStatus: 'synced' },
    ]);
  });

  it('no pisa pendientes al descargar y elimina copias sincronizadas borradas en el servidor', async () => {
    const pending = localEvent('event-pending', 'user-a', 'Título local');
    const deleted = localEvent('event-deleted', 'user-a', 'Borrado remoto');
    const otherUser = localEvent('event-other', 'user-b', 'Otra cuenta');
    await createLocalEvent(database, pending);
    await createLocalEvent(database, deleted);
    await createLocalEvent(database, otherUser);
    await database.runAsync(
      "UPDATE events SET sync_status = 'synced' WHERE id = ? AND user_id = ?",
      deleted.id,
      'user-a',
    );
    const serverPending = { ...remoteEvent(pending.id, 'Título antiguo'), updatedAt: '2026-04-01T00:00:00.000Z' };
    const remoteOnly = {
      ...remoteEvent('event-new', 'Evento nuevo'),
      createdAt: '2026-03-02T10:00:00.000Z',
      updatedAt: '2026-03-02T10:00:00.000Z',
    };

    await replaceSyncedEventsFromServer(database, 'user-a', [serverPending, remoteOnly]);

    expect(await listLocalEvents(database, 'user-a')).toMatchObject([
      { id: remoteOnly.id, title: 'Evento nuevo', syncStatus: 'synced' },
      { id: pending.id, title: 'Título local', syncStatus: 'pending' },
    ]);
    expect(await getLocalEvent(database, 'user-a', deleted.id)).toBeNull();
    expect(await getLocalEvent(database, 'user-b', otherUser.id)).toMatchObject({
      title: 'Otra cuenta',
    });
  });

  it('elimina del teléfono un evento pendiente que nunca se intentó enviar', async () => {
    const pending = localEvent('event-never-sent', 'user-a', 'Solo local');
    await createLocalEvent(database, pending);

    expect(await queueLocalEventDeletion(database, 'user-a', pending.id)).toBe('removed');
    expect(await getLocalEvent(database, 'user-a', pending.id)).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });

  it('reintenta la eliminación de un pendiente ya enviado', async () => {
    const pending = localEvent('event-delete-retry', 'user-a', 'Borrar');
    await createLocalEvent(database, pending);
    await database.runAsync(
      'UPDATE events SET sync_attempted = 1 WHERE id = ? AND user_id = ?',
      pending.id,
      'user-a',
    );
    expect(await queueLocalEventDeletion(database, 'user-a', pending.id)).toBe('queued');
    request
      .mockRejectedValueOnce(new TypeError('Network request failed'))
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce([]);

    const first = await syncLocalEvents(database, api, 'user-a');
    const queued = await database.getFirstAsync<{ sync_status: string }>(
      'SELECT sync_status FROM events WHERE id = ?',
      pending.id,
    );
    expect(first.retryable).toBe(true);
    expect(queued?.sync_status).toBe('deleted');

    const second = await syncLocalEvents(database, api, 'user-a');
    expect(second.retryable).toBe(false);
    expect(request).toHaveBeenNthCalledWith(1, `/events/${pending.id}`, {
      method: 'DELETE',
      auth: true,
    });
    expect(request).toHaveBeenNthCalledWith(2, `/events/${pending.id}`, {
      method: 'DELETE',
      auth: true,
    });
    expect(await getLocalEvent(database, 'user-a', pending.id)).toBeNull();
  });

  it('considera confirmado un DELETE remoto que responde 404', async () => {
    const pending = localEvent('event-delete-404', 'user-a', 'Ya eliminado');
    await createLocalEvent(database, pending);
    await database.runAsync(
      'UPDATE events SET sync_attempted = 1 WHERE id = ? AND user_id = ?',
      pending.id,
      'user-a',
    );
    expect(await queueLocalEventDeletion(database, 'user-a', pending.id)).toBe('queued');
    request
      .mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'No encontrado.'))
      .mockResolvedValueOnce([]);

    const result = await syncLocalEvents(database, api, 'user-a');

    expect(result).toMatchObject({ failed: 0, retryable: false });
    expect(request).toHaveBeenNthCalledWith(1, `/events/${pending.id}`, {
      method: 'DELETE',
      auth: true,
    });
    expect(await getLocalEvent(database, 'user-a', pending.id)).toBeNull();
  });
});
