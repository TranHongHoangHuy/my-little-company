import type { ISqliteDriver } from '../db/types';
import { getMonthDateBounds, isValidMonthKey } from './formatters';
import type { BudgetStatus, MonthlyBudgetItem } from './types';

interface BudgetJoinRow {
  id: string;
  category_id: string;
  category_name: string;
  category_icon: string;
  category_color: string;
  month_key: string;
  limit_amount: number;
  spent_amount: number;
}

export function resolveBudgetStatus(ratio: number): BudgetStatus {
  if (ratio > 1) return 'EXCEEDED';
  if (ratio >= 0.8) return 'WARNING';
  return 'SAFE';
}

export class BudgetService {
  constructor(private driver: ISqliteDriver) {}

  async upsertBudget(
    categoryId: string,
    monthKey: string,
    limitAmount: number
  ): Promise<void> {
    if (!isValidMonthKey(monthKey)) {
      throw new Error(`Tháng ngân sách không hợp lệ: ${monthKey}`);
    }
    if (!Number.isSafeInteger(limitAmount) || limitAmount <= 0) {
      throw new Error('Hạn mức ngân sách phải là số nguyên dương');
    }

    const cats = await this.driver.query<{ type: string }>(
      'SELECT type FROM categories WHERE id = ?',
      [categoryId]
    );
    if (cats.length === 0 || cats[0].type !== 'EXPENSE') {
      throw new Error('Ngân sách chỉ áp dụng cho danh mục chi tiêu hợp lệ');
    }

    const id = `bdg_${categoryId}_${monthKey}`;
    await this.driver.run(
      `INSERT INTO budgets (id, category_id, month_key, limit_amount)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(category_id, month_key) DO UPDATE SET limit_amount = excluded.limit_amount`,
      [id, categoryId, monthKey, limitAmount]
    );
  }

  async deleteBudget(categoryId: string, monthKey: string): Promise<void> {
    await this.driver.run(
      'DELETE FROM budgets WHERE category_id = ? AND month_key = ?',
      [categoryId, monthKey]
    );
  }

  async getMonthlyBudgets(monthKey: string): Promise<MonthlyBudgetItem[]> {
    if (!isValidMonthKey(monthKey)) {
      throw new Error(`Tháng ngân sách không hợp lệ: ${monthKey}`);
    }

    const { startDate, endDateExclusive } = getMonthDateBounds(monthKey);
    const rows = await this.driver.query<BudgetJoinRow>(
      `SELECT
        b.id, b.category_id, c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
        b.month_key, b.limit_amount,
        COALESCE((
          SELECT SUM(t.amount)
          FROM transactions t
          WHERE t.category_id = b.category_id
            AND t.type = 'EXPENSE'
            AND t.tx_date >= ?
            AND t.tx_date < ?
        ), 0) AS spent_amount
       FROM budgets b
       JOIN categories c ON c.id = b.category_id
       WHERE b.month_key = ?
       ORDER BY c.sort_order ASC`,
      [startDate, endDateExclusive, monthKey]
    );

    return rows.map((row) => {
      const limitAmount = Number(row.limit_amount);
      const spentAmount = Number(row.spent_amount);
      const ratio = limitAmount > 0 ? spentAmount / limitAmount : 0;
      return {
        id: row.id,
        categoryId: row.category_id,
        categoryName: row.category_name,
        categoryIcon: row.category_icon,
        categoryColor: row.category_color,
        monthKey: row.month_key,
        limitAmount,
        spentAmount,
        ratio,
        status: resolveBudgetStatus(ratio),
      };
    });
  }
}
