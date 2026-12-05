import type { ISqliteDriver } from '../db/types';
import type { AccountService } from './accountService';
import {
  formatVnd,
  getPreviousMonthKey,
  getTodayIsoDate,
  isValidIsoDate,
  isValidMonthKey,
} from './formatters';
import type { CfoAdvisoryItem, CfoInsightSummary } from './types';

const DEFAULT_NOTE_SUGGESTIONS: Readonly<Record<string, readonly string[]>> = {
  cat_exp_food: ['Ăn sáng', 'Cà phê', 'Ăn trưa', 'Ăn tối', 'Trà sữa', 'Đi chợ'],
  cat_exp_transport: ['Đổ xăng', 'Gửi xe', 'Grab / Taxi', 'Rửa xe', 'Bảo dưỡng'],
  cat_exp_shopping: ['Siêu thị', 'Đồ gia dụng', 'Quần áo', 'Mua online'],
  cat_exp_bills: ['Tiền điện', 'Tiền nước', 'Internet', 'Cước điện thoại', 'Phí quản lý'],
  cat_exp_entertainment: ['Xem phim', 'Tụ tập bạn bè', 'Game / Giải trí', 'Du lịch'],
  cat_exp_housing: ['Tiền thuê nhà', 'Sửa chữa nhà', 'Nội thất'],
  cat_exp_education: ['Mua sách', 'Khóa học', 'Học phí'],
  cat_exp_health: ['Mua thuốc', 'Khám sức khỏe', 'Thể thao'],
  cat_exp_other: ['Hiếu hỉ', 'Quà tặng', 'Phát sinh'],
  cat_inc_salary: ['Lương tháng', 'Phụ cấp', 'Tạm ứng lương'],
  cat_inc_bonus: ['Thưởng dự án', 'Thưởng hiệu suất', 'Hoa hồng'],
  cat_inc_business: ['Doanh thu bán hàng', 'Thu khách lẻ', 'Chốt đơn'],
  cat_inc_invest: ['Lãi tiết kiệm', 'Cổ tức', 'Chốt lời'],
  cat_inc_gift: ['Quà mừng', 'Lì xì', 'Người thân gửi'],
  cat_inc_other: ['Hoàn tiền', 'Thu nhập phụ'],
};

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
    todayIso: string = getTodayIsoDate()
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

    const [
      monthSummaryRows,
      budgetRows,
      recurringRows,
      activeAccounts,
      catHistoryRows,
    ] = await Promise.all([
      this.driver.query<{ type: string; total: number }>(
        `SELECT type, COALESCE(SUM(amount), 0) AS total
         FROM transactions
         WHERE substr(tx_date, 1, 7) = ? AND type IN ('INCOME', 'EXPENSE')
         GROUP BY type`,
        [monthKey]
      ),
      this.driver.query<{ total_limit: number }>(
        'SELECT COALESCE(SUM(limit_amount), 0) AS total_limit FROM budgets WHERE month_key = ?',
        [monthKey]
      ),
      this.driver.query<{ type: string; total: number }>(
        `SELECT type, COALESCE(SUM(amount), 0) AS total
         FROM recurring_templates
         WHERE is_active = 1 AND substr(next_due_date, 1, 7) = ? AND next_due_date >= ?
         GROUP BY type`,
        [monthKey, todayIso]
      ),
      this.accounts.listAccounts(false),
      this.driver.query<CategorySumRow>(
        `SELECT t.category_id, c.name AS category_name, substr(t.tx_date, 1, 7) AS month_key, COALESCE(SUM(t.amount), 0) AS total
         FROM transactions t
         JOIN categories c ON c.id = t.category_id
         WHERE t.type = 'EXPENSE' AND substr(t.tx_date, 1, 7) IN (?, ?, ?, ?)
         GROUP BY t.category_id, substr(t.tx_date, 1, 7)`,
        [monthKey, prev1, prev2, prev3]
      ),
    ]);

    let monthIncome = 0;
    let monthExpense = 0;
    for (const r of monthSummaryRows) {
      if (r.type === 'INCOME') monthIncome = Number(r.total ?? 0);
      else if (r.type === 'EXPENSE') monthExpense = Number(r.total ?? 0);
    }

    let upcomingRecurringExpense = 0;
    let upcomingRecurringIncome = 0;
    for (const r of recurringRows) {
      if (r.type === 'EXPENSE') upcomingRecurringExpense = Number(r.total ?? 0);
      else if (r.type === 'INCOME') upcomingRecurringIncome = Number(r.total ?? 0);
    }

    const totalBudgetLimit = Number(budgetRows[0]?.total_limit ?? 0);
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

    const spikingCategories: CfoInsightSummary['spikingCategories'] = [];
    for (const [categoryId, entry] of catById.entries()) {
      if (entry.current < 200_000 || entry.priors.length === 0) continue;
      const avg = entry.priors.reduce((s, v) => s + v, 0) / entry.priors.length;
      if (avg > 0 && entry.current >= avg * 1.35) {
        spikingCategories.push({
          categoryId,
          categoryName: entry.name,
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
            ? `Hạn mức chi hôm nay: ${formatVnd(safeToSpendToday)}/ngày`
            : 'Đã cạn hạn mức chi tiêu an toàn tháng này',
        detail:
          totalBudgetLimit > 0
            ? `Tính trên ngân sách còn lại (${formatVnd(discretionaryPoolRemaining)}) chia ${remainingDays} ngày cuối tháng.`
            : `Giữ tối thiểu 20% tiết kiệm từ thu nhập, chia đều cho ${remainingDays} ngày còn lại.`,
      });
    }

    if (topSpikes.length > 0) {
      const top = topSpikes[0];
      advisories.push({
        id: 'adv_spike',
        tone: 'WARN',
        title: `Mục "${top.categoryName}" tăng +${top.increasePct}%`,
        detail: `Đã chi ${formatVnd(top.currentAmount)} (trung bình các tháng trước: ${formatVnd(top.prev3MonthAvg)}).`,
      });
    }

    advisories.push({
      id: 'adv_projection',
      tone: projectedMonthEndNet >= 0 ? 'GOOD' : 'DANGER',
      title:
        projectedMonthEndNet >= 0
          ? `Dự báo cuối tháng dương ${formatVnd(projectedMonthEndNet)}`
          : `Cảnh báo thâm hụt dự kiến ${formatVnd(projectedMonthEndNet)}`,
      detail: `Tốc độ chi hiện tại ~${formatVnd(dailyBurnRate)}/ngày${upcomingRecurringExpense > 0 ? ` (đã trừ ${formatVnd(upcomingRecurringExpense)} hóa đơn định kỳ sắp tới)` : ''}.`,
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

    const defaults = DEFAULT_NOTE_SUGGESTIONS[categoryId] ?? [];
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
