import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppDatabase, type AppDatabase } from '../../db/database';
import { LATEST_SCHEMA_VERSION } from '../../db/migrations';
import { createAppStore } from '../../store/useAppStore';
import { AccountService } from '../accountService';
import { BackupService } from '../backupService';
import { BudgetService } from '../budgetService';
import { CategoryService } from '../categoryService';
import { CompanyProgressionService } from '../companyProgressionService';
import { getTodayIsoDate } from '../formatters';
import { LedgerService } from '../ledgerService';
import { computeNextRecurringDate, RecurringService } from '../recurringService';
import { ReportService } from '../reportService';
import { GOAL_COMPLETE_COINS, GOAL_COMPLETE_XP, SavingGoalService } from '../savingGoalService';
import { SimulationBus } from '../simulationBus';

describe('v1.3 Part 1 & Part 2: SQLite v2, Categories, Saving Goals, Recurring, Trends & CEO Card', () => {
  let db: AppDatabase;
  let accounts: AccountService;
  let categories: CategoryService;
  let progression: CompanyProgressionService;
  let bus: SimulationBus;
  let goals: SavingGoalService;
  let ledger: LedgerService;
  let recurring: RecurringService;
  let reports: ReportService;
  let budgets: BudgetService;
  let backup: BackupService;

  beforeEach(async () => {
    db = await createAppDatabase({ inMemory: true });
    accounts = new AccountService(db.driver);
    categories = new CategoryService(db.driver);
    progression = new CompanyProgressionService(db.driver);
    bus = new SimulationBus();
    goals = new SavingGoalService(db.driver, accounts, progression, bus);
    ledger = new LedgerService(db.driver, progression, bus);
    recurring = new RecurringService(db.driver, ledger);
    reports = new ReportService(db.driver);
    budgets = new BudgetService(db.driver);
    backup = new BackupService(db.driver);
  });

  afterEach(async () => {
    await db.close();
  });

  it('migrates cleanly to schema v2 with v1.3 tables and supports custom categories CRUD & archive guards', async () => {
    const migRows = await db.driver.query<{ version: number }>(
      'SELECT MAX(version) AS version FROM schema_migrations'
    );
    expect(Number(migRows[0]?.version)).toBe(LATEST_SCHEMA_VERSION);
    expect(LATEST_SCHEMA_VERSION).toBe(2);

    const created = await categories.createCategory({
      name: 'Thú cưng',
      type: 'EXPENSE',
      icon: 'heart-pulse',
      color: '#EC4899',
    });
    expect(created.isDefault).toBe(false);
    expect(created.isArchived).toBe(false);

    // Reject duplicate name within same type
    await expect(
      categories.createCategory({ name: 'thú cưng', type: 'EXPENSE' })
    ).rejects.toThrow();

    const updated = await categories.updateCategory(created.id, {
      name: 'Boss Mèo',
      color: '#8B5CF6',
    });
    expect(updated.name).toBe('Boss Mèo');
    expect(updated.color).toBe('#8B5CF6');

    await categories.archiveCategory(created.id, true);
    const activeExp = await categories.listCategories({ type: 'EXPENSE' });
    expect(activeExp.some((c) => c.id === created.id)).toBe(false);

    // Guard against archiving every active category in a type
    const incCats = await categories.listCategories({ type: 'INCOME' });
    for (let i = 0; i < incCats.length - 1; i++) {
      await categories.archiveCategory(incCats[i].id, true);
    }
    await expect(
      categories.archiveCategory(incCats[incCats.length - 1].id, true)
    ).rejects.toThrow();
  });

  it('allocates to Saving Goals without distorting total assets or monthly reports and prevents reward farming', async () => {
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 10_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: '2026-12-01',
      note: 'Lương',
    });

    const goal = await goals.createGoal({
      name: 'Mua Laptop',
      targetAmount: 5_000_000,
      accountId: 'acc_bank',
      icon: 'landmark',
      color: '#2563EB',
    });

    // Cannot allocate beyond availableBalance
    await expect(goals.allocateToGoal(goal.id, 12_000_000)).rejects.toThrow();

    const emitted: string[] = [];
    bus.subscribe((evt) => emitted.push(evt.floatingText.text));

    const beforeState = await progression.getState();
    const step1 = await goals.allocateToGoal(goal.id, 3_000_000);
    expect(step1.justCompleted).toBe(false);
    expect(step1.goal.progressPct).toBe(60);

    const bankAcc = (await accounts.getAccountById('acc_bank'))!;
    expect(bankAcc.balance).toBe(10_000_000);
    expect(bankAcc.allocatedGoalAmount).toBe(3_000_000);
    expect(bankAcc.availableBalance).toBe(7_000_000);
    expect((await accounts.getTotalSummary()).totalAssets).toBe(10_000_000);

    const monthReport = await reports.getMonthlyReport('2026-12');
    expect(monthReport.totalIncome).toBe(10_000_000);
    expect(monthReport.totalExpense).toBe(0);

    // Complete 100% -> grants XP & Coins once
    const step2 = await goals.allocateToGoal(goal.id, 2_000_000);
    expect(step2.justCompleted).toBe(true);
    expect(step2.goal.completed).toBe(true);
    expect(step2.reward?.awardedXp).toBe(GOAL_COMPLETE_XP);
    expect(step2.reward?.awardedCoins).toBe(GOAL_COMPLETE_COINS);
    expect(emitted.some((t) => t.includes('100%'))).toBe(true);

    const afterCompleteState = await progression.getState();
    expect(afterCompleteState.xp).toBe(beforeState.xp + GOAL_COMPLETE_XP);
    expect(afterCompleteState.coins).toBe(beforeState.coins + GOAL_COMPLETE_COINS);

    // Withdraw and re-allocate must NOT farm bonus rewards again
    await goals.withdrawFromGoal(goal.id, 1_000_000);
    const step3 = await goals.allocateToGoal(goal.id, 1_000_000);
    expect(step3.justCompleted).toBe(false);
    expect(step3.reward).toBeNull();
    expect((await progression.getState()).coins).toBe(afterCompleteState.coins);

    // Delete goal releases availableBalance
    await goals.archiveOrDeleteGoal(goal.id);
    const freedAcc = (await accounts.getAccountById('acc_bank'))!;
    expect(freedAcc.availableBalance).toBe(10_000_000);
  });

  it('calculates month-end anchored recurring dates and supports 1-tap apply, skip, and auto-apply catch-up', async () => {
    expect(computeNextRecurringDate('2026-01-31', 'MONTHLY', 31)).toBe('2026-02-28');
    expect(computeNextRecurringDate('2026-02-28', 'MONTHLY', 31)).toBe('2026-03-31');
    expect(computeNextRecurringDate('2026-12-01', 'WEEKLY', null)).toBe('2026-12-08');

    const rentTpl = await recurring.createTemplate({
      title: 'Tiền thuê nhà',
      type: 'EXPENSE',
      amount: 4_500_000,
      categoryId: 'cat_exp_housing',
      accountId: 'acc_bank',
      frequency: 'MONTHLY',
      startDate: '2026-12-01',
      autoApply: false,
    });

    const dueList = await recurring.listDueTemplates('2026-12-03');
    expect(dueList.map((r) => r.id)).toContain(rentTpl.id);

    const applied = await recurring.applyDueTemplate(rentTpl.id);
    expect(applied.transaction.amount).toBe(4_500_000);
    expect(applied.nextDueDate).toBe('2027-01-01');

    const skipped = await recurring.skipDueOccurrence(rentTpl.id);
    expect(skipped.nextDueDate).toBe('2027-02-01');

    // Auto-apply template with 2 overdue weekly occurrences
    const gymTpl = await recurring.createTemplate({
      title: 'Học phí thể thao',
      type: 'EXPENSE',
      amount: 200_000,
      categoryId: 'cat_exp_health',
      accountId: 'acc_cash',
      frequency: 'WEEKLY',
      startDate: '2026-11-20',
      autoApply: true,
    });

    const autoTxs = await recurring.processAutoApplyDue('2026-12-03');
    expect(autoTxs.map((t) => t.txDate)).toEqual(['2026-11-20', '2026-11-27']);
    const reloaded = (await recurring.getTemplateById(gymTpl.id))!;
    expect(reloaded.nextDueDate).toBe('2026-12-04');
  });

  it('builds 6-month trend ignoring transfers and computes accurate CEO Report Card grades', async () => {
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 20_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: '2026-10-05',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 8_000_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_bank',
      txDate: '2026-10-12',
    });
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 22_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: '2026-12-05',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 6_000_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-10',
    });
    // Transfer must NOT affect trend or CEO income/expense
    await ledger.createTransaction({
      type: 'TRANSFER',
      amount: 5_000_000,
      accountId: 'acc_bank',
      toAccountId: 'acc_cash',
      txDate: '2026-12-11',
    });
    await budgets.upsertBudget('cat_exp_food', '2026-12', 10_000_000);

    const trend = await reports.getSixMonthTrend('2026-12', 6);
    expect(trend).toHaveLength(6);
    expect(trend.map((p) => p.monthKey)).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ]);
    expect(trend[3].netSavings).toBe(12_000_000);
    expect(trend[5].totalIncome).toBe(22_000_000);
    expect(trend[5].totalExpense).toBe(6_000_000);
    expect(trend[5].savingsRatePct).toBe(72.7);

    const ceoDec = await reports.getCeoReportCard('2026-12');
    expect(ceoDec.grade).toBe('S');
    expect(ceoDec.score).toBeGreaterThanOrEqual(85);
    expect(ceoDec.budgetsWithinLimit).toBe(1);

    const ceoEmpty = await reports.getCeoReportCard('2026-07');
    expect(ceoEmpty.grade).toBe('B');
    expect(ceoEmpty.txCount).toBe(0);
  });

  it('exports & restores v2 backups cleanly AND stays backward-compatible with legacy v1 backups', async () => {
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 12_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: '2026-12-01',
    });
    const customCat = await categories.createCategory({
      name: 'Tài liệu',
      type: 'EXPENSE',
    });
    const goal = await goals.createGoal({
      name: 'Quỹ khẩn cấp',
      targetAmount: 10_000_000,
      accountId: 'acc_bank',
      initialAmount: 2_000_000,
    });
    const tpl = await recurring.createTemplate({
      title: 'Internet',
      type: 'EXPENSE',
      amount: 250_000,
      categoryId: customCat.id,
      accountId: 'acc_bank',
      frequency: 'MONTHLY',
      startDate: '2026-12-15',
    });

    const v2Json = await backup.exportBackupJson();
    const parsedV2 = JSON.parse(v2Json);
    expect(parsedV2.schemaVersion).toBe(2);
    expect(parsedV2.savingGoals).toHaveLength(1);
    expect(parsedV2.recurringTemplates).toHaveLength(1);

    const db2 = await createAppDatabase({ inMemory: true });
    try {
      const backup2 = new BackupService(db2.driver);
      const goals2 = new SavingGoalService(
        db2.driver,
        new AccountService(db2.driver),
        new CompanyProgressionService(db2.driver)
      );
      const rec2 = new RecurringService(
        db2.driver,
        new LedgerService(db2.driver, new CompanyProgressionService(db2.driver))
      );

      await backup2.restoreBackupJson(v2Json);
      expect((await goals2.getGoalById(goal.id))?.currentAmount).toBe(2_000_000);
      expect((await rec2.getTemplateById(tpl.id))?.title).toBe('Internet');

      // Legacy schemaVersion 1 payload (no savingGoals / recurringTemplates)
      const legacyV1Payload = { ...parsedV2, schemaVersion: 1 };
      delete legacyV1Payload.savingGoals;
      delete legacyV1Payload.recurringTemplates;
      delete legacyV1Payload.achievementsUnlocked;
      delete legacyV1Payload.staffStats;
      await backup2.restoreBackupJson(JSON.stringify(legacyV1Payload));
      expect(await goals2.listGoals()).toHaveLength(0);
      expect(await rec2.listTemplates()).toHaveLength(0);
    } finally {
      await db2.close();
    }
  });

  it('wires v1.3 services through useAppStore including startup auto-apply and saving goal actions', async () => {
    const store = createAppStore();
    await store.getState().initApp({ inMemory: true });
    try {
      const today = getTodayIsoDate();
      await store.getState().saveTransaction({
        type: 'INCOME',
        amount: 8_000_000,
        categoryId: 'cat_inc_salary',
        accountId: 'acc_bank',
        txDate: today,
      });

      const createdGoal = await store.getState().createSavingGoal({
        name: 'Du lịch Đà Nẵng',
        targetAmount: 4_000_000,
        accountId: 'acc_bank',
      });
      await store.getState().allocateToSavingGoal(createdGoal.id, 1_500_000);
      expect(store.getState().savingGoals[0].currentAmount).toBe(1_500_000);
      expect(store.getState().sixMonthTrend).toHaveLength(6);
      expect(store.getState().ceoReportCard?.totalSavedInGoals).toBe(1_500_000);

      const dueTpl = await store.getState().createRecurringTemplate({
        title: 'Gửi xe tháng',
        type: 'EXPENSE',
        amount: 120_000,
        categoryId: 'cat_exp_transport',
        accountId: 'acc_cash',
        frequency: 'MONTHLY',
        startDate: today,
      });
      expect(store.getState().dueRecurringTemplates.some((r) => r.id === dueTpl.id)).toBe(true);

      await store.getState().applyDueRecurring(dueTpl.id);
      expect(store.getState().dueRecurringTemplates.some((r) => r.id === dueTpl.id)).toBe(false);
    } finally {
      await store.getState().closeAppDb();
    }
  });
});
