import type { ISqliteDriver } from '../db/types';
import {
  formatActiveMoney,
  getActiveCurrencySpec,
  getLocalizedNoteSuggestions,
  localizeCategoryName,
  t,
} from '../i18n';
import type { AccountService } from './accountService';
import {
  getMonthDateBounds,
  getPreviousMonthKey,
  getTodayIsoDate,
  isValidIsoDate,
  isValidMonthKey,
} from './formatters';
import type {
  AccountWithBalance,
  CfoAdvisoryItem,
  CfoInsightSummary,
  MonthlyBudgetItem,
  MonthlyReport,
  RecurringTemplateView,
} from './types';

interface CategorySumRow {
  category_id: string;
  category_name: string;
  month_key: string;
  total: number;
}

export class CfoInsightService {
  constructor(
    private driver: ISqliteDriver,
    private accounts: AccountService
  ) {}

  async getMonthlyInsight(
    monthKey: string,
    todayIso: string = getTodayIsoDate(),
    preloaded?: {
      activeAccounts?: AccountWithBalance[];
      monthlyReport?: MonthlyReport;
      budgets?: MonthlyBudgetItem[];
      recurringTemplates?: RecurringTemplateView[];
    }
  ): Promise<CfoInsightSummary> {
    if (!isValidMonthKey(monthKey)) {
      throw new Error(`Tháng phân tích không hợp lệ: ${monthKey}`);
    }
    if (!isValidIsoDate(todayIso)) {
      throw new Error(`Ngày phân tích không hợp lệ: ${todayIso}`);
    }

    const [year, month] = monthKey.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const todayMonth = todayIso.slice(0, 7);

    let remainingDays = 0;
    let elapsedDays = daysInMonth;
    if (monthKey === todayMonth) {
      const curDay = Number(todayIso.slice(8, 10));
      elapsedDays = Math.max(1, curDay);
      remainingDays = Math.max(1, daysInMonth - curDay + 1);
    } else if (monthKey > todayMonth) {
      elapsedDays = 1;
      remainingDays = daysInMonth;
    }

    const prev1 = getPreviousMonthKey(monthKey);
    const prev2 = getPreviousMonthKey(prev1);
    const prev3 = getPreviousMonthKey(prev2);
    const curBounds = getMonthDateBounds(monthKey);
    const prev3Bounds = getMonthDateBounds(prev3);

    const [monthTotals, totalBudgetLimit, recurringTotals, activeAccounts, catHistoryRows] =
      await Promise.all([
        preloaded?.monthlyReport
          ? Promise.resolve({
              income: preloaded.monthlyReport.totalIncome,
              expense: preloaded.monthlyReport.totalExpense,
            })
          : this.driver
              .query<{ type: string; total: number }>(
                `SELECT type, COALESCE(SUM(amount), 0) AS total
                 FROM transactions
                 WHERE tx_date >= ? AND tx_date < ? AND type IN ('INCOME', 'EXPENSE')
                 GROUP BY type`,
                [curBounds.startDate, curBounds.endDateExclusive]
              )
              .then((rows) => {
                let inc = 0;
                let exp = 0;
                for (const r of rows) {
                  if (r.type === 'INCOME') inc = Number(r.total ?? 0);
                  else if (r.type === 'EXPENSE') exp = Number(r.total ?? 0);
                }
                return { income: inc, expense: exp };
              }),
        preloaded?.budgets
          ? Promise.resolve(preloaded.budgets.reduce((sum, b) => sum + b.limitAmount, 0))
          : this.driver
              .query<{ total_limit: number }>(
                'SELECT COALESCE(SUM(limit_amount), 0) AS total_limit FROM budgets WHERE month_key = ?',
                [monthKey]
              )
              .then((rows) => Number(rows[0]?.total_limit ?? 0)),
        preloaded?.recurringTemplates
          ? Promise.resolve(
              preloaded.recurringTemplates.reduce(
                (acc, r) => {
                  if (r.isActive && r.nextDueDate.slice(0, 7) === monthKey && r.nextDueDate >= todayIso) {
                    if (r.type === 'EXPENSE') acc.expense += r.amount;
                    else if (r.type === 'INCOME') acc.income += r.amount;
                  }
                  return acc;
                },
                { expense: 0, income: 0 }
              )
            )
          : this.driver
              .query<{ type: string; total: number }>(
                `SELECT type, COALESCE(SUM(amount), 0) AS total
                 FROM recurring_templates
                 WHERE is_active = 1 AND next_due_date >= ? AND next_due_date < ? AND next_due_date >= ?
                 GROUP BY type`,
                [curBounds.startDate, curBounds.endDateExclusive, todayIso]
              )
              .then((rows) => {
                let expense = 0;
                let income = 0;
                for (const r of rows) {
                  if (r.type === 'EXPENSE') expense = Number(r.total ?? 0);
                  else if (r.type === 'INCOME') income = Number(r.total ?? 0);
                }
                return { expense, income };
              }),
        preloaded?.activeAccounts
          ? Promise.resolve(preloaded.activeAccounts)
          : this.accounts.listAccounts(false),
        this.driver.query<CategorySumRow>(
          `SELECT t.category_id, c.name AS category_name, substr(t.tx_date, 1, 7) AS month_key, COALESCE(SUM(t.amount), 0) AS total
           FROM transactions t
           JOIN categories c ON c.id = t.category_id
           WHERE t.type = 'EXPENSE' AND t.tx_date >= ? AND t.tx_date < ?
           GROUP BY t.category_id, substr(t.tx_date, 1, 7)`,
          [prev3Bounds.startDate, curBounds.endDateExclusive]
        ),
      ]);

    const monthIncome = monthTotals.income;
    const monthExpense = monthTotals.expense;
    const upcomingRecurringExpense = recurringTotals.expense;
    const upcomingRecurringIncome = recurringTotals.income;
    const totalAvailableWallets = activeAccounts.reduce(
      (sum, acc) => sum + Math.max(0, acc.availableBalance ?? acc.balance),
      0
    );

    let discretionaryPoolRemaining = 0;
    if (totalBudgetLimit > 0) {
      discretionaryPoolRemaining = Math.max(
        0,
        totalBudgetLimit - monthExpense - upcomingRecurringExpense
      );
    } else if (monthIncome + upcomingRecurringIncome > 0) {
      const targetSpendCap = Math.round((monthIncome + upcomingRecurringIncome) * 0.8);
      discretionaryPoolRemaining = Math.max(
        0,
        targetSpendCap - monthExpense - upcomingRecurringExpense
      );
    } else {
      discretionaryPoolRemaining = Math.max(
        0,
        totalAvailableWallets - upcomingRecurringExpense
      );
    }

    const safeToSpendToday =
      remainingDays > 0 ? Math.floor(discretionaryPoolRemaining / remainingDays) : 0;

    const dailyBurnRate = elapsedDays > 0 ? Math.round(monthExpense / elapsedDays) : 0;
    const projectedAdditionalExpense =
      monthKey === todayMonth ? dailyBurnRate * Math.max(0, remainingDays - 1) : 0;
    const projectedMonthEndNet =
      monthIncome +
      upcomingRecurringIncome -
      (monthExpense + upcomingRecurringExpense + projectedAdditionalExpense);

    // Detect spiking expense categories vs 3 prior active months
    const catById = new Map<
      string,
      { name: string; current: number; priors: number[] }
    >();
    for (const row of catHistoryRows) {
      let entry = catById.get(row.category_id);
      if (!entry) {
        entry = { name: row.category_name, current: 0, priors: [] };
        catById.set(row.category_id, entry);
      }
      const val = Number(row.total ?? 0);
      if (row.month_key === monthKey) {
        entry.current += val;
      } else if (val > 0) {
        entry.priors.push(val);
      }
    }

    const spikeMinThreshold = getActiveCurrencySpec().spikeMinThreshold;
    const spikingCategories: CfoInsightSummary['spikingCategories'] = [];
    for (const [categoryId, entry] of catById.entries()) {
      if (entry.current < spikeMinThreshold || entry.priors.length === 0) continue;
      const avg = entry.priors.reduce((s, v) => s + v, 0) / entry.priors.length;
      if (avg > 0 && entry.current >= avg * 1.35) {
        spikingCategories.push({
          categoryId,
          categoryName: localizeCategoryName(categoryId, entry.name),
          currentAmount: entry.current,
          prev3MonthAvg: Math.round(avg),
          increasePct: Math.round(((entry.current - avg) / avg) * 100),
        });
      }
    }
    spikingCategories.sort((a, b) => b.increasePct - a.increasePct);
    const topSpikes = spikingCategories.slice(0, 3);

    const advisories: CfoAdvisoryItem[] = [];
    if (remainingDays > 0) {
      advisories.push({
        id: 'adv_daily_limit',
        tone: safeToSpendToday > 0 ? 'GOOD' : 'DANGER',
        title:
          safeToSpendToday > 0
            ? t('cfo.dailyLimitOkTitle', { amount: formatActiveMoney(safeToSpendToday) })
            : t('cfo.dailyLimitZeroTitle'),
        detail:
          totalBudgetLimit > 0
            ? t('cfo.dailyLimitBudgetDetail', {
                amount: formatActiveMoney(discretionaryPoolRemaining),
                days: remainingDays,
              })
            : t('cfo.dailyLimitIncomeDetail', { days: remainingDays }),
      });
    }

    if (topSpikes.length > 0) {
      const top = topSpikes[0];
      advisories.push({
        id: 'adv_spike',
        tone: 'WARN',
        title: t('cfo.spikeTitle', { category: top.categoryName, pct: top.increasePct }),
        detail: t('cfo.spikeDetail', {
          current: formatActiveMoney(top.currentAmount),
          avg: formatActiveMoney(top.prev3MonthAvg),
        }),
      });
    }

    advisories.push({
      id: 'adv_projection',
      tone: projectedMonthEndNet >= 0 ? 'GOOD' : 'DANGER',
      title:
        projectedMonthEndNet >= 0
          ? t('cfo.projPositiveTitle', { amount: formatActiveMoney(projectedMonthEndNet) })
          : t('cfo.projNegativeTitle', { amount: formatActiveMoney(projectedMonthEndNet) }),
      detail:
        upcomingRecurringExpense > 0
          ? t('cfo.projDetailRecurring', {
              rate: formatActiveMoney(dailyBurnRate),
              recurring: formatActiveMoney(upcomingRecurringExpense),
            })
          : t('cfo.projDetail', { rate: formatActiveMoney(dailyBurnRate) }),
    });

    return {
      monthKey,
      remainingDays,
      safeToSpendToday,
      discretionaryPoolRemaining,
      dailyBurnRate,
      upcomingRecurringExpense,
      upcomingRecurringIncome,
      projectedMonthEndNet,
      spikingCategories: topSpikes,
      advisories,
    };
  }

  async getNoteSuggestions(categoryId: string, limit = 6): Promise<string[]> {
    const safeLimit = Math.max(1, Math.min(12, limit));
    const historyRows = await this.driver.query<{ trimmed_note: string }>(
      `SELECT TRIM(note) AS trimmed_note
       FROM transactions
       WHERE category_id = ? AND TRIM(note) != ''
       GROUP BY TRIM(note)
       ORDER BY COUNT(*) DESC, MAX(created_at) DESC
       LIMIT ?`,
      [categoryId, safeLimit]
    );

    const seen = new Set<string>();
    const results: string[] = [];

    for (const row of historyRows) {
      const clean = row.trimmed_note.trim();
      const key = clean.toLowerCase();
      if (clean && !seen.has(key)) {
        seen.add(key);
        results.push(clean);
      }
    }

    const defaults = getLocalizedNoteSuggestions(categoryId);
    for (const d of defaults) {
      if (results.length >= safeLimit) break;
      const key = d.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        results.push(d);
      }
    }

    return results.slice(0, safeLimit);
  }
}
