import { Capacitor } from '@capacitor/core';
import type { ISqliteDriver } from './types';
import { SqlJsDriver } from './drivers/sqlJsDriver';
import { CapacitorSqliteDriver } from './drivers/capacitorDriver';
import { runMigrations } from './migrations';
import { seedDefaultsIfEmpty } from './seed';

export interface AppDatabase {
  driver: ISqliteDriver;
  close: () => Promise<void>;
}

export async function createAppDatabase(options?: {
  driverOverride?: ISqliteDriver;
  inMemory?: boolean;
}): Promise<AppDatabase> {
  let driver: ISqliteDriver;
  if (options?.driverOverride) {
    driver = options.driverOverride;
  } else if (typeof window !== 'undefined' && Capacitor.isNativePlatform()) {
    driver = await CapacitorSqliteDriver.create();
  } else {
    driver = await SqlJsDriver.create({ inMemory: options?.inMemory });
  }

  await runMigrations(driver);
  await seedDefaultsIfEmpty(driver);

  return {
    driver,
    close: () => driver.close(),
  };
}
