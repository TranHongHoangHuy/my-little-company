import type { ISqliteDriver } from '../db/types';
import { formatActiveMoney, t } from '../i18n';
import type { CompanyProgressionService } from './companyProgressionService';
import { getTodayIsoDate, isValidIsoDate } from './formatters';
import type { SimulationBus } from './simulationBus';
import { getAnimationTier } from './simulationMapper';
import type {
  AccountType,
  DebtRepaymentRecord,
  DebtSummary,
  DebtType,
  DebtView,
  RewardOutcome,
  RoomId,
} from './types';

const DEBT_SETTLE_XP = 15;
const DEBT_SETTLE_COINS = 20;

interface DebtRow {
  id: string;
  type: DebtType;
  person_name: string;
  principal_amount: number;
  repaid_amount: number;
  account_id: string;
  account_name: string;
  opened_date: string;
  due_date: string | null;
  note: string;
  is_settled: number;
  settled_at: string | null;
  is_archived: number;
  created_at: string;
  updated_at: string;
}

interface RepaymentRow {
  id: string;
  debt_id: string;
  amount: number;
  account_id: string;
  account_name: string;
  repay_date: string;
  note: string;
  created_at: string;
}

function mapDebtRow(row: DebtRow, todayIso: string): DebtView {
  const principal = Number(row.principal_amount);
  const repaid = Number(row.repaid_amount);
  const remaining = Math.max(0, principal - repaid);
  const isSettled = Number(row.is_settled) === 1 || remaining === 0;
  const dueDate = row.due_date ?? null;
  const isOverdue = !isSettled && dueDate !== null && dueDate < todayIso;
  const progressPct = Math.min(100, Math.round((repaid / principal) * 100));

  return {
    id: row.id,
    type: row.type,
    personName: row.person_name,
    principalAmount: principal,
    repaidAmount: repaid,
    remainingAmount: remaining,
    progressPct,
    accountId: row.account_id,
    accountName: row.account_name,
    openedDate: row.opened_date,
    dueDate,
    isOverdue,
    note: row.note,
    isSettled,
    settledAt: row.settled_at,
    isArchived: Number(row.is_archived) === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function summarizeDebts(list: DebtView[]): DebtSummary {
  let totalReceivable = 0;
  let totalPayable = 0;
  let activeLendCount = 0;
  let activeBorrowCount = 0;
  let overdueCount = 0;

  for (const d of list) {
    if (d.isSettled) continue;
    if (d.type === 'LEND') {
      totalReceivable += d.remainingAmount;
      activeLendCount += 1;
    } else {
      totalPayable += d.remainingAmount;
      activeBorrowCount += 1;
    }
    if (d.isOverdue) overdueCount += 1;
  }

  return {
    totalReceivable,
    totalPayable,
    activeLendCount,
    activeBorrowCount,
    overdueCount,
  };
}

export class DebtService {
  constructor(
    private driver: ISqliteDriver,
    private progression?: CompanyProgressionService,
    private bus?: SimulationBus
  ) {}

  async listDebts(
    includeArchived = false,
    todayIso: string = getTodayIsoDate()
  ): Promise<DebtView[]> {
    const rows = await this.driver.query<DebtRow>(
      `SELECT
         d.id, d.type, d.person_name, d.principal_amount, d.repaid_amount,
         d.account_id, a.name AS account_name,
         d.opened_date, d.due_date, d.note, d.is_settled, d.settled_at,
         d.is_archived, d.created_at, d.updated_at
       FROM debts d
       JOIN accounts a ON a.id = d.account_id
       WHERE (? = 1 OR d.is_archived = 0)`,
      [includeArchived ? 1 : 0]
    );

    const mapped = rows.map((r) => mapDebtRow(r, todayIso));
    return mapped.sort((a, b) => {
      if (a.isSettled !== b.isSettled) return a.isSettled ? 1 : -1;
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      return b.openedDate.localeCompare(a.openedDate) || b.createdAt.localeCompare(a.createdAt);
    });
  }

  async getDebtById(id: string, todayIso: string = getTodayIsoDate()): Promise<DebtView | null> {
    const rows = await this.driver.query<DebtRow>(
      `SELECT
         d.id, d.type, d.person_name, d.principal_amount, d.repaid_amount,
         d.account_id, a.name AS account_name,
         d.opened_date, d.due_date, d.note, d.is_settled, d.settled_at,
         d.is_archived, d.created_at, d.updated_at
       FROM debts d
       JOIN accounts a ON a.id = d.account_id
       WHERE d.id = ?`,
      [id]
    );
    return rows.length > 0 ? mapDebtRow(rows[0], todayIso) : null;
  }

  async getSummary(todayIso: string = getTodayIsoDate()): Promise<DebtSummary> {
    const list = await this.listDebts(false, todayIso);
    return summarizeDebts(list);
  }

  async listRepayments(debtId: string): Promise<DebtRepaymentRecord[]> {
    const rows = await this.driver.query<RepaymentRow>(
      `SELECT
         r.id, r.debt_id, r.amount, r.account_id, a.name AS account_name,
         r.repay_date, r.note, r.created_at
       FROM debt_repayments r
       JOIN accounts a ON a.id = r.account_id
       WHERE r.debt_id = ?
       ORDER BY r.repay_date DESC, r.created_at DESC`,
      [debtId]
    );
    return rows.map((r) => ({
      id: r.id,
      debtId: r.debt_id,
      amount: Number(r.amount),
      accountId: r.account_id,
      accountName: r.account_name,
      repayDate: r.repay_date,
      note: r.note,
      createdAt: r.created_at,
    }));
  }

  private emitDebtJob(
    id: string,
    amount: number,
    accountType: AccountType,
    isInflow: boolean,
    label: string
  ): void {
    if (!this.bus) return;
    const isCash = accountType === 'CASH';
    const room: RoomId = isCash ? 'VAULT' : 'TREASURY';
    const route: RoomId[] = isInflow
      ? ['RECEPTION', 'ACCOUNTING', room]
      : [room, 'ACCOUNTING', 'RECEPTION', 'EXIT'];

    this.bus.emit({
      jobId: `debt_job_${crypto.randomUUID()}`,
      transactionId: id,
      txType: isInflow ? 'INCOME' : 'EXPENSE',
      amount,
      tier: getAnimationTier(amount),
      carryVisual: isCash ? 'CASH_STACK' : 'DIGITAL_DOC',
      route,
      floatingText: {
        text: label,
        tone: isInflow ? 'INCOME' : 'EXPENSE',
      },
      visitorKind: 'PARTNER',
      createdAt: Date.now(),
    });
  }

  async createDebt(input: {
    type: DebtType;
    personName: string;
    principalAmount: number;
    accountId: string;
    openedDate?: string;
    dueDate?: string | null;
    note?: string;
  }): Promise<DebtView> {
    const personName = input.personName.trim();
    if (!personName) {
      throw new Error('Vui lòng nhập tên người liên quan');
    }
    if (
      !Number.isSafeInteger(input.principalAmount) ||
      input.principalAmount < 1 ||
      input.principalAmount > 999_999_999_999
    ) {
      throw new Error('Số tiền phải từ 1 đến 999.999.999.999 đ');
    }

    const openedDate = input.openedDate ?? getTodayIsoDate();
    if (!isValidIsoDate(openedDate)) {
      throw new Error('Ngày phát sinh công nợ không hợp lệ');
    }
    const dueDate = input.dueDate && input.dueDate.trim() ? input.dueDate.trim() : null;
    if (dueDate !== null && !isValidIsoDate(dueDate)) {
      throw new Error('Ngày hẹn trả không hợp lệ');
    }

    const accRows = await this.driver.query<{ id: string; type: AccountType }>(
      'SELECT id, type FROM accounts WHERE id = ?',
      [input.accountId]
    );
    if (accRows.length === 0) {
      throw new Error('Tài khoản ví không tồn tại');
    }

    const id = `debt_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const note = (input.note ?? '').trim();

    await this.driver.run(
      `INSERT INTO debts
       (id, type, person_name, principal_amount, repaid_amount, account_id, opened_date, due_date, note, is_settled, settled_at, is_archived, created_at, updated_at)
       VALUES (?, ?, ?, ?, 0, ?, ?, ?, ?, 0, NULL, 0, ?, ?)`,
      [id, input.type, personName, input.principalAmount, input.accountId, openedDate, dueDate, note, now, now]
    );

    const created = await this.getDebtById(id);
    if (!created) {
      throw new Error('Không thể đọc lại khoản công nợ vừa tạo');
    }

    const isBorrow = input.type === 'BORROW';
    this.emitDebtJob(
      id,
      input.principalAmount,
      accRows[0].type,
      isBorrow,
      isBorrow
        ? t('sim.debtBorrowFloating', {
            amount: formatActiveMoney(input.principalAmount, { showPlus: true }),
          })
        : t('sim.debtLendFloating', {
            amount: formatActiveMoney(-input.principalAmount),
          })
    );

    return created;
  }

  async recordRepayment(input: {
    debtId: string;
    amount: number;
    accountId?: string;
    repayDate?: string;
    note?: string;
  }): Promise<{ debt: DebtView; justSettled: boolean; reward: RewardOutcome | null }> {
    const existing = await this.getDebtById(input.debtId);
    if (!existing) {
      throw new Error('Không tìm thấy khoản công nợ');
    }
    if (existing.isSettled || existing.remainingAmount <= 0) {
      throw new Error('Khoản công nợ này đã tất toán xong');
    }
    if (!Number.isSafeInteger(input.amount) || input.amount < 1) {
      throw new Error('Số tiền thu/trả phải lớn hơn 0 đ');
    }
    if (input.amount > existing.remainingAmount) {
      throw new Error(
        `Số tiền vượt quá phần còn lại (${formatActiveMoney(existing.remainingAmount)})`
      );
    }

    const accountId = input.accountId ?? existing.accountId;
    const accRows = await this.driver.query<{ id: string; type: AccountType }>(
      'SELECT id, type FROM accounts WHERE id = ?',
      [accountId]
    );
    if (accRows.length === 0) {
      throw new Error('Tài khoản ví không tồn tại');
    }

    const repayDate = input.repayDate ?? getTodayIsoDate();
    if (!isValidIsoDate(repayDate)) {
      throw new Error('Ngày thu/trả nợ không hợp lệ');
    }

    const nextRepaid = existing.repaidAmount + input.amount;
    const justSettled = nextRepaid >= existing.principalAmount;
    const now = new Date().toISOString();
    const repaymentId = `drepay_${crypto.randomUUID()}`;
    const note = (input.note ?? '').trim();

    await this.driver.transaction(async () => {
      await this.driver.run(
        `INSERT INTO debt_repayments (id, debt_id, amount, account_id, repay_date, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [repaymentId, existing.id, input.amount, accountId, repayDate, note, now]
      );
      await this.driver.run(
        `UPDATE debts
         SET repaid_amount = ?, is_settled = ?, settled_at = ?, updated_at = ?
         WHERE id = ?`,
        [nextRepaid, justSettled ? 1 : 0, justSettled ? now : null, now, existing.id]
      );
    });

    let reward: RewardOutcome | null = null;
    if (justSettled && this.progression) {
      reward = await this.progression.grantBonusReward(DEBT_SETTLE_XP, DEBT_SETTLE_COINS);
    }

    const updated = await this.getDebtById(existing.id);
    if (!updated) {
      throw new Error('Không thể đọc lại khoản công nợ sau khi cập nhật');
    }

    const isCollect = existing.type === 'LEND';
    this.emitDebtJob(
      existing.id,
      input.amount,
      accRows[0].type,
      isCollect,
      isCollect
        ? t('sim.debtCollectFloating', {
            amount: formatActiveMoney(input.amount, { showPlus: true }),
          })
        : t('sim.debtRepayFloating', {
            amount: formatActiveMoney(-input.amount),
          })
    );

    return { debt: updated, justSettled, reward };
  }

  async deleteDebt(id: string): Promise<void> {
    const res = await this.driver.run('DELETE FROM debts WHERE id = ?', [id]);
    if (res.changes === 0) {
      throw new Error('Không tìm thấy khoản công nợ để xóa');
    }
  }
}
