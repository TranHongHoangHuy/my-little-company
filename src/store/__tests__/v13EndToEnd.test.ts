import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getTodayIsoDate } from '../../domain/formatters';
import { createAppStore } from '../useAppStore';

describe('v1.3 End-to-End Integration Flow', () => {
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

  it('executes full v1.3 user journey and restores intact via Backup JSON v2', async () => {
    const store = createAppStore();
    storesToClose.push(store);
    await store.getState().initApp({ inMemory: true });
    expect(store.getState().isReady).toBe(true);

    // 1. Custom category
    const customCat = await store.getState().createCategory({
      name: 'Thú cưng',
      type: 'EXPENSE',
      icon: 'heart',
      color: '#EC4899',
    });
    expect(store.getState().categories.some((c) => c.id === customCat.id)).toBe(true);

    // 2. Due recurring salary & 1-tap confirm -> updates balance, 3D job bus & staff stats
    const salaryRec = await store.getState().createRecurringTemplate({
      title: 'Lương tháng',
      type: 'INCOME',
      amount: 20_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      frequency: 'MONTHLY',
      startDate: today,
    });
    expect(store.getState().dueRecurringTemplates.some((r) => r.id === salaryRec.id)).toBe(true);

    const emittedJobs: unknown[] = [];
    const unsub = store.getState().subscribeSimulationJobs((j) => emittedJobs.push(j));
    await store.getState().applyDueRecurring(salaryRec.id);
    unsub();

    let state = store.getState();
    expect(state.totalSummary.totalAssets).toBe(20_000_000);
    expect(emittedJobs.length).toBeGreaterThanOrEqual(1);
    const totalHandled = state.staffStats.reduce((sum, s) => sum + s.handledCount, 0);
    const totalVolume = state.staffStats.reduce((sum, s) => sum + s.handledVolume, 0);
    expect(totalHandled).toBe(1);
    expect(totalVolume).toBe(20_000_000);

    // 3. Create Saving Goal & fund to 100% -> triggers completion & reserved balance
    const goal = await state.createSavingGoal({
      name: 'Mua Laptop Mới',
      targetAmount: 15_000_000,
      accountId: 'acc_bank',
    });
    const alloc = await store.getState().allocateToSavingGoal(goal.id, 15_000_000);
    expect(alloc.justCompleted).toBe(true);
    expect(alloc.goal.progressPct).toBe(100);

    state = store.getState();
    const bankAcc = state.accounts.find((a) => a.id === 'acc_bank')!;
    expect(bankAcc.allocatedGoalAmount).toBe(15_000_000);
    expect(bankAcc.availableBalance).toBe(5_000_000);

    // 4. Advanced Reports: 6-month trend & CEO Report Card
    expect(state.sixMonthTrend).toHaveLength(6);
    expect(state.ceoReportCard).not.toBeNull();
    expect(state.ceoReportCard!.completedGoalsCount).toBe(1);
    expect(state.ceoReportCard!.savingsRatePct).toBe(100);
    expect(['S', 'A']).toContain(state.ceoReportCard!.grade);

    // 5. Claim unlocked achievements -> reach at least Level 2 & enough Xu
    for (const achId of ['ach_first_tx', 'ach_first_goal', 'ach_goal_100', 'ach_recurring_1']) {
      await store.getState().claimAchievement(achId);
    }
    state = store.getState();
    expect(state.companyState!.level).toBeGreaterThanOrEqual(2);
    expect(state.companyState!.coins).toBeGreaterThanOrEqual(150);

    // 6. Buy VIP Accessories Pack & customize staff_minh crown
    await store.getState().purchaseShopItem('item_vip_accessories');
    await store.getState().setStaffAccessory('staff_minh', 'crown');

    state = store.getState();
    expect(state.shopItems.find((i) => i.id === 'item_vip_accessories')?.owned).toBe(true);
    expect(state.staffStats.find((s) => s.staffId === 'staff_minh')?.customAccessory).toBe(
      'crown'
    );

    // 7. Cycle lighting mode AUTO -> DAY -> SUNSET -> NIGHT
    expect(state.settings.lightingMode).toBe('AUTO');
    await store.getState().cycleLightingMode();
    await store.getState().cycleLightingMode();
    await store.getState().cycleLightingMode();
    expect(store.getState().settings.lightingMode).toBe('NIGHT');

    // 8. Export Backup JSON v2 & restore cleanly into a brand-new isolated store
    const backupJson = await store.getState().exportBackupJson();

    const store2 = createAppStore();
    storesToClose.push(store2);
    await store2.getState().initApp({ inMemory: true });
    await store2.getState().restoreBackupJson(backupJson);

    const restored = store2.getState();
    expect(restored.categories.some((c) => c.name === 'Thú cưng')).toBe(true);
    expect(restored.savingGoals).toHaveLength(1);
    expect(restored.savingGoals[0].completed).toBe(true);
    expect(restored.recurringTemplates).toHaveLength(1);
    expect(restored.achievements.find((a) => a.id === 'ach_goal_100')?.claimed).toBe(true);
    expect(restored.staffStats.find((s) => s.staffId === 'staff_minh')?.customAccessory).toBe(
      'crown'
    );
    expect(restored.settings.lightingMode).toBe('NIGHT');
  });
});
