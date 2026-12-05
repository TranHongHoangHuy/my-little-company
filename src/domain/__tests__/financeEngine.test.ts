import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppDatabase, type AppDatabase } from '../../db/database';
import { AccountService } from '../accountService';
import { BudgetService } from '../budgetService';
import { CompanyProgressionService } from '../companyProgressionService';
import { LedgerService } from '../ledgerService';
import { ReportService } from '../reportService';
import { SimulationBus } from '../simulationBus';
import type { OfficeJobEvent } from '../types';

describe('Phase 1 Finance Engine & Company Progression (TDD)', () => {
  let db: AppDatabase;
  let accounts: AccountService;
  let progression: CompanyProgressionService;
  let bus: SimulationBus;
  let ledger: LedgerService;
  let reports: ReportService;
  let budgets: BudgetService;

  beforeEach(async () => {
    db = await createAppDatabase({ inMemory: true });
    accounts = new AccountService(db.driver);
    progression = new CompanyProgressionService(db.driver);
    bus = new SimulationBus();
    ledger = new LedgerService(db.driver, progression, bus);
    reports = new ReportService(db.driver);
    budgets = new BudgetService(db.driver);
  });

  afterEach(async () => {
    await db.close();
  });

  it('executes PRD Section 2 full day scenario with accurate balances, report exclusion of transfers, and 3D simulation events', async () => {
    const events: OfficeJobEvent[] = [];
    const unsubscribe = bus.subscribe((evt) => events.push(evt));

    // 1. Salary +15.000.000 đ to Bank
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 15_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: '2026-12-02',
      note: 'Lương tháng 12',
    });

    // 2. Withdraw 2.000.000 đ Bank -> Cash (Internal Transfer)
    await ledger.createTransaction({
      type: 'TRANSFER',
      amount: 2_000_000,
      accountId: 'acc_bank',
      toAccountId: 'acc_cash',
      txDate: '2026-12-02',
      note: 'Rút tiền mặt ATM',
    });

    // 3. Coffee -35.000 đ Cash
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 35_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-02',
      note: 'Mua cà phê sáng',
    });

    unsubscribe();

    const summary = await accounts.getTotalSummary();
    expect(summary).toMatchObject({
      totalAssets: 14_965_000,
      cashBalance: 1_965_000,
      digitalBalance: 13_000_000,
    });

    const list = await accounts.listAccounts();
    expect(list.find((a) => a.id === 'acc_cash')?.balance).toBe(1_965_000);
    expect(list.find((a) => a.id === 'acc_bank')?.balance).toBe(13_000_000);
    expect(list.find((a) => a.id === 'acc_ewallet')?.balance).toBe(0);

    // Transfer must NOT pollute income/expense reports
    const report = await reports.getMonthlyReport('2026-12');
    expect(report.totalIncome).toBe(15_000_000);
    expect(report.totalExpense).toBe(35_000);
    expect(report.netSavings).toBe(14_965_000);
    expect(report.categoryBreakdown).toHaveLength(1);
    expect(report.categoryBreakdown[0].categoryName).toBe('Ăn uống');
    expect(report.categoryBreakdown[0].percentage).toBe(100);

    // Simulation events emitted synchronously in exact PRD order & routes
    expect(events).toHaveLength(3);
    expect(events[0]).toMatchObject({
      txType: 'INCOME',
      tier: 'LARGE',
      carryVisual: 'DIGITAL_DOC',
      route: ['RECEPTION', 'ACCOUNTING', 'TREASURY'],
      floatingText: { text: '+15.000.000 đ', tone: 'INCOME' },
    });
    expect(events[1]).toMatchObject({
      txType: 'TRANSFER',
      tier: 'LARGE',
      carryVisual: 'SUITCASE_CASH',
      route: ['TREASURY', 'VAULT'],
      floatingText: { text: 'Chuyển nội bộ 2.000.000 đ', tone: 'TRANSFER' },
    });
    expect(events[2]).toMatchObject({
      txType: 'EXPENSE',
      tier: 'SMALL',
      carryVisual: 'CASH_STACK',
      route: ['VAULT', 'EXIT'],
      floatingText: { text: '-35.000 đ', tone: 'EXPENSE' },
    });
  });

  it('recalculates balances and reports accurately after editing and deleting past transactions', async () => {
    const tx1 = await ledger.createTransaction({
      type: 'INCOME',
      amount: 10_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: '2026-11-15',
      note: 'Lương T11',
    });

    const tx2 = await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 500_000,
      categoryId: 'cat_exp_shopping',
      accountId: 'acc_bank',
      txDate: '2026-11-20',
      note: 'Mua áo khoác',
    });

    // Edit tx2: move from BANK to EWALLET, change amount to 750.000 đ, move to December
    await ledger.updateTransaction(tx2.id, {
      type: 'EXPENSE',
      amount: 750_000,
      categoryId: 'cat_exp_bills',
      accountId: 'acc_ewallet',
      txDate: '2026-12-01',
      note: 'Đóng tiền điện',
    });

    let summary = await accounts.getTotalSummary();
    expect(summary.totalAssets).toBe(9_250_000);
    expect(summary.digitalBalance).toBe(9_250_000);

    const listAfterEdit = await accounts.listAccounts();
    expect(listAfterEdit.find((a) => a.id === 'acc_bank')?.balance).toBe(10_000_000);
    expect(listAfterEdit.find((a) => a.id === 'acc_ewallet')?.balance).toBe(-750_000);

    const novReport = await reports.getMonthlyReport('2026-11');
    expect(novReport.totalExpense).toBe(0);

    const decReport = await reports.getMonthlyReport('2026-12');
    expect(decReport.totalExpense).toBe(750_000);
    expect(decReport.prevMonthExpense).toBe(0);
    expect(decReport.expenseChangePct).toBeNull();

    // Switch tx1 to EXPENSE or delete tx2
    await ledger.deleteTransaction(tx2.id);
    summary = await accounts.getTotalSummary();
    expect(summary.totalAssets).toBe(10_000_000);

    const txList = await ledger.queryTransactions({ monthKey: '2026-11' });
    expect(txList).toHaveLength(1);
    expect(txList[0].items[0].id).toBe(tx1.id);
  });

  it('supports Vietnamese accent-insensitive search, account filtering, and daily grouping', async () => {
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 45_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-02',
      note: 'Cà phê sữa đá',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 120_000,
      categoryId: 'cat_exp_transport',
      accountId: 'acc_ewallet',
      txDate: '2026-12-02',
      note: 'Đổ xăng xe máy',
    });
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 2_000_000,
      categoryId: 'cat_inc_bonus',
      accountId: 'acc_bank',
      txDate: '2026-12-01',
      note: 'Thưởng dự án',
    });

    const groups = await ledger.queryTransactions({ monthKey: '2026-12' });
    expect(groups.map((g) => g.date)).toEqual(['2026-12-02', '2026-12-01']);
    expect(groups[0].dailyExpense).toBe(165_000);
    expect(groups[1].dailyIncome).toBe(2_000_000);

    const coffeeSearch = await ledger.queryTransactions({
      monthKey: '2026-12',
      searchQuery: 'ca phe sua',
    });
    expect(coffeeSearch).toHaveLength(1);
    expect(coffeeSearch[0].items[0].note).toBe('Cà phê sữa đá');

    const gasSearch = await ledger.queryTransactions({
      monthKey: '2026-12',
      searchQuery: 'do xang',
    });
    expect(gasSearch).toHaveLength(1);
    expect(gasSearch[0].items[0].note).toBe('Đổ xăng xe máy');

    const bankOnly = await ledger.queryTransactions({
      monthKey: '2026-12',
      accountId: 'acc_bank',
    });
    expect(bankOnly).toHaveLength(1);
    expect(bankOnly[0].items[0].amount).toBe(2_000_000);
  });

  it('tracks monthly category budgets with SAFE (<80%), WARNING (80%-100%), and EXCEEDED (>100%) thresholds', async () => {
    await budgets.upsertBudget('cat_exp_food', '2026-12', 1_000_000);

    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 790_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-02',
      note: 'Ăn uống tuần 1',
    });
    let list = await budgets.getMonthlyBudgets('2026-12');
    expect(list[0].status).toBe('SAFE');

    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 10_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-03',
      note: 'Nước ép',
    });
    list = await budgets.getMonthlyBudgets('2026-12');
    expect(list[0].spentAmount).toBe(800_000);
    expect(list[0].status).toBe('WARNING');

    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 210_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-04',
      note: 'Liên hoan',
    });
    list = await budgets.getMonthlyBudgets('2026-12');
    expect(list[0].spentAmount).toBe(1_010_000);
    expect(list[0].status).toBe('EXCEEDED');

    await budgets.deleteBudget('cat_exp_food', '2026-12');
    list = await budgets.getMonthlyBudgets('2026-12');
    expect(list).toHaveLength(0);
  });

  it('computes month-over-month expense change percentage accurately', async () => {
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 1_000_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-11-10',
      note: 'Tháng 11',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 750_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-10',
      note: 'Tháng 12',
    });

    const decReport = await reports.getMonthlyReport('2026-12');
    expect(decReport.prevMonthExpense).toBe(1_000_000);
    expect(decReport.expenseChangePct).toBe(-25);

    const janReport = await reports.getMonthlyReport('2026-01');
    expect(janReport.expenseChangePct).toBe(0);
  });

  it('enforces anti-spam daily reward cap (5/day) and zero punishment after multi-day absence', async () => {
    // 5 transactions on 2026-12-01 -> all rewarded (+15 XP, +10 Xu each, plus day-1 streak = 75 XP, 150 Coins)
    for (let i = 0; i < 5; i++) {
      const outcome = await progression.rewardTransactionRecorded('2026-12-01');
      expect(outcome.dailyCapReached).toBe(false);
      expect(outcome.awardedXp).toBe(15);
      expect(outcome.awardedCoins).toBe(10);
    }

    // 6th transaction on the same day -> capped!
    const capped = await progression.rewardTransactionRecorded('2026-12-01');
    expect(capped.dailyCapReached).toBe(true);
    expect(capped.awardedXp).toBe(0);
    expect(capped.awardedCoins).toBe(0);

    // Consecutive day (2026-12-02) -> streak increments & awards streak bonus
    const day2 = await progression.rewardTransactionRecorded('2026-12-02');
    expect(day2.streakBonusAwarded).toBe(true);
    expect(day2.awardedXp).toBe(25); // 15 + 10 streak bonus
    expect(day2.awardedCoins).toBe(15); // 10 + 5 streak bonus

    const stateBeforeGap = await progression.getState();
    expect(stateBeforeGap.streakDays).toBe(2);
    expect(stateBeforeGap.xp).toBe(100);
    expect(stateBeforeGap.coins).toBe(165);

    // 5 days absent -> 2026-12-08: streak resets to 1 with ZERO deduction of XP/Coins/Level
    const afterGap = await progression.rewardTransactionRecorded('2026-12-08');
    expect(afterGap.streakBonusAwarded).toBe(false);
    const stateAfterGap = await progression.getState();
    expect(stateAfterGap.streakDays).toBe(1);
    expect(stateAfterGap.xp).toBe(115);
    expect(stateAfterGap.coins).toBe(175);
    expect(stateAfterGap.level).toBe(1);

    // Monthly report reward once per month (+25 XP, +20 Xu) -> crosses 150 XP -> Level 2!
    // Add 1 more tx (+15 XP) so 115 + 15 + 25 = 155 XP
    await progression.rewardTransactionRecorded('2026-12-08');
    const reportReward1 = await progression.rewardMonthlyReportView('2026-12');
    expect(reportReward1.awardedXp).toBe(25);
    expect(reportReward1.awardedCoins).toBe(20);
    expect(reportReward1.leveledUp).toBe(true);
    expect(reportReward1.newLevel).toBe(2);

    const reportReward2 = await progression.rewardMonthlyReportView('2026-12');
    expect(reportReward2.awardedXp).toBe(0);
    expect(reportReward2.awardedCoins).toBe(0);
  });

  it('manages custom accounts, initial balances, and archiving', async () => {
    const created = await accounts.createAccount({
      name: 'Ví MoMo',
      type: 'EWALLET',
      initialBalance: 500_000,
    });
    expect(created.balance).toBe(500_000);

    await accounts.updateAccount(created.id, { initialBalance: 800_000 });
    let summary = await accounts.getTotalSummary();
    expect(summary.totalAssets).toBe(800_000);

    await accounts.archiveAccount(created.id, true);
    const activeOnly = await accounts.listAccounts(false);
    expect(activeOnly.some((a) => a.id === created.id)).toBe(false);
    summary = await accounts.getTotalSummary();
    expect(summary.totalAssets).toBe(0);
  });

  it('rejects invalid transaction inputs strictly', async () => {
    await expect(
      ledger.createTransaction({
        type: 'EXPENSE',
        amount: 12.5,
        categoryId: 'cat_exp_food',
        accountId: 'acc_cash',
        txDate: '2026-12-02',
      })
    ).rejects.toThrow();

    await expect(
      ledger.createTransaction({
        type: 'EXPENSE',
        amount: 0,
        categoryId: 'cat_exp_food',
        accountId: 'acc_cash',
        txDate: '2026-12-02',
      })
    ).rejects.toThrow();

    await expect(
      ledger.createTransaction({
        type: 'EXPENSE',
        amount: 50_000,
        categoryId: 'cat_exp_food',
        accountId: 'acc_cash',
        txDate: '2026-02-29',
      })
    ).rejects.toThrow();

    await expect(
      ledger.createTransaction({
        type: 'TRANSFER',
        amount: 100_000,
        accountId: 'acc_cash',
        toAccountId: 'acc_cash',
        txDate: '2026-12-02',
      })
    ).rejects.toThrow();

    await expect(
      ledger.createTransaction({
        type: 'EXPENSE',
        amount: 50_000,
        categoryId: 'cat_inc_salary',
        accountId: 'acc_cash',
        txDate: '2026-12-02',
      })
    ).rejects.toThrow();
  });
});
