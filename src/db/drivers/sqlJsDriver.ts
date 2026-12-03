import initSqlJs, { type Database as SqlJsDatabase, type SqlJsStatic } from 'sql.js';
import type { ISqliteDriver, SqlParam, SqlRunResult } from '../types';

const IDB_NAME = 'mlc_sqlite_store';
const IDB_STORE = 'databases';
const IDB_KEY = 'mlc_db_v1';

async function loadBytesFromIndexedDb(): Promise<Uint8Array | null> {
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
      const getReq = store.get(IDB_KEY);
      getReq.onsuccess = () => {
        const val = getReq.result;
        if (val instanceof Uint8Array) resolve(val);
        else if (val instanceof ArrayBuffer) resolve(new Uint8Array(val));
        else resolve(null);
      };
      getReq.onerror = () => reject(getReq.error);
    };
    req.onerror = () => reject(req.error);
  });
}

async function saveBytesToIndexedDb(bytes: Uint8Array): Promise<void> {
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
      store.put(bytes, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
}

export class SqlJsDriver implements ISqliteDriver {
  private db: SqlJsDatabase;
  private persistToIdb: boolean;
  private txDepth = 0;
  private mutex: Promise<void> = Promise.resolve();

  private constructor(db: SqlJsDatabase, persistToIdb: boolean) {
    this.db = db;
    this.persistToIdb = persistToIdb;
  }

  static async create(options?: { inMemory?: boolean }): Promise<SqlJsDriver> {
    const isNodeProcess =
      typeof process !== 'undefined' && Boolean(process.versions?.node);
    const isBrowser =
      typeof window !== 'undefined' && typeof document !== 'undefined' && !isNodeProcess;
    const persist = isBrowser && !options?.inMemory;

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
    if (persist) {
      initialBytes = await loadBytesFromIndexedDb();
    }

    const db = initialBytes ? new SQL.Database(initialBytes) : new SQL.Database();
    db.run('PRAGMA foreign_keys = ON;');
    return new SqlJsDriver(db, persist);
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

  private async maybePersist(): Promise<void> {
    if (this.persistToIdb && this.txDepth === 0) {
      await saveBytesToIndexedDb(this.db.export());
    }
  }

  async exec(sql: string): Promise<void> {
    if (this.txDepth > 0) {
      this.db.exec(sql);
      return;
    }
    await this.enqueue(async () => {
      this.db.exec(sql);
      await this.maybePersist();
    });
  }

  async run(sql: string, params: SqlParam[] = []): Promise<SqlRunResult> {
    const execute = async (): Promise<SqlRunResult> => {
      this.db.run(sql, params);
      const changes = this.db.getRowsModified();
      const idRes = this.db.exec('SELECT last_insert_rowid() AS id');
      const lastId = idRes.length > 0 && idRes[0].values.length > 0 ? Number(idRes[0].values[0][0]) : 0;
      await this.maybePersist();
      return { changes, lastId };
    };

    if (this.txDepth > 0) {
      return execute();
    }
    return this.enqueue(execute);
  }

  async query<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const runQuery = (): T[] => {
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
    };

    if (this.txDepth > 0) {
      return runQuery();
    }
    return this.enqueue(async () => runQuery());
  }

  async transaction<T>(fn: () => Promise<T>): Promise<T> {
    if (this.txDepth > 0) {
      return fn();
    }
    return this.enqueue(async () => {
      this.txDepth += 1;
      this.db.run('BEGIN IMMEDIATE;');
      try {
        const result = await fn();
        this.db.run('COMMIT;');
        this.txDepth -= 1;
        await this.maybePersist();
        return result;
      } catch (err) {
        try {
          this.db.run('ROLLBACK;');
        } finally {
          this.txDepth -= 1;
        }
        throw err;
      }
    });
  }

  async exportBytes(): Promise<Uint8Array> {
    return this.db.export();
  }

  async close(): Promise<void> {
    this.db.close();
  }
}
