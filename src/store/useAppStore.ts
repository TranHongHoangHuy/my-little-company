import { create } from 'zustand';
import { soundManager } from '../audio/soundManager';
import { createAppDatabase, deleteAppDatabase } from '../db/database';
import type { ISqliteDriver } from '../db/types';
import { AccountService, computeTotalSummary } from '../domain/accountService';
import { AchievementService } from '../domain/achievementService';
import { BackupService } from '../domain/backupService';
import { BudgetService } from '../domain/budgetService';
import { CategoryService } from '../domain/categoryService';
import { CfoInsightService } from '../domain/cfoInsightService';
import { CompanyProgressionService } from '../domain/companyProgressionService';
import {
  CompanyRegistryStorage,
  DEFAULT_COMPANY_ID,
  type GlobalAppPreferences,
} from '../domain/companyRegistry';
import { DebtService, summarizeDebts } from '../domain/debtService';
import { getTodayIsoDate } from '../domain/formatters';
import { LedgerService } from '../domain/ledgerService';
import { PinSecurityService } from '../domain/pinSecurityService';
import { QuestService } from '../domain/questService';
import { RecurringService } from '../domain/recurringService';
import { ReportService } from '../domain/reportService';
import { SavingGoalService } from '../domain/savingGoalService';
import { SettingsService } from '../domain/settingsService';
import { ShopService, computeOfficeModifiersFromItems } from '../domain/shopService';
import { SimulationBus } from '../domain/simulationBus';
import { mapTransactionToOfficeJob } from '../domain/simulationMapper';
import { StaffAssistantDataService } from '../domain/staffAssistantDataService';
import { StaffStatsService } from '../domain/staffStatsService';
import {
  getDefaultCurrencyForLanguage,
  setActiveLocale,
  type CurrencyCode,
} from '../i18n';
import {
  cleanupOrphanReceiptFiles,
  deleteReceiptFile,
} from '../utils/receiptMedia';
import type {
  GraphicsQuality,
  LightingMode,
} from '../domain/types';
import {
  applyGlobalPrefsToDb,
  collectAllCompanyCameraReceiptUris,
  readGlobalPrefsFromDb,
} from './companyPrefsSync';
import {
  DEFAULT_MODIFIERS,
  DEFAULT_SETTINGS_STATE,
  type AppStoreState,
  type ServiceContainer,
  type ShopSubTab,
} from './storeTypes';

export type { AppStoreState, AppTab, ReportsSubTab, ShopSubTab } from './storeTypes';

export function createAppStore() {
  let services: ServiceContainer | null = null;
  let activeDbName = '';
  let registryStorage: CompanyRegistryStorage | null = null;
  let inMemoryMode = false;
  let inMemoryPool: Map<string, Uint8Array> | undefined = undefined;
  let driverOverrideRef: ISqliteDriver | undefined = undefined;
  let loadAllInFlight: Promise<void> | null = null;
  let loadAllPending = false;
  let historyQuerySeq = 0;
  const simulationBus = new SimulationBus();
  const currentMonth = getTodayIsoDate().slice(0, 7);

  return create<AppStoreState>((set, get) => {
    const requireServices = (): ServiceContainer => {
      if (!services) {
        throw new Error('Ứng dụng chưa khởi tạo xong cơ sở dữ liệu');
      }
      return services;
    };

    const requireRegistry = (): CompanyRegistryStorage => {
      if (!registryStorage) {
        registryStorage = new CompanyRegistryStorage(inMemoryMode);
      }
      return registryStorage;
    };

    const mergeGlobalPrefs = (patch: GlobalAppPreferences) => {
      const reg = requireRegistry();
      const existing = reg.loadGlobalPrefs() ?? {};
      reg.saveGlobalPrefs({ ...existing, ...patch });
    };

    const listAllActiveCameraUris = async (svc: ServiceContainer): Promise<string[]> => {
      return collectAllCompanyCameraReceiptUris({
        activeDbName,
        activeLedger: svc.ledger,
        companies: requireRegistry().loadRegistry().companies,
        inMemoryMode,
        inMemoryPool,
        hasDriverOverride: Boolean(driverOverrideRef),
      });
    };

    const openCompanyConnection = async (
      dbName: string,
      options?: { initialCurrency?: CurrencyCode }
    ): Promise<void> => {
      const db = await createAppDatabase({
        driverOverride: driverOverrideRef,
        inMemory: inMemoryMode,
        dbName,
        inMemoryPool,
      });
      activeDbName = dbName;

      const settings = new SettingsService(db.driver);
      if (options?.initialCurrency) {
        await settings.setSetting('currency', options.initialCurrency);
      }

      const reg = requireRegistry();
      const existingGlobal = reg.loadGlobalPrefs();
      if (!existingGlobal) {
        const snapshot = await readGlobalPrefsFromDb(db.driver);
        reg.saveGlobalPrefs(snapshot);
      } else {
        await applyGlobalPrefsToDb(db.driver, existingGlobal);
      }

      const accounts = new AccountService(db.driver);
      const categoryService = new CategoryService(db.driver);
      const progression = new CompanyProgressionService(db.driver);
      const bus = simulationBus;
      const savingGoals = new SavingGoalService(db.driver, accounts, progression, bus);
      const debts = new DebtService(db.driver, progression, bus);
      const staffStats = new StaffStatsService(db.driver);
      const staffAssistantData = new StaffAssistantDataService({
        driver: db.driver,
        accounts,
        debts,
        categories: categoryService,
      });
      const ledger = new LedgerService(db.driver, progression, bus, staffStats);
      const recurring = new RecurringService(db.driver, ledger);
      const reports = new ReportService(db.driver);
      const budgets = new BudgetService(db.driver);
      const cfo = new CfoInsightService(db.driver, accounts);
      const shop = new ShopService(db.driver, progression);
      const quests = new QuestService(db.driver, progression);
      const achievements = new AchievementService(db.driver, progression);
      const backup = new BackupService(db.driver);
      const pin = new PinSecurityService(db.driver);

      services = {
        db,
        accounts,
        categoryService,
        savingGoals,
        recurring,
        ledger,
        reports,
        budgets,
        debts,
        cfo,
        progression,
        shop,
        quests,
        achievements,
        staffStats,
        staffAssistantData,
        backup,
        pin,
        settings,
        bus,
      };

      const initialSettings = await settings.getSettings();
      setActiveLocale(initialSettings.language, initialSettings.currency);
      await recurring.processAutoApplyDue(getTodayIsoDate());
    };

    const runLoadAllData = async () => {
      const svc = requireServices();
      const { selectedMonthKey, historyAccountId, historySearchQuery } = get();
      const todayIso = getTodayIsoDate();
      const thisMonthKey = todayIso.slice(0, 7);

      // Phase 1: Single-pass core queries
      const [
        settingsWithPin,
        allAccounts,
        allCategories,
        savingGoals,
        recurringTemplates,
        debts,
        companyState,
        budgets,
        historyGroups,
      ] = await Promise.all([
        svc.settings.getSettingsWithPin(),
        svc.accounts.listAccounts(true),
        svc.categoryService.listCategories({ includeArchived: true }),
        svc.savingGoals.listGoals(false),
        svc.recurring.listTemplates(false),
        svc.debts.listDebts(false, todayIso),
        svc.progression.getState(),
        svc.budgets.getMonthlyBudgets(selectedMonthKey),
        svc.ledger.queryTransactions({
          monthKey: selectedMonthKey,
          accountId: historyAccountId ?? undefined,
          searchQuery: historySearchQuery || undefined,
        }),
      ]);

      const { settings, pinEnabled, pinLength } = settingsWithPin;
      setActiveLocale(settings.language, settings.currency);

      // Derive active collections & totals in memory (0 SQLite roundtrips)
      const accounts = allAccounts.filter((a) => !a.isArchived);
      const categories = allCategories.filter((c) => !c.isArchived);
      const dueRecurringTemplates = recurringTemplates
        .filter((r) => r.isActive && r.nextDueDate <= todayIso)
        .sort((a, b) => a.nextDueDate.localeCompare(b.nextDueDate));
      const debtSummary = summarizeDebts(debts);
      const totalSummary = computeTotalSummary(accounts, debtSummary);

      // Phase 2: Dependent analytics & gamification reusing Phase 1
      const sameMonth = selectedMonthKey === thisMonthKey;
      const [
        shopItems,
        currentMonthReport,
        otherMonthReport,
        sixMonthTrend,
        quests,
        achievements,
        staffStats,
      ] = await Promise.all([
        svc.shop.listItems(companyState),
        svc.reports.getMonthlyReport(thisMonthKey),
        sameMonth ? Promise.resolve(null) : svc.reports.getMonthlyReport(selectedMonthKey),
        svc.reports.getSixMonthTrend(selectedMonthKey, 6),
        svc.quests.listQuests(todayIso, {
          companyState,
          monthBudgets: budgets,
          monthBudgetsKey: selectedMonthKey,
        }),
        svc.achievements.listAchievements(companyState),
        svc.staffStats.listStaffStats(),
      ]);

      const selectedMonthReport = sameMonth ? currentMonthReport : otherMonthReport!;
      const [ceoReportCard, cfoInsight] = await Promise.all([
        svc.reports.getCeoReportCard(selectedMonthKey, {
          monthly: selectedMonthReport,
          budgets,
          savingGoals,
        }),
        svc.cfo.getMonthlyInsight(selectedMonthKey, todayIso, {
          activeAccounts: accounts,
          monthlyReport: selectedMonthReport,
          budgets,
          recurringTemplates,
        }),
      ]);

      const officeModifiers = computeOfficeModifiersFromItems(companyState.maxStaff, shopItems);
      const claimableQuestCount = quests.filter((q) => q.claimable).length;
      const claimableAchievementCount = achievements.filter((a) => a.claimable).length;

      soundManager.setPreferences({
        sfxEnabled: settings.sfxEnabled,
        bgmEnabled: settings.bgmEnabled,
      });

      set({
        accounts,
        allAccounts,
        categories,
        allCategories,
        savingGoals,
        recurringTemplates,
        dueRecurringTemplates,
        totalSummary,
        currentMonthReport,
        selectedMonthReport,
        sixMonthTrend,
        ceoReportCard,
        historyGroups,
        budgets,
        debts,
        debtSummary,
        cfoInsight,
        companyState,
        shopItems,
        quests,
        claimableQuestCount,
        achievements,
        claimableAchievementCount,
        staffStats,
        officeModifiers,
        settings,
        pinEnabled,
        pinLength,
      });
    };

    const loadAllData = async () => {
      if (loadAllInFlight) {
        loadAllPending = true;
        await loadAllInFlight;
        return;
      }
      loadAllInFlight = (async () => {
        do {
          loadAllPending = false;
          await runLoadAllData();
        } while (loadAllPending && services !== null);
      })();
      try {
        await loadAllInFlight;
      } finally {
        loadAllInFlight = null;
        loadAllPending = false;
      }
    };

    return {
      isReady: false,
      initError: null,
      activeTab: 'OFFICE',
      shopSubTab: 'QUESTS',
      reportsSubTab: 'ANALYTICS',
      selectedMonthKey: currentMonth,
      historyAccountId: null,
      historySearchQuery: '',

      accounts: [],
      allAccounts: [],
      categories: [],
      allCategories: [],
      savingGoals: [],
      recurringTemplates: [],
      dueRecurringTemplates: [],
      totalSummary: {
        totalAssets: 0,
        cashBalance: 0,
        digitalBalance: 0,
        totalReceivable: 0,
        totalPayable: 0,
        netWorth: 0,
      },
      currentMonthReport: null,
      historyGroups: [],
      selectedMonthReport: null,
      sixMonthTrend: [],
      ceoReportCard: null,
      budgets: [],
      debts: [],
      debtSummary: {
        totalReceivable: 0,
        totalPayable: 0,
        activeLendCount: 0,
        activeBorrowCount: 0,
        overdueCount: 0,
      },
      cfoInsight: null,
      companyState: null,
      shopItems: [],
      quests: [],
      claimableQuestCount: 0,
      achievements: [],
      claimableAchievementCount: 0,
      staffStats: [],
      officeModifiers: DEFAULT_MODIFIERS,
      settings: DEFAULT_SETTINGS_STATE,

      companies: [],
      activeCompanyId: DEFAULT_COMPANY_ID,
      isSwitchingCompany: false,

      pinEnabled: false,
      pinLength: 4,
      isLocked: false,

      photoMode: false,
      quickAddOpen: false,
      editingTransaction: null,
      quickAddPresetDate: null,

      initApp: async (options) => {
        if (services) return;
        try {
          inMemoryMode = Boolean(options?.inMemory);
          inMemoryPool = inMemoryMode ? new Map() : undefined;
          driverOverrideRef = options?.driverOverride;
          registryStorage = new CompanyRegistryStorage(inMemoryMode);

          const regState = registryStorage.loadRegistry();
          const activeCompany =
            regState.companies.find((c) => c.id === regState.activeCompanyId) ??
            regState.companies[0];

          await openCompanyConnection(activeCompany.dbName);
          await loadAllData();
          set({
            companies: regState.companies,
            activeCompanyId: activeCompany.id,
            isSwitchingCompany: false,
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
        loadAllInFlight = null;
        loadAllPending = false;
        if (services) {
          await services.db.close();
          services = null;
        }
        activeDbName = '';
        registryStorage = null;
        inMemoryMode = false;
        inMemoryPool = undefined;
        driverOverrideRef = undefined;
        setActiveLocale('vi', 'VND');
        set({
          isReady: false,
          companies: [],
          activeCompanyId: DEFAULT_COMPANY_ID,
          isSwitchingCompany: false,
          activeTab: 'OFFICE',
          shopSubTab: 'QUESTS',
          reportsSubTab: 'ANALYTICS',
          photoMode: false,
          quickAddOpen: false,
          editingTransaction: null,
          quickAddPresetDate: null,
        });
      },

      refreshAll: async () => {
        await loadAllData();
      },

      setActiveTab: async (tab) => {
        soundManager.playTap();
        set({ activeTab: tab, photoMode: false });
        if (tab === 'REPORTS' && services) {
          const thisMonthKey = getTodayIsoDate().slice(0, 7);
          if (get().companyState?.lastReportRewardMonth !== thisMonthKey) {
            const outcome = await services.progression.rewardMonthlyReportView(thisMonthKey);
            if (outcome.leveledUp) {
              soundManager.playLevelUp();
            }
            if (outcome.awardedXp > 0 || outcome.awardedCoins > 0) {
              await loadAllData();
            }
          }
        }
      },

      setShopSubTab: (sub) => {
        soundManager.playTap();
        set({ shopSubTab: sub });
      },

      openQuestsTab: async () => {
        soundManager.playTap();
        const { claimableQuestCount, claimableAchievementCount } = get();
        const targetSubTab: ShopSubTab =
          claimableQuestCount === 0 && claimableAchievementCount > 0 ? 'ACHIEVEMENTS' : 'QUESTS';
        set({ activeTab: 'SHOP', shopSubTab: targetSubTab, photoMode: false });
      },

      setReportsSubTab: (sub) => {
        soundManager.playTap();
        set({ reportsSubTab: sub });
      },

      openDebtsTab: async () => {
        soundManager.playTap();
        set({ activeTab: 'REPORTS', reportsSubTab: 'DEBTS', photoMode: false });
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
        const seq = ++historyQuerySeq;
        const historyGroups = await svc.ledger.queryTransactions({
          monthKey: selectedMonthKey,
          accountId: historyAccountId ?? undefined,
          searchQuery: historySearchQuery || undefined,
        });
        if (seq !== historyQuerySeq) return;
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
        if (key === 'sfx_enabled') mergeGlobalPrefs({ sfxEnabled: enabled });
        else if (key === 'bgm_enabled') mergeGlobalPrefs({ bgmEnabled: enabled });
        else if (key === 'battery_saver') {
          const syncedQuality: GraphicsQuality = enabled ? 'LOW' : 'BALANCED';
          await svc.settings.setSetting('graphics_quality', syncedQuality);
          mergeGlobalPrefs({ batterySaver: enabled, graphicsQuality: syncedQuality });
        }
        set((state) => {
          const next = { ...state.settings };
          if (key === 'hide_balance') next.hideBalance = enabled;
          else if (key === 'sfx_enabled') next.sfxEnabled = enabled;
          else if (key === 'bgm_enabled') next.bgmEnabled = enabled;
          else if (key === 'battery_saver') {
            next.batterySaver = enabled;
            next.graphicsQuality = enabled ? 'LOW' : 'BALANCED';
          }

          soundManager.setPreferences({
            sfxEnabled: next.sfxEnabled,
            bgmEnabled: next.bgmEnabled,
          });
          return { settings: next };
        });
      },

      setGraphicsQuality: async (quality) => {
        const svc = requireServices();
        const isLow = quality === 'LOW';
        await svc.settings.setSetting('graphics_quality', quality);
        await svc.settings.setSetting('battery_saver', isLow ? 'true' : 'false');
        mergeGlobalPrefs({ graphicsQuality: quality, batterySaver: isLow });
        soundManager.playTap();
        set((state) => ({
          settings: {
            ...state.settings,
            graphicsQuality: quality,
            batterySaver: isLow,
          },
        }));
      },

      setLightingMode: async (mode) => {
        const svc = requireServices();
        await svc.settings.setSetting('lighting_mode', mode);
        soundManager.playTap();
        set((state) => ({
          settings: { ...state.settings, lightingMode: mode },
        }));
      },

      cycleLightingMode: async () => {
        const order: LightingMode[] = ['AUTO', 'DAY', 'SUNSET', 'NIGHT'];
        const cur = get().settings.lightingMode;
        const next = order[(order.indexOf(cur) + 1) % order.length];
        await get().setLightingMode(next);
        return next;
      },

      setLanguage: async (lang) => {
        const svc = requireServices();
        const defaultCurrency = getDefaultCurrencyForLanguage(lang);
        await svc.settings.setSetting('language', lang);
        await svc.settings.setSetting('currency', defaultCurrency);
        mergeGlobalPrefs({ language: lang });
        setActiveLocale(lang, defaultCurrency);
        soundManager.playTap();
        await loadAllData();
      },

      setCurrency: async (currency) => {
        const svc = requireServices();
        await svc.settings.setSetting('currency', currency);
        setActiveLocale(get().settings.language, currency);
        soundManager.playTap();
        await loadAllData();
      },

      setPhotoMode: (enabled) => {
        soundManager.playTap();
        set({ photoMode: enabled });
      },
      subscribeSimulationJobs: (listener) => simulationBus.subscribe(listener),

      openQuickAdd: (tx = null, presetDate = null) => {
        soundManager.playTap();
        set({
          photoMode: false,
          quickAddOpen: true,
          editingTransaction: tx,
          quickAddPresetDate: presetDate,
        });
      },

      closeQuickAdd: () =>
        set({
          quickAddOpen: false,
          editingTransaction: null,
          quickAddPresetDate: null,
        }),

      getNoteSuggestions: async (categoryId, limit = 6) => {
        if (!services || !categoryId) return [];
        return services.cfo.getNoteSuggestions(categoryId, limit);
      },

      saveTransaction: async (input, editId) => {
        const svc = requireServices();
        const prevLevel = get().companyState?.level ?? 1;
        const previousTx = editId ? await svc.ledger.getTransactionById(editId) : null;
        const saved = editId
          ? await svc.ledger.updateTransaction(editId, input)
          : await svc.ledger.createTransaction(input);

        if (
          previousTx?.receiptSource === 'CAMERA' &&
          previousTx.receiptUri &&
          previousTx.receiptUri !== saved.receiptUri
        ) {
          const activeUris = await listAllActiveCameraUris(svc);
          if (!activeUris.includes(previousTx.receiptUri)) {
            await deleteReceiptFile(previousTx.receiptUri, 'CAMERA').catch(() => undefined);
          }
        }

        if (input.type === 'INCOME') soundManager.playCoinIn();
        else if (input.type === 'EXPENSE') soundManager.playPaperOut();
        else soundManager.playStamp();

        await loadAllData();
        set({ quickAddOpen: false, editingTransaction: null, quickAddPresetDate: null });

        const nextLevel = get().companyState?.level ?? 1;
        if (nextLevel > prevLevel) {
          soundManager.playLevelUp();
        }
        return saved;
      },

      recordTransactionFromStaff: async (input, staffId) => {
        const svc = requireServices();
        const prevLevel = get().companyState?.level ?? 1;
        const saved = await svc.ledger.createTransaction(input, {
          preferredStaffId: staffId,
          suppressSimulationEmit: true,
        });

        if (input.type === 'INCOME') soundManager.playCoinIn();
        else if (input.type === 'EXPENSE') soundManager.playPaperOut();
        else soundManager.playStamp();

        await loadAllData();

        const nextLevel = get().companyState?.level ?? 1;
        if (nextLevel > prevLevel) {
          soundManager.playLevelUp();
        }
        const job = mapTransactionToOfficeJob(saved, staffId);
        return { tx: saved, job };
      },

      buildStaffAssistantSnapshot: async (question, options) => {
        const svc = requireServices();
        return svc.staffAssistantData.buildContextSnapshot(question, getTodayIsoDate(), options);
      },

      removeTransaction: async (id) => {
        const svc = requireServices();
        const previousTx = await svc.ledger.getTransactionById(id);
        await svc.ledger.deleteTransaction(id);
        if (previousTx?.receiptSource === 'CAMERA' && previousTx.receiptUri) {
          const activeUris = await listAllActiveCameraUris(svc);
          if (!activeUris.includes(previousTx.receiptUri)) {
            await deleteReceiptFile(previousTx.receiptUri, 'CAMERA').catch(() => undefined);
          }
        }
        soundManager.playTap();
        await loadAllData();
        set({ quickAddOpen: false, editingTransaction: null, quickAddPresetDate: null });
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

      createCategory: async (input) => {
        const svc = requireServices();
        const created = await svc.categoryService.createCategory(input);
        soundManager.playTap();
        await loadAllData();
        return created;
      },

      updateCategory: async (id, input) => {
        const svc = requireServices();
        const updated = await svc.categoryService.updateCategory(id, input);
        await loadAllData();
        return updated;
      },

      toggleArchiveCategory: async (id, archived) => {
        const svc = requireServices();
        await svc.categoryService.archiveCategory(id, archived);
        await loadAllData();
      },

      createSavingGoal: async (input) => {
        const svc = requireServices();
        const created = await svc.savingGoals.createGoal(input);
        soundManager.playStamp();
        await loadAllData();
        return created;
      },

      updateSavingGoal: async (id, input) => {
        const svc = requireServices();
        const updated = await svc.savingGoals.updateGoal(id, input);
        await loadAllData();
        return updated;
      },

      allocateToSavingGoal: async (id, amount) => {
        const svc = requireServices();
        const prevLevel = get().companyState?.level ?? 1;
        const result = await svc.savingGoals.allocateToGoal(id, amount);
        soundManager.playCoinIn();
        await loadAllData();
        const nextLevel = get().companyState?.level ?? 1;
        if (nextLevel > prevLevel) soundManager.playLevelUp();
        return result;
      },

      withdrawFromSavingGoal: async (id, amount) => {
        const svc = requireServices();
        const updated = await svc.savingGoals.withdrawFromGoal(id, amount);
        soundManager.playTap();
        await loadAllData();
        return updated;
      },

      removeSavingGoal: async (id) => {
        const svc = requireServices();
        await svc.savingGoals.archiveOrDeleteGoal(id);
        await loadAllData();
      },

      createRecurringTemplate: async (input) => {
        const svc = requireServices();
        const created = await svc.recurring.createTemplate(input);
        soundManager.playStamp();
        await loadAllData();
        return created;
      },

      updateRecurringTemplate: async (id, input) => {
        const svc = requireServices();
        const updated = await svc.recurring.updateTemplate(id, input);
        await loadAllData();
        return updated;
      },

      removeRecurringTemplate: async (id) => {
        const svc = requireServices();
        await svc.recurring.deleteTemplate(id);
        await loadAllData();
      },

      applyDueRecurring: async (id, options) => {
        const svc = requireServices();
        const prevLevel = get().companyState?.level ?? 1;
        const result = await svc.recurring.applyDueTemplate(id, options);
        if (result.transaction.type === 'INCOME') soundManager.playCoinIn();
        else soundManager.playPaperOut();
        await loadAllData();
        const nextLevel = get().companyState?.level ?? 1;
        if (nextLevel > prevLevel) soundManager.playLevelUp();
        return result;
      },

      skipDueRecurring: async (id) => {
        const svc = requireServices();
        const res = await svc.recurring.skipDueOccurrence(id);
        soundManager.playTap();
        await loadAllData();
        return res;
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

      claimAchievement: async (achievementId) => {
        const svc = requireServices();
        const outcome = await svc.achievements.claimAchievement(achievementId);
        if (outcome.leveledUp) soundManager.playLevelUp();
        else soundManager.playCoinIn();
        await loadAllData();
        return outcome;
      },

      setStaffAccessory: async (staffId, accessory) => {
        const svc = requireServices();
        await svc.staffStats.setCustomAccessory(staffId, accessory);
        soundManager.playTap();
        await loadAllData();
      },

      triggerDailyHuddle: async () => {
        const svc = requireServices();
        const outcome = await svc.progression.rewardDailyHuddle(getTodayIsoDate());
        if (outcome.leveledUp) soundManager.playLevelUp();
        else if (outcome.awardedCoins > 0) soundManager.playCoinIn();
        else soundManager.playTap();
        await loadAllData();
        return outcome;
      },

      createDebt: async (input) => {
        const svc = requireServices();
        const created = await svc.debts.createDebt(input);
        soundManager.playStamp();
        await loadAllData();
        return created;
      },

      recordDebtRepayment: async (input) => {
        const svc = requireServices();
        const res = await svc.debts.recordRepayment(input);
        soundManager.playCoinIn();
        await loadAllData();
        return res;
      },

      removeDebt: async (id) => {
        const svc = requireServices();
        await svc.debts.deleteDebt(id);
        soundManager.playTap();
        await loadAllData();
      },

      getDebtRepayments: async (debtId) => {
        const svc = requireServices();
        return svc.debts.listRepayments(debtId);
      },

      setupPin: async (pin) => {
        const svc = requireServices();
        await svc.pin.setupPin(pin);
        const snap = await readGlobalPrefsFromDb(svc.db.driver);
        mergeGlobalPrefs({
          pinHash: snap.pinHash,
          pinSalt: snap.pinSalt,
          pinLength: snap.pinLength,
        });
        await loadAllData();
        set({ isLocked: false });
      },

      verifyAndUnlockPin: async (pin) => {
        const svc = requireServices();
        const ok = await svc.pin.verifyPin(pin);
        if (ok) {
          const snap = await readGlobalPrefsFromDb(svc.db.driver);
          const existing = requireRegistry().loadGlobalPrefs();
          if (snap.pinHash && snap.pinHash !== existing?.pinHash) {
            mergeGlobalPrefs({
              pinHash: snap.pinHash,
              pinSalt: snap.pinSalt,
              pinLength: snap.pinLength,
            });
          }
          set({ isLocked: false });
        }
        return ok;
      },

      changePin: async (oldPin, newPin) => {
        const svc = requireServices();
        await svc.pin.changePin(oldPin, newPin);
        const snap = await readGlobalPrefsFromDb(svc.db.driver);
        mergeGlobalPrefs({
          pinHash: snap.pinHash,
          pinSalt: snap.pinSalt,
          pinLength: snap.pinLength,
        });
        await loadAllData();
      },

      disablePin: async (currentPin) => {
        const svc = requireServices();
        await svc.pin.disablePin(currentPin);
        mergeGlobalPrefs({
          pinHash: null,
          pinSalt: null,
          pinLength: null,
        });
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
        const globalPrefs = requireRegistry().loadGlobalPrefs();
        if (globalPrefs) {
          await applyGlobalPrefsToDb(svc.db.driver, globalPrefs);
        }
        await loadAllData();
        return res;
      },

      exportTransactionsCsv: async () => {
        const svc = requireServices();
        return svc.backup.exportTransactionsCsv();
      },

      cleanupOrphanReceipts: async () => {
        const svc = requireServices();
        const activeUris = await listAllActiveCameraUris(svc);
        return cleanupOrphanReceiptFiles(activeUris);
      },

      switchCompany: async (companyId) => {
        if (get().isSwitchingCompany || companyId === get().activeCompanyId) return;
        const reg = requireRegistry();
        const currentReg = reg.loadRegistry();
        const target = currentReg.companies.find((c) => c.id === companyId);
        if (!target) {
          throw new Error('COMPANY_NOT_FOUND');
        }

        set({ isSwitchingCompany: true });
        loadAllInFlight = null;
        loadAllPending = false;
        try {
          if (services) {
            await services.db.close();
            services = null;
          }

          const nextReg = { ...currentReg, activeCompanyId: companyId };
          reg.saveRegistry(nextReg);

          await openCompanyConnection(target.dbName);
          set({
            companies: nextReg.companies,
            activeCompanyId: companyId,
            historyAccountId: null,
            historySearchQuery: '',
            quickAddOpen: false,
            editingTransaction: null,
            quickAddPresetDate: null,
            isLocked: false,
          });
          await loadAllData();
          soundManager.playStamp();
        } finally {
          set({ isSwitchingCompany: false });
        }
      },

      createCompany: async (input) => {
        if (get().isSwitchingCompany) {
          throw new Error('COMPANY_SWITCH_IN_PROGRESS');
        }
        const reg = requireRegistry();
        const currentReg = reg.loadRegistry();
        const { next, created } = reg.createCompanyRecord(currentReg, {
          name: input.name,
          color: input.color,
        });

        set({ isSwitchingCompany: true });
        loadAllInFlight = null;
        loadAllPending = false;
        try {
          if (services) {
            await services.db.close();
            services = null;
          }

          reg.saveRegistry(next);
          await openCompanyConnection(created.dbName, {
            initialCurrency: input.currency ?? get().settings.currency,
          });

          set({
            companies: next.companies,
            activeCompanyId: created.id,
            historyAccountId: null,
            historySearchQuery: '',
            quickAddOpen: false,
            editingTransaction: null,
            quickAddPresetDate: null,
            isLocked: false,
          });
          await loadAllData();
          soundManager.playLevelUp();
          return created;
        } finally {
          set({ isSwitchingCompany: false });
        }
      },

      updateCompany: async (companyId, input) => {
        const reg = requireRegistry();
        const currentReg = reg.loadRegistry();
        const next = reg.updateCompanyRecord(currentReg, companyId, input);
        reg.saveRegistry(next);
        soundManager.playTap();
        set({ companies: next.companies });
      },

      deleteCompany: async (companyId) => {
        if (get().isSwitchingCompany) {
          throw new Error('COMPANY_SWITCH_IN_PROGRESS');
        }
        const reg = requireRegistry();
        const currentReg = reg.loadRegistry();
        const { next, removed, nextActiveId } = reg.removeCompanyRecord(currentReg, companyId);
        const deletingActive = currentReg.activeCompanyId === companyId;

        if (!deletingActive) {
          await deleteAppDatabase(removed.dbName, {
            inMemory: inMemoryMode,
            inMemoryPool,
          });
          reg.saveRegistry(next);
          if (services) {
            const activeUris = await listAllActiveCameraUris(services);
            await cleanupOrphanReceiptFiles(activeUris).catch(() => undefined);
          }
          soundManager.playTap();
          set({ companies: next.companies });
          return;
        }

        set({ isSwitchingCompany: true });
        loadAllInFlight = null;
        loadAllPending = false;
        try {
          if (services) {
            await services.db.close();
            services = null;
          }

          await deleteAppDatabase(removed.dbName, {
            inMemory: inMemoryMode,
            inMemoryPool,
          });

          reg.saveRegistry(next);
          const nextActive = next.companies.find((c) => c.id === nextActiveId) ?? next.companies[0];
          await openCompanyConnection(nextActive.dbName);

          if (services) {
            const activeUris = await listAllActiveCameraUris(services);
            await cleanupOrphanReceiptFiles(activeUris).catch(() => undefined);
          }

          set({
            companies: next.companies,
            activeCompanyId: nextActive.id,
            historyAccountId: null,
            historySearchQuery: '',
            quickAddOpen: false,
            editingTransaction: null,
            quickAddPresetDate: null,
            isLocked: false,
          });
          await loadAllData();
          soundManager.playTap();
        } finally {
          set({ isSwitchingCompany: false });
        }
      },
    };
  });
}

export const useAppStore = createAppStore();
