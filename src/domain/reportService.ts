import type { ISqliteDriver } from '../db/types';
import { getPreviousMonthKey, isValidMonthKey } from './formatters';
import type { CategoryBreakdownItem, MonthlyReport } from './types';

interface TotalsRow {
  total_income: number;
  total_expense: number;
}

interface BreakdownRow {
  category_id: string;
  category_name: string;
  category_icon: string;
  category_color: string;
  amount: number;
}

export class ReportService {
  constructor(private driver: ISqliteDriver) {}

  async getMonthlyReport(monthKey: string): Promise<MonthlyReport> {
    if (!isValidMonthKey(monthKey)) {
      throw new Error(`Tháng báo cáo không hợp lệ: ${monthKey}`);
    }

    const prevMonthKey = getPreviousMonthKey(monthKey);

    const currentRows = await this.driver.query<TotalsRow>(
      `SELECT
        COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) AS total_income,
        COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS total_expense
       FROM transactions
       WHERE substr(tx_date, 1, 7) = ?`,
      [monthKey]
    );

    const prevRows = await this.driver.query<{ total_expense: number }>(
      `SELECT COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS total_expense
       FROM transactions
       WHERE substr(tx_date, 1, 7) = ?`,
      [prevMonthKey]
    );

    const totalIncome = Number(currentRows[0]?.total_income ?? 0);
    const totalExpense = Number(currentRows[0]?.total_expense ?? 0);
    const prevMonthExpense = Number(prevRows[0]?.total_expense ?? 0);
    const netSavings = totalIncome - totalExpense;

    let expenseChangePct: number | null;
    if (prevMonthExpense === 0) {
      expenseChangePct = totalExpense === 0 ? 0 : null;
    } else {
      expenseChangePct =
        Math.round(((totalExpense - prevMonthExpense) / prevMonthExpense) * 1000) / 10;
    }

    const breakdownRows = await this.driver.query<BreakdownRow>(
      `SELECT
        c.id AS category_id,
        c.name AS category_name,
        c.icon AS category_icon,
        c.color AS category_color,
        SUM(t.amount) AS amount
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       WHERE substr(t.tx_date, 1, 7) = ? AND t.type = 'EXPENSE'
       GROUP BY c.id, c.name, c.icon, c.color
       ORDER BY amount DESC, c.sort_order ASC`,
      [monthKey]
    );

    const categoryBreakdown: CategoryBreakdownItem[] = breakdownRows.map((row) => {
      const amount = Number(row.amount);
      const percentage =
        totalExpense > 0 ? Math.round((amount / totalExpense) * 1000) / 10 : 0;
      return {
        categoryId: row.category_id,
        categoryName: row.category_name,
        categoryIcon: row.category_icon,
        categoryColor: row.category_color,
        amount,
        percentage,
      };
    });

    return {
      monthKey,
      totalIncome,
      totalExpense,
      netSavings,
      prevMonthExpense,
      expenseChangePct,
      categoryBreakdown,
    };
  }
}
