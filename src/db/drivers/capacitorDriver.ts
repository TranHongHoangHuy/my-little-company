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
  private txDepth = 0;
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

  async exec(sql: string): Promise<void> {
    const runExec = async () => {
      await CapacitorSQLite.execute({
        database: this.dbName,
        statements: sql,
        transaction: this.txDepth === 0,
      });
    };
    if (this.txDepth > 0) {
      await runExec();
      return;
    }
    await this.enqueue(runExec);
  }

  async run(sql: string, params: SqlParam[] = []): Promise<SqlRunResult> {
    const executeRun = async (): Promise<SqlRunResult> => {
      const res = await CapacitorSQLite.run({
        database: this.dbName,
        statement: sql,
        values: params,
        transaction: this.txDepth === 0,
      });
      return {
        changes: res.changes?.changes ?? 0,
        lastId: res.changes?.lastId ?? 0,
      };
    };
    if (this.txDepth > 0) {
      return executeRun();
    }
    return this.enqueue(executeRun);
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const runQuery = async (): Promise<T[]> => {
      const res = await CapacitorSQLite.query({
        database: this.dbName,
        statement: sql,
        values: params,
      });
      return (res.values ?? []) as T[];
    };
    if (this.txDepth > 0) {
      return runQuery();
    }
    return this.enqueue(runQuery);
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (this.txDepth > 0) {
      return fn();
    }
    return this.enqueue(async () => {
      this.txDepth += 1;
      await CapacitorSQLite.beginTransaction({ database: this.dbName });
      try {
        const result = await fn();
        await CapacitorSQLite.commitTransaction({ database: this.dbName });
        this.txDepth -= 1;
        return result;
      } catch (err) {
        try {
          await CapacitorSQLite.rollbackTransaction({ database: this.dbName });
        } finally {
          this.txDepth -= 1;
        }
        throw err;
      }
    });
  }

  async close(): Promise<void> {
    await CapacitorSQLite.closeConnection({ database: this.dbName, readonly: false });
  }
}
