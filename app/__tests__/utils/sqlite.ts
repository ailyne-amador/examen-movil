import Database from 'better-sqlite3';
import type { SQLiteDatabase } from 'expo-sqlite';

export interface TestSQLiteFixture {
  database: SQLiteDatabase;
  raw: Database.Database;
}

export function createTestSQLiteDatabase(): TestSQLiteFixture {
  const raw = new Database(':memory:');
  const adapter = {
    async execAsync(sql: string) {
      raw.exec(sql);
    },
    async runAsync(sql: string, ...params: (string | number | null)[]) {
      const result = raw.prepare(sql).run(...params);
      return {
        changes: result.changes,
        lastInsertRowId: Number(result.lastInsertRowid),
      };
    },
    async getFirstAsync<T>(sql: string, ...params: (string | number | null)[]) {
      return (raw.prepare(sql).get(...params) as T | undefined) ?? null;
    },
    async getAllAsync<T>(sql: string, ...params: (string | number | null)[]) {
      return raw.prepare(sql).all(...params) as T[];
    },
    async withTransactionAsync(task: () => Promise<void>) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { database: adapter as unknown as SQLiteDatabase, raw };
}
