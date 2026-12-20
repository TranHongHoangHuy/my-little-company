import type { ISqliteDriver } from './types';

export const LATEST_SCHEMA_VERSION = 5;

const MIGRATION_V1 = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('CASH', 'BANK', 'EWALLET')),
  initial_balance INTEGER NOT NULL DEFAULT 0,
  color TEXT NOT NULL,
  icon TEXT NOT NULL,
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('INCOME', 'EXPENSE')),
  icon TEXT NOT NULL,
  color TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('INCOME', 'EXPENSE', 'TRANSFER')),
  amount INTEGER NOT NULL CHECK (amount > 0),
  category_id TEXT NULL REFERENCES categories(id),
  account_id TEXT NOT NULL REFERENCES accounts(id),
  to_account_id TEXT NULL REFERENCES accounts(id),
  tx_date TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  search_text TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tx_date ON transactions(tx_date);
CREATE INDEX IF NOT EXISTS idx_tx_account ON transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_tx_to_account ON transactions(to_account_id);
CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id);
CREATE INDEX IF NOT EXISTS idx_tx_type ON transactions(type);

CREATE TABLE IF NOT EXISTS budgets (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL REFERENCES categories(id),
  month_key TEXT NOT NULL,
  limit_amount INTEGER NOT NULL CHECK (limit_amount > 0),
  UNIQUE(category_id, month_key)
);

CREATE TABLE IF NOT EXISTS company_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  level INTEGER NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 7),
  xp INTEGER NOT NULL DEFAULT 0,
  coins INTEGER NOT NULL DEFAULT 100,
  streak_days INTEGER NOT NULL DEFAULT 0,
  last_reward_date TEXT NULL,
  daily_tx_reward_count INTEGER NOT NULL DEFAULT 0,
  last_report_reward_month TEXT NULL,
  last_huddle_date TEXT NULL
);

CREATE TABLE IF NOT EXISTS unlocked_items (
  item_id TEXT PRIMARY KEY,
  unlocked_at TEXT NOT NULL,
  equipped INTEGER NOT NULL DEFAULT 1 CHECK (equipped IN (0, 1))
);

CREATE TABLE IF NOT EXISTS quests_progress (
  quest_key TEXT PRIMARY KEY,
  period_key TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  target INTEGER NOT NULL,
  claimed INTEGER NOT NULL DEFAULT 0 CHECK (claimed IN (0, 1))
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

export async function runMigrations(driver: ISqliteDriver): Promise<void> {
  await driver.exec('PRAGMA foreign_keys = ON;');
  await driver.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const rows = await driver.query<{ version: number }>(
    'SELECT version FROM schema_migrations ORDER BY version DESC LIMIT 1'
  );
  const currentVersion = rows.length > 0 ? Number(rows[0].version) : 0;

  if (currentVersion < 1) {
    await driver.transaction(async (tx) => {
      await tx.exec(MIGRATION_V1);
      await tx.run(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [1, new Date().toISOString()]
      );
    });
  }

  if (currentVersion < 2) {
    const colRows = await driver.query<{ name: string }>('PRAGMA table_info(categories)');
    const hasIsArchived = colRows.some((c) => c.name === 'is_archived');

    await driver.transaction(async (tx) => {
      if (!hasIsArchived) {
        await tx.exec(
          'ALTER TABLE categories ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1));'
        );
      }

      await tx.exec(`
        CREATE TABLE IF NOT EXISTS saving_goals (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          target_amount INTEGER NOT NULL CHECK (target_amount > 0),
          current_amount INTEGER NOT NULL DEFAULT 0 CHECK (current_amount >= 0),
          icon TEXT NOT NULL,
          color TEXT NOT NULL,
          account_id TEXT NOT NULL REFERENCES accounts(id),
          completed_at TEXT NULL,
          reward_claimed INTEGER NOT NULL DEFAULT 0 CHECK (reward_claimed IN (0, 1)),
          is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_goals_account ON saving_goals(account_id);

        CREATE TABLE IF NOT EXISTS recurring_templates (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          type TEXT NOT NULL CHECK (type IN ('INCOME', 'EXPENSE')),
          amount INTEGER NOT NULL CHECK (amount > 0),
          category_id TEXT NOT NULL REFERENCES categories(id),
          account_id TEXT NOT NULL REFERENCES accounts(id),
          frequency TEXT NOT NULL CHECK (frequency IN ('WEEKLY', 'MONTHLY')),
          day_of_month INTEGER NULL CHECK (day_of_month IS NULL OR (day_of_month BETWEEN 1 AND 31)),
          day_of_week INTEGER NULL CHECK (day_of_week IS NULL OR (day_of_week BETWEEN 1 AND 7)),
          auto_apply INTEGER NOT NULL DEFAULT 0 CHECK (auto_apply IN (0, 1)),
          is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
          next_due_date TEXT NOT NULL,
          last_applied_date TEXT NULL,
          note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_recurring_due ON recurring_templates(is_active, next_due_date);

        CREATE TABLE IF NOT EXISTS achievements_unlocked (
          achievement_id TEXT PRIMARY KEY,
          unlocked_at TEXT NOT NULL,
          claimed INTEGER NOT NULL DEFAULT 0 CHECK (claimed IN (0, 1))
        );

        CREATE TABLE IF NOT EXISTS staff_stats (
          staff_id TEXT PRIMARY KEY,
          handled_count INTEGER NOT NULL DEFAULT 0,
          handled_volume INTEGER NOT NULL DEFAULT 0,
          custom_accessory TEXT NULL
        );
      `);

      await tx.run(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [2, new Date().toISOString()]
      );
    });
  }

  if (currentVersion < 3) {
    const csCols = await driver.query<{ name: string }>('PRAGMA table_info(company_state)');
    const hasHuddleCol = csCols.some((c) => c.name === 'last_huddle_date');

    await driver.transaction(async (tx) => {
      if (!hasHuddleCol) {
        await tx.exec(`
          CREATE TABLE company_state_v3 (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            level INTEGER NOT NULL DEFAULT 1 CHECK (level BETWEEN 1 AND 7),
            xp INTEGER NOT NULL DEFAULT 0,
            coins INTEGER NOT NULL DEFAULT 100,
            streak_days INTEGER NOT NULL DEFAULT 0,
            last_reward_date TEXT NULL,
            daily_tx_reward_count INTEGER NOT NULL DEFAULT 0,
            last_report_reward_month TEXT NULL,
            last_huddle_date TEXT NULL
          );
          INSERT INTO company_state_v3 (
            id, level, xp, coins, streak_days, last_reward_date, daily_tx_reward_count, last_report_reward_month, last_huddle_date
          )
          SELECT
            id, level, xp, coins, streak_days, last_reward_date, daily_tx_reward_count, last_report_reward_month, NULL
          FROM company_state;
          DROP TABLE company_state;
          ALTER TABLE company_state_v3 RENAME TO company_state;
        `);
      }

      await tx.exec(`
        CREATE TABLE IF NOT EXISTS debts (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL CHECK (type IN ('LEND', 'BORROW')),
          person_name TEXT NOT NULL,
          principal_amount INTEGER NOT NULL CHECK (principal_amount > 0),
          repaid_amount INTEGER NOT NULL DEFAULT 0 CHECK (repaid_amount >= 0),
          account_id TEXT NOT NULL REFERENCES accounts(id),
          opened_date TEXT NOT NULL,
          due_date TEXT NULL,
          note TEXT NOT NULL DEFAULT '',
          is_settled INTEGER NOT NULL DEFAULT 0 CHECK (is_settled IN (0, 1)),
          settled_at TEXT NULL,
          is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_debts_account ON debts(account_id);
        CREATE INDEX IF NOT EXISTS idx_debts_settled ON debts(is_settled, type);

        CREATE TABLE IF NOT EXISTS debt_repayments (
          id TEXT PRIMARY KEY,
          debt_id TEXT NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
          amount INTEGER NOT NULL CHECK (amount > 0),
          account_id TEXT NOT NULL REFERENCES accounts(id),
          repay_date TEXT NOT NULL,
          note TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_debt_repay_account ON debt_repayments(account_id);
        CREATE INDEX IF NOT EXISTS idx_debt_repay_debt ON debt_repayments(debt_id);
      `);

      await tx.run(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [3, new Date().toISOString()]
      );
    });
  }

  if (currentVersion < 4) {
    const txCols = await driver.query<{ name: string }>('PRAGMA table_info(transactions)');
    const hasReceiptUri = txCols.some((c) => c.name === 'receipt_uri');
    const hasReceiptSource = txCols.some((c) => c.name === 'receipt_source');

    await driver.transaction(async (tx) => {
      if (!hasReceiptUri) {
        await tx.exec('ALTER TABLE transactions ADD COLUMN receipt_uri TEXT NULL;');
      }
      if (!hasReceiptSource) {
        await tx.exec('ALTER TABLE transactions ADD COLUMN receipt_source TEXT NULL;');
      }
      await tx.run(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [4, new Date().toISOString()]
      );
    });
  }

  if (currentVersion < 5) {
    const txCols = await driver.query<{ name: string }>('PRAGMA table_info(transactions)');
    const hasTagsJson = txCols.some((c) => c.name === 'tags_json');
    const hasSplitGroupId = txCols.some((c) => c.name === 'split_group_id');
    const staffCols = await driver.query<{ name: string }>('PRAGMA table_info(staff_stats)');
    const hasCustomName = staffCols.some((c) => c.name === 'custom_name');
    const hasCustomArchetype = staffCols.some((c) => c.name === 'custom_archetype');

    await driver.transaction(async (tx) => {
      if (!hasTagsJson) {
        await tx.exec("ALTER TABLE transactions ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';");
      }
      if (!hasSplitGroupId) {
        await tx.exec('ALTER TABLE transactions ADD COLUMN split_group_id TEXT NULL;');
      }
      if (!hasCustomName) {
        await tx.exec('ALTER TABLE staff_stats ADD COLUMN custom_name TEXT NULL;');
      }
      if (!hasCustomArchetype) {
        await tx.exec('ALTER TABLE staff_stats ADD COLUMN custom_archetype TEXT NULL;');
      }

      await tx.exec(`
        CREATE INDEX IF NOT EXISTS idx_tx_split_group ON transactions(split_group_id);

        CREATE TABLE IF NOT EXISTS quick_templates (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          type TEXT NOT NULL CHECK (type IN ('INCOME', 'EXPENSE', 'TRANSFER')),
          amount INTEGER NOT NULL CHECK (amount > 0),
          category_id TEXT NULL,
          account_id TEXT NOT NULL,
          to_account_id TEXT NULL,
          note TEXT NOT NULL DEFAULT '',
          tags_json TEXT NOT NULL DEFAULT '[]',
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS merchant_category_rules (
          merchant_key TEXT PRIMARY KEY,
          merchant_display TEXT NOT NULL,
          category_id TEXT NOT NULL,
          hit_count INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        );
      `);

      await tx.run(
        'INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)',
        [5, new Date().toISOString()]
      );
    });
  }
}
