import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppDatabase, type AppDatabase } from '../../db/database';
import { AccountService } from '../accountService';
import { BudgetService, resolveBudgetStatus } from '../budgetService';
import { CompanyProgressionService } from '../companyProgressionService';
import { LedgerService } from '../ledgerService';
import { ReportService } from '../reportService';

describe('ReportService, BudgetService, and AccountService edge cases', () => {
  let db: AppDatabase;
  let accounts: AccountService;
  let ledger: LedgerService;
  let reports: ReportService;
  let budgets: BudgetService;

  beforeEach(async () => {
    db = await createAppDatabase({ inMemory: true });
    accounts = new AccountService(db.driver);
    ledger = new LedgerService(db.driver, new CompanyProgressionService(db.driver));
    reports = new ReportService(db.driver);
    budgets = new BudgetService(db.driver);
  });

  afterEach(async () => {
    await db.close();
  });

  it('sorts monthly expense breakdown from highest to lowest with accurate percentages', async () => {
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 100_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-01',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 300_000,
      categoryId: 'cat_exp_shopping',
      accountId: 'acc_bank',
      txDate: '2026-12-02',
    });

    const report = await reports.getMonthlyReport('2026-12');
    expect(report.totalExpense).toBe(400_000);
    expect(report.categoryBreakdown.map((b) => b.categoryId)).toEqual([
      'cat_exp_shopping',
      'cat_exp_food',
    ]);
    expect(report.categoryBreakdown[0].percentage).toBe(75);
    expect(report.categoryBreakdown[1].percentage).toBe(25);
  });

  it('handles large integer VND amounts without float precision drift', async () => {
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 1_250_000_000,
      categoryId: 'cat_inc_business',
      accountId: 'acc_bank',
      txDate: '2026-12-01',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 123_456_789,
      categoryId: 'cat_exp_housing',
      accountId: 'acc_bank',
      txDate: '2026-12-02',
    });

    const summary = await accounts.getTotalSummary();
    expect(summary.totalAssets).toBe(1_126_543_211);
  });

  it('rejects setting a budget on an INCOME category or non-positive amount', async () => {
    await expect(budgets.upsertBudget('cat_inc_salary', '2026-12', 1_000_000)).rejects.toThrow();
    await expect(budgets.upsertBudget('cat_exp_food', '2026-12', 0)).rejects.toThrow();
    await expect(budgets.upsertBudget('cat_exp_food', '2026-12', -500)).rejects.toThrow();
  });

  it('updates an existing budget limit cleanly via upsert', async () => {
    await budgets.upsertBudget('cat_exp_food', '2026-12', 1_000_000);
    await budgets.upsertBudget('cat_exp_food', '2026-12', 2_000_000);

    const list = await budgets.getMonthlyBudgets('2026-12');
    expect(list).toHaveLength(1);
    expect(list[0].limitAmount).toBe(2_000_000);
  });

  it('resolves exact budget boundary ratios (0.799 SAFE, 0.8 WARNING, 1.0 WARNING, 1.001 EXCEEDED)', () => {
    expect(resolveBudgetStatus(0.799)).toBe('SAFE');
    expect(resolveBudgetStatus(0.8)).toBe('WARNING');
    expect(resolveBudgetStatus(1.0)).toBe('WARNING');
    expect(resolveBudgetStatus(1.001)).toBe('EXCEEDED');
  });

  it('validates account creation and update constraints', async () => {
    await expect(accounts.createAccount({ name: '   ', type: 'CASH' })).rejects.toThrow();
    await expect(
      accounts.createAccount({ name: 'Test', type: 'CASH', initialBalance: 10.5 })
    ).rejects.toThrow();
    await expect(accounts.archiveAccount('nonexistent', true)).rejects.toThrow();
  });
});
