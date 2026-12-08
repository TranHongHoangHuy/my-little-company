import type { ISqliteDriver } from '../db/types';
import type { AccountType, AccountWithBalance, DebtSummary, TotalSummary } from './types';

interface AccountRow {
  id: string;
  name: string;
  type: AccountType;
  initial_balance: number;
  color: string;
  icon: string;
  is_archived: number;
  sort_order: number;
  created_at: string;
  balance: number;
  allocated_goal_amount: number;
}

const DEFAULT_ACCOUNT_VISUALS: Record<AccountType, { color: string; icon: string }> = {
  CASH: { color: '#16A34A', icon: 'banknote' },
  BANK: { color: '#2563EB', icon: 'landmark' },
  EWALLET: { color: '#7C3AED', icon: 'smartphone' },
};

const ACCOUNT_SELECT_SQL = `
  SELECT
    a.id, a.name, a.type, a.initial_balance, a.color, a.icon, a.is_archived, a.sort_order, a.created_at,
    (
      a.initial_balance
      + COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id = a.id AND t.type = 'INCOME'), 0)
      - COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id = a.id AND t.type = 'EXPENSE'), 0)
      + COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.to_account_id = a.id AND t.type = 'TRANSFER'), 0)
      - COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.account_id = a.id AND t.type = 'TRANSFER'), 0)
      - COALESCE((SELECT SUM(d.principal_amount) FROM debts d WHERE d.account_id = a.id AND d.type = 'LEND' AND d.is_archived = 0), 0)
      + COALESCE((SELECT SUM(d.principal_amount) FROM debts d WHERE d.account_id = a.id AND d.type = 'BORROW' AND d.is_archived = 0), 0)
      + COALESCE((SELECT SUM(dr.amount) FROM debt_repayments dr JOIN debts d ON d.id = dr.debt_id WHERE dr.account_id = a.id AND d.type = 'LEND' AND d.is_archived = 0), 0)
      - COALESCE((SELECT SUM(dr.amount) FROM debt_repayments dr JOIN debts d ON d.id = dr.debt_id WHERE dr.account_id = a.id AND d.type = 'BORROW' AND d.is_archived = 0), 0)
    ) AS balance,
    COALESCE((SELECT SUM(g.current_amount) FROM saving_goals g WHERE g.account_id = a.id AND g.is_archived = 0), 0) AS allocated_goal_amount
  FROM accounts a
`;

function mapAccountRow(row: AccountRow): AccountWithBalance {
  const balance = Number(row.balance);
  const allocatedGoalAmount = Number(row.allocated_goal_amount ?? 0);
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    initialBalance: Number(row.initial_balance),
    color: row.color,
    icon: row.icon,
    isArchived: Number(row.is_archived) === 1,
    sortOrder: Number(row.sort_order),
    createdAt: row.created_at,
    balance,
    allocatedGoalAmount,
    availableBalance: balance - allocatedGoalAmount,
  };
}

export function computeTotalSummary(
  activeAccounts: AccountWithBalance[],
  debtSummary: Pick<DebtSummary, 'totalReceivable' | 'totalPayable'>
): TotalSummary {
  let totalAssets = 0;
  let cashBalance = 0;
  let digitalBalance = 0;

  for (const acc of activeAccounts) {
    totalAssets += acc.balance;
    if (acc.type === 'CASH') {
      cashBalance += acc.balance;
    } else {
      digitalBalance += acc.balance;
    }
  }

  const netWorth = totalAssets + debtSummary.totalReceivable - debtSummary.totalPayable;
  return {
    totalAssets,
    cashBalance,
    digitalBalance,
    totalReceivable: debtSummary.totalReceivable,
    totalPayable: debtSummary.totalPayable,
    netWorth,
  };
}

export class AccountService {
  constructor(private driver: ISqliteDriver) {}

  async listAccounts(includeArchived = false): Promise<AccountWithBalance[]> {
    const rows = await this.driver.query<AccountRow>(
      `${ACCOUNT_SELECT_SQL}
       WHERE (? = 1 OR a.is_archived = 0)
       ORDER BY a.sort_order ASC, a.created_at ASC`,
      [includeArchived ? 1 : 0]
    );
    return rows.map(mapAccountRow);
  }

  async getAccountById(id: string): Promise<AccountWithBalance | null> {
    const rows = await this.driver.query<AccountRow>(
      `${ACCOUNT_SELECT_SQL}
       WHERE a.id = ?`,
      [id]
    );
    return rows.length > 0 ? mapAccountRow(rows[0]) : null;
  }

  async getTotalSummary(): Promise<TotalSummary> {
    const [activeAccounts, debtRows] = await Promise.all([
      this.listAccounts(false),
      this.driver.query<{ type: string; rem: number }>(
        `SELECT type, COALESCE(SUM(MAX(0, principal_amount - repaid_amount)), 0) AS rem
         FROM debts
         WHERE is_settled = 0 AND is_archived = 0
         GROUP BY type`
      ),
    ]);
    let totalAssets = 0;
    let cashBalance = 0;
    let digitalBalance = 0;

    for (const acc of activeAccounts) {
      totalAssets += acc.balance;
      if (acc.type === 'CASH') {
        cashBalance += acc.balance;
      } else {
        digitalBalance += acc.balance;
      }
    }

    let totalReceivable = 0;
    let totalPayable = 0;
    for (const row of debtRows) {
      if (row.type === 'LEND') totalReceivable = Number(row.rem ?? 0);
      else if (row.type === 'BORROW') totalPayable = Number(row.rem ?? 0);
    }

    return computeTotalSummary(activeAccounts, { totalReceivable, totalPayable });
  }

  async createAccount(input: {
    name: string;
    type: AccountType;
    initialBalance?: number;
    color?: string;
    icon?: string;
  }): Promise<AccountWithBalance> {
    const name = input.name.trim();
    if (!name) {
      throw new Error('Tên tài khoản không được để trống');
    }
    const initialBalance = input.initialBalance ?? 0;
    if (!Number.isSafeInteger(initialBalance)) {
      throw new Error('Số dư ban đầu phải là số nguyên VNĐ hợp lệ');
    }

    const visuals = DEFAULT_ACCOUNT_VISUALS[input.type];
    const id = `acc_${crypto.randomUUID()}`;
    const maxOrderRows = await this.driver.query<{ max_order: number | null }>(
      'SELECT MAX(sort_order) AS max_order FROM accounts'
    );
    const sortOrder = Number(maxOrderRows[0]?.max_order ?? 0) + 1;
    const now = new Date().toISOString();

    await this.driver.run(
      `INSERT INTO accounts (id, name, type, initial_balance, color, icon, is_archived, sort_order, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        id,
        name,
        input.type,
        initialBalance,
        input.color ?? visuals.color,
        input.icon ?? visuals.icon,
        sortOrder,
        now,
      ]
    );

    const created = await this.getAccountById(id);
    if (!created) throw new Error('Không thể tạo tài khoản');
    return created;
  }

  async updateAccount(
    id: string,
    input: { name?: string; initialBalance?: number; color?: string; icon?: string }
  ): Promise<AccountWithBalance> {
    const existing = await this.getAccountById(id);
    if (!existing) {
      throw new Error('Không tìm thấy tài khoản');
    }

    const nextName = input.name !== undefined ? input.name.trim() : existing.name;
    if (!nextName) {
      throw new Error('Tên tài khoản không được để trống');
    }

    const nextInitialBalance =
      input.initialBalance !== undefined ? input.initialBalance : existing.initialBalance;
    if (!Number.isSafeInteger(nextInitialBalance)) {
      throw new Error('Số dư ban đầu phải là số nguyên VNĐ hợp lệ');
    }

    await this.driver.run(
      `UPDATE accounts SET name = ?, initial_balance = ?, color = ?, icon = ? WHERE id = ?`,
      [
        nextName,
        nextInitialBalance,
        input.color ?? existing.color,
        input.icon ?? existing.icon,
        id,
      ]
    );

    const updated = await this.getAccountById(id);
    if (!updated) throw new Error('Không thể cập nhật tài khoản');
    return updated;
  }

  async archiveAccount(id: string, archived: boolean): Promise<void> {
    const res = await this.driver.run('UPDATE accounts SET is_archived = ? WHERE id = ?', [
      archived ? 1 : 0,
      id,
    ]);
    if (res.changes === 0) {
      throw new Error('Không tìm thấy tài khoản');
    }
  }
}
