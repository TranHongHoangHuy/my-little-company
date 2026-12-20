export type AccountType = 'CASH' | 'BANK' | 'EWALLET';
export type CategoryType = 'INCOME' | 'EXPENSE';
export type TransactionType = 'INCOME' | 'EXPENSE' | 'TRANSFER';
export type ReceiptSource = 'CAMERA' | 'GALLERY';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  initialBalance: number;
  color: string;
  icon: string;
  isArchived: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface AccountWithBalance extends Account {
  balance: number;
  allocatedGoalAmount?: number;
  availableBalance?: number;
}

export interface TotalSummary {
  totalAssets: number;
  cashBalance: number;
  digitalBalance: number;
  totalReceivable?: number;
  totalPayable?: number;
  netWorth?: number;
}

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  isDefault: boolean;
  sortOrder: number;
  isArchived?: boolean;
}

export interface TransactionRecord {
  id: string;
  type: TransactionType;
  amount: number;
  categoryId: string | null;
  categoryName: string | null;
  categoryIcon: string | null;
  categoryColor: string | null;
  accountId: string;
  accountName: string;
  accountType: AccountType;
  toAccountId: string | null;
  toAccountName: string | null;
  toAccountType: AccountType | null;
  txDate: string;
  note: string;
  receiptUri?: string | null;
  receiptSource?: ReceiptSource | null;
  tags?: string[];
  splitGroupId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HistoryFilterState {
  scope: 'MONTH' | 'ALL';
  accountId: string | null;
  categoryId: string | null;
  txType: TransactionType | null;
  tag: string | null;
  hasReceiptOnly: boolean;
  searchQuery: string;
}

export interface QuickTemplate {
  id: string;
  title: string;
  type: TransactionType;
  amount: number;
  categoryId: string | null;
  accountId: string;
  toAccountId: string | null;
  note: string;
  tags: string[];
  sortOrder: number;
  createdAt: string;
}

export interface MerchantCategoryRule {
  merchantKey: string;
  merchantDisplay: string;
  categoryId: string;
  hitCount: number;
  updatedAt: string;
}

export interface TagSpendingItem {
  tag: string;
  amount: number;
  count: number;
}

export interface AnnualReport {
  year: number;
  months: MonthlyTrendPoint[];
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
  savingsRatePct: number;
  categoryBreakdown: CategoryBreakdownItem[];
  tagBreakdown: TagSpendingItem[];
}

export interface DailyTransactionGroup {
  date: string;
  dailyIncome: number;
  dailyExpense: number;
  items: TransactionRecord[];
}

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  amount: number;
  percentage: number;
}

export interface MonthlyReport {
  monthKey: string;
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
  prevMonthExpense: number;
  expenseChangePct: number | null;
  categoryBreakdown: CategoryBreakdownItem[];
}

export type BudgetStatus = 'SAFE' | 'WARNING' | 'EXCEEDED';

export interface MonthlyBudgetItem {
  id: string;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  monthKey: string;
  limitAmount: number;
  spentAmount: number;
  ratio: number;
  status: BudgetStatus;
}

export interface CompanyLevelInfo {
  level: number;
  title: string;
  minXp: number;
  maxStaff: number;
}

export interface CompanyState {
  level: number;
  levelTitle: string;
  maxStaff: number;
  nextLevelXp: number | null;
  xp: number;
  coins: number;
  streakDays: number;
  lastRewardDate: string | null;
  dailyTxRewardCount: number;
  lastReportRewardMonth: string | null;
  lastHuddleDate?: string | null;
}

export interface RewardOutcome {
  awardedXp: number;
  awardedCoins: number;
  dailyCapReached: boolean;
  leveledUp: boolean;
  newLevel: number;
  streakBonusAwarded: boolean;
}

export type RoomId = 'RECEPTION' | 'ACCOUNTING' | 'TREASURY' | 'VAULT' | 'EXIT';
export type AnimationTier = 'SMALL' | 'MEDIUM' | 'LARGE';
export type CarryVisual = 'CASH_STACK' | 'DIGITAL_DOC' | 'SUITCASE_CASH';

export interface OfficeJobEvent {
  jobId: string;
  transactionId: string;
  txType: TransactionType;
  amount: number;
  tier: AnimationTier;
  carryVisual: CarryVisual;
  route: RoomId[];
  floatingText: {
    text: string;
    tone: TransactionType;
  };
  visitorKind?: 'CLIENT' | 'PARTNER';
  preferredStaffId?: string;
  createdAt: number;
}

export type ShopCategory = 'DECOR' | 'UPGRADE' | 'UNIFORM' | 'STAFF';

export interface ShopCatalogItem {
  id: string;
  name: string;
  description: string;
  category: ShopCategory;
  cost: number;
  requiredLevel: number;
  speedBonus: number;
  staffBonus: number;
}

export interface ShopItemView extends ShopCatalogItem {
  owned: boolean;
  equipped: boolean;
  unlockedByLevel: boolean;
}

export interface OfficeModifiers {
  equippedItemIds: string[];
  effectiveMaxStaff: number;
  equipmentSpeedFactor: number;
}

export type QuestFrequency = 'DAILY' | 'WEEKLY';

export interface QuestItemView {
  key: string;
  frequency: QuestFrequency;
  title: string;
  description: string;
  periodKey: string;
  progress: number;
  target: number;
  rewardXp: number;
  rewardCoins: number;
  completed: boolean;
  claimed: boolean;
  claimable: boolean;
}

export interface SavingGoalView {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  progressPct: number;
  remainingAmount: number;
  icon: string;
  color: string;
  accountId: string;
  accountName: string;
  completed: boolean;
  completedAt: string | null;
  rewardClaimed: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export type RecurringFrequency = 'WEEKLY' | 'MONTHLY';

export interface RecurringTemplateView {
  id: string;
  title: string;
  type: 'INCOME' | 'EXPENSE';
  amount: number;
  categoryId: string;
  categoryName: string;
  categoryIcon: string;
  categoryColor: string;
  accountId: string;
  accountName: string;
  frequency: RecurringFrequency;
  dayOfMonth: number | null;
  dayOfWeek: number | null;
  autoApply: boolean;
  isActive: boolean;
  nextDueDate: string;
  lastAppliedDate: string | null;
  note: string;
  createdAt: string;
}

export interface MonthlyTrendPoint {
  monthKey: string;
  label: string;
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
  savingsRatePct: number;
}

export type CeoGrade = 'S' | 'A' | 'B' | 'C';

export interface CeoReportCard {
  monthKey: string;
  grade: CeoGrade;
  score: number;
  headline: string;
  totalIncome: number;
  totalExpense: number;
  netSavings: number;
  savingsRatePct: number;
  txCount: number;
  activeDaysCount: number;
  topExpenseCategory: { name: string; amount: number; percentage: number } | null;
  budgetsTotal: number;
  budgetsWithinLimit: number;
  activeGoalsCount: number;
  completedGoalsCount: number;
  totalSavedInGoals: number;
  highlights: string[];
}

export type StaffAccessory = 'none' | 'headset' | 'hairclip' | 'sunglasses' | 'bowtie' | 'crown';

export type LightingMode = 'AUTO' | 'DAY' | 'SUNSET' | 'NIGHT';
export type GraphicsQuality = 'LOW' | 'BALANCED' | 'HIGH';
export type ThemeMode = 'SYSTEM' | 'LIGHT' | 'DARK' | 'OFFICE_SYNC';

export interface AchievementView {
  id: string;
  title: string;
  description: string;
  badgeIcon: string;
  progress: number;
  target: number;
  rewardXp: number;
  rewardCoins: number;
  unlocked: boolean;
  unlockedAt: string | null;
  claimed: boolean;
  claimable: boolean;
}

export interface StaffStatView {
  staffId: string;
  name: string;
  customName?: string | null;
  customArchetype?: string | null;
  department: 'RECEPTION' | 'ACCOUNTING' | 'TREASURY' | 'VAULT';
  roleTitle: string;
  quote: string;
  handledCount: number;
  handledVolume: number;
  defaultAccessory: StaffAccessory;
  customAccessory: StaffAccessory | null;
  effectiveAccessory: StaffAccessory;
}

export type DebtType = 'LEND' | 'BORROW';

export interface DebtRepaymentRecord {
  id: string;
  debtId: string;
  amount: number;
  accountId: string;
  accountName: string;
  repayDate: string;
  note: string;
  createdAt: string;
}

export interface DebtView {
  id: string;
  type: DebtType;
  personName: string;
  principalAmount: number;
  repaidAmount: number;
  remainingAmount: number;
  progressPct: number;
  accountId: string;
  accountName: string;
  openedDate: string;
  dueDate: string | null;
  isOverdue: boolean;
  note: string;
  isSettled: boolean;
  settledAt: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DebtSummary {
  totalReceivable: number;
  totalPayable: number;
  activeLendCount: number;
  activeBorrowCount: number;
  overdueCount: number;
}

export type CfoAdvisoryTone = 'GOOD' | 'WARN' | 'DANGER';

export interface CfoAdvisoryItem {
  id: string;
  tone: CfoAdvisoryTone;
  title: string;
  detail: string;
}

export interface CfoInsightSummary {
  monthKey: string;
  remainingDays: number;
  safeToSpendToday: number;
  discretionaryPoolRemaining: number;
  dailyBurnRate: number;
  upcomingRecurringExpense: number;
  upcomingRecurringIncome: number;
  projectedMonthEndNet: number;
  spikingCategories: Array<{
    categoryId: string;
    categoryName: string;
    currentAmount: number;
    prev3MonthAvg: number;
    increasePct: number;
  }>;
  advisories: CfoAdvisoryItem[];
}
