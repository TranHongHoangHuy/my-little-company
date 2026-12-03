import { create } from 'zustand';
import { soundManager } from '../audio/soundManager';
import { createAppDatabase, type AppDatabase } from '../db/database';
import type { ISqliteDriver } from '../db/types';
import { AccountService } from '../domain/accountService';
import { BackupService } from '../domain/backupService';
import { BudgetService } from '../domain/budgetService';
import { CompanyProgressionService } from '../domain/companyProgressionService';
import { getTodayIsoDate } from '../domain/formatters';
import { LedgerService, type TransactionInput } from '../domain/ledgerService';
import { PinSecurityService } from '../domain/pinSecurityService';
import { QuestService } from '../domain/questService';
import { ReportService } from '../domain/reportService';
import {
  SettingsService,
  type AppSettingsState,
  type BooleanSettingKey,
} from '../domain/settingsService';
import { ShopService } from '../domain/shopService';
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
  OfficeModifiers,
  QuestItemView,
  RewardOutcome,
  ShopItemView,
  TotalSummary,
  TransactionRecord,
} from '../domain/types';

export type AppTab = 'OFFICE' | 'HISTORY' | 'REPORTS' | 'SHOP' | 'SETTINGS';
export type ShopSubTab = 'QUESTS' | 'SHOP';
export type SimSpeed = '1x' | '2x';

export interface AppStoreState {
  isReady: boolean;
  initError: string | null;
  activeTab: AppTab;
  shopSubTab: ShopSubTab;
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
  shopItems: ShopItemView[];
  quests: QuestItemView[];
  claimableQuestCount: number;
  officeModifiers: OfficeModifiers;
  settings: AppSettingsState;

  pinEnabled: boolean;
  pinLength: number;
  isLocked: boolean;

  simSpeed: SimSpeed;
  floatingJobs: OfficeJobEvent[];
  quickAddOpen: boolean;
  editingTransaction: TransactionRecord | null;

  initApp: (options?: { inMemory?: boolean; driverOverride?: ISqliteDriver }) => Promise<void>;
  closeAppDb: () => Promise<void>;
  setActiveTab: (tab: AppTab) => Promise<void>;
  setShopSubTab: (sub: ShopSubTab) => void;
  openQuestsTab: () => Promise<void>;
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

  purchaseShopItem: (itemId: string) => Promise<ShopItemView>;
  toggleEquipShopItem: (itemId: string, equipped: boolean) => Promise<void>;
  claimQuest: (questKey: string) => Promise<RewardOutcome>;

  setupPin: (pin: string) => Promise<void>;
  verifyAndUnlockPin: (pin: string) => Promise<boolean>;
  changePin: (oldPin: string, newPin: string) => Promise<void>;
  disablePin: (currentPin: string) => Promise<void>;
  lockApp: () => void;

  exportBackupJson: () => Promise<string>;
  restoreBackupJson: (jsonText: string) => Promise<{ accountCount: number; transactionCount: number }>;
  exportTransactionsCsv: () => Promise<string>;
  refreshAll: () => Promise<void>;
}

interface ServiceContainer {
  db: AppDatabase;
  accounts: AccountService;
  ledger: LedgerService;
  reports: ReportService;
  budgets: BudgetService;
  progression: CompanyProgressionService;
  shop: ShopService;
  quests: QuestService;
  backup: BackupService;
  pin: PinSecurityService;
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

const DEFAULT_MODIFIERS: OfficeModifiers = {
  equippedItemIds: [],
  effectiveMaxStaff: 5,
  equipmentSpeedFactor: 1,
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
        shopItems,
        quests,
        settings,
        pinEnabled,
        pinLength,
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
        svc.shop.listItems(),
        svc.quests.listQuests(),
        svc.settings.getSettings(),
        svc.pin.hasPin(),
        svc.pin.getPinLength(),
      ]);

      const officeModifiers = await svc.shop.getOfficeModifiers(companyState.maxStaff);
      const claimableQuestCount = quests.filter((q) => q.claimable).length;

      soundManager.setPreferences({
        sfxEnabled: settings.sfxEnabled,
        bgmEnabled: settings.bgmEnabled,
      });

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
        shopItems,
        quests,
        claimableQuestCount,
        officeModifiers,
        settings,
        pinEnabled,
        pinLength,
      });
    };

    return {
      isReady: false,
      initError: null,
      activeTab: 'OFFICE',
      shopSubTab: 'QUESTS',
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
      shopItems: [],
      quests: [],
      claimableQuestCount: 0,
      officeModifiers: DEFAULT_MODIFIERS,
      settings: DEFAULT_SETTINGS_STATE,

      pinEnabled: false,
      pinLength: 4,
      isLocked: false,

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
          const shop = new ShopService(db.driver, progression);
          const quests = new QuestService(db.driver, progression);
          const backup = new BackupService(db.driver);
          const pin = new PinSecurityService(db.driver);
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
            shop,
            quests,
            backup,
            pin,
            settings,
            bus,
            unsubBus,
          };

          await loadAllData();
          set({
            isReady: true,
            initError: null,
            isLocked: get().pinEnabled,
          });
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
        soundManager.playTap();
        set({ activeTab: tab });
        if (tab === 'REPORTS' && services) {
          const thisMonthKey = getTodayIsoDate().slice(0, 7);
          const outcome = await services.progression.rewardMonthlyReportView(thisMonthKey);
          if (outcome.leveledUp) {
            soundManager.playLevelUp();
          }
          await loadAllData();
        }
      },

      setShopSubTab: (sub) => {
        soundManager.playTap();
        set({ shopSubTab: sub });
      },

      openQuestsTab: async () => {
        soundManager.playTap();
        set({ activeTab: 'SHOP', shopSubTab: 'QUESTS' });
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

          soundManager.setPreferences({
            sfxEnabled: next.sfxEnabled,
            bgmEnabled: next.bgmEnabled,
          });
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

      openQuickAdd: (tx = null) => {
        soundManager.playTap();
        set({
          quickAddOpen: true,
          editingTransaction: tx,
        });
      },

      closeQuickAdd: () =>
        set({
          quickAddOpen: false,
          editingTransaction: null,
        }),

      saveTransaction: async (input, editId) => {
        const svc = requireServices();
        const prevLevel = get().companyState?.level ?? 1;
        const saved = editId
          ? await svc.ledger.updateTransaction(editId, input)
          : await svc.ledger.createTransaction(input);

        if (input.type === 'INCOME') soundManager.playCoinIn();
        else if (input.type === 'EXPENSE') soundManager.playPaperOut();
        else soundManager.playStamp();

        set({ quickAddOpen: false, editingTransaction: null });
        await loadAllData();

        const nextLevel = get().companyState?.level ?? 1;
        if (nextLevel > prevLevel) {
          soundManager.playLevelUp();
        }
        return saved;
      },

      removeTransaction: async (id) => {
        const svc = requireServices();
        await svc.ledger.deleteTransaction(id);
        soundManager.playTap();
        set({ quickAddOpen: false, editingTransaction: null });
        await loadAllData();
      },

      saveBudget: async (categoryId, limitAmount) => {
        const svc = requireServices();
        await svc.budgets.upsertBudget(categoryId, get().selectedMonthKey, limitAmount);
        soundManager.playStamp();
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

      purchaseShopItem: async (itemId) => {
        const svc = requireServices();
        const item = await svc.shop.purchaseItem(itemId);
        soundManager.playInstall();
        await loadAllData();
        return item;
      },

      toggleEquipShopItem: async (itemId, equipped) => {
        const svc = requireServices();
        await svc.shop.toggleEquip(itemId, equipped);
        soundManager.playTap();
        await loadAllData();
      },

      claimQuest: async (questKey) => {
        const svc = requireServices();
        const outcome = await svc.quests.claimQuest(questKey);
        if (outcome.leveledUp) soundManager.playLevelUp();
        else soundManager.playCoinIn();
        await loadAllData();
        return outcome;
      },

      setupPin: async (pin) => {
        const svc = requireServices();
        await svc.pin.setupPin(pin);
        await loadAllData();
        set({ isLocked: false });
      },

      verifyAndUnlockPin: async (pin) => {
        const svc = requireServices();
        const ok = await svc.pin.verifyPin(pin);
        if (ok) {
          set({ isLocked: false });
        }
        return ok;
      },

      changePin: async (oldPin, newPin) => {
        const svc = requireServices();
        await svc.pin.changePin(oldPin, newPin);
        await loadAllData();
      },

      disablePin: async (currentPin) => {
        const svc = requireServices();
        await svc.pin.disablePin(currentPin);
        await loadAllData();
        set({ isLocked: false });
      },

      lockApp: () => {
        if (get().pinEnabled) {
          set({ isLocked: true });
        }
      },

      exportBackupJson: async () => {
        const svc = requireServices();
        return svc.backup.exportBackupJson();
      },

      restoreBackupJson: async (jsonText) => {
        const svc = requireServices();
        const res = await svc.backup.restoreBackupJson(jsonText);
        await loadAllData();
        return res;
      },

      exportTransactionsCsv: async () => {
        const svc = requireServices();
        return svc.backup.exportTransactionsCsv();
      },
    };
  });
}

export const useAppStore = createAppStore();
