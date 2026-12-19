export type SqlParam = string | number | null;

export interface SqlRunResult {
  changes: number;
  lastId: number;
}

export interface ISqliteDriver {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<SqlRunResult>;
  query<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  transaction<T>(fn: (tx: ISqliteDriver) => Promise<T>): Promise<T>;
  exportBytes?(): Promise<Uint8Array>;
  close(): Promise<void>;
}
