import type { ISqliteDriver } from '../db/types';
import type { AccountService } from './accountService';
import { computeTotalSummary } from './accountService';
import type { CategoryService } from './categoryService';
import { summarizeDebts, type DebtService } from './debtService';
import {
  addDaysIso,
  getIsoWeekInfo,
  getMonthDateBounds,
  getPreviousMonthKey,
  getTodayIsoDate,
  removeVietnameseTones,
} from './formatters';
import type { AccountWithBalance, Category, RoomId } from './types';

export interface DateRange {
  startDate: string;
  endDate: string;
  label: string;
}

export interface RangeSummary {
  totalIncome: number;
  totalExpense: number;
  totalTransfer: number;
  txCount: number;
}

export interface TransactionDetailRow {
  id: string;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
  amount: number;
  txDate: string;
  note: string;
  categoryName: string | null;
  accountName: string;
  toAccountName: string | null;
  hasReceipt: boolean;
}

export interface DailyPoint {
  txDate: string;
  income: number;
  expense: number;
  txCount: number;
}

export interface CategoryTotalRow {
  categoryId: string;
  categoryName: string;
  txCount: number;
  totalAmount: number;
}

export interface KeywordMatchSummary {
  keyword: string;
  type: 'EXPENSE' | 'INCOME';
  txCount: number;
  totalAmount: number;
  firstDate: string | null;
  lastDate: string | null;
  samples: Array<{ txDate: string; amount: number; note: string; categoryName: string | null }>;
}

export interface BudgetSnapshotItem {
  categoryName: string;
  limitAmount: number;
  spentAmount: number;
  remainingAmount: number;
  usagePct: number;
}

export interface GoalSnapshotItem {
  name: string;
  targetAmount: number;
  currentAmount: number;
  remainingAmount: number;
  progressPct: number;
  isCompleted: boolean;
  completedAt: string | null;
  accountName: string;
}

export interface DebtSnapshotItem {
  type: 'LEND' | 'BORROW';
  personName: string;
  principalAmount: number;
  repaidAmount: number;
  remainingAmount: number;
  openedDate: string;
  dueDate: string | null;
  isOverdue: boolean;
  isSettled?: boolean;
  note: string;
}

export interface RecurringSnapshotItem {
  title: string;
  type: 'INCOME' | 'EXPENSE';
  amount: number;
  frequency: 'WEEKLY' | 'MONTHLY';
  nextDueDate: string;
  autoApply: boolean;
  categoryName: string;
  accountName: string;
}

export interface AccountFlowItem {
  accountName: string;
  accountType: string;
  income: number;
  expense: number;
  txCount: number;
}

export interface CategorySpikeItem {
  categoryName: string;
  curAmount: number;
  prevAmount: number;
  diffAmount: number;
}

export interface StaffRankItem {
  staffId: string;
  handledCount: number;
  handledVolume: number;
}

export interface QuestionScope {
  normalizedQuestion: string;
  range: DateRange;
  comparePrevRange: DateRange;
  keyword: string | null;
  personName: string | null;
  minAmount: number | null;
  maxAmount: number | null;
  wantsDetails: boolean;
  wantsBudgets: boolean;
  wantsGoals: boolean;
  wantsDebts: boolean;
  wantsRecurring: boolean;
  wantsWallets: boolean;
  wantsComparison: boolean;
  wantsTrend: boolean;
  wantsHabits: boolean;
  wantsReceipts: boolean;
  wantsCompanyLore: boolean;
  wantsStaffStats: boolean;
  wantsLargest: boolean;
  wantsSmallest: boolean;
  wantsAmountFilter: boolean;
  wantsIncome: boolean;
}

export interface StaffFinancialSnapshot {
  todayIso: string;
  scopeLabel: string;
  core: {
    today: RangeSummary;
    yesterday: RangeSummary;
    thisMonth: RangeSummary;
    prevMonth: RangeSummary;
    thisMonthKey: string;
    prevMonthKey: string;
    totalAssets: number;
    cashBalance: number;
    digitalBalance: number;
    totalReceivable: number;
    totalPayable: number;
    netWorth: number;
    safeToSpendToday: number | null;
    wallets: Array<{
      id: string;
      name: string;
      type: string;
      balance: number;
      allocatedGoalAmount: number;
      availableBalance: number;
    }>;
    categories: Array<{ id: string; name: string; type: 'INCOME' | 'EXPENSE' }>;
    accounts: Array<{ id: string; name: string; type: string }>;
    activeGoalCount: number;
    activeDebtCount: number;
    overdueDebtCount: number;
  };
  onDemand: {
    rangeSummary?: RangeSummary;
    rangeTransactions?: TransactionDetailRow[];
    dailyBreakdown?: DailyPoint[];
    topExpenseCategories?: CategoryTotalRow[];
    topIncomeCategories?: CategoryTotalRow[];
    largestExpenses?: Array<{
      txDate: string;
      amount: number;
      note: string;
      categoryName: string | null;
      accountName: string;
    }>;
    smallestExpenses?: Array<{
      txDate: string;
      amount: number;
      note: string;
      categoryName: string | null;
      accountName: string;
    }>;
    keywordMatches?: KeywordMatchSummary;
    amountRangeMatches?: Array<{
      txDate: string;
      type: string;
      amount: number;
      note: string;
      categoryName: string | null;
      accountName: string;
    }>;
    receiptsSummary?: { receiptCount: number; totalAmount: number };
    periodComparison?: {
      current: RangeSummary;
      previous: RangeSummary;
      currentLabel: string;
      previousLabel: string;
    };
    monthlyTrend?: Array<{ monthKey: string; income: number; expense: number }>;
    topSpendDays?: Array<{ txDate: string; dailyExpense: number; txCount: number }>;
    noSpendDaysCount?: number;
    weekendVsWeekday?: Array<{
      dayGroup: 'WEEKEND' | 'WEEKDAY';
      activeDays: number;
      txCount: number;
      totalExpense: number;
    }>;
    categorySpikes?: CategorySpikeItem[];
    walletFlow?: AccountFlowItem[];
    budgets?: BudgetSnapshotItem[];
    goals?: GoalSnapshotItem[];
    debts?: DebtSnapshotItem[];
    personDebts?: DebtSnapshotItem[];
    recentDebtRepayments?: Array<{
      repayDate: string;
      amount: number;
      type: string;
      personName: string;
      accountName: string;
      note: string;
    }>;
    recurringTemplates?: RecurringSnapshotItem[];
    companyState?: {
      level: number;
      xp: number;
      coins: number;
      streakDays: number;
      dailyTxRewardCount: number;
      lastHuddleDate: string | null;
    } | null;
    openQuests?: Array<{
      questKey: string;
      periodKey: string;
      progress: number;
      target: number;
      claimed: boolean;
    }>;
    staffLeaderboard?: StaffRankItem[];
  };
}

function daysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

function monthRange(monthKey: string, label: string): DateRange {
  const [y, m] = monthKey.split('-').map(Number);
  const lastDay = daysInMonth(y, m).toString().padStart(2, '0');
  return {
    startDate: `${monthKey}-01`,
    endDate: `${monthKey}-${lastDay}`,
    label,
  };
}

function diffDaysInclusive(startDate: string, endDate: string): number {
  const [y1, m1, d1] = startDate.split('-').map(Number);
  const [y2, m2, d2] = endDate.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.max(0, Math.round((t2 - t1) / 86_400_000) + 1);
}

/**
 * Parses common Vietnamese and numeric money shorthand:
 * e.g. "139k", "139K", "139 canh", "1tr5", "1.5 trieu", "500 nghin", "500.000d", "250000"
 */
export function parseVietnameseMoneyToken(text: string): number | null {
  const norm = removeVietnameseTones(text);

  // Pattern: 1tr5 / 2trieu5 / 1 tr 2
  const trSplit = norm.match(/\b(\d+)\s*(?:tr|trieu|cu|m)\s*(\d+)\b/);
  if (trSplit) {
    const major = Number(trSplit[1]);
    const fracStr = trSplit[2];
    const minorScale = Math.pow(10, 6 - fracStr.length);
    const total = Math.round(major * 1_000_000 + Number(fracStr) * minorScale);
    if (Number.isSafeInteger(total) && total > 0 && total <= 999_999_999_999) {
      return total;
    }
  }

  // Pattern: 1.5 trieu / 2,5m / 1.2 cu
  const trDec = norm.match(/\b(\d+(?:[.,]\d+)?)\s*(?:tr|trieu|cu|m)\b/);
  if (trDec) {
    const num = Number(trDec[1].replace(',', '.'));
    const total = Math.round(num * 1_000_000);
    if (Number.isSafeInteger(total) && total > 0 && total <= 999_999_999_999) {
      return total;
    }
  }

  // Pattern: 139k / 139.5k / 500 nghin / 500 ngan / 139 canh / 139 lit
  const kMatch = norm.match(/\b(\d+(?:[.,]\d+)?)\s*(?:k|nghin|ngan|canh|lit)\b/);
  if (kMatch) {
    const num = Number(kMatch[1].replace(',', '.'));
    const total = Math.round(num * 1_000);
    if (Number.isSafeInteger(total) && total > 0 && total <= 999_999_999_999) {
      return total;
    }
  }

  // Pattern: dotted/comma grouped currency like 139.000 / 1.500.000d / 139,000 vnd
  const groupedMatch = norm.match(/\b(\d{1,3}(?:[.,]\d{3})+)(?:\s*(?:d|đ|vnd|dong))?\b/);
  if (groupedMatch) {
    const digits = groupedMatch[1].replace(/[.,]/g, '');
    const total = Number(digits);
    if (Number.isSafeInteger(total) && total > 0 && total <= 999_999_999_999) {
      return total;
    }
  }

  // Pattern: explicit plain integer followed by d/vnd/dong
  const plainCurrency = norm.match(/\b(\d{3,12})\s*(?:d|đ|vnd|dong)\b/);
  if (plainCurrency) {
    const total = Number(plainCurrency[1]);
    if (Number.isSafeInteger(total) && total > 0 && total <= 999_999_999_999) {
      return total;
    }
  }

  // Pattern: standalone large integer (>= 1000)
  const standalone = norm.match(/\b(\d{4,12})\b/);
  if (standalone) {
    const total = Number(standalone[1]);
    if (Number.isSafeInteger(total) && total > 0 && total <= 999_999_999_999) {
      return total;
    }
  }

  return null;
}

const KNOWN_SEARCH_KEYWORDS = [
  'ca phe',
  'coffee',
  'tra sua',
  'shopee',
  'lazada',
  'tiki',
  'tiktok',
  'grab',
  'be',
  'xanh sm',
  'xang',
  'an sang',
  'an trua',
  'an toi',
  'pho',
  'bun',
  'com',
  'pizza',
  'nha hang',
  'quan ao',
  'giay',
  'thuoc',
  'benh vien',
  'dien',
  'nuoc',
  'internet',
  'wifi',
  'nha tro',
  'tien nha',
  'dien thoai',
  'game',
  'xem phim',
  'du lich',
  'luong',
  'thuong',
  'sieu thi',
  'bach hoa',
];

function extractSearchKeyword(norm: string): string | null {
  for (const kw of KNOWN_SEARCH_KEYWORDS) {
    if (norm.includes(kw)) return kw;
  }
  return null;
}

function extractDebtPersonName(rawQuestion: string, norm: string): string | null {
  if (!/(no|vay|muon|tra|chua tra|debt|owe|borrow|lend)/.test(norm)) {
    return null;
  }
  const match = rawQuestion.match(
    /(?:thằng|bạn|anh|chị|em|ông|bà|cô|chú|tên)?\s*([A-ZÀ-Ỹ][a-zà-ỹ]{1,20})\s+(?:còn\s+)?(?:nợ|vay|mượn)/i
  );
  if (match && match[1]) {
    const candidate = match[1].trim();
    const lower = removeVietnameseTones(candidate);
    if (!['toi', 'minh', 'em', 'anh', 'chi', 'sep', 'ai', 'nguoi'].includes(lower)) {
      return candidate;
    }
  }
  const revMatch = rawQuestion.match(
    /(?:nợ|cho)\s+(?:thằng|bạn|anh|chị|em)?\s*([A-ZÀ-Ỹ][a-zà-ỹ]{1,20})\b/i
  );
  if (revMatch && revMatch[1]) {
    const candidate = revMatch[1].trim();
    const lower = removeVietnameseTones(candidate);
    if (!['toi', 'minh', 'ai', 'bao', 'nhieu', 'vay', 'muon', 'qua'].includes(lower)) {
      return candidate;
    }
  }
  return null;
}

export function analyzeQuestionScope(
  question: string,
  todayIso: string = getTodayIsoDate()
): QuestionScope {
  const norm = removeVietnameseTones(question);
  const thisMonthKey = todayIso.slice(0, 7);
  const prevMonthKey = getPreviousMonthKey(thisMonthKey);
  const thisYear = Number(todayIso.slice(0, 4));

  let range = monthRange(thisMonthKey, `tháng này (${thisMonthKey})`);
  let comparePrevRange = monthRange(prevMonthKey, `tháng trước (${prevMonthKey})`);

  const nDaysMatch = norm.match(/(\d{1,3})\s*ngay\s*(?:qua|gan|truoc)/);
  const monthNumMatch = norm.match(/thang\s*(1[0-2]|0?[1-9])(?:\s*(?:nam\s*)?(\d{4}))?/);

  if (/\bhom kia\b/.test(norm)) {
    const d = addDaysIso(todayIso, -2);
    range = { startDate: d, endDate: d, label: `hôm kia (${d})` };
    const pd = addDaysIso(todayIso, -3);
    comparePrevRange = { startDate: pd, endDate: pd, label: `ngày trước đó (${pd})` };
  } else if (/\b(hom qua|yesterday)\b/.test(norm)) {
    const d = addDaysIso(todayIso, -1);
    range = { startDate: d, endDate: d, label: `hôm qua (${d})` };
    const pd = addDaysIso(todayIso, -2);
    comparePrevRange = { startDate: pd, endDate: pd, label: `hôm kia (${pd})` };
  } else if (/\b(hom nay|nay|today)\b/.test(norm) && !/\bthang nay\b/.test(norm) && !/\btuan nay\b/.test(norm) && !/\bnam nay\b/.test(norm)) {
    range = { startDate: todayIso, endDate: todayIso, label: `hôm nay (${todayIso})` };
    const pd = addDaysIso(todayIso, -1);
    comparePrevRange = { startDate: pd, endDate: pd, label: `hôm qua (${pd})` };
  } else if (nDaysMatch) {
    const n = Math.min(365, Math.max(2, Number(nDaysMatch[1])));
    const start = addDaysIso(todayIso, -(n - 1));
    range = { startDate: start, endDate: todayIso, label: `${n} ngày gần đây` };
    comparePrevRange = {
      startDate: addDaysIso(start, -n),
      endDate: addDaysIso(start, -1),
      label: `${n} ngày trước đó`,
    };
  } else if (/\b(tuan truoc|last week)\b/.test(norm)) {
    const prevWeek = getIsoWeekInfo(addDaysIso(todayIso, -7));
    const prev2Week = getIsoWeekInfo(addDaysIso(todayIso, -14));
    range = { startDate: prevWeek.startDate, endDate: prevWeek.endDate, label: 'tuần trước' };
    comparePrevRange = { startDate: prev2Week.startDate, endDate: prev2Week.endDate, label: 'tuần trước nữa' };
  } else if (/\b(tuan nay|tuan qua|this week)\b/.test(norm)) {
    const curWeek = getIsoWeekInfo(todayIso);
    const prevWeek = getIsoWeekInfo(addDaysIso(todayIso, -7));
    range = { startDate: curWeek.startDate, endDate: curWeek.endDate, label: 'tuần này' };
    comparePrevRange = { startDate: prevWeek.startDate, endDate: prevWeek.endDate, label: 'tuần trước' };
  } else if (/\b(thang truoc|last month)\b/.test(norm)) {
    const prev2 = getPreviousMonthKey(prevMonthKey);
    range = monthRange(prevMonthKey, `tháng trước (${prevMonthKey})`);
    comparePrevRange = monthRange(prev2, `tháng trước nữa (${prev2})`);
  } else if (monthNumMatch) {
    const m = Number(monthNumMatch[1]);
    const currentMonthNum = Number(thisMonthKey.slice(5, 7));
    const explicitYear = monthNumMatch[2] ? Number(monthNumMatch[2]) : m > currentMonthNum ? thisYear - 1 : thisYear;
    const mk = `${explicitYear.toString().padStart(4, '0')}-${m.toString().padStart(2, '0')}`;
    const pmk = getPreviousMonthKey(mk);
    range = monthRange(mk, `tháng ${m}/${explicitYear}`);
    comparePrevRange = monthRange(pmk, `tháng ${pmk}`);
  } else if (/\b(nam ngoai|nam truoc|last year)\b/.test(norm)) {
    const py = thisYear - 1;
    range = { startDate: `${py}-01-01`, endDate: `${py}-12-31`, label: `năm ${py}` };
    comparePrevRange = { startDate: `${py - 1}-01-01`, endDate: `${py - 1}-12-31`, label: `năm ${py - 1}` };
  } else if (/\b(nam nay|this year|ca nam)\b/.test(norm)) {
    range = { startDate: `${thisYear}-01-01`, endDate: `${thisYear}-12-31`, label: `năm ${thisYear}` };
    comparePrevRange = { startDate: `${thisYear - 1}-01-01`, endDate: `${thisYear - 1}-12-31`, label: `năm ${thisYear - 1}` };
  }

  // Optional amount range detection (e.g. "tren 1 trieu", "duoi 50k")
  let minAmount: number | null = null;
  let maxAmount: number | null = null;
  const aboveMatch = norm.match(/(?:tren|hon|tu|over|above)\s+([0-9.,]+\s*(?:k|tr|trieu|nghin|ngan|cu|m|d|vnd)?)/);
  const belowMatch = norm.match(/(?:duoi|it hon|under|below)\s+([0-9.,]+\s*(?:k|tr|trieu|nghin|ngan|cu|m|d|vnd)?)/);
  if (aboveMatch) {
    minAmount = parseVietnameseMoneyToken(aboveMatch[1]);
  }
  if (belowMatch) {
    maxAmount = parseVietnameseMoneyToken(belowMatch[1]);
  }

  const keyword = extractSearchKeyword(norm);
  const personName = extractDebtPersonName(question, norm);

  return {
    normalizedQuestion: norm,
    range,
    comparePrevRange,
    keyword,
    personName,
    minAmount,
    maxAmount,
    wantsDetails: /(giao dich|chi tiet|mon nao|nhung gi|liệt ke|liet ke|mua gi|tieu gi|hom nay|hom qua|list|detail)/.test(norm),
    wantsBudgets: /(ngan sach|han muc|vuot|dinh muc|budget|limit|an toan|safe)/.test(norm),
    wantsGoals: /(muc tieu|tiet kiem|heo dat|goal|saving|du lich|mua nha)/.test(norm),
    wantsDebts: /(no|vay|muon|cho vay|ai no|doi no|qua han|debt|owe|borrow|lend)/.test(norm),
    wantsRecurring: /(dinh ky|co dinh|sap den han|hoa don|tien nha|tien dien|recurring|subscription|bill)/.test(norm),
    wantsWallets: /(vi|tai khoan|so du|tien mat|ngan hang|momo|zalopay|chuyen khoan|con bao nhieu|wallet|balance|cash|bank)/.test(norm),
    wantsComparison: /(so sanh|tang|giam|dot bien|nhieu hon|it hon|vs|compare|thang truoc|tuan truoc|hom qua)/.test(norm),
    wantsTrend: /(xu huong|6 thang|12 thang|cac thang|trend|bieu do|thang nao)/.test(norm),
    wantsHabits: /(cuoi tuan|ngay thuong|thoi quen|ngay khong tieu|no spend|tieu nhieu nhat|ngay nao|weekend|weekday|habit)/.test(norm),
    wantsReceipts: /(hoa don|anh|bien lai|chung tu|receipt|photo|chup)/.test(norm),
    wantsCompanyLore: /(cong ty|level|cap do|xp|xu|coin|streak|chuoi|nhiem vu|quest|huddle|hop)/.test(norm),
    wantsStaffStats: /(nhan vien|ai lam|cham nhat|nang suat|xep hang|da xu ly|staff|leaderboard|em da lam)/.test(norm),
    wantsLargest: /(lon nhat|dat nhat|nhieu nhat|cao nhat|largest|biggest|max|top)/.test(norm),
    wantsSmallest: /(nho nhat|re nhat|it nhat|thap nhat|smallest|min)/.test(norm),
    wantsAmountFilter: minAmount !== null || maxAmount !== null,
    wantsIncome: /(thu nhap|thu vao|luong|thuong|kiem duoc|income|salary|earn)/.test(norm),
  };
}

/**
 * Fast local 3D errand destination router matching the user's question.
 */
export function suggestInvestigationRooms(question: string): RoomId[] {
  const norm = removeVietnameseTones(question);
  if (/(tien mat|ket|muc tieu|tiet kiem|heo dat|vault|cash|goal)/.test(norm)) {
    return ['VAULT', 'ACCOUNTING', 'TREASURY'];
  }
  if (/(ngan hang|chuyen khoan|momo|vi dien tu|so du|ngan kho|server|bank|ewallet|balance)/.test(norm)) {
    return ['TREASURY', 'ACCOUNTING', 'VAULT'];
  }
  if (/(no|vay|muon|khach|doi tac|le tan|debt|owe|client)/.test(norm)) {
    return ['RECEPTION', 'ACCOUNTING', 'TREASURY'];
  }
  if (/(ngan sach|chi tieu|thu nhap|hoa don|danh muc|bao cao|budget|expense|income|report)/.test(norm)) {
    return ['ACCOUNTING', 'TREASURY', 'VAULT'];
  }
  return ['ACCOUNTING', 'RECEPTION', 'TREASURY'];
}

export interface StaffAssistantDataDeps {
  driver: ISqliteDriver;
  accounts: AccountService;
  debts: DebtService;
  categories: CategoryService;
}

export class StaffAssistantDataService {
  constructor(private deps: StaffAssistantDataDeps) {}

  // Q1: Range summary (INCOME / EXPENSE / TRANSFER / tx_count)
  async queryRangeSummary(startDate: string, endDate: string): Promise<RangeSummary> {
    const rows = await this.deps.driver.query<{
      total_income: number;
      total_expense: number;
      total_transfer: number;
      tx_count: number;
    }>(
      `SELECT
        COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) AS total_income,
        COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS total_expense,
        COALESCE(SUM(CASE WHEN type = 'TRANSFER' THEN amount ELSE 0 END), 0) AS total_transfer,
        COUNT(*) AS tx_count
       FROM transactions
       WHERE tx_date >= ? AND tx_date <= ?`,
      [startDate, endDate]
    );
    const r = rows[0];
    return {
      totalIncome: Number(r?.total_income ?? 0),
      totalExpense: Number(r?.total_expense ?? 0),
      totalTransfer: Number(r?.total_transfer ?? 0),
      txCount: Number(r?.tx_count ?? 0),
    };
  }

  // Q2: Transaction details within date range
  async queryRangeTransactions(
    startDate: string,
    endDate: string,
    limit = 30
  ): Promise<TransactionDetailRow[]> {
    const rows = await this.deps.driver.query<{
      id: string;
      type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
      amount: number;
      tx_date: string;
      note: string;
      category_name: string | null;
      account_name: string;
      to_account_name: string | null;
      has_receipt: number;
    }>(
      `SELECT
        t.id, t.type, t.amount, t.tx_date, t.note,
        c.name AS category_name, a.name AS account_name, ta.name AS to_account_name,
        CASE WHEN t.receipt_uri IS NOT NULL THEN 1 ELSE 0 END AS has_receipt
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN accounts ta ON ta.id = t.to_account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.tx_date >= ? AND t.tx_date <= ?
       ORDER BY t.tx_date DESC, t.created_at DESC
       LIMIT ?`,
      [startDate, endDate, limit]
    );
    return rows.map((r) => ({
      id: r.id,
      type: r.type,
      amount: Number(r.amount),
      txDate: r.tx_date,
      note: r.note,
      categoryName: r.category_name,
      accountName: r.account_name,
      toAccountName: r.to_account_name,
      hasReceipt: Number(r.has_receipt) === 1,
    }));
  }

  // Q3: Daily breakdown within range
  async queryDailyBreakdown(startDate: string, endDate: string): Promise<DailyPoint[]> {
    const rows = await this.deps.driver.query<{
      tx_date: string;
      income: number;
      expense: number;
      tx_count: number;
    }>(
      `SELECT
        tx_date,
        COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS expense,
        COUNT(*) AS tx_count
       FROM transactions
       WHERE tx_date >= ? AND tx_date <= ?
       GROUP BY tx_date
       ORDER BY tx_date DESC`,
      [startDate, endDate]
    );
    return rows.map((r) => ({
      txDate: r.tx_date,
      income: Number(r.income),
      expense: Number(r.expense),
      txCount: Number(r.tx_count),
    }));
  }

  // Q4: Top categories by type
  async queryTopCategories(
    type: 'EXPENSE' | 'INCOME',
    startDate: string,
    endDate: string
  ): Promise<CategoryTotalRow[]> {
    const rows = await this.deps.driver.query<{
      id: string;
      name: string;
      tx_count: number;
      total_amount: number;
    }>(
      `SELECT
        c.id, c.name, COUNT(*) AS tx_count, SUM(t.amount) AS total_amount
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       WHERE t.type = ? AND t.tx_date >= ? AND t.tx_date <= ?
       GROUP BY c.id, c.name
       ORDER BY total_amount DESC`,
      [type, startDate, endDate]
    );
    return rows.map((r) => ({
      categoryId: r.id,
      categoryName: r.name,
      txCount: Number(r.tx_count),
      totalAmount: Number(r.total_amount),
    }));
  }

  // Q5: Largest / smallest transactions in range
  async queryExtremeTransactions(
    type: 'EXPENSE' | 'INCOME',
    startDate: string,
    endDate: string,
    direction: 'DESC' | 'ASC' = 'DESC',
    limit = 5
  ) {
    const order = direction === 'ASC' ? 'ASC' : 'DESC';
    const rows = await this.deps.driver.query<{
      tx_date: string;
      amount: number;
      note: string;
      category_name: string | null;
      account_name: string;
    }>(
      `SELECT
        t.tx_date, t.amount, t.note, c.name AS category_name, a.name AS account_name
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.type = ? AND t.tx_date >= ? AND t.tx_date <= ?
       ORDER BY t.amount ${order}
       LIMIT ?`,
      [type, startDate, endDate, limit]
    );
    return rows.map((r) => ({
      txDate: r.tx_date,
      amount: Number(r.amount),
      note: r.note,
      categoryName: r.category_name,
      accountName: r.account_name,
    }));
  }

  // Q6: Keyword search using search_text (aggregate + samples)
  async queryByKeyword(
    keyword: string,
    type: 'EXPENSE' | 'INCOME',
    startDate: string,
    endDate: string
  ): Promise<KeywordMatchSummary> {
    const pattern = `%${removeVietnameseTones(keyword)}%`;
    const [aggRows, sampleRows] = await Promise.all([
      this.deps.driver.query<{
        tx_count: number;
        total_amount: number;
        first_date: string | null;
        last_date: string | null;
      }>(
        `SELECT
          COUNT(*) AS tx_count,
          COALESCE(SUM(t.amount), 0) AS total_amount,
          MIN(t.tx_date) AS first_date,
          MAX(t.tx_date) AS last_date
         FROM transactions t
         WHERE t.type = ? AND t.tx_date >= ? AND t.tx_date <= ?
           AND t.search_text LIKE ?`,
        [type, startDate, endDate, pattern]
      ),
      this.deps.driver.query<{
        tx_date: string;
        amount: number;
        note: string;
        category_name: string | null;
      }>(
        `SELECT t.tx_date, t.amount, t.note, c.name AS category_name
         FROM transactions t
         LEFT JOIN categories c ON c.id = t.category_id
         WHERE t.type = ? AND t.tx_date >= ? AND t.tx_date <= ?
           AND t.search_text LIKE ?
         ORDER BY t.tx_date DESC, t.created_at DESC
         LIMIT 10`,
        [type, startDate, endDate, pattern]
      ),
    ]);
    const agg = aggRows[0];
    return {
      keyword,
      type,
      txCount: Number(agg?.tx_count ?? 0),
      totalAmount: Number(agg?.total_amount ?? 0),
      firstDate: agg?.first_date ?? null,
      lastDate: agg?.last_date ?? null,
      samples: sampleRows.map((s) => ({
        txDate: s.tx_date,
        amount: Number(s.amount),
        note: s.note,
        categoryName: s.category_name,
      })),
    };
  }

  // Q7: Amount range filter
  async queryByAmountRange(
    startDate: string,
    endDate: string,
    minAmount: number,
    maxAmount: number
  ) {
    const rows = await this.deps.driver.query<{
      tx_date: string;
      type: string;
      amount: number;
      note: string;
      category_name: string | null;
      account_name: string;
    }>(
      `SELECT t.tx_date, t.type, t.amount, t.note, c.name AS category_name, a.name AS account_name
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       LEFT JOIN categories c ON c.id = t.category_id
       WHERE t.tx_date >= ? AND t.tx_date <= ? AND t.amount >= ? AND t.amount <= ?
       ORDER BY t.amount DESC, t.tx_date DESC
       LIMIT 15`,
      [startDate, endDate, minAmount, maxAmount]
    );
    return rows.map((r) => ({
      txDate: r.tx_date,
      type: r.type,
      amount: Number(r.amount),
      note: r.note,
      categoryName: r.category_name,
      accountName: r.account_name,
    }));
  }

  // Q8: Transactions with saved receipt photos
  async queryReceiptSummary(startDate: string, endDate: string) {
    const rows = await this.deps.driver.query<{
      receipt_count: number;
      total_amount: number;
    }>(
      `SELECT COUNT(*) AS receipt_count, COALESCE(SUM(amount), 0) AS total_amount
       FROM transactions
       WHERE receipt_uri IS NOT NULL AND tx_date >= ? AND tx_date <= ?`,
      [startDate, endDate]
    );
    return {
      receiptCount: Number(rows[0]?.receipt_count ?? 0),
      totalAmount: Number(rows[0]?.total_amount ?? 0),
    };
  }

  // Q9: Compare two date ranges
  async queryPeriodComparison(current: DateRange, previous: DateRange) {
    const rows = await this.deps.driver.query<{
      period: 'CURRENT' | 'PREVIOUS';
      income: number;
      expense: number;
      tx_count: number;
    }>(
      `SELECT
        CASE WHEN tx_date >= ? AND tx_date <= ? THEN 'CURRENT' ELSE 'PREVIOUS' END AS period,
        COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS expense,
        COUNT(*) AS tx_count
       FROM transactions
       WHERE (tx_date >= ? AND tx_date <= ?) OR (tx_date >= ? AND tx_date <= ?)
       GROUP BY period`,
      [
        current.startDate,
        current.endDate,
        current.startDate,
        current.endDate,
        previous.startDate,
        previous.endDate,
      ]
    );
    const curRow = rows.find((r) => r.period === 'CURRENT');
    const prevRow = rows.find((r) => r.period === 'PREVIOUS');
    return {
      currentLabel: current.label,
      previousLabel: previous.label,
      current: {
        totalIncome: Number(curRow?.income ?? 0),
        totalExpense: Number(curRow?.expense ?? 0),
        totalTransfer: 0,
        txCount: Number(curRow?.tx_count ?? 0),
      },
      previous: {
        totalIncome: Number(prevRow?.income ?? 0),
        totalExpense: Number(prevRow?.expense ?? 0),
        totalTransfer: 0,
        txCount: Number(prevRow?.tx_count ?? 0),
      },
    };
  }

  // Q10: Monthly trend (6-12 months)
  async queryMonthlyTrend(startDate: string, endDate: string) {
    const rows = await this.deps.driver.query<{
      month_key: string;
      income: number;
      expense: number;
    }>(
      `SELECT
        substr(tx_date, 1, 7) AS month_key,
        COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS expense
       FROM transactions
       WHERE tx_date >= ? AND tx_date <= ?
       GROUP BY month_key
       ORDER BY month_key ASC`,
      [startDate, endDate]
    );
    return rows.map((r) => ({
      monthKey: r.month_key,
      income: Number(r.income),
      expense: Number(r.expense),
    }));
  }

  // Q11: Highest spending days & no-spend days count
  async querySpendDayHabits(startDate: string, endDate: string, todayIso: string) {
    const effectiveEnd = endDate > todayIso ? todayIso : endDate;
    const [topRows, activeRows] = await Promise.all([
      this.deps.driver.query<{ tx_date: string; daily_expense: number; tx_count: number }>(
        `SELECT tx_date, SUM(amount) AS daily_expense, COUNT(*) AS tx_count
         FROM transactions
         WHERE type = 'EXPENSE' AND tx_date >= ? AND tx_date <= ?
         GROUP BY tx_date
         ORDER BY daily_expense DESC
         LIMIT 3`,
        [startDate, endDate]
      ),
      this.deps.driver.query<{ active_days: number }>(
        `SELECT COUNT(DISTINCT tx_date) AS active_days
         FROM transactions
         WHERE type = 'EXPENSE' AND tx_date >= ? AND tx_date <= ?`,
        [startDate, effectiveEnd]
      ),
    ]);
    const totalDays = effectiveEnd >= startDate ? diffDaysInclusive(startDate, effectiveEnd) : 0;
    const activeDays = Number(activeRows[0]?.active_days ?? 0);
    return {
      topSpendDays: topRows.map((r) => ({
        txDate: r.tx_date,
        dailyExpense: Number(r.daily_expense),
        txCount: Number(r.tx_count),
      })),
      noSpendDaysCount: Math.max(0, totalDays - activeDays),
    };
  }

  // Q12: Weekend vs weekday expenses
  async queryWeekendVsWeekday(startDate: string, endDate: string) {
    const rows = await this.deps.driver.query<{
      day_group: 'WEEKEND' | 'WEEKDAY';
      active_days: number;
      tx_count: number;
      total_expense: number;
    }>(
      `SELECT
        CASE WHEN strftime('%w', tx_date) IN ('0', '6') THEN 'WEEKEND' ELSE 'WEEKDAY' END AS day_group,
        COUNT(DISTINCT tx_date) AS active_days,
        COUNT(*) AS tx_count,
        COALESCE(SUM(amount), 0) AS total_expense
       FROM transactions
       WHERE type = 'EXPENSE' AND tx_date >= ? AND tx_date <= ?
       GROUP BY day_group`,
      [startDate, endDate]
    );
    return rows.map((r) => ({
      dayGroup: r.day_group,
      activeDays: Number(r.active_days),
      txCount: Number(r.tx_count),
      totalExpense: Number(r.total_expense),
    }));
  }

  // Q13: Category spikes vs previous month
  async queryCategorySpikes(curMonthKey: string, prevMonthKey: string): Promise<CategorySpikeItem[]> {
    const rows = await this.deps.driver.query<{
      category_name: string;
      cur_amount: number;
      prev_amount: number;
    }>(
      `SELECT
        c.name AS category_name,
        COALESCE(SUM(CASE WHEN substr(t.tx_date, 1, 7) = ? THEN t.amount ELSE 0 END), 0) AS cur_amount,
        COALESCE(SUM(CASE WHEN substr(t.tx_date, 1, 7) = ? THEN t.amount ELSE 0 END), 0) AS prev_amount
       FROM transactions t
       JOIN categories c ON c.id = t.category_id
       WHERE t.type = 'EXPENSE' AND substr(t.tx_date, 1, 7) IN (?, ?)
       GROUP BY c.id, c.name
       HAVING cur_amount > 0 OR prev_amount > 0
       ORDER BY (cur_amount - prev_amount) DESC`,
      [curMonthKey, prevMonthKey, curMonthKey, prevMonthKey]
    );
    return rows.map((r) => {
      const curAmount = Number(r.cur_amount);
      const prevAmount = Number(r.prev_amount);
      return {
        categoryName: r.category_name,
        curAmount,
        prevAmount,
        diffAmount: curAmount - prevAmount,
      };
    });
  }

  // Q14: Accurate wallet balances (reuses AccountService formula)
  async queryWalletsAndSummary(todayIso: string): Promise<{
    accounts: AccountWithBalance[];
    totalSummary: ReturnType<typeof computeTotalSummary>;
    activeDebtCount: number;
    overdueDebtCount: number;
  }> {
    const [accounts, debts] = await Promise.all([
      this.deps.accounts.listAccounts(false),
      this.deps.debts.listDebts(false, todayIso),
    ]);
    const debtSummary = summarizeDebts(debts);
    const totalSummary = computeTotalSummary(accounts, debtSummary);
    return {
      accounts,
      totalSummary,
      activeDebtCount: debts.filter((d) => !d.isSettled).length,
      overdueDebtCount: debts.filter((d) => d.isOverdue).length,
    };
  }

  // Q15: Income/expense flow by wallet
  async queryWalletFlow(startDate: string, endDate: string): Promise<AccountFlowItem[]> {
    const rows = await this.deps.driver.query<{
      account_name: string;
      account_type: string;
      income: number;
      expense: number;
      tx_count: number;
    }>(
      `SELECT
        a.name AS account_name, a.type AS account_type,
        COALESCE(SUM(CASE WHEN t.type = 'INCOME' THEN t.amount ELSE 0 END), 0) AS income,
        COALESCE(SUM(CASE WHEN t.type = 'EXPENSE' THEN t.amount ELSE 0 END), 0) AS expense,
        COUNT(*) AS tx_count
       FROM transactions t
       JOIN accounts a ON a.id = t.account_id
       WHERE t.tx_date >= ? AND t.tx_date <= ? AND t.type IN ('INCOME', 'EXPENSE')
       GROUP BY a.id, a.name, a.type
       ORDER BY expense DESC`,
      [startDate, endDate]
    );
    return rows.map((r) => ({
      accountName: r.account_name,
      accountType: r.account_type,
      income: Number(r.income),
      expense: Number(r.expense),
      txCount: Number(r.tx_count),
    }));
  }

  // Q16: Monthly budgets status
  async queryMonthlyBudgets(monthKey: string): Promise<BudgetSnapshotItem[]> {
    const rows = await this.deps.driver.query<{
      category_name: string;
      limit_amount: number;
      spent_amount: number;
      remaining_amount: number;
    }>(
      `SELECT
        c.name AS category_name,
        b.limit_amount,
        COALESCE(SUM(t.amount), 0) AS spent_amount,
        (b.limit_amount - COALESCE(SUM(t.amount), 0)) AS remaining_amount
       FROM budgets b
       JOIN categories c ON c.id = b.category_id
       LEFT JOIN transactions t
         ON t.category_id = b.category_id
         AND t.type = 'EXPENSE'
         AND substr(t.tx_date, 1, 7) = b.month_key
       WHERE b.month_key = ?
       GROUP BY b.id, c.name, b.limit_amount
       ORDER BY (CAST(COALESCE(SUM(t.amount), 0) AS REAL) / b.limit_amount) DESC`,
      [monthKey]
    );
    return rows.map((r) => {
      const limitAmount = Number(r.limit_amount);
      const spentAmount = Number(r.spent_amount);
      return {
        categoryName: r.category_name,
        limitAmount,
        spentAmount,
        remainingAmount: Number(r.remaining_amount),
        usagePct: limitAmount > 0 ? Math.round((spentAmount / limitAmount) * 1000) / 10 : 0,
      };
    });
  }

  // Q17: Saving goals
  async querySavingGoals(): Promise<GoalSnapshotItem[]> {
    const rows = await this.deps.driver.query<{
      name: string;
      target_amount: number;
      current_amount: number;
      remaining_amount: number;
      is_completed: number;
      completed_at: string | null;
      account_name: string;
    }>(
      `SELECT
        g.name, g.target_amount, g.current_amount,
        (g.target_amount - g.current_amount) AS remaining_amount,
        CASE WHEN g.completed_at IS NOT NULL THEN 1 ELSE 0 END AS is_completed,
        g.completed_at, a.name AS account_name
       FROM saving_goals g
       JOIN accounts a ON a.id = g.account_id
       WHERE g.is_archived = 0
       ORDER BY is_completed ASC, (CAST(g.current_amount AS REAL) / g.target_amount) DESC`
    );
    return rows.map((r) => {
      const targetAmount = Number(r.target_amount);
      const currentAmount = Number(r.current_amount);
      return {
        name: r.name,
        targetAmount,
        currentAmount,
        remainingAmount: Number(r.remaining_amount),
        progressPct: targetAmount > 0 ? Math.round((currentAmount / targetAmount) * 1000) / 10 : 0,
        isCompleted: Number(r.is_completed) === 1,
        completedAt: r.completed_at,
        accountName: r.account_name,
      };
    });
  }

  // Q18: Active unsettled debts with overdue flag
  async queryActiveDebts(todayIso: string): Promise<DebtSnapshotItem[]> {
    const rows = await this.deps.driver.query<{
      type: 'LEND' | 'BORROW';
      person_name: string;
      principal_amount: number;
      repaid_amount: number;
      remaining_amount: number;
      opened_date: string;
      due_date: string | null;
      note: string;
      is_overdue: number;
    }>(
      `SELECT
        d.type, d.person_name, d.principal_amount, d.repaid_amount,
        (d.principal_amount - d.repaid_amount) AS remaining_amount,
        d.opened_date, d.due_date, d.note,
        CASE WHEN d.due_date IS NOT NULL AND d.due_date < ? AND d.is_settled = 0 THEN 1 ELSE 0 END AS is_overdue
       FROM debts d
       WHERE d.is_archived = 0 AND d.is_settled = 0
       ORDER BY is_overdue DESC, d.due_date ASC, remaining_amount DESC`,
      [todayIso]
    );
    return rows.map((r) => ({
      type: r.type,
      personName: r.person_name,
      principalAmount: Number(r.principal_amount),
      repaidAmount: Number(r.repaid_amount),
      remainingAmount: Number(r.remaining_amount),
      openedDate: r.opened_date,
      dueDate: r.due_date,
      isOverdue: Number(r.is_overdue) === 1,
      note: r.note,
    }));
  }

  // Q19: Debt lookup by person name
  async queryDebtsByPerson(personName: string, todayIso: string): Promise<DebtSnapshotItem[]> {
    const rows = await this.deps.driver.query<{
      type: 'LEND' | 'BORROW';
      person_name: string;
      principal_amount: number;
      repaid_amount: number;
      remaining_amount: number;
      opened_date: string;
      due_date: string | null;
      is_settled: number;
      note: string;
    }>(
      `SELECT
        d.type, d.person_name, d.principal_amount, d.repaid_amount,
        (d.principal_amount - d.repaid_amount) AS remaining_amount,
        d.opened_date, d.due_date, d.is_settled, d.note
       FROM debts d
       WHERE d.is_archived = 0 AND lower(d.person_name) LIKE ?
       ORDER BY d.is_settled ASC, d.opened_date DESC`,
      [`%${personName.trim().toLowerCase()}%`]
    );
    return rows.map((r) => ({
      type: r.type,
      personName: r.person_name,
      principalAmount: Number(r.principal_amount),
      repaidAmount: Number(r.repaid_amount),
      remainingAmount: Number(r.remaining_amount),
      openedDate: r.opened_date,
      dueDate: r.due_date,
      isOverdue: Boolean(r.due_date && r.due_date < todayIso && Number(r.is_settled) === 0),
      isSettled: Number(r.is_settled) === 1,
      note: r.note,
    }));
  }

  // Q20: Recent debt repayments
  async queryRecentDebtRepayments(limit = 10) {
    const rows = await this.deps.driver.query<{
      repay_date: string;
      amount: number;
      type: string;
      person_name: string;
      account_name: string;
      note: string;
    }>(
      `SELECT dr.repay_date, dr.amount, d.type, d.person_name, a.name AS account_name, dr.note
       FROM debt_repayments dr
       JOIN debts d ON d.id = dr.debt_id
       JOIN accounts a ON a.id = dr.account_id
       WHERE d.is_archived = 0
       ORDER BY dr.repay_date DESC, dr.created_at DESC
       LIMIT ?`,
      [limit]
    );
    return rows.map((r) => ({
      repayDate: r.repay_date,
      amount: Number(r.amount),
      type: r.type,
      personName: r.person_name,
      accountName: r.account_name,
      note: r.note,
    }));
  }

  // Q21: Active recurring templates
  async queryRecurringTemplates(): Promise<RecurringSnapshotItem[]> {
    const rows = await this.deps.driver.query<{
      title: string;
      type: 'INCOME' | 'EXPENSE';
      amount: number;
      frequency: 'WEEKLY' | 'MONTHLY';
      next_due_date: string;
      auto_apply: number;
      category_name: string;
      account_name: string;
    }>(
      `SELECT
        r.title, r.type, r.amount, r.frequency, r.next_due_date, r.auto_apply,
        c.name AS category_name, a.name AS account_name
       FROM recurring_templates r
       JOIN categories c ON c.id = r.category_id
       JOIN accounts a ON a.id = r.account_id
       WHERE r.is_active = 1
       ORDER BY r.next_due_date ASC`
    );
    return rows.map((r) => ({
      title: r.title,
      type: r.type,
      amount: Number(r.amount),
      frequency: r.frequency,
      nextDueDate: r.next_due_date,
      autoApply: Number(r.auto_apply) === 1,
      categoryName: r.category_name,
      accountName: r.account_name,
    }));
  }

  // Q22: Company state
  async queryCompanyState() {
    const rows = await this.deps.driver.query<{
      level: number;
      xp: number;
      coins: number;
      streak_days: number;
      daily_tx_reward_count: number;
      last_huddle_date: string | null;
    }>(
      `SELECT level, xp, coins, streak_days, daily_tx_reward_count, last_huddle_date
       FROM company_state
       WHERE id = 1`
    );
    const r = rows[0];
    if (!r) return null;
    return {
      level: Number(r.level),
      xp: Number(r.xp),
      coins: Number(r.coins),
      streakDays: Number(r.streak_days),
      dailyTxRewardCount: Number(r.daily_tx_reward_count),
      lastHuddleDate: r.last_huddle_date,
    };
  }

  // Q23: Unclaimed quests for current day & ISO week
  async queryOpenQuests(todayIso: string) {
    const { weekKey } = getIsoWeekInfo(todayIso);
    const rows = await this.deps.driver.query<{
      quest_key: string;
      period_key: string;
      progress: number;
      target: number;
      claimed: number;
    }>(
      `SELECT quest_key, period_key, progress, target, claimed
       FROM quests_progress
       WHERE period_key IN (?, ?) AND claimed = 0`,
      [todayIso, weekKey]
    );
    return rows.map((r) => ({
      questKey: r.quest_key,
      periodKey: r.period_key,
      progress: Number(r.progress),
      target: Number(r.target),
      claimed: Number(r.claimed) === 1,
    }));
  }

  // Q24: Staff performance leaderboard
  async queryStaffLeaderboard(): Promise<StaffRankItem[]> {
    const rows = await this.deps.driver.query<{
      staff_id: string;
      handled_count: number;
      handled_volume: number;
    }>(
      `SELECT staff_id, handled_count, handled_volume
       FROM staff_stats
       ORDER BY handled_count DESC, handled_volume DESC`
    );
    return rows.map((r) => ({
      staffId: r.staff_id,
      handledCount: Number(r.handled_count),
      handledVolume: Number(r.handled_volume),
    }));
  }

  async buildContextSnapshot(
    question: string,
    todayIso: string = getTodayIsoDate(),
    options?: { lightOnly?: boolean }
  ): Promise<StaffFinancialSnapshot> {
    const scope = analyzeQuestionScope(question, todayIso);
    const yesterdayIso = addDaysIso(todayIso, -1);
    const thisMonthKey = todayIso.slice(0, 7);
    const prevMonthKey = getPreviousMonthKey(thisMonthKey);
    const thisMonthBounds = getMonthDateBounds(thisMonthKey);
    const prevMonthBounds = getMonthDateBounds(prevMonthKey);
    const thisMonthEnd = addDaysIso(thisMonthBounds.endDateExclusive, -1);
    const prevMonthEnd = addDaysIso(prevMonthBounds.endDateExclusive, -1);

    // Core baseline (always populated, fast <3ms)
    const [today, yesterday, thisMonth, prevMonth, walletData, categories, activeGoals, budgets] =
      await Promise.all([
        this.queryRangeSummary(todayIso, todayIso),
        this.queryRangeSummary(yesterdayIso, yesterdayIso),
        this.queryRangeSummary(thisMonthBounds.startDate, thisMonthEnd),
        this.queryRangeSummary(prevMonthBounds.startDate, prevMonthEnd),
        this.queryWalletsAndSummary(todayIso),
        this.deps.categories.listCategories({ includeArchived: false }),
        this.querySavingGoals(),
        this.queryMonthlyBudgets(thisMonthKey),
      ]);

    const totalBudgetRemaining = budgets.reduce((sum, b) => sum + b.remainingAmount, 0);
    const [curY, curM, curD] = todayIso.split('-').map(Number);
    const daysLeft = Math.max(1, daysInMonth(curY, curM) - curD + 1);
    const safeToSpendToday =
      budgets.length > 0 && totalBudgetRemaining > 0
        ? Math.floor(totalBudgetRemaining / daysLeft)
        : null;

    const onDemand: StaffFinancialSnapshot['onDemand'] = {};
    const tasks: Array<Promise<void>> = [];

    if (!options?.lightOnly) {
    // Always include scoped range summary + top categories + compact recent details
    tasks.push(
      this.queryRangeSummary(scope.range.startDate, scope.range.endDate).then((res) => {
        onDemand.rangeSummary = res;
      })
    );
    tasks.push(
      this.queryTopCategories('EXPENSE', scope.range.startDate, scope.range.endDate).then((res) => {
        onDemand.topExpenseCategories = res;
      })
    );
    tasks.push(
      this.queryRangeTransactions(
        scope.range.startDate,
        scope.range.endDate,
        scope.wantsDetails ? 30 : 12
      ).then((res) => {
        onDemand.rangeTransactions = res;
      })
    );

    if (scope.wantsIncome) {
      tasks.push(
        this.queryTopCategories('INCOME', scope.range.startDate, scope.range.endDate).then(
          (res) => {
            onDemand.topIncomeCategories = res;
          }
        )
      );
    }

    if (scope.wantsLargest) {
      tasks.push(
        this.queryExtremeTransactions(
          scope.wantsIncome ? 'INCOME' : 'EXPENSE',
          scope.range.startDate,
          scope.range.endDate,
          'DESC',
          5
        ).then((res) => {
          onDemand.largestExpenses = res;
        })
      );
    }

    if (scope.wantsSmallest) {
      tasks.push(
        this.queryExtremeTransactions(
          scope.wantsIncome ? 'INCOME' : 'EXPENSE',
          scope.range.startDate,
          scope.range.endDate,
          'ASC',
          5
        ).then((res) => {
          onDemand.smallestExpenses = res;
        })
      );
    }

    if (scope.keyword) {
      tasks.push(
        this.queryByKeyword(
          scope.keyword,
          scope.wantsIncome ? 'INCOME' : 'EXPENSE',
          scope.range.startDate,
          scope.range.endDate
        ).then((res) => {
          onDemand.keywordMatches = res;
        })
      );
    }

    if (scope.wantsAmountFilter) {
      tasks.push(
        this.queryByAmountRange(
          scope.range.startDate,
          scope.range.endDate,
          scope.minAmount ?? 0,
          scope.maxAmount ?? 999_999_999_999
        ).then((res) => {
          onDemand.amountRangeMatches = res;
        })
      );
    }

    if (scope.wantsReceipts) {
      tasks.push(
        this.queryReceiptSummary(scope.range.startDate, scope.range.endDate).then((res) => {
          onDemand.receiptsSummary = res;
        })
      );
    }

    if (scope.wantsComparison) {
      tasks.push(
        this.queryPeriodComparison(scope.range, scope.comparePrevRange).then((res) => {
          onDemand.periodComparison = res;
        })
      );
      tasks.push(
        this.queryCategorySpikes(thisMonthKey, prevMonthKey).then((res) => {
          onDemand.categorySpikes = res;
        })
      );
    }

    if (scope.wantsTrend) {
      const sixStart = getPreviousMonthKey(
        getPreviousMonthKey(
          getPreviousMonthKey(getPreviousMonthKey(getPreviousMonthKey(thisMonthKey)))
        )
      );
      tasks.push(
        this.queryMonthlyTrend(`${sixStart}-01`, thisMonthEnd).then((res) => {
          onDemand.monthlyTrend = res;
        })
      );
      tasks.push(
        this.queryDailyBreakdown(addDaysIso(todayIso, -13), todayIso).then((res) => {
          onDemand.dailyBreakdown = res;
        })
      );
    }

    if (scope.wantsHabits) {
      tasks.push(
        this.querySpendDayHabits(scope.range.startDate, scope.range.endDate, todayIso).then(
          (res) => {
            onDemand.topSpendDays = res.topSpendDays;
            onDemand.noSpendDaysCount = res.noSpendDaysCount;
          }
        )
      );
      tasks.push(
        this.queryWeekendVsWeekday(scope.range.startDate, scope.range.endDate).then((res) => {
          onDemand.weekendVsWeekday = res;
        })
      );
    }

    if (scope.wantsWallets) {
      tasks.push(
        this.queryWalletFlow(scope.range.startDate, scope.range.endDate).then((res) => {
          onDemand.walletFlow = res;
        })
      );
    }

    if (scope.wantsBudgets || budgets.some((b) => b.usagePct >= 80)) {
      onDemand.budgets = budgets;
    }

    if (scope.wantsGoals) {
      onDemand.goals = activeGoals;
    }

    if (scope.wantsDebts || scope.personName) {
      tasks.push(
        this.queryActiveDebts(todayIso).then((res) => {
          onDemand.debts = res;
        })
      );
      tasks.push(
        this.queryRecentDebtRepayments(10).then((res) => {
          onDemand.recentDebtRepayments = res;
        })
      );
      if (scope.personName) {
        tasks.push(
          this.queryDebtsByPerson(scope.personName, todayIso).then((res) => {
            onDemand.personDebts = res;
          })
        );
      }
    }

    if (scope.wantsRecurring) {
      tasks.push(
        this.queryRecurringTemplates().then((res) => {
          onDemand.recurringTemplates = res;
        })
      );
    }

    if (scope.wantsCompanyLore) {
      tasks.push(
        this.queryCompanyState().then((res) => {
          onDemand.companyState = res;
        })
      );
      tasks.push(
        this.queryOpenQuests(todayIso).then((res) => {
          onDemand.openQuests = res;
        })
      );
    }

    if (scope.wantsStaffStats) {
      tasks.push(
        this.queryStaffLeaderboard().then((res) => {
          onDemand.staffLeaderboard = res;
        })
      );
    }

    await Promise.all(tasks);
    }

    return {
      todayIso,
      scopeLabel: scope.range.label,
      core: {
        today,
        yesterday,
        thisMonth,
        prevMonth,
        thisMonthKey,
        prevMonthKey,
        totalAssets: walletData.totalSummary.totalAssets,
        cashBalance: walletData.totalSummary.cashBalance,
        digitalBalance: walletData.totalSummary.digitalBalance,
        totalReceivable: walletData.totalSummary.totalReceivable ?? 0,
        totalPayable: walletData.totalSummary.totalPayable ?? 0,
        netWorth: walletData.totalSummary.netWorth ?? walletData.totalSummary.totalAssets,
        safeToSpendToday,
        wallets: walletData.accounts.map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
          balance: a.balance,
          allocatedGoalAmount: a.allocatedGoalAmount ?? 0,
          availableBalance: a.availableBalance ?? a.balance,
        })),
        categories: categories.map((c: Category) => ({
          id: c.id,
          name: c.name,
          type: c.type,
        })),
        accounts: walletData.accounts.map((a) => ({
          id: a.id,
          name: a.name,
          type: a.type,
        })),
        activeGoalCount: activeGoals.filter((g) => !g.isCompleted).length,
        activeDebtCount: walletData.activeDebtCount,
        overdueDebtCount: walletData.overdueDebtCount,
      },
      onDemand,
    };
  }
}
