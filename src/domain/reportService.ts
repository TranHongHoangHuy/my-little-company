import type { ISqliteDriver } from '../db/types';
import { localizeCategoryName, t } from '../i18n';
import { getMonthDateBounds, getPreviousMonthKey, isValidMonthKey } from './formatters';
import type {
  AnnualReport,
  CategoryBreakdownItem,
  CeoGrade,
  CeoReportCard,
  MonthlyBudgetItem,
  MonthlyReport,
  MonthlyTrendPoint,
  SavingGoalView,
  TagSpendingItem,
} from './types';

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
    const prevBounds = getMonthDateBounds(prevMonthKey);
    const curBounds = getMonthDateBounds(monthKey);

    const [summaryRows, breakdownRows] = await Promise.all([
      this.driver.query<{
        mk: string;
        total_income: number;
        total_expense: number;
      }>(
        `SELECT
          substr(tx_date, 1, 7) AS mk,
          COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) AS total_income,
          COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS total_expense
         FROM transactions
         WHERE tx_date >= ? AND tx_date < ?
         GROUP BY mk`,
        [prevBounds.startDate, curBounds.endDateExclusive]
      ),
      this.driver.query<BreakdownRow>(
        `SELECT
          c.id AS category_id,
          c.name AS category_name,
          c.icon AS category_icon,
          c.color AS category_color,
          SUM(t.amount) AS amount
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
         WHERE t.tx_date >= ? AND t.tx_date < ? AND t.type = 'EXPENSE'
         GROUP BY c.id, c.name, c.icon, c.color
         ORDER BY amount DESC, c.sort_order ASC`,
        [curBounds.startDate, curBounds.endDateExclusive]
      ),
    ]);

    const currentRow = summaryRows.find((r) => r.mk === monthKey);
    const prevRow = summaryRows.find((r) => r.mk === prevMonthKey);
    const totalIncome = Number(currentRow?.total_income ?? 0);
    const totalExpense = Number(currentRow?.total_expense ?? 0);
    const prevMonthExpense = Number(prevRow?.total_expense ?? 0);
    const netSavings = totalIncome - totalExpense;

    let expenseChangePct: number | null;
    if (prevMonthExpense === 0) {
      expenseChangePct = totalExpense === 0 ? 0 : null;
    } else {
      expenseChangePct =
        Math.round(((totalExpense - prevMonthExpense) / prevMonthExpense) * 1000) / 10;
    }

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

  async getTagSpendingSummary(bounds?: {
    startDate: string;
    endDateExclusive: string;
  }): Promise<TagSpendingItem[]> {
    const rows = bounds
      ? await this.driver.query<{ tags_json: string; amount: number }>(
          "SELECT tags_json, amount FROM transactions WHERE type = 'EXPENSE' AND tags_json IS NOT NULL AND tags_json != '[]' AND tx_date >= ? AND tx_date < ?",
          [bounds.startDate, bounds.endDateExclusive]
        )
      : await this.driver.query<{ tags_json: string; amount: number }>(
          "SELECT tags_json, amount FROM transactions WHERE type = 'EXPENSE' AND tags_json IS NOT NULL AND tags_json != '[]'"
        );

    const map = new Map<string, TagSpendingItem>();
    for (const row of rows) {
      let tags: string[] = [];
      try {
        const parsed = JSON.parse(row.tags_json);
        if (Array.isArray(parsed)) tags = parsed.map(String);
      } catch {
        tags = [];
      }
      const amt = Number(row.amount ?? 0);
      for (const raw of tags) {
        const tag = raw.trim().replace(/^#+/, '');
        if (!tag) continue;
        const key = tag.toLowerCase();
        const prev = map.get(key);
        if (prev) {
          prev.amount += amt;
          prev.count += 1;
        } else {
          map.set(key, { tag, amount: amt, count: 1 });
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => b.amount - a.amount);
  }

  async getAnnualReport(year: number): Promise<AnnualReport> {
    const startDate = `${year}-01-01`;
    const endDateExclusive = `${year + 1}-01-01`;
    const [monthlyRows, breakdownRows, tagBreakdown] = await Promise.all([
      this.driver.query<{
        mk: string;
        total_income: number;
        total_expense: number;
      }>(
        `SELECT
          substr(tx_date, 1, 7) AS mk,
          COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) AS total_income,
          COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS total_expense
         FROM transactions
         WHERE tx_date >= ? AND tx_date < ?
         GROUP BY mk`,
        [startDate, endDateExclusive]
      ),
      this.driver.query<BreakdownRow>(
        `SELECT
          c.id AS category_id,
          c.name AS category_name,
          c.icon AS category_icon,
          c.color AS category_color,
          SUM(t.amount) AS amount
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
         WHERE t.tx_date >= ? AND t.tx_date < ? AND t.type = 'EXPENSE'
         GROUP BY c.id, c.name, c.icon, c.color
         ORDER BY amount DESC, c.sort_order ASC`,
        [startDate, endDateExclusive]
      ),
      this.getTagSpendingSummary({ startDate, endDateExclusive }),
    ]);

    const rowMap = new Map(monthlyRows.map((r) => [r.mk, r]));
    const months: MonthlyTrendPoint[] = [];
    let totalIncome = 0;
    let totalExpense = 0;
    for (let m = 1; m <= 12; m++) {
      const mk = `${year}-${String(m).padStart(2, '0')}`;
      const row = rowMap.get(mk);
      const inc = Number(row?.total_income ?? 0);
      const exp = Number(row?.total_expense ?? 0);
      const net = inc - exp;
      const rate = inc > 0 ? Math.round((net / inc) * 1000) / 10 : 0;
      totalIncome += inc;
      totalExpense += exp;
      months.push({
        monthKey: mk,
        label: `T${m}`,
        totalIncome: inc,
        totalExpense: exp,
        netSavings: net,
        savingsRatePct: rate,
      });
    }

    const netSavings = totalIncome - totalExpense;
    const savingsRatePct = totalIncome > 0 ? Math.round((netSavings / totalIncome) * 1000) / 10 : 0;
    const categoryBreakdown: CategoryBreakdownItem[] = breakdownRows.map((row) => {
      const amount = Number(row.amount);
      return {
        categoryId: row.category_id,
        categoryName: row.category_name,
        categoryIcon: row.category_icon,
        categoryColor: row.category_color,
        amount,
        percentage: totalExpense > 0 ? Math.round((amount / totalExpense) * 1000) / 10 : 0,
      };
    });

    return {
      year,
      months,
      totalIncome,
      totalExpense,
      netSavings,
      savingsRatePct,
      categoryBreakdown,
      tagBreakdown,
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
    const startBounds = getMonthDateBounds(startKey);
    const endBounds = getMonthDateBounds(endMonthKey);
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
       WHERE tx_date >= ? AND tx_date < ?
       GROUP BY mk`,
      [startBounds.startDate, endBounds.endDateExclusive]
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
        label: t('reports.monthShortLabel', { month: Number(mStr), year: yStr.slice(2) }),
        totalIncome,
        totalExpense,
        netSavings,
        savingsRatePct,
      };
    });
  }

  async getCeoReportCard(
    monthKey: string,
    preloaded?: {
      monthly?: MonthlyReport;
      budgets?: MonthlyBudgetItem[];
      savingGoals?: SavingGoalView[];
    }
  ): Promise<CeoReportCard> {
    const monthBounds = getMonthDateBounds(monthKey);
    const [monthly, activityRows, budgetSummary, goalSummary] = await Promise.all([
      preloaded?.monthly ? Promise.resolve(preloaded.monthly) : this.getMonthlyReport(monthKey),
      this.driver.query<{ tx_count: number; active_days: number }>(
        `SELECT COUNT(*) AS tx_count, COUNT(DISTINCT tx_date) AS active_days
         FROM transactions
         WHERE tx_date >= ? AND tx_date < ?`,
        [monthBounds.startDate, monthBounds.endDateExclusive]
      ),
      preloaded?.budgets
        ? Promise.resolve({
            total: preloaded.budgets.length,
            within: preloaded.budgets.filter((b) => b.spentAmount <= b.limitAmount).length,
          })
        : this.driver
            .query<{ limit_amount: number; spent: number }>(
              `SELECT
                b.limit_amount,
                COALESCE(SUM(t.amount), 0) AS spent
               FROM budgets b
               LEFT JOIN transactions t
                 ON t.category_id = b.category_id
                AND t.type = 'EXPENSE'
                AND t.tx_date >= ?
                AND t.tx_date < ?
               WHERE b.month_key = ?
               GROUP BY b.id, b.limit_amount`,
              [monthBounds.startDate, monthBounds.endDateExclusive, monthKey]
            )
            .then((rows) => ({
              total: rows.length,
              within: rows.filter((b) => Number(b.spent) <= Number(b.limit_amount)).length,
            })),
      preloaded?.savingGoals
        ? Promise.resolve({
            activeCount: preloaded.savingGoals.length,
            completedCount: preloaded.savingGoals.filter(
              (g) => g.currentAmount >= g.targetAmount
            ).length,
            totalSaved: preloaded.savingGoals.reduce((acc, g) => acc + g.currentAmount, 0),
          })
        : this.driver
            .query<{ current_amount: number; target_amount: number }>(
              'SELECT current_amount, target_amount FROM saving_goals WHERE is_archived = 0'
            )
            .then((rows) => ({
              activeCount: rows.length,
              completedCount: rows.filter(
                (g) => Number(g.current_amount) >= Number(g.target_amount)
              ).length,
              totalSaved: rows.reduce((acc, g) => acc + Number(g.current_amount), 0),
            })),
    ]);

    const txCount = Number(activityRows[0]?.tx_count ?? 0);
    const activeDaysCount = Number(activityRows[0]?.active_days ?? 0);
    const budgetsTotal = budgetSummary.total;
    const budgetsWithinLimit = budgetSummary.within;

    const activeGoalsCount = goalSummary.activeCount;
    const completedGoalsCount = goalSummary.completedCount;
    const totalSavedInGoals = goalSummary.totalSaved;

    const savingsRatePct =
      monthly.totalIncome > 0
        ? Math.round((monthly.netSavings / monthly.totalIncome) * 1000) / 10
        : 0;

    const topItem = monthly.categoryBreakdown[0];
    const topExpenseCategory = topItem
      ? {
          name: localizeCategoryName(topItem.categoryId, topItem.categoryName),
          amount: topItem.amount,
          percentage: topItem.percentage,
        }
      : null;

    if (txCount === 0) {
      return {
        monthKey,
        grade: 'B',
        score: 50,
        headline: t('ceo.headline.empty'),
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
        highlights: [t('ceo.highlight.empty')],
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
    let headline = t('ceo.headline.C');
    if (score >= 85) {
      grade = 'S';
      headline = t('ceo.headline.S');
    } else if (score >= 70) {
      grade = 'A';
      headline = t('ceo.headline.A');
    } else if (score >= 50) {
      grade = 'B';
      headline = t('ceo.headline.B');
    }

    const highlights: string[] = [];
    if (monthly.totalIncome > 0) {
      highlights.push(t('ceo.highlight.savingsRate', { pct: savingsRatePct }));
    }
    if (budgetsTotal > 0) {
      highlights.push(
        t('ceo.highlight.budgets', { within: budgetsWithinLimit, total: budgetsTotal })
      );
    }
    if (topExpenseCategory) {
      highlights.push(
        t('ceo.highlight.topExpense', {
          name: topExpenseCategory.name,
          pct: topExpenseCategory.percentage,
        })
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
