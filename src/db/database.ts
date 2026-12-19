import { Capacitor } from '@capacitor/core';
import type { ISqliteDriver } from './types';
import {
  CapacitorSqliteDriver,
  DEFAULT_CAPACITOR_DB_NAME,
  deleteCapacitorDatabase,
} from './drivers/capacitorDriver';
import { runMigrations } from './migrations';
import { seedDefaultsIfEmpty } from './seed';

export const DEFAULT_COMPANY_DB_NAME = DEFAULT_CAPACITOR_DB_NAME;

export interface AppDatabase {
  driver: ISqliteDriver;
  close: () => Promise<void>;
}

export async function createAppDatabase(options?: {
  driverOverride?: ISqliteDriver;
  inMemory?: boolean;
  dbName?: string;
  inMemoryPool?: Map<string, Uint8Array>;
}): Promise<AppDatabase> {
  const dbName = options?.dbName ?? DEFAULT_COMPANY_DB_NAME;
  let driver: ISqliteDriver;
  if (options?.driverOverride) {
    driver = options.driverOverride;
  } else if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
    driver = await CapacitorSqliteDriver.create(dbName);
  } else {
    const { SqlJsDriver } = await import('./drivers/sqlJsDriver');
    driver = await SqlJsDriver.create({
      inMemory: options?.inMemory,
      dbName,
      inMemoryPool: options?.inMemoryPool,
    });
  }

  await runMigrations(driver);
  await seedDefaultsIfEmpty(driver);

  return {
    driver,
    close: () => driver.close(),
  };
}

export async function deleteAppDatabase(
  dbName: string,
  options?: { inMemory?: boolean; inMemoryPool?: Map<string, Uint8Array> }
): Promise<void> {
  if (options?.inMemory) {
    options.inMemoryPool?.delete(dbName);
    return;
  }
  if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
    await deleteCapacitorDatabase(dbName);
    return;
  }
  const { deleteBytesFromIndexedDb } = await import('./drivers/sqlJsDriver');
  await deleteBytesFromIndexedDb(dbName);
}
