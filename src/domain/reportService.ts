import type { ISqliteDriver } from '../db/types';
import { getPreviousMonthKey, isValidMonthKey } from './formatters';
import type {
  CategoryBreakdownItem,
  CeoGrade,
  CeoReportCard,
  MonthlyReport,
  MonthlyTrendPoint,
} from './types';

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

  async getSixMonthTrend(endMonthKey: string, monthCount = 6): Promise<MonthlyTrendPoint[]> {
    if (!isValidMonthKey(endMonthKey)) {
      throw new Error(`Tháng kết thúc không hợp lệ: ${endMonthKey}`);
    }
    const count = Math.max(1, Math.min(12, Math.trunc(monthCount)));
    const monthKeys: string[] = [endMonthKey];
    for (let i = 1; i < count; i++) {
      monthKeys.unshift(getPreviousMonthKey(monthKeys[0]));
    }

    const startKey = monthKeys[0];
    const rows = await this.driver.query<{
      mk: string;
      total_income: number;
      total_expense: number;
    }>(
      `SELECT
        substr(tx_date, 1, 7) AS mk,
        COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) AS total_income,
        COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS total_expense
       FROM transactions
       WHERE substr(tx_date, 1, 7) BETWEEN ? AND ?
       GROUP BY mk`,
      [startKey, endMonthKey]
    );

    const rowMap = new Map(rows.map((r) => [r.mk, r]));
    return monthKeys.map((mk) => {
      const [yStr, mStr] = mk.split('-');
      const r = rowMap.get(mk);
      const totalIncome = Number(r?.total_income ?? 0);
      const totalExpense = Number(r?.total_expense ?? 0);
      const netSavings = totalIncome - totalExpense;
      const savingsRatePct =
        totalIncome > 0 ? Math.round((netSavings / totalIncome) * 1000) / 10 : 0;
      return {
        monthKey: mk,
        label: `T${Number(mStr)}/${yStr.slice(2)}`,
        totalIncome,
        totalExpense,
        netSavings,
        savingsRatePct,
      };
    });
  }

  async getCeoReportCard(monthKey: string): Promise<CeoReportCard> {
    const monthly = await this.getMonthlyReport(monthKey);

    const [activityRows, budgetRows, goalRows] = await Promise.all([
      this.driver.query<{ tx_count: number; active_days: number }>(
        `SELECT COUNT(*) AS tx_count, COUNT(DISTINCT tx_date) AS active_days
         FROM transactions
         WHERE substr(tx_date, 1, 7) = ?`,
        [monthKey]
      ),
      this.driver.query<{ limit_amount: number; spent: number }>(
        `SELECT
          b.limit_amount,
          COALESCE(SUM(t.amount), 0) AS spent
         FROM budgets b
         LEFT JOIN transactions t
           ON t.category_id = b.category_id
          AND t.type = 'EXPENSE'
          AND substr(t.tx_date, 1, 7) = b.month_key
         WHERE b.month_key = ?
         GROUP BY b.id, b.limit_amount`,
        [monthKey]
      ),
      this.driver.query<{ current_amount: number; target_amount: number }>(
        'SELECT current_amount, target_amount FROM saving_goals WHERE is_archived = 0'
      ),
    ]);

    const txCount = Number(activityRows[0]?.tx_count ?? 0);
    const activeDaysCount = Number(activityRows[0]?.active_days ?? 0);
    const budgetsTotal = budgetRows.length;
    const budgetsWithinLimit = budgetRows.filter(
      (b) => Number(b.spent) <= Number(b.limit_amount)
    ).length;

    const activeGoalsCount = goalRows.length;
    const completedGoalsCount = goalRows.filter(
      (g) => Number(g.current_amount) >= Number(g.target_amount)
    ).length;
    const totalSavedInGoals = goalRows.reduce((acc, g) => acc + Number(g.current_amount), 0);

    const savingsRatePct =
      monthly.totalIncome > 0
        ? Math.round((monthly.netSavings / monthly.totalIncome) * 1000) / 10
        : 0;

    const topItem = monthly.categoryBreakdown[0];
    const topExpenseCategory = topItem
      ? {
          name: topItem.categoryName,
          amount: topItem.amount,
          percentage: topItem.percentage,
        }
      : null;

    if (txCount === 0) {
      return {
        monthKey,
        grade: 'B',
        score: 50,
        headline: 'Chưa phát sinh giao dịch trong tháng — sẵn sàng khởi động sổ sách!',
        totalIncome: 0,
        totalExpense: 0,
        netSavings: 0,
        savingsRatePct: 0,
        txCount: 0,
        activeDaysCount: 0,
        topExpenseCategory: null,
        budgetsTotal,
        budgetsWithinLimit,
        activeGoalsCount,
        completedGoalsCount,
        totalSavedInGoals,
        highlights: ['Ghi nhận thu chi đầu tiên để hệ thống tổng hợp đánh giá CEO.'],
      };
    }

    let savingsPts = 20;
    if (monthly.totalIncome > 0) {
      if (savingsRatePct >= 30) savingsPts = 50;
      else if (savingsRatePct >= 20) savingsPts = 42;
      else if (savingsRatePct >= 10) savingsPts = 34;
      else if (savingsRatePct >= 0) savingsPts = 25;
      else savingsPts = 12;
    }

    const budgetPts =
      budgetsTotal === 0 ? 22 : Math.round((budgetsWithinLimit / budgetsTotal) * 30);
    const habitPts = Math.min(20, activeDaysCount * 2 + Math.min(6, txCount));
    const score = Math.min(100, savingsPts + budgetPts + habitPts);

    let grade: CeoGrade = 'C';
    let headline = 'Công ty vận hành ổn định — chú ý cân đối dòng tiền chi tiêu.';
    if (score >= 85) {
      grade = 'S';
      headline = 'Điều hành xuất sắc! Thặng dư tốt và kỷ luật tài chính vững vàng.';
    } else if (score >= 70) {
      grade = 'A';
      headline = 'Sức khỏe tài chính tích cực, kiểm soát chi tiêu hiệu quả.';
    } else if (score >= 50) {
      grade = 'B';
      headline = 'Nhịp ghi chép đều đặn, tiếp tục tối ưu các khoản chi lớn.';
    }

    const highlights: string[] = [];
    if (monthly.totalIncome > 0) {
      highlights.push(`Tỷ lệ tiết kiệm tháng đạt ${savingsRatePct}% trên tổng thu nhập.`);
    }
    if (budgetsTotal > 0) {
      highlights.push(`Giữ vững ${budgetsWithinLimit}/${budgetsTotal} hạn mức ngân sách đã đặt.`);
    }
    if (topExpenseCategory) {
      highlights.push(
        `Nhóm chi nhiều nhất: ${topExpenseCategory.name} (${topExpenseCategory.percentage}%).`
      );
    }

    return {
      monthKey,
      grade,
      score,
      headline,
      totalIncome: monthly.totalIncome,
      totalExpense: monthly.totalExpense,
      netSavings: monthly.netSavings,
      savingsRatePct,
      txCount,
      activeDaysCount,
      topExpenseCategory,
      budgetsTotal,
      budgetsWithinLimit,
      activeGoalsCount,
      completedGoalsCount,
      totalSavedInGoals,
      highlights: highlights.slice(0, 3),
    };
  }
}
