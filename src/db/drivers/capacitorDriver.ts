import { CapacitorSQLite } from '@capacitor-community/sqlite';
import type { ISqliteDriver, SqlParam, SqlRunResult } from '../types';

export const DEFAULT_CAPACITOR_DB_NAME = 'mylittlecompany_db';

async function ensureCapacitorConnection(dbName: string): Promise<void> {
  try {
    await CapacitorSQLite.createConnection({
      database: dbName,
      encrypted: false,
      mode: 'no-encryption',
      version: 1,
      readonly: false,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes('already exists')) {
      throw err;
    }
  }
}

export async function deleteCapacitorDatabase(dbName: string): Promise<void> {
  await ensureCapacitorConnection(dbName);
  try {
    await CapacitorSQLite.deleteDatabase({ database: dbName, readonly: false });
  } finally {
    try {
      await CapacitorSQLite.closeConnection({ database: dbName, readonly: false });
    } catch {
      // Ignore closeConnection error after database file removal
    }
  }
}

export class CapacitorSqliteDriver implements ISqliteDriver {
  private readonly dbName: string;
  private mutex: Promise<void> = Promise.resolve();

  private constructor(dbName: string) {
    this.dbName = dbName;
  }

  static async create(dbName = DEFAULT_CAPACITOR_DB_NAME): Promise<CapacitorSqliteDriver> {
    await ensureCapacitorConnection(dbName);
    const openState = await CapacitorSQLite.isDBOpen({ database: dbName, readonly: false });
    if (!openState.result) {
      await CapacitorSQLite.open({ database: dbName, readonly: false });
    }
    await CapacitorSQLite.execute({
      database: dbName,
      statements: 'PRAGMA foreign_keys = ON;',
      transaction: false,
    });
    try {
      await CapacitorSQLite.execute({
        database: dbName,
        statements: 'PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;',
        transaction: false,
      });
    } catch {
      // Some older Android WebView/SQLite builds may reject WAL pragmas
    }
    return new CapacitorSqliteDriver(dbName);
  }

  private async enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.mutex;
    let release!: () => void;
    this.mutex = new Promise<void>((res) => {
      release = res;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  private createTxDriver(): ISqliteDriver {
    const txDriver: ISqliteDriver = {
      exec: async (sql: string) => {
        await CapacitorSQLite.execute({
          database: this.dbName,
          statements: sql,
          transaction: false,
        });
      },
      run: async (sql: string, params: SqlParam[] = []): Promise<SqlRunResult> => {
        const res = await CapacitorSQLite.run({
          database: this.dbName,
          statement: sql,
          values: params,
          transaction: false,
        });
        return {
          changes: res.changes?.changes ?? 0,
          lastId: res.changes?.lastId ?? 0,
        };
      },
      query: async <T = Record<string, unknown>>(
        sql: string,
        params: SqlParam[] = []
      ): Promise<T[]> => {
        const res = await CapacitorSQLite.query({
          database: this.dbName,
          statement: sql,
          values: params,
        });
        return (res.values ?? []) as T[];
      },
      transaction: async <T>(fn: (tx: ISqliteDriver) => Promise<T>): Promise<T> => fn(txDriver),
      close: async () => {
        throw new Error('Cannot close connection inside an active transaction');
      },
    };
    return txDriver;
  }

  async exec(sql: string): Promise<void> {
    await this.enqueue(async () => {
      await CapacitorSQLite.execute({
        database: this.dbName,
        statements: sql,
        transaction: true,
      });
    });
  }

  async run(sql: string, params: SqlParam[] = []): Promise<SqlRunResult> {
    return this.enqueue(async () => {
      const res = await CapacitorSQLite.run({
        database: this.dbName,
        statement: sql,
        values: params,
        transaction: true,
      });
      return {
        changes: res.changes?.changes ?? 0,
        lastId: res.changes?.lastId ?? 0,
      };
    });
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    return this.enqueue(async () => {
      const res = await CapacitorSQLite.query({
        database: this.dbName,
        statement: sql,
        values: params,
      });
      return (res.values ?? []) as T[];
    });
  }

  async transaction<T>(fn: (tx: ISqliteDriver) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      await CapacitorSQLite.beginTransaction({ database: this.dbName });
      const txDriver = this.createTxDriver();
      try {
        const result = await fn(txDriver);
        await CapacitorSQLite.commitTransaction({ database: this.dbName });
        return result;
      } catch (err) {
        try {
          await CapacitorSQLite.rollbackTransaction({ database: this.dbName });
        } catch {
          // Ignore rollback failure so the original error surfaces
        }
        throw err;
      }
    });
  }

  async close(): Promise<void> {
    await this.enqueue(async () => {
      await CapacitorSQLite.closeConnection({ database: this.dbName, readonly: false });
    });
  }
}
