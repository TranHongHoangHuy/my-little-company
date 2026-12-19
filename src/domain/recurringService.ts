import type { ISqliteDriver } from '../db/types';
import {
  addDaysIso,
  getNextMonthKey,
  getTodayIsoDate,
  isValidIsoDate,
} from './formatters';
import type { LedgerService } from './ledgerService';
import type {
  RecurringFrequency,
  RecurringTemplateView,
  TransactionRecord,
} from './types';

interface RecurringRow {
  id: string;
  title: string;
  type: 'INCOME' | 'EXPENSE';
  amount: number;
  category_id: string;
  category_name: string;
  category_icon: string;
  category_color: string;
  account_id: string;
  account_name: string;
  frequency: RecurringFrequency;
  day_of_month: number | null;
  day_of_week: number | null;
  auto_apply: number;
  is_active: number;
  next_due_date: string;
  last_applied_date: string | null;
  note: string;
  created_at: string;
}

const RECURRING_SELECT_SQL = `
  SELECT
    r.id, r.title, r.type, r.amount,
    r.category_id, c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
    r.account_id, a.name AS account_name,
    r.frequency, r.day_of_month, r.day_of_week, r.auto_apply, r.is_active,
    r.next_due_date, r.last_applied_date, r.note, r.created_at
  FROM recurring_templates r
  JOIN categories c ON c.id = r.category_id
  JOIN accounts a ON a.id = r.account_id
`;

function mapRecurringRow(row: RecurringRow): RecurringTemplateView {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    amount: Number(row.amount),
    categoryId: row.category_id,
    categoryName: row.category_name,
    categoryIcon: row.category_icon,
    categoryColor: row.category_color,
    accountId: row.account_id,
    accountName: row.account_name,
    frequency: row.frequency,
    dayOfMonth: row.day_of_month !== null ? Number(row.day_of_month) : null,
    dayOfWeek: row.day_of_week !== null ? Number(row.day_of_week) : null,
    autoApply: Number(row.auto_apply) === 1,
    isActive: Number(row.is_active) === 1,
    nextDueDate: row.next_due_date,
    lastAppliedDate: row.last_applied_date,
    note: row.note,
    createdAt: row.created_at,
  };
}

export function computeNextRecurringDate(
  currentDueIso: string,
  frequency: RecurringFrequency,
  dayOfMonth: number | null
): string {
  if (!isValidIsoDate(currentDueIso)) {
    throw new Error(`Ngày định kỳ không hợp lệ: ${currentDueIso}`);
  }
  if (frequency === 'WEEKLY') {
    return addDaysIso(currentDueIso, 7);
  }
  const nextMonthKey = getNextMonthKey(currentDueIso.slice(0, 7));
  const [yStr, mStr] = nextMonthKey.split('-');
  const nextYear = Number(yStr);
  const nextMonth = Number(mStr);
  const daysInTargetMonth = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  const anchorDay = dayOfMonth ?? Number(currentDueIso.slice(8, 10));
  const clampedDay = Math.max(1, Math.min(anchorDay, daysInTargetMonth));
  return `${nextMonthKey}-${clampedDay.toString().padStart(2, '0')}`;
}

export class RecurringService {
  constructor(
    private driver: ISqliteDriver,
    private ledger: LedgerService
  ) {}

  async listTemplates(onlyActive = false): Promise<RecurringTemplateView[]> {
    const whereSql = onlyActive ? 'WHERE r.is_active = 1' : '';
    const rows = await this.driver.query<RecurringRow>(
      `${RECURRING_SELECT_SQL} ${whereSql} ORDER BY r.is_active DESC, r.next_due_date ASC, r.created_at DESC`
    );
    return rows.map(mapRecurringRow);
  }

  async listDueTemplates(todayIso = getTodayIsoDate()): Promise<RecurringTemplateView[]> {
    if (!isValidIsoDate(todayIso)) {
      throw new Error(`Ngày kiểm tra không hợp lệ: ${todayIso}`);
    }
    const rows = await this.driver.query<RecurringRow>(
      `${RECURRING_SELECT_SQL} WHERE r.is_active = 1 AND r.next_due_date <= ? ORDER BY r.next_due_date ASC`,
      [todayIso]
    );
    return rows.map(mapRecurringRow);
  }

  async getTemplateById(id: string): Promise<RecurringTemplateView | null> {
    const rows = await this.driver.query<RecurringRow>(
      `${RECURRING_SELECT_SQL} WHERE r.id = ?`,
      [id]
    );
    return rows.length > 0 ? mapRecurringRow(rows[0]) : null;
  }

  async createTemplate(input: {
    title: string;
    type: 'INCOME' | 'EXPENSE';
    amount: number;
    categoryId: string;
    accountId: string;
    frequency: RecurringFrequency;
    startDate: string;
    autoApply?: boolean;
    note?: string;
  }): Promise<RecurringTemplateView> {
    const title = input.title.trim();
    if (!title || title.length > 60) {
      throw new Error('Tên khoản định kỳ phải từ 1 đến 60 ký tự');
    }
    if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
      throw new Error('Số tiền định kỳ phải là số nguyên dương');
    }
    if (!isValidIsoDate(input.startDate)) {
      throw new Error('Ngày bắt đầu không hợp lệ');
    }

    const catRows = await this.driver.query<{ type: string }>(
      'SELECT type FROM categories WHERE id = ?',
      [input.categoryId]
    );
    if (catRows.length === 0 || catRows[0].type !== input.type) {
      throw new Error('Danh mục không tồn tại hoặc không khớp loại thu/chi');
    }

    const accRows = await this.driver.query<{ id: string }>(
      'SELECT id FROM accounts WHERE id = ?',
      [input.accountId]
    );
    if (accRows.length === 0) {
      throw new Error('Ví thanh toán không tồn tại');
    }

    const [y, m, d] = input.startDate.split('-').map(Number);
    const dayOfMonth = input.frequency === 'MONTHLY' ? d : null;
    const dayOfWeek =
      input.frequency === 'WEEKLY' ? new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7 : null;
    const id = `rec_${crypto.randomUUID()}`;
    const now = new Date().toISOString();

    await this.driver.run(
      `INSERT INTO recurring_templates
       (id, title, type, amount, category_id, account_id, frequency, day_of_month, day_of_week, auto_apply, is_active, next_due_date, last_applied_date, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, NULL, ?, ?)`,
      [
        id,
        title,
        input.type,
        input.amount,
        input.categoryId,
        input.accountId,
        input.frequency,
        dayOfMonth,
        dayOfWeek,
        input.autoApply ? 1 : 0,
        input.startDate,
        (input.note ?? '').trim(),
        now,
      ]
    );

    const created = await this.getTemplateById(id);
    if (!created) throw new Error('Không thể tạo lịch giao dịch định kỳ');
    return created;
  }

  async updateTemplate(
    id: string,
    input: {
      title?: string;
      amount?: number;
      categoryId?: string;
      accountId?: string;
      frequency?: RecurringFrequency;
      nextDueDate?: string;
      autoApply?: boolean;
      isActive?: boolean;
      note?: string;
    }
  ): Promise<RecurringTemplateView> {
    const existing = await this.getTemplateById(id);
    if (!existing) {
      throw new Error('Không tìm thấy lịch định kỳ');
    }

    const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
    if (!nextTitle || nextTitle.length > 60) {
      throw new Error('Tên khoản định kỳ phải từ 1 đến 60 ký tự');
    }

    const nextAmount = input.amount !== undefined ? input.amount : existing.amount;
    if (!Number.isSafeInteger(nextAmount) || nextAmount <= 0) {
      throw new Error('Số tiền định kỳ phải là số nguyên dương');
    }

    const nextDueDate = input.nextDueDate ?? existing.nextDueDate;
    if (!isValidIsoDate(nextDueDate)) {
      throw new Error('Ngày đến hạn không hợp lệ');
    }

    const nextCategoryId = input.categoryId ?? existing.categoryId;
    if (input.categoryId !== undefined && input.categoryId !== existing.categoryId) {
      const catRows = await this.driver.query<{ type: string }>(
        'SELECT type FROM categories WHERE id = ?',
        [nextCategoryId]
      );
      if (catRows.length === 0 || catRows[0].type !== existing.type) {
        throw new Error('Danh mục không tồn tại hoặc không khớp loại thu/chi');
      }
    }

    const nextAccountId = input.accountId ?? existing.accountId;
    if (input.accountId !== undefined && input.accountId !== existing.accountId) {
      const accRows = await this.driver.query<{ id: string }>(
        'SELECT id FROM accounts WHERE id = ?',
        [nextAccountId]
      );
      if (accRows.length === 0) {
        throw new Error('Ví thanh toán không tồn tại');
      }
    }

    const nextFreq = input.frequency ?? existing.frequency;
    const [y, m, d] = nextDueDate.split('-').map(Number);
    const nextDayOfMonth =
      nextFreq === 'MONTHLY'
        ? input.nextDueDate !== undefined || existing.dayOfMonth === null
          ? d
          : existing.dayOfMonth
        : null;
    const nextDayOfWeek =
      nextFreq === 'WEEKLY' ? new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7 : null;

    await this.driver.run(
      `UPDATE recurring_templates
       SET title = ?, amount = ?, category_id = ?, account_id = ?, frequency = ?, day_of_month = ?, day_of_week = ?, auto_apply = ?, is_active = ?, next_due_date = ?, note = ?
       WHERE id = ?`,
      [
        nextTitle,
        nextAmount,
        nextCategoryId,
        nextAccountId,
        nextFreq,
        nextDayOfMonth,
        nextDayOfWeek,
        (input.autoApply ?? existing.autoApply) ? 1 : 0,
        (input.isActive ?? existing.isActive) ? 1 : 0,
        nextDueDate,
        input.note !== undefined ? input.note.trim() : existing.note,
        id,
      ]
    );

    const updated = await this.getTemplateById(id);
    if (!updated) throw new Error('Không thể cập nhật lịch định kỳ');
    return updated;
  }

  async deleteTemplate(id: string): Promise<void> {
    const res = await this.driver.run('DELETE FROM recurring_templates WHERE id = ?', [id]);
    if (res.changes === 0) {
      throw new Error('Không tìm thấy lịch định kỳ để xóa');
    }
  }

  async applyDueTemplate(
    id: string,
    options?: { overrideAmount?: number; txDate?: string }
  ): Promise<{ transaction: TransactionRecord; nextDueDate: string }> {
    const tpl = await this.getTemplateById(id);
    if (!tpl) {
      throw new Error('Không tìm thấy lịch định kỳ');
    }

    const txDate = options?.txDate ?? tpl.nextDueDate;
    const nextDueDate = computeNextRecurringDate(tpl.nextDueDate, tpl.frequency, tpl.dayOfMonth);
    const transaction = await this.driver.transaction(async (tx) => {
      const created = await this.ledger.createTransaction(
        {
          type: tpl.type,
          amount: options?.overrideAmount ?? tpl.amount,
          categoryId: tpl.categoryId,
          accountId: tpl.accountId,
          txDate,
          note: tpl.note || `[Định kỳ] ${tpl.title}`,
        },
        { tx, deferSideEffects: true }
      );
      await tx.run(
        'UPDATE recurring_templates SET next_due_date = ?, last_applied_date = ? WHERE id = ?',
        [nextDueDate, txDate, id]
      );
      return created;
    });

    await this.ledger.finalizeTransactionSideEffects(transaction);
    return { transaction, nextDueDate };
  }

  async skipDueOccurrence(id: string): Promise<{ nextDueDate: string }> {
    const tpl = await this.getTemplateById(id);
    if (!tpl) {
      throw new Error('Không tìm thấy lịch định kỳ');
    }
    const nextDueDate = computeNextRecurringDate(tpl.nextDueDate, tpl.frequency, tpl.dayOfMonth);
    await this.driver.run('UPDATE recurring_templates SET next_due_date = ? WHERE id = ?', [
      nextDueDate,
      id,
    ]);
    return { nextDueDate };
  }

  async processAutoApplyDue(todayIso = getTodayIsoDate()): Promise<TransactionRecord[]> {
    if (!isValidIsoDate(todayIso)) {
      throw new Error(`Ngày xử lý không hợp lệ: ${todayIso}`);
    }

    const candidates = await this.driver.query<RecurringRow>(
      `${RECURRING_SELECT_SQL}
       WHERE r.is_active = 1 AND r.auto_apply = 1 AND r.next_due_date <= ?
       ORDER BY r.next_due_date ASC`,
      [todayIso]
    );

    const createdTxs: TransactionRecord[] = [];
    for (const row of candidates) {
      let currentDue = row.next_due_date;
      for (let guard = 0; guard < 12 && currentDue <= todayIso; guard++) {
        const applied = await this.applyDueTemplate(row.id, { txDate: currentDue });
        createdTxs.push(applied.transaction);
        currentDue = applied.nextDueDate;
      }
    }
    return createdTxs;
  }
}
