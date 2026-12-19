import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getTodayIsoDate } from '../../domain/formatters';
import { createAppStore } from '../useAppStore';

describe('useAppStore integration', () => {
  let store = createAppStore();
  const today = getTodayIsoDate();
  const thisMonth = today.slice(0, 7);

  beforeEach(async () => {
    store = createAppStore();
    await store.getState().initApp({ inMemory: true });
  });

  afterEach(async () => {
    await store.getState().closeAppDb();
  });

  it('initializes accounts, categories, company state, and supports quick-add -> edit -> delete lifecycle', async () => {
    let state = store.getState();
    expect(state.isReady).toBe(true);
    expect(state.accounts).toHaveLength(3);
    expect(state.categories).toHaveLength(15);
    expect(state.companyState?.level).toBe(1);

    // Save income +15.000.000 đ
    const emittedJobs: Array<{ floatingText: { text: string } }> = [];
    const unsub = state.subscribeSimulationJobs((job) => emittedJobs.push(job));
    const salary = await state.saveTransaction({
      type: 'INCOME',
      amount: 15_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: today,
      note: 'Lương',
    });
    unsub();

    state = store.getState();
    expect(state.totalSummary.totalAssets).toBe(15_000_000);
    expect(emittedJobs).toHaveLength(1);
    expect(emittedJobs[0].floatingText.text).toBe('+15.000.000 đ');

    // Edit salary to 12.000.000 đ
    await state.saveTransaction(
      {
        type: 'INCOME',
        amount: 12_000_000,
        categoryId: 'cat_inc_salary',
        accountId: 'acc_bank',
        txDate: today,
        note: 'Lương điều chỉnh',
      },
      salary.id
    );
    expect(store.getState().totalSummary.totalAssets).toBe(12_000_000);

    // Delete transaction
    await store.getState().removeTransaction(salary.id);
    expect(store.getState().totalSummary.totalAssets).toBe(0);
    expect(store.getState().historyGroups).toHaveLength(0);
  });

  it('persists hideBalance toggle, filters history, manages budgets, and awards monthly report view once', async () => {
    await store.getState().toggleHideBalance();
    expect(store.getState().settings.hideBalance).toBe(true);

    await store.getState().setSelectedMonth(thisMonth);
    await store.getState().saveBudget('cat_exp_food', 1_000_000);
    await store.getState().saveTransaction({
      type: 'EXPENSE',
      amount: 850_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: today,
      note: 'Tiệc nhóm',
    });

    expect(store.getState().budgets[0].status).toBe('WARNING');

    await store.getState().setHistoryFilter({ searchQuery: 'tiec nhom' });
    expect(store.getState().historyGroups).toHaveLength(1);

    const xpBeforeReport = store.getState().companyState?.xp ?? 0;
    await store.getState().setActiveTab('REPORTS');
    const xpAfterFirstView = store.getState().companyState?.xp ?? 0;
    expect(xpAfterFirstView).toBe(xpBeforeReport + 25);

    await store.getState().setActiveTab('OFFICE');
    await store.getState().setActiveTab('REPORTS');
    expect(store.getState().companyState?.xp).toBe(xpAfterFirstView);
  });

  it('supports shop purchase, quest claiming, PIN lock/unlock, and JSON/CSV export through store', async () => {
    await store.getState().saveTransaction({
      type: 'EXPENSE',
      amount: 35_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: today,
      note: 'Bánh mì',
    });

    // Claim daily_tx_1 quest
    expect(store.getState().claimableQuestCount).toBeGreaterThanOrEqual(2);
    await store.getState().claimQuest('daily_tx_1');
    expect(store.getState().quests.find((q) => q.key === 'daily_tx_1')?.claimed).toBe(true);

    // Purchase Level 1 Bonsai
    await store.getState().purchaseShopItem('item_plant_bonsai');
    expect(store.getState().officeModifiers.equippedItemIds).toContain('item_plant_bonsai');

    // Setup PIN, lock, and unlock
    await store.getState().setupPin('2580');
    expect(store.getState().pinEnabled).toBe(true);
    store.getState().lockApp();
    expect(store.getState().isLocked).toBe(true);
    expect(await store.getState().verifyAndUnlockPin('0000')).toBe(false);
    expect(store.getState().isLocked).toBe(true);
    expect(await store.getState().verifyAndUnlockPin('2580')).toBe(true);
    expect(store.getState().isLocked).toBe(false);

    // Export CSV & JSON
    const csv = await store.getState().exportTransactionsCsv();
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Bánh mì');
    const json = await store.getState().exportBackupJson();
    expect(json).toContain('MY_LITTLE_COMPANY_BACKUP');
  });
});
