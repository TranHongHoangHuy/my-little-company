import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppDatabase, type AppDatabase } from '../../db/database';
import { BudgetService } from '../budgetService';
import { CompanyProgressionService } from '../companyProgressionService';
import { getIsoWeekInfo } from '../formatters';
import { LedgerService } from '../ledgerService';
import { QuestService } from '../questService';
import { ShopService } from '../shopService';

describe('Phase 5 ShopService & QuestService (TDD)', () => {
  let db: AppDatabase;
  let progression: CompanyProgressionService;
  let ledger: LedgerService;
  let budgets: BudgetService;
  let shop: ShopService;
  let quests: QuestService;

  beforeEach(async () => {
    db = await createAppDatabase({ inMemory: true });
    progression = new CompanyProgressionService(db.driver);
    ledger = new LedgerService(db.driver, progression);
    budgets = new BudgetService(db.driver);
    shop = new ShopService(db.driver, progression);
    quests = new QuestService(db.driver, progression);
  });

  afterEach(async () => {
    await db.close();
  });

  it('computes ISO week ranges cleanly across year boundaries', () => {
    const w = getIsoWeekInfo('2026-12-02'); // Wednesday
    expect(w.startDate).toBe('2026-11-30');
    expect(w.endDate).toBe('2026-12-06');
    expect(w.weekKey).toMatch(/^2026-W\d{2}$/);
  });

  it('lists 12 catalog items, enforces level & coin gates, and computes office modifiers', async () => {
    let items = await shop.listItems();
    expect(items).toHaveLength(12);

    // Level 2 item blocked at Level 1
    await expect(shop.purchaseItem('item_desk_lamp')).rejects.toThrow(/Cấp 2/);

    // Purchase Level 1 Bonsai (40 Xu out of 100 starting Xu)
    const purchased = await shop.purchaseItem('item_plant_bonsai');
    expect(purchased.owned).toBe(true);
    expect(purchased.equipped).toBe(true);

    const stateAfter = await progression.getState();
    expect(stateAfter.coins).toBe(60);

    // Cannot double-buy
    await expect(shop.purchaseItem('item_plant_bonsai')).rejects.toThrow();

    // Insufficient coins for 80 Xu item
    await expect(shop.purchaseItem('item_wall_art')).rejects.toThrow(/Xu/);

    // Unlock Level 2 & grant coins, buy staff + speed upgrade
    await progression.grantBonusReward(200, 400);
    await shop.purchaseItem('item_hire_specialist');
    await shop.purchaseItem('item_desk_lamp');

    const mods = await shop.getOfficeModifiers(7);
    expect(mods.effectiveMaxStaff).toBe(8);
    expect(mods.equipmentSpeedFactor).toBeCloseTo(1.06, 5);
    expect(mods.equippedItemIds).toContain('item_plant_bonsai');

    // Unequip removes bonus
    await shop.toggleEquip('item_desk_lamp', false);
    const modsAfter = await shop.getOfficeModifiers(7);
    expect(modsAfter.equipmentSpeedFactor).toBe(1);
  });

  it('tracks daily & weekly quests live, claims rewards once per period, and resets on a new day', async () => {
    const day1 = '2026-12-02';
    const day2 = '2026-12-03';

    await budgets.upsertBudget('cat_exp_food', '2026-12', 1_000_000);

    // Log 3 transactions on day1 (1 with note)
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 35_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: day1,
      note: 'Cà phê',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 50_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: day1,
    });
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 1_000_000,
      categoryId: 'cat_inc_bonus',
      accountId: 'acc_bank',
      txDate: day1,
    });

    const listDay1 = await quests.listQuests(day1);
    const q1 = listDay1.find((q) => q.key === 'daily_tx_1')!;
    const q3 = listDay1.find((q) => q.key === 'daily_tx_3')!;
    const qNote = listDay1.find((q) => q.key === 'daily_note')!;
    const qBudget = listDay1.find((q) => q.key === 'weekly_budget_ok')!;

    expect(q1.claimable).toBe(true);
    expect(q3.claimable).toBe(true);
    expect(qNote.claimable).toBe(true);
    expect(qBudget.claimable).toBe(true);

    const coinsBefore = (await progression.getState()).coins;
    const reward = await quests.claimQuest('daily_tx_3', day1);
    expect(reward.awardedXp).toBe(25);
    expect(reward.awardedCoins).toBe(30);
    expect((await progression.getState()).coins).toBe(coinsBefore + 30);

    // Cannot claim twice on same day
    await expect(quests.claimQuest('daily_tx_3', day1)).rejects.toThrow();

    // Next day resets daily progress while keeping weekly quest progress
    const listDay2 = await quests.listQuests(day2);
    expect(listDay2.find((q) => q.key === 'daily_tx_3')?.progress).toBe(0);
    expect(listDay2.find((q) => q.key === 'weekly_tx_10')?.progress).toBe(3);

    // Exceeding budget disqualifies weekly_budget_ok
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 1_200_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_bank',
      txDate: day2,
    });
    const listAfterExceed = await quests.listQuests(day2);
    expect(listAfterExceed.find((q) => q.key === 'weekly_budget_ok')?.claimable).toBe(false);
  });
});
