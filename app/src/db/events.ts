import type { SQLiteDatabase } from 'expo-sqlite';

export type EventSyncStatus = 'pending' | 'synced' | 'error' | 'deleted';

export interface LocalEvent {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  placeId: string | null;
  createdAt: string;
  updatedAt: string;
  syncStatus: EventSyncStatus;
  syncError: string | null;
  syncAttempted: number;
}

export interface RemoteEvent {
  id: string;
  title: string;
  description: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  placeId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type NewLocalEvent = Pick<
  LocalEvent,
  | 'id'
  | 'userId'
  | 'title'
  | 'description'
  | 'address'
  | 'latitude'
  | 'longitude'
  | 'placeId'
  | 'createdAt'
  | 'updatedAt'
>;

const DATABASE_VERSION = 1;
const LOCAL_EVENT_COLUMNS = `
  id,
  user_id AS userId,
  title,
  description,
  address,
  latitude,
  longitude,
  place_id AS placeId,
  created_at AS createdAt,
  updated_at AS updatedAt,
  sync_status AS syncStatus,
  sync_error AS syncError,
  sync_attempted AS syncAttempted
`;

export async function initializeEventDatabase(
  database: SQLiteDatabase,
): Promise<void> {
  const version = await database.getFirstAsync<{ user_version: number }>(
    'PRAGMA user_version',
  );
  if (!version) throw new Error('No se pudo leer la versión de SQLite.');
  if (version.user_version > DATABASE_VERSION) {
    throw new Error('La base local requiere una versión más reciente de la app.');
  }
  if (version.user_version === DATABASE_VERSION) return;

  await database.withTransactionAsync(async () => {
    await database.execAsync(`
      CREATE TABLE events (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
        description TEXT CHECK (description IS NULL OR length(description) <= 2000),
        address TEXT CHECK (address IS NULL OR length(address) BETWEEN 1 AND 500),
        latitude REAL CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
        longitude REAL CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
        place_id TEXT CHECK (place_id IS NULL OR length(place_id) BETWEEN 1 AND 1000),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        sync_status TEXT NOT NULL DEFAULT 'pending'
          CHECK (sync_status IN ('pending', 'synced', 'error', 'deleted')),
        sync_error TEXT,
        sync_attempted INTEGER NOT NULL DEFAULT 0 CHECK (sync_attempted IN (0, 1)),
        CHECK (
          (address IS NULL AND latitude IS NULL AND longitude IS NULL AND place_id IS NULL)
          OR
          (address IS NOT NULL AND latitude IS NOT NULL AND longitude IS NOT NULL AND place_id IS NOT NULL)
        )
      );
      CREATE INDEX events_by_user_created_at ON events (user_id, created_at DESC);
      PRAGMA user_version = ${DATABASE_VERSION};
    `);
  });
}

export async function createLocalEvent(
  database: SQLiteDatabase,
  event: NewLocalEvent,
): Promise<void> {
  await database.runAsync(
    `INSERT INTO events (
      id, user_id, title, description, address, latitude, longitude, place_id,
      created_at, updated_at, sync_status, sync_error, sync_attempted
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, 0)`,
    event.id,
    event.userId,
    event.title,
    event.description,
    event.address,
    event.latitude,
    event.longitude,
    event.placeId,
    event.createdAt,
    event.updatedAt,
  );
}

export async function listLocalEvents(
  database: SQLiteDatabase,
  userId: string,
): Promise<LocalEvent[]> {
  return database.getAllAsync<LocalEvent>(
    `SELECT ${LOCAL_EVENT_COLUMNS}
    FROM events
    WHERE user_id = ? AND sync_status != 'deleted'
    ORDER BY created_at DESC`,
    userId,
  );
}

type EditableEvent = Pick<
  RemoteEvent,
  'title' | 'description' | 'address' | 'latitude' | 'longitude' | 'placeId'
>;

export async function updateLocalEvent(
  database: SQLiteDatabase,
  userId: string,
  id: string,
  event: EditableEvent,
  updatedAt: string,
  syncStatus: 'pending' | 'synced',
): Promise<void> {
  const result = await database.runAsync(
    `UPDATE events SET
      title = ?, description = ?, address = ?, latitude = ?, longitude = ?, place_id = ?,
      updated_at = ?, sync_status = ?, sync_error = NULL
    WHERE id = ? AND user_id = ? AND sync_status IN ('pending', 'error', 'synced')`,
    event.title,
    event.description,
    event.address,
    event.latitude,
    event.longitude,
    event.placeId,
    updatedAt,
    syncStatus,
    id,
    userId,
  );
  if (result.changes === 0) throw new Error('El evento ya no está disponible.');
}

export async function listPendingLocalEvents(
  database: SQLiteDatabase,
  userId: string,
): Promise<LocalEvent[]> {
  return database.getAllAsync<LocalEvent>(
    `SELECT ${LOCAL_EVENT_COLUMNS}
    FROM events
    WHERE user_id = ? AND sync_status = 'pending'
    ORDER BY created_at ASC`,
    userId,
  );
}

export async function getLocalEvent(
  database: SQLiteDatabase,
  userId: string,
  id: string,
): Promise<LocalEvent | null> {
  return database.getFirstAsync<LocalEvent>(
    `SELECT ${LOCAL_EVENT_COLUMNS}
    FROM events
    WHERE user_id = ? AND id = ? AND sync_status != 'deleted'`,
    userId,
    id,
  );
}

export async function beginLocalEventSync(
  database: SQLiteDatabase,
  userId: string,
  pending: Pick<LocalEvent, 'id' | 'updatedAt'>,
): Promise<boolean> {
  const result = await database.runAsync(
    `UPDATE events
    SET sync_error = NULL, sync_attempted = 1
    WHERE id = ? AND user_id = ? AND updated_at = ? AND sync_status = 'pending'`,
    pending.id,
    userId,
    pending.updatedAt,
  );
  return result.changes > 0;
}

export async function markLocalEventSynced(
  database: SQLiteDatabase,
  userId: string,
  pending: Pick<LocalEvent, 'id' | 'updatedAt'>,
  remote: RemoteEvent,
): Promise<boolean> {
  const result = await database.runAsync(
    `UPDATE events SET
      title = ?, description = ?, address = ?, latitude = ?, longitude = ?, place_id = ?,
      created_at = ?, updated_at = ?, sync_status = 'synced', sync_error = NULL,
      sync_attempted = 1
    WHERE id = ? AND user_id = ? AND updated_at = ? AND sync_status = 'pending'`,
    remote.title,
    remote.description,
    remote.address,
    remote.latitude,
    remote.longitude,
    remote.placeId,
    remote.createdAt,
    remote.updatedAt,
    pending.id,
    userId,
    pending.updatedAt,
  );
  return result.changes > 0;
}

export async function markLocalEventSyncFailure(
  database: SQLiteDatabase,
  userId: string,
  pending: Pick<LocalEvent, 'id' | 'updatedAt'>,
  status: 'pending' | 'error',
  message: string,
): Promise<void> {
  await database.runAsync(
    `UPDATE events
    SET sync_status = ?, sync_error = ?, sync_attempted = 1
    WHERE id = ? AND user_id = ? AND updated_at = ? AND sync_status = 'pending'`,
    status,
    message,
    pending.id,
    userId,
    pending.updatedAt,
  );
}

export async function replaceSyncedEventsFromServer(
  database: SQLiteDatabase,
  userId: string,
  events: RemoteEvent[],
): Promise<void> {
  await database.withTransactionAsync(async () => {
    for (const event of events) {
      await database.runAsync(
        `INSERT INTO events (
          id, user_id, title, description, address, latitude, longitude, place_id,
          created_at, updated_at, sync_status, sync_error, sync_attempted
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', NULL, 1)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          description = excluded.description,
          address = excluded.address,
          latitude = excluded.latitude,
          longitude = excluded.longitude,
          place_id = excluded.place_id,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at,
          sync_error = NULL,
          sync_attempted = 1
        WHERE events.user_id = excluded.user_id
          AND events.sync_status = 'synced'
          AND excluded.updated_at > events.updated_at`,
        event.id,
        userId,
        event.title,
        event.description,
        event.address,
        event.latitude,
        event.longitude,
        event.placeId,
        event.createdAt,
        event.updatedAt,
      );
    }

    if (events.length === 0) {
      await database.runAsync(
        "DELETE FROM events WHERE user_id = ? AND sync_status = 'synced'",
        userId,
      );
    } else {
      const placeholders = events.map(() => '?').join(', ');
      await database.runAsync(
        `DELETE FROM events
        WHERE user_id = ? AND sync_status = 'synced'
          AND id NOT IN (${placeholders})`,
        userId,
        ...events.map(({ id }) => id),
      );
    }
  });
}

export async function deleteSyncedLocalEvents(
  database: SQLiteDatabase,
  userId: string,
): Promise<void> {
  await database.runAsync(
    "DELETE FROM events WHERE user_id = ? AND sync_status = 'synced'",
    userId,
  );
}

export async function queueLocalEventDeletion(
  database: SQLiteDatabase,
  userId: string,
  id: string,
): Promise<'removed' | 'queued' | null> {
  const removed = await database.runAsync(
    `DELETE FROM events
    WHERE id = ? AND user_id = ? AND sync_status IN ('pending', 'error')
      AND sync_attempted = 0`,
    id,
    userId,
  );
  if (removed.changes > 0) return 'removed';

  const queued = await database.runAsync(
    `UPDATE events SET sync_status = 'deleted', sync_error = NULL
    WHERE id = ? AND user_id = ? AND sync_status IN ('pending', 'error')
      AND sync_attempted = 1`,
    id,
    userId,
  );
  return queued.changes > 0 ? 'queued' : null;
}

export async function listDeletedLocalEvents(
  database: SQLiteDatabase,
  userId: string,
): Promise<Array<Pick<LocalEvent, 'id'>>> {
  return database.getAllAsync<Pick<LocalEvent, 'id'>>(
    `SELECT id FROM events
    WHERE user_id = ? AND sync_status = 'deleted'
    ORDER BY created_at ASC`,
    userId,
  );
}

export async function removeLocalEvent(
  database: SQLiteDatabase,
  userId: string,
  id: string,
  syncStatus: 'deleted' | 'synced',
): Promise<boolean> {
  const result = await database.runAsync(
    'DELETE FROM events WHERE id = ? AND user_id = ? AND sync_status = ?',
    id,
    userId,
    syncStatus,
  );
  return result.changes > 0;
}
