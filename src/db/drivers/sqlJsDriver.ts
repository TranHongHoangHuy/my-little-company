import initSqlJs, { type Database as SqlJsDatabase, type SqlJsStatic } from 'sql.js';
import type { ISqliteDriver, SqlParam, SqlRunResult } from '../types';

const IDB_NAME = 'mlc_sqlite_store';
const IDB_STORE = 'databases';
const LEGACY_IDB_KEY = 'mlc_db_v1';
const DEFAULT_WEB_DB_NAME = 'mylittlecompany_db';

export function resolveIdbKey(dbName: string): string {
  return dbName === DEFAULT_WEB_DB_NAME ? LEGACY_IDB_KEY : `mlc_db_${dbName}`;
}

async function loadBytesFromIndexedDb(idbKey: string): Promise<Uint8Array | null> {
  if (typeof indexedDB === 'undefined') return null;
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const getReq = store.get(idbKey);
      let result: Uint8Array | null = null;
      getReq.onsuccess = () => {
        const val = getReq.result;
        if (val instanceof Uint8Array) result = val;
        else if (val instanceof ArrayBuffer) result = new Uint8Array(val);
        else result = null;
      };
      getReq.onerror = () => {
        db.close();
        reject(getReq.error);
      };
      tx.oncomplete = () => {
        db.close();
        resolve(result);
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('IndexedDB read aborted'));
      };
    };
    req.onerror = () => reject(req.error);
  });
}

async function saveBytesToIndexedDb(idbKey: string, bytes: Uint8Array): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.put(bytes, idbKey);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('IndexedDB write aborted'));
      };
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteBytesFromIndexedDb(dbName: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const idbKey = resolveIdbKey(dbName);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const store = tx.objectStore(IDB_STORE);
      store.delete(idbKey);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error('IndexedDB delete aborted'));
      };
    };
    req.onerror = () => reject(req.error);
  });
}

export class SqlJsDriver implements ISqliteDriver {
  private db: SqlJsDatabase;
  private persistToIdb: boolean;
  private idbKey: string;
  private dbName: string;
  private inMemoryPool: Map<string, Uint8Array> | null;
  private mutex: Promise<void> = Promise.resolve();

  private constructor(
    db: SqlJsDatabase,
    persistToIdb: boolean,
    dbName: string,
    inMemoryPool: Map<string, Uint8Array> | null
  ) {
    this.db = db;
    this.persistToIdb = persistToIdb;
    this.dbName = dbName;
    this.idbKey = resolveIdbKey(dbName);
    this.inMemoryPool = inMemoryPool;
  }

  static async create(options?: {
    inMemory?: boolean;
    dbName?: string;
    inMemoryPool?: Map<string, Uint8Array>;
  }): Promise<SqlJsDriver> {
    const isNodeProcess =
      typeof process !== 'undefined' && Boolean(process.versions?.node);
    const isBrowser =
      typeof window !== 'undefined' && typeof document !== 'undefined' && !isNodeProcess;
    const persist = isBrowser && !options?.inMemory;
    const dbName = options?.dbName ?? DEFAULT_WEB_DB_NAME;
    const idbKey = resolveIdbKey(dbName);
    const pool = options?.inMemoryPool ?? null;

    let sqlPromise: Promise<SqlJsStatic>;
    if (isBrowser) {
      sqlPromise = initSqlJs({
        locateFile: () => '/assets/sql-wasm.wasm',
      });
    } else {
      const path = await import('node:path');
      const wasmPath = path.resolve(process.cwd(), 'node_modules', 'sql.js', 'dist', 'sql-wasm.wasm');
      sqlPromise = initSqlJs({
        locateFile: () => wasmPath,
      });
    }

    const SQL = await sqlPromise;
    let initialBytes: Uint8Array | null = null;
    if (pool && pool.has(dbName)) {
      initialBytes = pool.get(dbName) ?? null;
    } else if (persist) {
      initialBytes = await loadBytesFromIndexedDb(idbKey);
    }

    const db = initialBytes ? new SQL.Database(initialBytes) : new SQL.Database();
    db.run('PRAGMA foreign_keys = ON;');
    return new SqlJsDriver(db, persist, dbName, pool);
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

  private async persistNow(): Promise<void> {
    if (this.inMemoryPool) {
      this.inMemoryPool.set(this.dbName, this.db.export());
    }
    if (this.persistToIdb) {
      await saveBytesToIndexedDb(this.idbKey, this.db.export());
    }
  }

  private runQueryRaw<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): T[] {
    const stmt = this.db.prepare(sql);
    try {
      stmt.bind(params);
      const rows: T[] = [];
      while (stmt.step()) {
        rows.push(stmt.getAsObject() as T);
      }
      return rows;
    } finally {
      stmt.free();
    }
  }

  private runWriteRaw(sql: string, params: SqlParam[] = []): SqlRunResult {
    this.db.run(sql, params);
    const changes = this.db.getRowsModified();
    const idRes = this.db.exec('SELECT last_insert_rowid() AS id');
    const lastId =
      idRes.length > 0 && idRes[0].values.length > 0 ? Number(idRes[0].values[0][0]) : 0;
    return { changes, lastId };
  }

  private createTxDriver(): ISqliteDriver {
    const txDriver: ISqliteDriver = {
      exec: async (sql: string) => {
        this.db.exec(sql);
      },
      run: async (sql: string, params: SqlParam[] = []) => this.runWriteRaw(sql, params),
      query: async <T = Record<string, unknown>>(sql: string, params: SqlParam[] = []) =>
        this.runQueryRaw<T>(sql, params),
      transaction: async <T>(fn: (tx: ISqliteDriver) => Promise<T>) => fn(txDriver),
      exportBytes: async () => this.db.export(),
      close: async () => {
        throw new Error('Cannot close database inside an active transaction');
      },
    };
    return txDriver;
  }

  async exec(sql: string): Promise<void> {
    await this.enqueue(async () => {
      this.db.exec(sql);
      await this.persistNow();
    });
  }

  async run(sql: string, params: SqlParam[] = []): Promise<SqlRunResult> {
    return this.enqueue(async () => {
      const result = this.runWriteRaw(sql, params);
      await this.persistNow();
      return result;
    });
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    return this.enqueue(async () => this.runQueryRaw<T>(sql, params));
  }

  async transaction<T>(fn: (tx: ISqliteDriver) => Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      this.db.run('BEGIN IMMEDIATE;');
      const txDriver = this.createTxDriver();
      try {
        const result = await fn(txDriver);
        this.db.run('COMMIT;');
        await this.persistNow();
        return result;
      } catch (err) {
        try {
          this.db.run('ROLLBACK;');
        } catch {
          // Ignore rollback failure so original error surfaces
        }
        throw err;
      }
    });
  }

  async exportBytes(): Promise<Uint8Array> {
    return this.db.export();
  }

  async close(): Promise<void> {
    await this.enqueue(async () => {
      if (this.inMemoryPool) {
        this.inMemoryPool.set(this.dbName, this.db.export());
      }
      this.db.close();
    });
  }
}
