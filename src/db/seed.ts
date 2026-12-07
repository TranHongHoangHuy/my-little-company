import { detectSystemLanguage, getDefaultCurrencyForLanguage } from '../i18n';
import type { ISqliteDriver } from './types';

export const DEFAULT_ACCOUNTS = [
  {
    id: 'acc_cash',
    name: 'Tiền mặt',
    type: 'CASH',
    initialBalance: 0,
    color: '#16A34A',
    icon: 'banknote',
    sortOrder: 1,
  },
  {
    id: 'acc_bank',
    name: 'Ngân hàng',
    type: 'BANK',
    initialBalance: 0,
    color: '#2563EB',
    icon: 'landmark',
    sortOrder: 2,
  },
  {
    id: 'acc_ewallet',
    name: 'Ví điện tử',
    type: 'EWALLET',
    initialBalance: 0,
    color: '#7C3AED',
    icon: 'smartphone',
    sortOrder: 3,
  },
] as const;

export const DEFAULT_CATEGORIES = [
  // 6 Income categories
  { id: 'cat_inc_salary', name: 'Lương', type: 'INCOME', icon: 'briefcase', color: '#16A34A', sortOrder: 1 },
  { id: 'cat_inc_bonus', name: 'Thưởng', type: 'INCOME', icon: 'gift', color: '#10B981', sortOrder: 2 },
  { id: 'cat_inc_business', name: 'Kinh doanh', type: 'INCOME', icon: 'store', color: '#059669', sortOrder: 3 },
  { id: 'cat_inc_invest', name: 'Đầu tư', type: 'INCOME', icon: 'trending-up', color: '#0D9488', sortOrder: 4 },
  { id: 'cat_inc_gift', name: 'Tiền được tặng', type: 'INCOME', icon: 'heart-handshake', color: '#14B8A6', sortOrder: 5 },
  { id: 'cat_inc_other', name: 'Thu nhập khác', type: 'INCOME', icon: 'plus-circle', color: '#22C55E', sortOrder: 6 },
  // 9 Expense categories
  { id: 'cat_exp_food', name: 'Ăn uống', type: 'EXPENSE', icon: 'utensils', color: '#F43F5E', sortOrder: 1 },
  { id: 'cat_exp_shopping', name: 'Mua sắm', type: 'EXPENSE', icon: 'shopping-bag', color: '#EC4899', sortOrder: 2 },
  { id: 'cat_exp_transport', name: 'Đi lại', type: 'EXPENSE', icon: 'car', color: '#F97316', sortOrder: 3 },
  { id: 'cat_exp_bills', name: 'Hóa đơn', type: 'EXPENSE', icon: 'receipt', color: '#EAB308', sortOrder: 4 },
  { id: 'cat_exp_entertainment', name: 'Giải trí', type: 'EXPENSE', icon: 'gamepad-2', color: '#8B5CF6', sortOrder: 5 },
  { id: 'cat_exp_housing', name: 'Nhà cửa', type: 'EXPENSE', icon: 'home', color: '#0EA5E9', sortOrder: 6 },
  { id: 'cat_exp_education', name: 'Giáo dục', type: 'EXPENSE', icon: 'graduation-cap', color: '#3B82F6', sortOrder: 7 },
  { id: 'cat_exp_health', name: 'Y tế', type: 'EXPENSE', icon: 'heart-pulse', color: '#EF4444', sortOrder: 8 },
  { id: 'cat_exp_other', name: 'Chi tiêu khác', type: 'EXPENSE', icon: 'ellipsis', color: '#64748B', sortOrder: 9 },
] as const;

export const DEFAULT_SETTINGS: Record<string, string> = {
  hide_balance: 'false',
  sfx_enabled: 'true',
  bgm_enabled: 'true',
  battery_saver: 'false',
  last_account_id: 'acc_cash',
  last_expense_category_id: 'cat_exp_food',
  last_income_category_id: 'cat_inc_salary',
};

export async function seedDefaultsIfEmpty(driver: ISqliteDriver): Promise<void> {
  const existingAccounts = await driver.query<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM accounts'
  );
  const isFreshInstall = (existingAccounts[0]?.cnt ?? 0) === 0;
  const now = new Date().toISOString();

  await driver.transaction(async () => {
    if (isFreshInstall) {
      for (const acc of DEFAULT_ACCOUNTS) {
        await driver.run(
          `INSERT INTO accounts (id, name, type, initial_balance, color, icon, is_archived, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
          [acc.id, acc.name, acc.type, acc.initialBalance, acc.color, acc.icon, acc.sortOrder, now]
        );
      }
    }

    const existingCats = await driver.query<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM categories'
    );
    if ((existingCats[0]?.cnt ?? 0) === 0) {
      for (const cat of DEFAULT_CATEGORIES) {
        await driver.run(
          `INSERT INTO categories (id, name, type, icon, color, is_default, sort_order)
           VALUES (?, ?, ?, ?, ?, 1, ?)`,
          [cat.id, cat.name, cat.type, cat.icon, cat.color, cat.sortOrder]
        );
      }
    }

    await driver.run(
      `INSERT OR IGNORE INTO company_state
       (id, level, xp, coins, streak_days, last_reward_date, daily_tx_reward_count, last_report_reward_month)
       VALUES (1, 1, 0, 100, 0, NULL, 0, NULL)`
    );

    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
      await driver.run(
        'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
        [key, value]
      );
    }

    if (isFreshInstall) {
      const isTestEnv =
        typeof import.meta !== 'undefined' &&
        (import.meta as { env?: { MODE?: string } }).env?.MODE === 'test';
      const initialLang = isTestEnv ? 'vi' : detectSystemLanguage();
      const initialCurrency = isTestEnv ? 'VND' : getDefaultCurrencyForLanguage(initialLang);

      await driver.run(
        'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
        ['language', initialLang]
      );
      await driver.run(
        'INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)',
        ['currency', initialCurrency]
      );
    }
  });
}
