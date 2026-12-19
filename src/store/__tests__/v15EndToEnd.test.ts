import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SqlJsDriver } from '../../db/drivers/sqlJsDriver';
import { BACKUP_SCHEMA_VERSION } from '../../domain/backupService';
import { CompanyProgressionService } from '../../domain/companyProgressionService';
import { getTodayIsoDate } from '../../domain/formatters';
import { createAppStore } from '../useAppStore';

describe('v1.5 End-to-End Integration Flow', () => {
  const storesToClose: Array<ReturnType<typeof createAppStore>> = [];
  const today = getTodayIsoDate();

  beforeEach(() => {
    storesToClose.length = 0;
  });

  afterEach(async () => {
    for (const st of storesToClose) {
      if (st.getState().isReady) {
        await st.getState().closeAppDb();
      }
    }
  });

  it('executes full v1.5 user journey (CFO, Debts, Huddle, Level 7, Shop & Backup v3) and restores cleanly', async () => {
    const driver = await SqlJsDriver.create({ inMemory: true });
    const store = createAppStore();
    storesToClose.push(store);
    await store.getState().initApp({ driverOverride: driver });
    expect(store.getState().isReady).toBe(true);

    // 1. Income (spawns CLIENT visitor) & Expense -> CFO safeToSpendToday calculated
    const emittedJobs: Array<{ visitorKind?: string }> = [];
    const unsub = store.getState().subscribeSimulationJobs((j) => emittedJobs.push(j));
    await store.getState().saveTransaction({
      type: 'INCOME',
      amount: 25_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: today,
      note: 'Lương v1.5',
    });
    await store.getState().saveTransaction({
      type: 'EXPENSE',
      amount: 500_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_bank',
      txDate: today,
      note: 'Liên hoan team',
    });
    unsub();

    let state = store.getState();
    expect(emittedJobs.some((j) => j.visitorKind === 'CLIENT')).toBe(true);
    expect(state.cfoInsight).not.toBeNull();
    expect(state.cfoInsight!.safeToSpendToday).toBeGreaterThan(0);

    // 2. Lend & settle a Debt -> updates Net Worth & does not distort monthly expense report
    const debt = await state.createDebt({
      type: 'LEND',
      personName: 'Anh Nam',
      principalAmount: 3_000_000,
      accountId: 'acc_bank',
      openedDate: today,
    });
    state = store.getState();
    expect(state.totalSummary.cashBalance + state.totalSummary.digitalBalance).toBe(21_500_000);
    expect(state.totalSummary.totalReceivable).toBe(3_000_000);
    expect(state.totalSummary.netWorth).toBe(24_500_000);

    const settled = await state.recordDebtRepayment({
      debtId: debt.id,
      amount: 3_000_000,
      accountId: 'acc_bank',
      repayDate: today,
    });
    expect(settled.justSettled).toBe(true);
    state = store.getState();
    expect(state.totalSummary.totalReceivable).toBe(0);
    expect(state.totalSummary.netWorth).toBe(24_500_000);
    expect(state.currentMonthReport?.totalExpense).toBe(500_000);

    // 3. Daily Huddle (+20 XP & +25 Xu)
    const beforeHuddleCoins = state.companyState!.coins;
    const huddleOutcome = await state.triggerDailyHuddle();
    expect(huddleOutcome.awardedXp).toBe(20);
    expect(huddleOutcome.awardedCoins).toBe(25);
    state = store.getState();
    expect(state.companyState!.coins).toBe(beforeHuddleCoins + 25);
    expect(state.companyState!.lastHuddleDate).toBe(today);

    // 4. Advance to Level 7 (Financial Empire) & purchase cyber neon treasury item
    const progression = new CompanyProgressionService(driver);
    await progression.grantBonusReward(5_000, 1_500);
    await store.getState().refreshAll();

    state = store.getState();
    expect(state.companyState!.level).toBe(7);
    expect(state.companyState!.levelTitle).toBe('Financial Empire');
    expect(state.shopItems).toHaveLength(20);

    await store.getState().purchaseShopItem('item_cyber_neon_treasury');
    state = store.getState();
    expect(state.shopItems.find((i) => i.id === 'item_cyber_neon_treasury')?.owned).toBe(true);

    // 5. Export Backup JSON v3 & restore into a brand-new isolated store
    const backupJson = await store.getState().exportBackupJson();
    const parsed = JSON.parse(backupJson) as { schemaVersion: number };
    expect(parsed.schemaVersion).toBe(BACKUP_SCHEMA_VERSION);

    const store2 = createAppStore();
    storesToClose.push(store2);
    await store2.getState().initApp({ inMemory: true });
    await store2.getState().restoreBackupJson(backupJson);

    const restored = store2.getState();
    expect(restored.companyState?.level).toBe(7);
    expect(restored.companyState?.lastHuddleDate).toBe(today);
    expect(restored.totalSummary.netWorth).toBe(24_500_000);
    expect(restored.shopItems.find((i) => i.id === 'item_cyber_neon_treasury')?.owned).toBe(true);
  });
});
