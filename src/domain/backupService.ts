import type { ISqliteDriver } from '../db/types';
import { t } from '../i18n';
import { isValidIsoDate, isValidMonthKey, removeVietnameseTones } from './formatters';

export const BACKUP_FORMAT = 'MY_LITTLE_COMPANY_BACKUP';
export const BACKUP_SCHEMA_VERSION = 5;

interface BackupPayload {
  format: string;
  schemaVersion: number;
  exportedAt: string;
  accounts: Array<{
    id: string;
    name: string;
    type: string;
    initial_balance: number;
    color: string;
    icon: string;
    is_archived: number;
    sort_order: number;
    created_at: string;
  }>;
  categories: Array<{
    id: string;
    name: string;
    type: string;
    icon: string;
    color: string;
    is_default: number;
    sort_order: number;
    is_archived?: number;
  }>;
  transactions: Array<{
    id: string;
    type: string;
    amount: number;
    category_id: string | null;
    account_id: string;
    to_account_id: string | null;
    tx_date: string;
    note: string;
    search_text?: string;
    receipt_uri?: string | null;
    receipt_source?: string | null;
    tags_json?: string;
    split_group_id?: string | null;
    created_at: string;
    updated_at: string;
  }>;
  budgets: Array<{
    id: string;
    category_id: string;
    month_key: string;
    limit_amount: number;
  }>;
  companyState: {
    level: number;
    xp: number;
    coins: number;
    streak_days: number;
    last_reward_date: string | null;
    daily_tx_reward_count: number;
    last_report_reward_month: string | null;
    last_huddle_date?: string | null;
  };
  unlockedItems: Array<{
    item_id: string;
    unlocked_at: string;
    equipped: number;
  }>;
  questsProgress: Array<{
    quest_key: string;
    period_key: string;
    progress: number;
    target: number;
    claimed: number;
  }>;
  savingGoals?: Array<{
    id: string;
    name: string;
    target_amount: number;
    current_amount: number;
    icon: string;
    color: string;
    account_id: string;
    completed_at: string | null;
    reward_claimed: number;
    is_archived: number;
    created_at: string;
    updated_at: string;
  }>;
  recurringTemplates?: Array<{
    id: string;
    title: string;
    type: string;
    amount: number;
    category_id: string;
    account_id: string;
    frequency: string;
    day_of_month: number | null;
    day_of_week: number | null;
    auto_apply: number;
    is_active: number;
    next_due_date: string;
    last_applied_date: string | null;
    note: string;
    created_at: string;
  }>;
  achievementsUnlocked?: Array<{
    achievement_id: string;
    unlocked_at: string;
    claimed: number;
  }>;
  staffStats?: Array<{
    staff_id: string;
    handled_count: number;
    handled_volume: number;
    custom_accessory: string | null;
    custom_name?: string | null;
    custom_archetype?: string | null;
  }>;
  quickTemplates?: Array<{
    id: string;
    title: string;
    type: string;
    amount: number;
    category_id: string | null;
    account_id: string;
    to_account_id: string | null;
    note: string;
    tags_json: string;
    sort_order: number;
    created_at: string;
  }>;
  merchantCategoryRules?: Array<{
    merchant_key: string;
    merchant_display: string;
    category_id: string;
    hit_count: number;
    updated_at: string;
  }>;
  debts?: Array<{
    id: string;
    type: string;
    person_name: string;
    principal_amount: number;
    repaid_amount: number;
    account_id: string;
    opened_date: string;
    due_date: string | null;
    note: string;
    is_settled: number;
    settled_at: string | null;
    is_archived: number;
    created_at: string;
    updated_at: string;
  }>;
  debtRepayments?: Array<{
    id: string;
    debt_id: string;
    amount: number;
    account_id: string;
    repay_date: string;
    note: string;
    created_at: string;
  }>;
  appSettings: Array<{ key: string; value: string }>;
}

const PIN_SETTING_KEYS = new Set(['pin_hash', 'pin_salt', 'pin_length']);

function isExcludedSettingKey(key: string): boolean {
  return PIN_SETTING_KEYS.has(key) || key.startsWith('gemini_') || key.startsWith('deepseek_');
}

function escapeCsvCell(raw: string | number | null | undefined, neutralizeFormula = false): string {
  let str = raw === null || raw === undefined ? '' : String(raw);
  if (neutralizeFormula && /^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export class BackupService {
  constructor(private driver: ISqliteDriver) {}

  async exportBackupJson(): Promise<string> {
    const [
      accounts,
      categories,
      transactions,
      budgets,
      companyRows,
      unlockedItems,
      questsProgress,
      savingGoals,
      recurringTemplates,
      achievementsUnlocked,
      staffStats,
      quickTemplates,
      merchantCategoryRules,
      debts,
      debtRepayments,
      settingsRows,
    ] = await Promise.all([
      this.driver.query<BackupPayload['accounts'][number]>(
        'SELECT id, name, type, initial_balance, color, icon, is_archived, sort_order, created_at FROM accounts ORDER BY sort_order ASC'
      ),
      this.driver.query<BackupPayload['categories'][number]>(
        'SELECT id, name, type, icon, color, is_default, sort_order, is_archived FROM categories ORDER BY type ASC, sort_order ASC'
      ),
      this.driver.query<BackupPayload['transactions'][number]>(
        'SELECT id, type, amount, category_id, account_id, to_account_id, tx_date, note, search_text, receipt_uri, receipt_source, tags_json, split_group_id, created_at, updated_at FROM transactions ORDER BY tx_date ASC, created_at ASC'
      ),
      this.driver.query<BackupPayload['budgets'][number]>(
        'SELECT id, category_id, month_key, limit_amount FROM budgets'
      ),
      this.driver.query<BackupPayload['companyState']>(
        'SELECT level, xp, coins, streak_days, last_reward_date, daily_tx_reward_count, last_report_reward_month, last_huddle_date FROM company_state WHERE id = 1'
      ),
      this.driver.query<BackupPayload['unlockedItems'][number]>(
        'SELECT item_id, unlocked_at, equipped FROM unlocked_items'
      ),
      this.driver.query<BackupPayload['questsProgress'][number]>(
        'SELECT quest_key, period_key, progress, target, claimed FROM quests_progress'
      ),
      this.driver.query<NonNullable<BackupPayload['savingGoals']>[number]>(
        'SELECT id, name, target_amount, current_amount, icon, color, account_id, completed_at, reward_claimed, is_archived, created_at, updated_at FROM saving_goals'
      ),
      this.driver.query<NonNullable<BackupPayload['recurringTemplates']>[number]>(
        'SELECT id, title, type, amount, category_id, account_id, frequency, day_of_month, day_of_week, auto_apply, is_active, next_due_date, last_applied_date, note, created_at FROM recurring_templates'
      ),
      this.driver.query<NonNullable<BackupPayload['achievementsUnlocked']>[number]>(
        'SELECT achievement_id, unlocked_at, claimed FROM achievements_unlocked'
      ),
      this.driver.query<NonNullable<BackupPayload['staffStats']>[number]>(
        'SELECT staff_id, handled_count, handled_volume, custom_accessory, custom_name, custom_archetype FROM staff_stats'
      ),
      this.driver.query<NonNullable<BackupPayload['quickTemplates']>[number]>(
        'SELECT id, title, type, amount, category_id, account_id, to_account_id, note, tags_json, sort_order, created_at FROM quick_templates ORDER BY sort_order ASC'
      ),
      this.driver.query<NonNullable<BackupPayload['merchantCategoryRules']>[number]>(
        'SELECT merchant_key, merchant_display, category_id, hit_count, updated_at FROM merchant_category_rules'
      ),
      this.driver.query<NonNullable<BackupPayload['debts']>[number]>(
        'SELECT id, type, person_name, principal_amount, repaid_amount, account_id, opened_date, due_date, note, is_settled, settled_at, is_archived, created_at, updated_at FROM debts'
      ),
      this.driver.query<NonNullable<BackupPayload['debtRepayments']>[number]>(
        'SELECT id, debt_id, amount, account_id, repay_date, note, created_at FROM debt_repayments'
      ),
      this.driver.query<{ key: string; value: string }>(
        'SELECT key, value FROM app_settings'
      ),
    ]);

    const appSettings = settingsRows.filter((s) => !isExcludedSettingKey(s.key));

    const payload: BackupPayload = {
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      accounts,
      categories,
      transactions,
      budgets,
      companyState: companyRows[0] ?? {
        level: 1,
        xp: 0,
        coins: 100,
        streak_days: 0,
        last_reward_date: null,
        daily_tx_reward_count: 0,
        last_report_reward_month: null,
        last_huddle_date: null,
      },
      unlockedItems,
      questsProgress,
      savingGoals,
      recurringTemplates,
      achievementsUnlocked,
      staffStats,
      quickTemplates,
      merchantCategoryRules,
      debts,
      debtRepayments,
      appSettings,
    };

    return JSON.stringify(payload, null, 2);
  }

  private parseAndValidateBackup(jsonText: string): BackupPayload {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new Error('Tệp sao lưu không đúng định dạng JSON');
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Dữ liệu sao lưu không hợp lệ');
    }
    const data = parsed as Partial<BackupPayload>;
    if (
      data.format !== BACKUP_FORMAT ||
      (data.schemaVersion !== 1 &&
        data.schemaVersion !== 2 &&
        data.schemaVersion !== 3 &&
        data.schemaVersion !== 4 &&
        data.schemaVersion !== 5)
    ) {
      throw new Error('Tệp sao lưu không phải định dạng hợp lệ của My Little Company');
    }
    if (!Array.isArray(data.accounts) || data.accounts.length === 0) {
      throw new Error('Bản sao lưu thiếu danh sách tài khoản');
    }
    if (!Array.isArray(data.categories) || data.categories.length === 0) {
      throw new Error('Bản sao lưu thiếu danh sách danh mục');
    }
    if (!Array.isArray(data.transactions) || !Array.isArray(data.budgets)) {
      throw new Error('Bản sao lưu thiếu dữ liệu giao dịch hoặc ngân sách');
    }

    const accountIds = new Set<string>();
    for (const acc of data.accounts) {
      if (
        !acc.id ||
        !acc.name ||
        !['CASH', 'BANK', 'EWALLET'].includes(acc.type) ||
        !Number.isSafeInteger(acc.initial_balance)
      ) {
        throw new Error('Dữ liệu tài khoản trong tệp sao lưu bị hỏng');
      }
      accountIds.add(acc.id);
    }

    const categoryMap = new Map<string, string>();
    for (const cat of data.categories) {
      if (!cat.id || !cat.name || !['INCOME', 'EXPENSE'].includes(cat.type)) {
        throw new Error('Dữ liệu danh mục trong tệp sao lưu bị hỏng');
      }
      categoryMap.set(cat.id, cat.name);
    }

    for (const tx of data.transactions) {
      if (
        !tx.id ||
        !['INCOME', 'EXPENSE', 'TRANSFER'].includes(tx.type) ||
        !Number.isSafeInteger(tx.amount) ||
        tx.amount <= 0 ||
        !isValidIsoDate(tx.tx_date) ||
        !accountIds.has(tx.account_id)
      ) {
        throw new Error('Dữ liệu giao dịch trong tệp sao lưu không hợp lệ');
      }
      if (tx.type === 'TRANSFER') {
        if (!tx.to_account_id || !accountIds.has(tx.to_account_id) || tx.to_account_id === tx.account_id) {
          throw new Error('Giao dịch chuyển khoản trong bản sao lưu không hợp lệ');
        }
      } else if (!tx.category_id || !categoryMap.has(tx.category_id)) {
        throw new Error('Danh mục giao dịch trong bản sao lưu không tồn tại');
      }
    }

    for (const b of data.budgets) {
      if (
        !b.id ||
        !categoryMap.has(b.category_id) ||
        !isValidMonthKey(b.month_key) ||
        !Number.isSafeInteger(b.limit_amount) ||
        b.limit_amount <= 0
      ) {
        throw new Error('Dữ liệu ngân sách trong bản sao lưu không hợp lệ');
      }
    }

    if (!data.companyState || !Number.isSafeInteger(data.companyState.xp) || !Number.isSafeInteger(data.companyState.coins)) {
      throw new Error('Dữ liệu công ty 3D trong bản sao lưu không hợp lệ');
    }

    for (const g of data.savingGoals ?? []) {
      if (
        !g.id ||
        !g.name ||
        !accountIds.has(g.account_id) ||
        !Number.isSafeInteger(g.target_amount) ||
        g.target_amount <= 0 ||
        !Number.isSafeInteger(g.current_amount) ||
        g.current_amount < 0
      ) {
        throw new Error('Dữ liệu hũ tiết kiệm trong bản sao lưu không hợp lệ');
      }
    }

    for (const r of data.recurringTemplates ?? []) {
      if (
        !r.id ||
        !r.title ||
        !['INCOME', 'EXPENSE'].includes(r.type) ||
        !Number.isSafeInteger(r.amount) ||
        r.amount <= 0 ||
        !accountIds.has(r.account_id) ||
        !categoryMap.has(r.category_id) ||
        !['WEEKLY', 'MONTHLY'].includes(r.frequency) ||
        !isValidIsoDate(r.next_due_date)
      ) {
        throw new Error('Dữ liệu giao dịch định kỳ trong bản sao lưu không hợp lệ');
      }
    }

    const debtIds = new Set<string>();
    for (const d of data.debts ?? []) {
      if (
        !d.id ||
        !d.person_name ||
        !['LEND', 'BORROW'].includes(d.type) ||
        !Number.isSafeInteger(d.principal_amount) ||
        d.principal_amount <= 0 ||
        !Number.isSafeInteger(d.repaid_amount) ||
        d.repaid_amount < 0 ||
        !accountIds.has(d.account_id) ||
        !isValidIsoDate(d.opened_date)
      ) {
        throw new Error('Dữ liệu sổ công nợ trong bản sao lưu không hợp lệ');
      }
      debtIds.add(d.id);
    }

    for (const dr of data.debtRepayments ?? []) {
      if (
        !dr.id ||
        !debtIds.has(dr.debt_id) ||
        !accountIds.has(dr.account_id) ||
        !Number.isSafeInteger(dr.amount) ||
        dr.amount <= 0 ||
        !isValidIsoDate(dr.repay_date)
      ) {
        throw new Error('Dữ liệu lịch sử thu/trả nợ trong bản sao lưu không hợp lệ');
      }
    }

    return data as BackupPayload;
  }

  async restoreBackupJson(
    jsonText: string
  ): Promise<{ accountCount: number; transactionCount: number }> {
    const data = this.parseAndValidateBackup(jsonText);

    await this.driver.transaction(async (tx) => {
      await tx.run('DELETE FROM transactions');
      await tx.run('DELETE FROM budgets');
      await tx.run('DELETE FROM debt_repayments');
      await tx.run('DELETE FROM debts');
      await tx.run('DELETE FROM saving_goals');
      await tx.run('DELETE FROM recurring_templates');
      await tx.run('DELETE FROM achievements_unlocked');
      await tx.run('DELETE FROM staff_stats');
      await tx.run('DELETE FROM quick_templates');
      await tx.run('DELETE FROM merchant_category_rules');
      await tx.run('DELETE FROM accounts');
      await tx.run('DELETE FROM categories');
      await tx.run('DELETE FROM unlocked_items');
      await tx.run('DELETE FROM quests_progress');
      // Preserve local security PIN settings across restore
      await tx.run(
        "DELETE FROM app_settings WHERE key NOT IN ('pin_hash', 'pin_salt', 'pin_length')"
      );

      for (const acc of data.accounts) {
        await tx.run(
          `INSERT INTO accounts (id, name, type, initial_balance, color, icon, is_archived, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            acc.id,
            acc.name,
            acc.type,
            acc.initial_balance,
            acc.color,
            acc.icon,
            acc.is_archived ? 1 : 0,
            acc.sort_order ?? 0,
            acc.created_at ?? new Date().toISOString(),
          ]
        );
      }

      const catNames = new Map<string, string>();
      for (const cat of data.categories) {
        catNames.set(cat.id, cat.name);
        await tx.run(
          `INSERT INTO categories (id, name, type, icon, color, is_default, sort_order, is_archived)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            cat.id,
            cat.name,
            cat.type,
            cat.icon,
            cat.color,
            cat.is_default ? 1 : 0,
            cat.sort_order ?? 0,
            cat.is_archived ? 1 : 0,
          ]
        );
      }

      const accNames = new Map(data.accounts.map((a) => [a.id, a.name]));
      for (const txRow of data.transactions) {
        const computedSearch =
          txRow.search_text && txRow.search_text.length > 0
            ? txRow.search_text
            : removeVietnameseTones(
                [
                  txRow.category_id ? catNames.get(txRow.category_id) ?? '' : 'chuyen khoan noi bo',
                  accNames.get(txRow.account_id) ?? '',
                  txRow.to_account_id ? accNames.get(txRow.to_account_id) ?? '' : '',
                  txRow.note ?? '',
                  String(txRow.amount),
                ].join(' ')
              );

        await tx.run(
          `INSERT INTO transactions
           (id, type, amount, category_id, account_id, to_account_id, tx_date, note, search_text, receipt_uri, receipt_source, tags_json, split_group_id, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            txRow.id,
            txRow.type,
            txRow.amount,
            txRow.category_id,
            txRow.account_id,
            txRow.to_account_id,
            txRow.tx_date,
            txRow.note ?? '',
            computedSearch,
            txRow.receipt_uri ?? null,
            txRow.receipt_source === 'CAMERA' || txRow.receipt_source === 'GALLERY'
              ? txRow.receipt_source
              : null,
            txRow.tags_json ?? '[]',
            txRow.split_group_id ?? null,
            txRow.created_at ?? new Date().toISOString(),
            txRow.updated_at ?? new Date().toISOString(),
          ]
        );
      }

      for (const b of data.budgets) {
        await tx.run(
          'INSERT INTO budgets (id, category_id, month_key, limit_amount) VALUES (?, ?, ?, ?)',
          [b.id, b.category_id, b.month_key, b.limit_amount]
        );
      }

      const cs = data.companyState;
      await tx.run(
        `UPDATE company_state
         SET level = ?, xp = ?, coins = ?, streak_days = ?, last_reward_date = ?, daily_tx_reward_count = ?, last_report_reward_month = ?, last_huddle_date = ?
         WHERE id = 1`,
        [
          Math.min(7, Math.max(1, cs.level)),
          Math.max(0, cs.xp),
          Math.max(0, cs.coins),
          Math.max(0, cs.streak_days ?? 0),
          cs.last_reward_date ?? null,
          Math.max(0, cs.daily_tx_reward_count ?? 0),
          cs.last_report_reward_month ?? null,
          cs.last_huddle_date ?? null,
        ]
      );

      for (const item of data.unlockedItems ?? []) {
        await tx.run(
          'INSERT INTO unlocked_items (item_id, unlocked_at, equipped) VALUES (?, ?, ?)',
          [item.item_id, item.unlocked_at, item.equipped ? 1 : 0]
        );
      }

      for (const q of data.questsProgress ?? []) {
        await tx.run(
          'INSERT INTO quests_progress (quest_key, period_key, progress, target, claimed) VALUES (?, ?, ?, ?, ?)',
          [q.quest_key, q.period_key, q.progress, q.target, q.claimed ? 1 : 0]
        );
      }

      for (const g of data.savingGoals ?? []) {
        await tx.run(
          `INSERT INTO saving_goals
           (id, name, target_amount, current_amount, icon, color, account_id, completed_at, reward_claimed, is_archived, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            g.id,
            g.name,
            g.target_amount,
            g.current_amount,
            g.icon,
            g.color,
            g.account_id,
            g.completed_at ?? null,
            g.reward_claimed ? 1 : 0,
            g.is_archived ? 1 : 0,
            g.created_at ?? new Date().toISOString(),
            g.updated_at ?? new Date().toISOString(),
          ]
        );
      }

      for (const r of data.recurringTemplates ?? []) {
        await tx.run(
          `INSERT INTO recurring_templates
           (id, title, type, amount, category_id, account_id, frequency, day_of_month, day_of_week, auto_apply, is_active, next_due_date, last_applied_date, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            r.id,
            r.title,
            r.type,
            r.amount,
            r.category_id,
            r.account_id,
            r.frequency,
            r.day_of_month ?? null,
            r.day_of_week ?? null,
            r.auto_apply ? 1 : 0,
            r.is_active ? 1 : 0,
            r.next_due_date,
            r.last_applied_date ?? null,
            r.note ?? '',
            r.created_at ?? new Date().toISOString(),
          ]
        );
      }

      for (const a of data.achievementsUnlocked ?? []) {
        await tx.run(
          'INSERT INTO achievements_unlocked (achievement_id, unlocked_at, claimed) VALUES (?, ?, ?)',
          [a.achievement_id, a.unlocked_at, a.claimed ? 1 : 0]
        );
      }

      for (const st of data.staffStats ?? []) {
        await tx.run(
          'INSERT INTO staff_stats (staff_id, handled_count, handled_volume, custom_accessory, custom_name, custom_archetype) VALUES (?, ?, ?, ?, ?, ?)',
          [
            st.staff_id,
            st.handled_count ?? 0,
            st.handled_volume ?? 0,
            st.custom_accessory ?? null,
            st.custom_name ?? null,
            st.custom_archetype ?? null,
          ]
        );
      }

      for (const qt of data.quickTemplates ?? []) {
        await tx.run(
          `INSERT INTO quick_templates
           (id, title, type, amount, category_id, account_id, to_account_id, note, tags_json, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            qt.id,
            qt.title,
            qt.type,
            qt.amount,
            qt.category_id ?? null,
            qt.account_id,
            qt.to_account_id ?? null,
            qt.note ?? '',
            qt.tags_json ?? '[]',
            qt.sort_order ?? 0,
            qt.created_at ?? new Date().toISOString(),
          ]
        );
      }

      for (const mr of data.merchantCategoryRules ?? []) {
        await tx.run(
          `INSERT INTO merchant_category_rules
           (merchant_key, merchant_display, category_id, hit_count, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
          [
            mr.merchant_key,
            mr.merchant_display,
            mr.category_id,
            mr.hit_count ?? 1,
            mr.updated_at ?? new Date().toISOString(),
          ]
        );
      }

      for (const d of data.debts ?? []) {
        await tx.run(
          `INSERT INTO debts
           (id, type, person_name, principal_amount, repaid_amount, account_id, opened_date, due_date, note, is_settled, settled_at, is_archived, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            d.id,
            d.type,
            d.person_name,
            d.principal_amount,
            d.repaid_amount ?? 0,
            d.account_id,
            d.opened_date,
            d.due_date ?? null,
            d.note ?? '',
            d.is_settled ? 1 : 0,
            d.settled_at ?? null,
            d.is_archived ? 1 : 0,
            d.created_at ?? new Date().toISOString(),
            d.updated_at ?? new Date().toISOString(),
          ]
        );
      }

      for (const dr of data.debtRepayments ?? []) {
        await tx.run(
          `INSERT INTO debt_repayments
           (id, debt_id, amount, account_id, repay_date, note, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [
            dr.id,
            dr.debt_id,
            dr.amount,
            dr.account_id,
            dr.repay_date,
            dr.note ?? '',
            dr.created_at ?? new Date().toISOString(),
          ]
        );
      }

      for (const s of data.appSettings ?? []) {
        if (!isExcludedSettingKey(s.key)) {
          await tx.run(
            'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)',
            [s.key, String(s.value)]
          );
        }
      }
    });

    return {
      accountCount: data.accounts.length,
      transactionCount: data.transactions.length,
    };
  }

  async exportTransactionsCsv(): Promise<string> {
    const rows = await this.driver.query<{
      tx_date: string;
      type: string;
      category_name: string | null;
      account_name: string;
      to_account_name: string | null;
      amount: number;
      note: string;
    }>(
      `SELECT
        t.tx_date, t.type, c.name AS category_name,
        a.name AS account_name, ta.name AS to_account_name,
        t.amount, t.note
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts ta ON ta.id = t.to_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       ORDER BY t.tx_date DESC, t.created_at DESC`
    );

    const header = [
      t('csv.colDate'),
      t('csv.colType'),
      t('csv.colCategory'),
      t('csv.colAccount'),
      t('csv.colToAccount'),
      t('csv.colAmount'),
      t('csv.colNote'),
    ].join(',');
    const lines = [header];

    for (const r of rows) {
      const typeLabel =
        r.type === 'INCOME'
          ? t('csv.typeIncome')
          : r.type === 'EXPENSE'
            ? t('csv.typeExpense')
            : t('csv.typeTransfer');
      const catLabel = r.type === 'TRANSFER' ? t('csv.internalTransfer') : (r.category_name ?? '');
      lines.push(
        [
          escapeCsvCell(r.tx_date),
          escapeCsvCell(typeLabel),
          escapeCsvCell(catLabel, true),
          escapeCsvCell(r.account_name, true),
          escapeCsvCell(r.to_account_name ?? '', true),
          escapeCsvCell(Number(r.amount)),
          escapeCsvCell(r.note ?? '', true),
        ].join(',')
      );
    }

    return `\uFEFF${lines.join('\r\n')}`;
  }
}
