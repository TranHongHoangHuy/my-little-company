import { CapacitorSQLite } from '@capacitor-community/sqlite';
import type { ISqliteDriver, SqlParam, SqlRunResult } from '../types';

const DB_NAME = 'mylittlecompany_db';

export class CapacitorSqliteDriver implements ISqliteDriver {
  private txDepth = 0;
  private mutex: Promise<void> = Promise.resolve();

  private constructor() {}

  static async create(): Promise<CapacitorSqliteDriver> {
    await CapacitorSQLite.createConnection({
      database: DB_NAME,
      encrypted: false,
      mode: 'no-encryption',
      version: 1,
      readonly: false,
    });
    await CapacitorSQLite.open({ database: DB_NAME, readonly: false });
    await CapacitorSQLite.execute({
      database: DB_NAME,
      statements: 'PRAGMA foreign_keys = ON;',
      transaction: false,
    });
    return new CapacitorSqliteDriver();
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
        database: DB_NAME,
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
        database: DB_NAME,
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
        database: DB_NAME,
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
      await CapacitorSQLite.beginTransaction({ database: DB_NAME });
      try {
        const result = await fn();
        await CapacitorSQLite.commitTransaction({ database: DB_NAME });
        this.txDepth -= 1;
        return result;
      } catch (err) {
        try {
          await CapacitorSQLite.rollbackTransaction({ database: DB_NAME });
        } finally {
          this.txDepth -= 1;
        }
        throw err;
      }
    });
  }

  async close(): Promise<void> {
    await CapacitorSQLite.closeConnection({ database: DB_NAME });
  }
}
