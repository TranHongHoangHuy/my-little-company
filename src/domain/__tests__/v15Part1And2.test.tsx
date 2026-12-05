// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  applyKeypadAction,
  createInitialKeypadState,
  getEffectiveAmount,
  getExpressionPreview,
  hasPendingOperator,
} from '../../components/quick-add/amountKeypadEngine';
import { QuickAddSheet } from '../../components/quick-add/QuickAddSheet';
import { createAppDatabase, type AppDatabase } from '../../db/database';
import { LATEST_SCHEMA_VERSION } from '../../db/migrations';
import { useAppStore } from '../../store/useAppStore';
import { AccountService } from '../accountService';
import { BACKUP_SCHEMA_VERSION, BackupService } from '../backupService';
import { BudgetService } from '../budgetService';
import { CfoInsightService } from '../cfoInsightService';
import { CompanyProgressionService } from '../companyProgressionService';
import { DebtService } from '../debtService';
import { getTodayIsoDate } from '../formatters';
import { LedgerService } from '../ledgerService';
import { ReportService } from '../reportService';
import { SimulationBus } from '../simulationBus';

describe('v1.5 Part 1 — SQLite v3, Levels 6-7, DebtService, CfoInsightService & Backup v3', () => {
  let db: AppDatabase;
  let accounts: AccountService;
  let progression: CompanyProgressionService;
  let bus: SimulationBus;
  let ledger: LedgerService;
  let debts: DebtService;
  let cfo: CfoInsightService;
  let reports: ReportService;
  let budgets: BudgetService;
  let backup: BackupService;

  beforeEach(async () => {
    db = await createAppDatabase({ inMemory: true });
    accounts = new AccountService(db.driver);
    progression = new CompanyProgressionService(db.driver);
    bus = new SimulationBus();
    ledger = new LedgerService(db.driver, progression, bus);
    debts = new DebtService(db.driver, progression, bus);
    cfo = new CfoInsightService(db.driver, accounts);
    reports = new ReportService(db.driver);
    budgets = new BudgetService(db.driver);
    backup = new BackupService(db.driver);
  });

  afterEach(async () => {
    await db.close();
  });

  it('migrates cleanly to schema v3, supports Levels 6-7 & once-per-day rewardDailyHuddle', async () => {
    const migRows = await db.driver.query<{ version: number }>(
      'SELECT MAX(version) AS version FROM schema_migrations'
    );
    expect(Number(migRows[0]?.version)).toBe(LATEST_SCHEMA_VERSION);
    expect(LATEST_SCHEMA_VERSION).toBe(3);

    await progression.grantBonusReward(4100, 200);
    const state = await progression.getState();
    expect(state.level).toBe(7);
    expect(state.levelTitle).toBe('Financial Empire');
    expect(state.nextLevelXp).toBeNull();

    const firstHuddle = await progression.rewardDailyHuddle('2026-12-05');
    expect(firstHuddle.awardedXp).toBe(20);
    expect(firstHuddle.awardedCoins).toBe(25);
    expect(firstHuddle.dailyCapReached).toBe(false);

    const secondHuddleSameDay = await progression.rewardDailyHuddle('2026-12-05');
    expect(secondHuddleSameDay.awardedXp).toBe(0);
    expect(secondHuddleSameDay.dailyCapReached).toBe(true);
  });

  it('tracks LEND & BORROW debts accurately without distorting monthly expenses and restores via Backup v3', async () => {
    await accounts.updateAccount('acc_bank', { initialBalance: 10_000_000 });

    // Lend 2.000.000 đ -> Bank balance drops to 8.000.000 đ, Net Worth stays 10.000.000 đ
    const lend = await debts.createDebt({
      type: 'LEND',
      personName: 'Anh Nam',
      principalAmount: 2_000_000,
      accountId: 'acc_bank',
      openedDate: '2026-12-01',
      dueDate: '2026-12-10',
      note: 'Cho mượn tạm',
    });
    expect(lend.remainingAmount).toBe(2_000_000);

    let bank = await accounts.getAccountById('acc_bank');
    expect(bank?.balance).toBe(8_000_000);

    let summary = await accounts.getTotalSummary();
    expect(summary.totalReceivable).toBe(2_000_000);
    expect(summary.totalPayable).toBe(0);
    expect(summary.netWorth).toBe(10_000_000);

    // Monthly report must NOT count LEND as expense
    const report = await reports.getMonthlyReport('2026-12');
    expect(report.totalExpense).toBe(0);

    // Partial collection 500.000 đ -> Bank becomes 8.500.000 đ
    const part1 = await debts.recordRepayment({
      debtId: lend.id,
      amount: 500_000,
      repayDate: '2026-12-03',
    });
    expect(part1.justSettled).toBe(false);
    expect(part1.debt.remainingAmount).toBe(1_500_000);

    bank = await accounts.getAccountById('acc_bank');
    expect(bank?.balance).toBe(8_500_000);

    // Borrow 1.000.000 đ into Cash -> Cash increases to 1.000.000 đ, Net Worth still 10.000.000 đ
    const borrow = await debts.createDebt({
      type: 'BORROW',
      personName: 'Chị Hoa',
      principalAmount: 1_000_000,
      accountId: 'acc_cash',
      openedDate: '2026-12-04',
    });

    summary = await accounts.getTotalSummary();
    expect(summary.totalAssets).toBe(9_500_000);
    expect(summary.totalReceivable).toBe(1_500_000);
    expect(summary.totalPayable).toBe(1_000_000);
    expect(summary.netWorth).toBe(10_000_000);

    // Full settlement of LEND awards bonus XP & Coins
    const settle = await debts.recordRepayment({
      debtId: lend.id,
      amount: 1_500_000,
      repayDate: '2026-12-05',
    });
    expect(settle.justSettled).toBe(true);
    expect(settle.reward?.awardedCoins).toBe(20);
    expect((await accounts.getAccountById('acc_bank'))?.balance).toBe(10_000_000);

    // Export Backup v3 -> restore cleanly on fresh DB & also verify v2 payload backwards compatibility
    const jsonV3 = await backup.exportBackupJson();
    const parsedV3 = JSON.parse(jsonV3);
    expect(parsedV3.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);
    expect(parsedV3.debts).toHaveLength(2);
    expect(parsedV3.debtRepayments).toHaveLength(2);

    const db2 = await createAppDatabase({ inMemory: true });
    try {
      const backup2 = new BackupService(db2.driver);
      const debts2 = new DebtService(db2.driver);
      await backup2.restoreBackupJson(jsonV3);

      const restoredBorrow = await debts2.getDebtById(borrow.id);
      expect(restoredBorrow?.principalAmount).toBe(1_000_000);
      expect((await debts2.listRepayments(lend.id))).toHaveLength(2);

      // Legacy v2 backup without debts still restores cleanly
      const legacyV2 = { ...parsedV3, schemaVersion: 2 };
      delete legacyV2.debts;
      delete legacyV2.debtRepayments;
      await backup2.restoreBackupJson(JSON.stringify(legacyV2));
      expect(await debts2.listDebts()).toHaveLength(0);
    } finally {
      await db2.close();
    }
  });

  it('computes safeToSpendToday, detects spikingCategories, and prioritizes user note history', async () => {
    await budgets.upsertBudget('cat_exp_food', '2026-12', 3_100_000);

    // Previous month food expense: 1.000.000 đ
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 1_000_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-11-15',
      note: 'Bún bò Huế',
    });

    // Current month food expense: 2.100.000 đ (+110% spike!), frequent custom note
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 1_000_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-01',
      note: 'Cơm văn phòng',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 1_100_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-02',
      note: 'Cơm văn phòng',
    });

    // Check remainingDays & safeToSpendToday on 2026-12-22 (10 days left: Dec 22..31)
    const insight = await cfo.getMonthlyInsight('2026-12', '2026-12-22');
    expect(insight.remainingDays).toBe(10);
    expect(insight.discretionaryPoolRemaining).toBe(1_000_000);
    expect(insight.safeToSpendToday).toBe(100_000);
    expect(insight.spikingCategories[0]?.categoryId).toBe('cat_exp_food');
    expect(insight.spikingCategories[0]?.increasePct).toBe(110);

    const suggestions = await cfo.getNoteSuggestions('cat_exp_food', 6);
    expect(suggestions[0]).toBe('Cơm văn phòng');
    expect(suggestions).toContain('Bún bò Huế');
    expect(suggestions.length).toBeLessThanOrEqual(6);
  });
});

describe('v1.5 Part 2 — QuickAdd 2.0 4x4 Calculator Keypad & Ergonomic Sheet (jsdom)', () => {
  beforeEach(async () => {
    await useAppStore.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    cleanup();
    await useAppStore.getState().closeAppDb();
  });

  it('evaluates +, -, 000, quick chips, and backspace cancellation cleanly in amountKeypadEngine', () => {
    let s = createInitialKeypadState(0);
    s = applyKeypadAction(s, { type: 'DIGIT', digit: '4' });
    s = applyKeypadAction(s, { type: 'DIGIT', digit: '5' });
    s = applyKeypadAction(s, { type: 'TRIPLE_ZERO' });
    expect(getEffectiveAmount(s)).toBe(45_000);

    s = applyKeypadAction(s, { type: 'OPERATOR', operator: '+' });
    expect(hasPendingOperator(s)).toBe(true);
    expect(getExpressionPreview(s)).toBe('45.000 +');

    s = applyKeypadAction(s, { type: 'DIGIT', digit: '2' });
    s = applyKeypadAction(s, { type: 'DIGIT', digit: '5' });
    s = applyKeypadAction(s, { type: 'TRIPLE_ZERO' });
    expect(getEffectiveAmount(s)).toBe(70_000);

    s = applyKeypadAction(s, { type: 'EVALUATE' });
    expect(hasPendingOperator(s)).toBe(false);
    expect(getEffectiveAmount(s)).toBe(70_000);

    // Subtract down to 50.000 đ, then cancel pending operator with BACKSPACE
    s = applyKeypadAction(s, { type: 'OPERATOR', operator: '-' });
    s = applyKeypadAction(s, { type: 'BACKSPACE' });
    expect(hasPendingOperator(s)).toBe(false);
    expect(getEffectiveAmount(s)).toBe(70_000);
  });

  it('renders fixed 4x4 numpad, computes 45.000 + 25.000 = 70.000, applies note chip and saves', async () => {
    useAppStore.getState().openQuickAdd(null, getTodayIsoDate());
    render(<QuickAddSheet />);

    // Initial Save button is labeled "Lưu" (not "H.tất")
    expect(screen.getByRole('button', { name: 'Lưu' })).toBeInTheDocument();
    expect(screen.queryByText('H.tất')).not.toBeInTheDocument();

    // Tap 4, 5, 000 -> "+" -> "Lưu" switches to "="
    fireEvent.click(screen.getByRole('button', { name: '4' }));
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: '000' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cộng' }));

    const evalBtn = screen.getByRole('button', { name: 'Tính kết quả' });
    expect(evalBtn).toHaveTextContent('=');

    fireEvent.click(screen.getByRole('button', { name: '2' }));
    fireEvent.click(screen.getByRole('button', { name: '5' }));
    fireEvent.click(screen.getByRole('button', { name: '000' }));

    expect(screen.getByTestId('keypad-expression-preview')).toHaveTextContent('45.000 + 25.000 = 70.000 đ');

    // Evaluate "=" -> switches back to "Lưu"
    fireEvent.click(evalBtn);
    const saveBtn = screen.getByRole('button', { name: 'Lưu' });
    expect(saveBtn).toBeInTheDocument();

    // Pick 1-tap note suggestion chip ("Cà phê" default for cat_exp_food)
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Cà phê' })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cà phê' }));

    // Save transaction
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(useAppStore.getState().quickAddOpen).toBe(false);
    });
    expect(useAppStore.getState().totalSummary.totalAssets).toBe(-70_000);
    expect(useAppStore.getState().historyGroups[0]?.items[0]?.note).toBe('Cà phê');
  });
});
