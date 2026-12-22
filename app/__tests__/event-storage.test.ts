import type { SQLiteDatabase } from 'expo-sqlite';
import {
  createLocalEvent,
  initializeEventDatabase,
  listLocalEvents,
  type NewLocalEvent,
} from '../src/db/events';
import { createTestSQLiteDatabase, type TestSQLiteFixture } from './utils/sqlite';

function event(
  id: string,
  userId: string,
  title: string,
  createdAt: string,
): NewLocalEvent {
  return {
    id,
    userId,
    title,
    description: null,
    address: null,
    latitude: null,
    longitude: null,
    placeId: null,
    createdAt,
    updatedAt: createdAt,
  };
}

describe('almacenamiento local de eventos', () => {
  let fixture: TestSQLiteFixture;
  let database: SQLiteDatabase;

  beforeEach(async () => {
    fixture = createTestSQLiteDatabase();
    database = fixture.database;
    await initializeEventDatabase(database);
  });

  afterEach(() => fixture.raw.close());

  it('migra el esquema, separa usuarios y conserva los datos como parámetros', async () => {
    const injectedTitle = "Reunión'; DROP TABLE events; --";
    await createLocalEvent(
      database,
      event('event-old', 'user-a', injectedTitle, '2026-01-01T10:00:00.000Z'),
    );
    await createLocalEvent(
      database,
      event('event-new', 'user-a', 'Evento reciente', '2026-02-01T10:00:00.000Z'),
    );
    await createLocalEvent(
      database,
      event('event-private', 'user-b', 'Solo de otra cuenta', '2026-03-01T10:00:00.000Z'),
    );

    const userEvents = await listLocalEvents(database, 'user-a');
    expect(fixture.raw.pragma('user_version', { simple: true })).toBe(1);
    expect(userEvents.map(({ title }) => title)).toEqual([
      'Evento reciente',
      injectedTitle,
    ]);
    expect(userEvents.every(({ syncStatus }) => syncStatus === 'pending')).toBe(true);
    expect(await listLocalEvents(database, 'user-b')).toHaveLength(1);
    expect(await listLocalEvents(database, 'other-user')).toEqual([]);
  });
});
