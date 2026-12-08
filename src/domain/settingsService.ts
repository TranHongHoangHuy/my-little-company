import type { ISqliteDriver } from '../db/types';
import {
  isValidCurrencyCode,
  isValidLanguageCode,
  type CurrencyCode,
  type LanguageCode,
} from '../i18n';
import type { GraphicsQuality, LightingMode } from './types';

export interface AppSettingsState {
  hideBalance: boolean;
  sfxEnabled: boolean;
  bgmEnabled: boolean;
  batterySaver: boolean;
  graphicsQuality: GraphicsQuality;
  lightingMode: LightingMode;
  language: LanguageCode;
  currency: CurrencyCode;
  lastAccountId: string;
  lastExpenseCategoryId: string;
  lastIncomeCategoryId: string;
}

export type BooleanSettingKey =
  | 'hide_balance'
  | 'sfx_enabled'
  | 'bgm_enabled'
  | 'battery_saver';

function parseLightingMode(raw: string | undefined): LightingMode {
  if (raw === 'DAY' || raw === 'SUNSET' || raw === 'NIGHT' || raw === 'AUTO') {
    return raw;
  }
  return 'AUTO';
}

function parseGraphicsQuality(
  raw: string | undefined,
  legacyBatterySaver: boolean
): GraphicsQuality {
  if (raw === 'LOW' || raw === 'BALANCED' || raw === 'HIGH') {
    return raw;
  }
  return legacyBatterySaver ? 'LOW' : 'BALANCED';
}

export class SettingsService {
  constructor(private driver: ISqliteDriver) {}

  async getSettings(): Promise<AppSettingsState> {
    const { settings } = await this.getSettingsWithPin();
    return settings;
  }

  async getSettingsWithPin(): Promise<{
    settings: AppSettingsState;
    pinEnabled: boolean;
    pinLength: number;
  }> {
    const rows = await this.driver.query<{ key: string; value: string }>(
      'SELECT key, value FROM app_settings'
    );
    const map = new Map(rows.map((r) => [r.key, r.value]));
    const rawLang = map.get('language');
    const rawCur = map.get('currency');
    const graphicsQuality = parseGraphicsQuality(
      map.get('graphics_quality'),
      map.get('battery_saver') === 'true'
    );
    const rawPinHash = map.get('pin_hash') ?? '';
    const rawPinLen = Number(map.get('pin_length') ?? 4);
    const pinLength = rawPinLen >= 4 && rawPinLen <= 6 ? rawPinLen : 4;
    return {
      settings: {
        hideBalance: map.get('hide_balance') === 'true',
        sfxEnabled: map.get('sfx_enabled') !== 'false',
        bgmEnabled: map.get('bgm_enabled') !== 'false',
        batterySaver: graphicsQuality === 'LOW',
        graphicsQuality,
        lightingMode: parseLightingMode(map.get('lighting_mode')),
        language: isValidLanguageCode(rawLang) ? rawLang : 'vi',
        currency: isValidCurrencyCode(rawCur) ? rawCur : 'VND',
        lastAccountId: map.get('last_account_id') ?? 'acc_cash',
        lastExpenseCategoryId: map.get('last_expense_category_id') ?? 'cat_exp_food',
        lastIncomeCategoryId: map.get('last_income_category_id') ?? 'cat_inc_salary',
      },
      pinEnabled: rawPinHash.length > 0,
      pinLength,
    };
  }

  async setSetting(key: string, value: string): Promise<void> {
    await this.driver.run(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
      [key, value]
    );
  }
}
