import { create } from 'zustand';
import { createAppDatabase, type AppDatabase } from '../db/database';
import type { ISqliteDriver } from '../db/types';
import { AccountService } from '../domain/accountService';
import { BudgetService } from '../domain/budgetService';
import { CompanyProgressionService } from '../domain/companyProgressionService';
import { getTodayIsoDate } from '../domain/formatters';
import { LedgerService, type TransactionInput } from '../domain/ledgerService';
import { ReportService } from '../domain/reportService';
import {
  SettingsService,
  type AppSettingsState,
  type BooleanSettingKey,
} from '../domain/settingsService';
import { SimulationBus } from '../domain/simulationBus';
import type {
  AccountType,
  AccountWithBalance,
  Category,
  CompanyState,
  DailyTransactionGroup,
  MonthlyBudgetItem,
  MonthlyReport,
  OfficeJobEvent,
  TotalSummary,
  TransactionRecord,
} from '../domain/types';

export type AppTab = 'OFFICE' | 'HISTORY' | 'REPORTS' | 'SHOP' | 'SETTINGS';
export type SimSpeed = '1x' | '2x';

export interface AppStoreState {
  isReady: boolean;
  initError: string | null;
  activeTab: AppTab;
  selectedMonthKey: string;
  historyAccountId: string | null;
  historySearchQuery: string;

  accounts: AccountWithBalance[];
  allAccounts: AccountWithBalance[];
  categories: Category[];
  totalSummary: TotalSummary;
  currentMonthReport: MonthlyReport | null;
  historyGroups: DailyTransactionGroup[];
  selectedMonthReport: MonthlyReport | null;
  budgets: MonthlyBudgetItem[];
  companyState: CompanyState | null;
  settings: AppSettingsState;

  simSpeed: SimSpeed;
  floatingJobs: OfficeJobEvent[];
  quickAddOpen: boolean;
  editingTransaction: TransactionRecord | null;

  initApp: (options?: { inMemory?: boolean; driverOverride?: ISqliteDriver }) => Promise<void>;
  closeAppDb: () => Promise<void>;
  setActiveTab: (tab: AppTab) => Promise<void>;
  setSelectedMonth: (monthKey: string) => Promise<void>;
  setHistoryFilter: (filter: { accountId?: string | null; searchQuery?: string }) => Promise<void>;
  toggleHideBalance: () => Promise<void>;
  setBooleanSetting: (key: BooleanSettingKey, enabled: boolean) => Promise<void>;
  setSimSpeed: (speed: SimSpeed) => void;
  subscribeSimulationJobs: (listener: (job: OfficeJobEvent) => void) => () => void;
  dismissFloatingJob: (jobId: string) => void;
  skipAllJobs: () => void;

  openQuickAdd: (tx?: TransactionRecord | null) => void;
  closeQuickAdd: () => void;

  saveTransaction: (input: TransactionInput, editId?: string) => Promise<TransactionRecord>;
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
  refreshAll: () => Promise<void>;
}

interface ServiceContainer {
  db: AppDatabase;
  accounts: AccountService;
  ledger: LedgerService;
  reports: ReportService;
  budgets: BudgetService;
  progression: CompanyProgressionService;
  settings: SettingsService;
  bus: SimulationBus;
  unsubBus: () => void;
}

const DEFAULT_SETTINGS_STATE: AppSettingsState = {
  hideBalance: false,
  sfxEnabled: true,
  bgmEnabled: true,
  batterySaver: false,
  lastAccountId: 'acc_cash',
  lastExpenseCategoryId: 'cat_exp_food',
  lastIncomeCategoryId: 'cat_inc_salary',
};

export function createAppStore() {
  let services: ServiceContainer | null = null;
  const currentMonth = getTodayIsoDate().slice(0, 7);

  return create<AppStoreState>((set, get) => {
    const requireServices = (): ServiceContainer => {
      if (!services) {
        throw new Error('Ứng dụng chưa khởi tạo xong cơ sở dữ liệu');
      }
      return services;
    };

    const loadAllData = async () => {
      const svc = requireServices();
      const { selectedMonthKey, historyAccountId, historySearchQuery } = get();
      const thisMonthKey = getTodayIsoDate().slice(0, 7);

      const [
        accounts,
        allAccounts,
        categories,
        totalSummary,
        currentMonthReport,
        selectedMonthReport,
        historyGroups,
        budgets,
        companyState,
        settings,
      ] = await Promise.all([
        svc.accounts.listAccounts(false),
        svc.accounts.listAccounts(true),
        svc.ledger.listCategories(),
        svc.accounts.getTotalSummary(),
        svc.reports.getMonthlyReport(thisMonthKey),
        svc.reports.getMonthlyReport(selectedMonthKey),
        svc.ledger.queryTransactions({
          monthKey: selectedMonthKey,
          accountId: historyAccountId ?? undefined,
          searchQuery: historySearchQuery || undefined,
        }),
        svc.budgets.getMonthlyBudgets(selectedMonthKey),
        svc.progression.getState(),
        svc.settings.getSettings(),
      ]);

      set({
        accounts,
        allAccounts,
        categories,
        totalSummary,
        currentMonthReport,
        selectedMonthReport,
        historyGroups,
        budgets,
        companyState,
        settings,
      });
    };

    return {
      isReady: false,
      initError: null,
      activeTab: 'OFFICE',
      selectedMonthKey: currentMonth,
      historyAccountId: null,
      historySearchQuery: '',

      accounts: [],
      allAccounts: [],
      categories: [],
      totalSummary: { totalAssets: 0, cashBalance: 0, digitalBalance: 0 },
      currentMonthReport: null,
      historyGroups: [],
      selectedMonthReport: null,
      budgets: [],
      companyState: null,
      settings: DEFAULT_SETTINGS_STATE,

      simSpeed: '1x',
      floatingJobs: [],
      quickAddOpen: false,
      editingTransaction: null,

      initApp: async (options) => {
        if (services) return;
        try {
          const db = await createAppDatabase(options);
          const accounts = new AccountService(db.driver);
          const progression = new CompanyProgressionService(db.driver);
          const bus = new SimulationBus();
          const ledger = new LedgerService(db.driver, progression, bus);
          const reports = new ReportService(db.driver);
          const budgets = new BudgetService(db.driver);
          const settings = new SettingsService(db.driver);

          const unsubBus = bus.subscribe((evt) => {
            set((state) => ({
              floatingJobs: [...state.floatingJobs.slice(-7), evt],
            }));
          });

          services = {
            db,
            accounts,
            ledger,
            reports,
            budgets,
            progression,
            settings,
            bus,
            unsubBus,
          };

          await loadAllData();
          set({ isReady: true, initError: null });
        } catch (err) {
          set({
            isReady: false,
            initError: err instanceof Error ? err.message : 'Lỗi khởi tạo cơ sở dữ liệu',
          });
        }
      },

      closeAppDb: async () => {
        if (!services) return;
        services.unsubBus();
        await services.db.close();
        services = null;
        set({ isReady: false });
      },

      refreshAll: async () => {
        await loadAllData();
      },

      setActiveTab: async (tab) => {
        set({ activeTab: tab });
        if (tab === 'REPORTS' && services) {
          const thisMonthKey = getTodayIsoDate().slice(0, 7);
          await services.progression.rewardMonthlyReportView(thisMonthKey);
          const companyState = await services.progression.getState();
          set({ companyState });
        }
      },

      setSelectedMonth: async (monthKey) => {
        set({ selectedMonthKey: monthKey });
        await loadAllData();
      },

      setHistoryFilter: async (filter) => {
        set((state) => ({
          historyAccountId:
            filter.accountId !== undefined ? filter.accountId : state.historyAccountId,
          historySearchQuery:
            filter.searchQuery !== undefined ? filter.searchQuery : state.historySearchQuery,
        }));
        const svc = requireServices();
        const { selectedMonthKey, historyAccountId, historySearchQuery } = get();
        const historyGroups = await svc.ledger.queryTransactions({
          monthKey: selectedMonthKey,
          accountId: historyAccountId ?? undefined,
          searchQuery: historySearchQuery || undefined,
        });
        set({ historyGroups });
      },

      toggleHideBalance: async () => {
        const svc = requireServices();
        const nextVal = !get().settings.hideBalance;
        await svc.settings.setSetting('hide_balance', nextVal ? 'true' : 'false');
        set((state) => ({
          settings: { ...state.settings, hideBalance: nextVal },
        }));
      },

      setBooleanSetting: async (key, enabled) => {
        const svc = requireServices();
        await svc.settings.setSetting(key, enabled ? 'true' : 'false');
        set((state) => {
          const next = { ...state.settings };
          if (key === 'hide_balance') next.hideBalance = enabled;
          else if (key === 'sfx_enabled') next.sfxEnabled = enabled;
          else if (key === 'bgm_enabled') next.bgmEnabled = enabled;
          else if (key === 'battery_saver') next.batterySaver = enabled;
          return { settings: next };
        });
      },

      setSimSpeed: (speed) => set({ simSpeed: speed }),
      subscribeSimulationJobs: (listener) => {
        if (!services) return () => {};
        return services.bus.subscribe(listener);
      },
      dismissFloatingJob: (jobId) =>
        set((state) => ({
          floatingJobs: state.floatingJobs.filter((j) => j.jobId !== jobId),
        })),
      skipAllJobs: () => set({ floatingJobs: [] }),

      openQuickAdd: (tx = null) =>
        set({
          quickAddOpen: true,
          editingTransaction: tx,
        }),

      closeQuickAdd: () =>
        set({
          quickAddOpen: false,
          editingTransaction: null,
        }),

      saveTransaction: async (input, editId) => {
        const svc = requireServices();
        const saved = editId
          ? await svc.ledger.updateTransaction(editId, input)
          : await svc.ledger.createTransaction(input);
        set({ quickAddOpen: false, editingTransaction: null });
        await loadAllData();
        return saved;
      },

      removeTransaction: async (id) => {
        const svc = requireServices();
        await svc.ledger.deleteTransaction(id);
        set({ quickAddOpen: false, editingTransaction: null });
        await loadAllData();
      },

      saveBudget: async (categoryId, limitAmount) => {
        const svc = requireServices();
        await svc.budgets.upsertBudget(categoryId, get().selectedMonthKey, limitAmount);
        await loadAllData();
      },

      removeBudget: async (categoryId) => {
        const svc = requireServices();
        await svc.budgets.deleteBudget(categoryId, get().selectedMonthKey);
        await loadAllData();
      },

      createWallet: async (input) => {
        const svc = requireServices();
        const created = await svc.accounts.createAccount(input);
        await loadAllData();
        return created;
      },

      updateWallet: async (id, input) => {
        const svc = requireServices();
        const updated = await svc.accounts.updateAccount(id, input);
        await loadAllData();
        return updated;
      },

      toggleArchiveWallet: async (id, archived) => {
        const svc = requireServices();
        await svc.accounts.archiveAccount(id, archived);
        await loadAllData();
      },
    };
  });
}

export const useAppStore = createAppStore();
