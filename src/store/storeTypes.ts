import type { AppDatabase } from '../db/database';
import type { ISqliteDriver } from '../db/types';
import type { AccountService } from '../domain/accountService';
import type { AchievementService } from '../domain/achievementService';
import type { BackupService } from '../domain/backupService';
import type { BudgetService } from '../domain/budgetService';
import type { CategoryService } from '../domain/categoryService';
import type { CfoInsightService } from '../domain/cfoInsightService';
import type { CompanyProgressionService } from '../domain/companyProgressionService';
import type { CompanyProfile } from '../domain/companyRegistry';
import type { DebtService } from '../domain/debtService';
import type { LedgerService, TransactionInput } from '../domain/ledgerService';
import type { MerchantLearningService } from '../domain/merchantLearningService';
import type { PinSecurityService } from '../domain/pinSecurityService';
import type { QuestService } from '../domain/questService';
import type { QuickTemplateInput, QuickTemplateService } from '../domain/quickTemplateService';
import type { RecurringService } from '../domain/recurringService';
import type { ReportService } from '../domain/reportService';
import type { SavingGoalService } from '../domain/savingGoalService';
import type {
  AppSettingsState,
  BooleanSettingKey,
  SettingsService,
} from '../domain/settingsService';
import type { ShopService } from '../domain/shopService';
import type { SimulationBus } from '../domain/simulationBus';
import type { StaffFinancialSnapshot, StaffAssistantDataService } from '../domain/staffAssistantDataService';
import type { StaffStatsService } from '../domain/staffStatsService';
import type { CurrencyCode, LanguageCode } from '../i18n';
import type {
  AccountType,
  AccountWithBalance,
  AchievementView,
  AnnualReport,
  Category,
  CategoryType,
  CeoReportCard,
  CfoInsightSummary,
  CompanyState,
  DailyTransactionGroup,
  DebtRepaymentRecord,
  DebtSummary,
  DebtType,
  DebtView,
  GraphicsQuality,
  HistoryFilterState,
  LightingMode,
  MerchantCategoryRule,
  MonthlyBudgetItem,
  MonthlyReport,
  MonthlyTrendPoint,
  OfficeJobEvent,
  OfficeModifiers,
  QuestItemView,
  QuickTemplate,
  RecurringFrequency,
  RecurringTemplateView,
  RewardOutcome,
  SavingGoalView,
  ShopItemView,
  StaffAccessory,
  StaffStatView,
  ThemeMode,
  TotalSummary,
  TransactionRecord,
} from '../domain/types';

export type AppTab = 'OFFICE' | 'HISTORY' | 'REPORTS' | 'SHOP' | 'SETTINGS';
export type ShopSubTab = 'QUESTS' | 'ACHIEVEMENTS' | 'SHOP';
export type ReportsSubTab = 'ANALYTICS' | 'DEBTS';

export interface AppStoreState {
  isReady: boolean;
  initError: string | null;
  activeTab: AppTab;
  shopSubTab: ShopSubTab;
  reportsSubTab: ReportsSubTab;
  selectedMonthKey: string;
  historyAccountId: string | null;
  historySearchQuery: string;
  historyFilter: HistoryFilterState;
  quickTemplates: QuickTemplate[];

  accounts: AccountWithBalance[];
  allAccounts: AccountWithBalance[];
  categories: Category[];
  allCategories: Category[];
  savingGoals: SavingGoalView[];
  recurringTemplates: RecurringTemplateView[];
  dueRecurringTemplates: RecurringTemplateView[];
  totalSummary: TotalSummary;
  currentMonthReport: MonthlyReport | null;
  historyGroups: DailyTransactionGroup[];
  selectedMonthReport: MonthlyReport | null;
  sixMonthTrend: MonthlyTrendPoint[];
  ceoReportCard: CeoReportCard | null;
  budgets: MonthlyBudgetItem[];
  debts: DebtView[];
  debtSummary: DebtSummary;
  cfoInsight: CfoInsightSummary | null;
  companyState: CompanyState | null;
  shopItems: ShopItemView[];
  quests: QuestItemView[];
  claimableQuestCount: number;
  achievements: AchievementView[];
  claimableAchievementCount: number;
  staffStats: StaffStatView[];
  officeModifiers: OfficeModifiers;
  settings: AppSettingsState;

  companies: CompanyProfile[];
  activeCompanyId: string;
  isSwitchingCompany: boolean;

  pinEnabled: boolean;
  pinLength: number;
  isLocked: boolean;

  photoMode: boolean;
  quickAddOpen: boolean;
  quickAddAutoScan: boolean;
  editingTransaction: TransactionRecord | null;
  quickAddPresetDate: string | null;

  initApp: (options?: { inMemory?: boolean; driverOverride?: ISqliteDriver }) => Promise<void>;
  closeAppDb: () => Promise<void>;
  setActiveTab: (tab: AppTab) => Promise<void>;
  setShopSubTab: (sub: ShopSubTab) => void;
  openQuestsTab: () => Promise<void>;
  setReportsSubTab: (sub: ReportsSubTab) => void;
  openDebtsTab: () => Promise<void>;
  setSelectedMonth: (monthKey: string) => Promise<void>;
  setHistoryFilter: (filter: Partial<HistoryFilterState>) => Promise<void>;
  jumpToFilteredHistory: (filter: Partial<HistoryFilterState>, monthKey?: string) => Promise<void>;
  toggleHideBalance: () => Promise<void>;
  setBooleanSetting: (key: BooleanSettingKey, enabled: boolean) => Promise<void>;
  setGraphicsQuality: (quality: GraphicsQuality) => Promise<void>;
  setLightingMode: (mode: LightingMode) => Promise<void>;
  cycleLightingMode: () => Promise<LightingMode>;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  setBiometricEnabled: (enabled: boolean) => Promise<void>;
  unlockWithBiometric: () => Promise<boolean>;
  setLanguage: (lang: LanguageCode) => Promise<void>;
  setCurrency: (currency: CurrencyCode) => Promise<void>;
  setPhotoMode: (enabled: boolean) => void;
  subscribeSimulationJobs: (listener: (job: OfficeJobEvent) => void) => () => void;

  openQuickAdd: (
    tx?: TransactionRecord | null,
    presetDate?: string | null,
    options?: { autoScan?: boolean }
  ) => void;
  closeQuickAdd: () => void;
  getNoteSuggestions: (categoryId: string, limit?: number) => Promise<string[]>;
  loadQuickTemplates: () => Promise<QuickTemplate[]>;
  saveQuickTemplate: (input: QuickTemplateInput) => Promise<QuickTemplate>;
  deleteQuickTemplate: (id: string) => Promise<void>;
  loadRecentTags: (limit?: number) => Promise<string[]>;
  loadAnnualReport: (year: number) => Promise<AnnualReport>;
  learnMerchantCategory: (merchant: string, categoryId: string) => Promise<MerchantCategoryRule | null>;
  lookupLearnedMerchantCategory: (merchant: string) => Promise<MerchantCategoryRule | null>;
  findReceiptsForAssistant: (query: string, limit?: number) => Promise<TransactionRecord[]>;

  saveTransaction: (input: TransactionInput, editId?: string) => Promise<TransactionRecord>;
  saveSplitTransaction: (parts: TransactionInput[]) => Promise<TransactionRecord[]>;
  recordTransactionFromStaff: (
    input: TransactionInput,
    staffId: string
  ) => Promise<{ tx: TransactionRecord; job: OfficeJobEvent }>;
  updateTransactionFromStaff: (id: string, input: TransactionInput) => Promise<TransactionRecord>;
  deleteTransactionFromStaff: (id: string) => Promise<TransactionRecord | null>;
  buildStaffAssistantSnapshot: (
    question: string,
    options?: { lightOnly?: boolean }
  ) => Promise<StaffFinancialSnapshot>;
  removeTransaction: (id: string) => Promise<void>;
  saveBudget: (categoryId: string, limitAmount: number) => Promise<void>;
  removeBudget: (categoryId: string) => Promise<void>;

  createWallet: (input: {
    name: string;
    type: AccountType;
    initialBalance?: number;
  }) => Promise<AccountWithBalance>;
  updateWallet: (
    id: string,
    input: { name?: string; initialBalance?: number }
  ) => Promise<AccountWithBalance>;
  toggleArchiveWallet: (id: string, archived: boolean) => Promise<void>;

  createCategory: (input: {
    name: string;
    type: CategoryType;
    icon?: string;
    color?: string;
  }) => Promise<Category>;
  updateCategory: (
    id: string,
    input: { name?: string; icon?: string; color?: string }
  ) => Promise<Category>;
  toggleArchiveCategory: (id: string, archived: boolean) => Promise<void>;

  createSavingGoal: (input: {
    name: string;
    targetAmount: number;
    accountId: string;
    icon?: string;
    color?: string;
    initialAmount?: number;
  }) => Promise<SavingGoalView>;
  updateSavingGoal: (
    id: string,
    input: {
      name?: string;
      targetAmount?: number;
      icon?: string;
      color?: string;
      accountId?: string;
    }
  ) => Promise<SavingGoalView>;
  allocateToSavingGoal: (
    id: string,
    amount: number
  ) => Promise<{ goal: SavingGoalView; justCompleted: boolean; reward: RewardOutcome | null }>;
  withdrawFromSavingGoal: (id: string, amount: number) => Promise<SavingGoalView>;
  removeSavingGoal: (id: string) => Promise<void>;

  createRecurringTemplate: (input: {
    title: string;
    type: 'INCOME' | 'EXPENSE';
    amount: number;
    categoryId: string;
    accountId: string;
    frequency: RecurringFrequency;
    startDate: string;
    autoApply?: boolean;
    note?: string;
  }) => Promise<RecurringTemplateView>;
  updateRecurringTemplate: (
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
  ) => Promise<RecurringTemplateView>;
  removeRecurringTemplate: (id: string) => Promise<void>;
  applyDueRecurring: (
    id: string,
    options?: { overrideAmount?: number; txDate?: string }
  ) => Promise<{ transaction: TransactionRecord; nextDueDate: string }>;
  skipDueRecurring: (id: string) => Promise<{ nextDueDate: string }>;

  purchaseShopItem: (itemId: string) => Promise<ShopItemView>;
  toggleEquipShopItem: (itemId: string, equipped: boolean) => Promise<void>;
  claimQuest: (questKey: string) => Promise<RewardOutcome>;
  claimAchievement: (achievementId: string) => Promise<RewardOutcome>;
  setStaffAccessory: (staffId: string, accessory: StaffAccessory | null) => Promise<void>;
  updateStaffProfile: (
    staffId: string,
    patch: { customName?: string | null; customArchetype?: string | null }
  ) => Promise<void>;
  boostStaffMoodWithCoins: (staffId: string, cost?: number) => Promise<boolean>;
  triggerDailyHuddle: () => Promise<RewardOutcome>;

  createDebt: (input: {
    type: DebtType;
    personName: string;
    principalAmount: number;
    accountId: string;
    openedDate?: string;
    dueDate?: string | null;
    note?: string;
  }) => Promise<DebtView>;
  recordDebtRepayment: (input: {
    debtId: string;
    amount: number;
    accountId?: string;
    repayDate?: string;
    note?: string;
  }) => Promise<{ debt: DebtView; justSettled: boolean; reward: RewardOutcome | null }>;
  removeDebt: (id: string) => Promise<void>;
  getDebtRepayments: (debtId: string) => Promise<DebtRepaymentRecord[]>;

  setupPin: (pin: string) => Promise<void>;
  verifyAndUnlockPin: (pin: string) => Promise<boolean>;
  changePin: (oldPin: string, newPin: string) => Promise<void>;
  disablePin: (currentPin: string) => Promise<void>;
  lockApp: () => void;

  exportBackupJson: () => Promise<string>;
  restoreBackupJson: (jsonText: string) => Promise<{ accountCount: number; transactionCount: number }>;
  exportTransactionsCsv: () => Promise<string>;
  cleanupOrphanReceipts: () => Promise<{ deletedCount: number; freedBytes: number }>;
  refreshAll: () => Promise<void>;

  switchCompany: (companyId: string) => Promise<void>;
  createCompany: (input: {
    name: string;
    color?: string;
    currency?: CurrencyCode;
  }) => Promise<CompanyProfile>;
  updateCompany: (companyId: string, input: { name: string; color?: string }) => Promise<void>;
  deleteCompany: (companyId: string) => Promise<void>;
}

export interface ServiceContainer {
  db: AppDatabase;
  accounts: AccountService;
  categoryService: CategoryService;
  savingGoals: SavingGoalService;
  recurring: RecurringService;
  ledger: LedgerService;
  reports: ReportService;
  budgets: BudgetService;
  debts: DebtService;
  cfo: CfoInsightService;
  progression: CompanyProgressionService;
  shop: ShopService;
  quests: QuestService;
  achievements: AchievementService;
  staffStats: StaffStatsService;
  staffAssistantData: StaffAssistantDataService;
  quickTemplates: QuickTemplateService;
  merchantLearning: MerchantLearningService;
  backup: BackupService;
  pin: PinSecurityService;
  settings: SettingsService;
  bus: SimulationBus;
}

export const DEFAULT_HISTORY_FILTER: HistoryFilterState = {
  scope: 'MONTH',
  accountId: null,
  categoryId: null,
  txType: null,
  tag: null,
  hasReceiptOnly: false,
  searchQuery: '',
};

export const DEFAULT_SETTINGS_STATE: AppSettingsState = {
  hideBalance: false,
  sfxEnabled: true,
  bgmEnabled: true,
  batterySaver: false,
  graphicsQuality: 'BALANCED',
  lightingMode: 'AUTO',
  themeMode: 'LIGHT',
  biometricEnabled: false,
  language: 'vi',
  currency: 'VND',
  lastAccountId: 'acc_cash',
  lastExpenseCategoryId: 'cat_exp_food',
  lastIncomeCategoryId: 'cat_inc_salary',
};

export const DEFAULT_MODIFIERS: OfficeModifiers = {
  equippedItemIds: [],
  effectiveMaxStaff: 5,
  equipmentSpeedFactor: 1,
};
