import type { ISqliteDriver } from '../db/types';

export interface AppSettingsState {
  hideBalance: boolean;
  sfxEnabled: boolean;
  bgmEnabled: boolean;
  batterySaver: boolean;
  lastAccountId: string;
  lastExpenseCategoryId: string;
  lastIncomeCategoryId: string;
}

export type BooleanSettingKey =
  | 'hide_balance'
  | 'sfx_enabled'
  | 'bgm_enabled'
  | 'battery_saver';

export class SettingsService {
  constructor(private driver: ISqliteDriver) {}

  async getSettings(): Promise<AppSettingsState> {
    const rows = await this.driver.query<{ key: string; value: string }>(
      'SELECT key, value FROM app_settings'
    );
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      hideBalance: map.get('hide_balance') === 'true',
      sfxEnabled: map.get('sfx_enabled') !== 'false',
      bgmEnabled: map.get('bgm_enabled') !== 'false',
      batterySaver: map.get('battery_saver') === 'true',
      lastAccountId: map.get('last_account_id') ?? 'acc_cash',
      lastExpenseCategoryId: map.get('last_expense_category_id') ?? 'cat_exp_food',
      lastIncomeCategoryId: map.get('last_income_category_id') ?? 'cat_inc_salary',
    };
  }

  async setSetting(key: string, value: string): Promise<void> {
    await this.driver.run(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
      [key, value]
    );
  }
}
