import { createAppDatabase } from '../db/database';
import type { ISqliteDriver } from '../db/types';
import type { CompanyProfile, GlobalAppPreferences } from '../domain/companyRegistry';
import type { LedgerService } from '../domain/ledgerService';
import type { GraphicsQuality, ThemeMode } from '../domain/types';
import { isValidLanguageCode } from '../i18n';

export async function readGlobalPrefsFromDb(driver: ISqliteDriver): Promise<GlobalAppPreferences> {
  const rows = await driver.query<{ key: string; value: string }>(
    "SELECT key, value FROM app_settings WHERE key IN ('language', 'sfx_enabled', 'bgm_enabled', 'battery_saver', 'graphics_quality', 'theme_mode', 'biometric_enabled', 'pin_hash', 'pin_salt', 'pin_length')"
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const rawLang = map.get('language');
  const rawQuality = map.get('graphics_quality');
  const batterySaver = map.get('battery_saver') === 'true';
  const graphicsQuality: GraphicsQuality =
    rawQuality === 'LOW' || rawQuality === 'BALANCED' || rawQuality === 'HIGH'
      ? rawQuality
      : batterySaver
        ? 'LOW'
        : 'BALANCED';
  const rawTheme = map.get('theme_mode');
  const themeMode: ThemeMode =
    rawTheme === 'SYSTEM' || rawTheme === 'LIGHT' || rawTheme === 'DARK' || rawTheme === 'OFFICE_SYNC'
      ? rawTheme
      : 'LIGHT';
  const pinHash = map.get('pin_hash') ?? null;
  const pinSalt = map.get('pin_salt') ?? null;
  const rawPinLen = map.get('pin_length');
  const pinLength = rawPinLen ? Number(rawPinLen) : null;
  return {
    language: isValidLanguageCode(rawLang) ? rawLang : 'vi',
    sfxEnabled: map.get('sfx_enabled') !== 'false',
    bgmEnabled: map.get('bgm_enabled') !== 'false',
    batterySaver: graphicsQuality === 'LOW',
    graphicsQuality,
    themeMode,
    biometricEnabled: map.get('biometric_enabled') === 'true',
    pinHash,
    pinSalt,
    pinLength: pinLength && Number.isFinite(pinLength) ? pinLength : null,
  };
}

export async function applyGlobalPrefsToDb(
  driver: ISqliteDriver,
  prefs: GlobalAppPreferences
): Promise<void> {
  const entries: Array<[string, string]> = [];
  if (prefs.language) entries.push(['language', prefs.language]);
  if (typeof prefs.sfxEnabled === 'boolean') {
    entries.push(['sfx_enabled', prefs.sfxEnabled ? 'true' : 'false']);
  }
  if (typeof prefs.bgmEnabled === 'boolean') {
    entries.push(['bgm_enabled', prefs.bgmEnabled ? 'true' : 'false']);
  }
  if (prefs.graphicsQuality) {
    entries.push(['graphics_quality', prefs.graphicsQuality]);
    entries.push(['battery_saver', prefs.graphicsQuality === 'LOW' ? 'true' : 'false']);
  } else if (typeof prefs.batterySaver === 'boolean') {
    entries.push(['battery_saver', prefs.batterySaver ? 'true' : 'false']);
    entries.push(['graphics_quality', prefs.batterySaver ? 'LOW' : 'BALANCED']);
  }
  if (prefs.themeMode) {
    entries.push(['theme_mode', prefs.themeMode]);
  }
  if (typeof prefs.biometricEnabled === 'boolean') {
    entries.push(['biometric_enabled', prefs.biometricEnabled ? 'true' : 'false']);
  }

  for (const [key, val] of entries) {
    await driver.run('INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)', [key, val]);
  }

  if (prefs.pinHash && prefs.pinSalt) {
    await driver.run("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin_hash', ?)", [
      prefs.pinHash,
    ]);
    await driver.run("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin_salt', ?)", [
      prefs.pinSalt,
    ]);
    await driver.run("INSERT OR REPLACE INTO app_settings (key, value) VALUES ('pin_length', ?)", [
      String(prefs.pinLength ?? 4),
    ]);
  } else if (prefs.pinHash === null) {
    await driver.run(
      "DELETE FROM app_settings WHERE key IN ('pin_salt', 'pin_hash', 'pin_length')"
    );
  }
}

/**
 * Collects active camera receipt URIs across ALL company databases so deleting
 * a file or running orphan cleanup from one company never wipes another company's receipts.
 */
export async function collectAllCompanyCameraReceiptUris(params: {
  activeDbName: string;
  activeLedger: LedgerService;
  companies: CompanyProfile[];
  inMemoryMode: boolean;
  inMemoryPool?: Map<string, Uint8Array>;
  hasDriverOverride: boolean;
}): Promise<string[]> {
  const activeUris = await params.activeLedger.listActiveCameraReceiptUris();
  if (params.hasDriverOverride) {
    return activeUris;
  }

  const allUris = new Set<string>(activeUris);
  const otherCompanies = params.companies.filter((c) => c.dbName !== params.activeDbName);

  for (const company of otherCompanies) {
    const tempDb = await createAppDatabase({
      inMemory: params.inMemoryMode,
      dbName: company.dbName,
      inMemoryPool: params.inMemoryPool,
    });
    try {
      const rows = await tempDb.driver.query<{ receipt_uri: string }>(
        "SELECT DISTINCT receipt_uri FROM transactions WHERE receipt_source = 'CAMERA' AND receipt_uri IS NOT NULL AND receipt_uri != ''"
      );
      for (const r of rows) {
        if (r.receipt_uri) allUris.add(r.receipt_uri);
      }
    } finally {
      await tempDb.close();
    }
  }

  return Array.from(allUris);
}
