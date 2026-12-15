import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  LIGHTING_PRESETS,
  resolveEffectiveLighting,
} from '../../components/office3d/lightingPresets';
import { createAppDatabase, type AppDatabase } from '../../db/database';
import {
  findPathToPoint,
  pathCrossesAnyObstacle,
  pathCrossesAnyWall,
} from '../../simulation/navigation';
import { buildOfficeTierLayout, chairObstacleId } from '../../simulation/officeLayout';
import { OfficeSimulationWorld } from '../../simulation/officeWorld';
import { AccountService } from '../accountService';
import { ACHIEVEMENT_CATALOG, AchievementService } from '../achievementService';
import { BackupService } from '../backupService';
import { BudgetService } from '../budgetService';
import { CompanyProgressionService } from '../companyProgressionService';
import { LedgerService } from '../ledgerService';
import { RecurringService } from '../recurringService';
import { SavingGoalService } from '../savingGoalService';
import { SettingsService } from '../settingsService';
import { SHOP_CATALOG, ShopService } from '../shopService';
import { SimulationBus } from '../simulationBus';
import { StaffStatsService } from '../staffStatsService';

describe('v1.3 Part 5 & Part 6 — Achievements, Seasonal Shop, Staff Career & Living 3D World', () => {
  let db: AppDatabase;
  let accounts: AccountService;
  let progression: CompanyProgressionService;
  let staffStats: StaffStatsService;
  let ledger: LedgerService;
  let budgets: BudgetService;
  let savingGoals: SavingGoalService;
  let recurring: RecurringService;
  let shop: ShopService;
  let achievements: AchievementService;
  let backup: BackupService;
  let settings: SettingsService;

  beforeEach(async () => {
    db = await createAppDatabase({ inMemory: true });
    accounts = new AccountService(db.driver);
    progression = new CompanyProgressionService(db.driver);
    staffStats = new StaffStatsService(db.driver);
    const bus = new SimulationBus();
    ledger = new LedgerService(db.driver, progression, bus, staffStats);
    budgets = new BudgetService(db.driver);
    savingGoals = new SavingGoalService(db.driver, accounts, progression, bus);
    recurring = new RecurringService(db.driver, ledger);
    shop = new ShopService(db.driver, progression);
    achievements = new AchievementService(db.driver, progression);
    backup = new BackupService(db.driver);
    settings = new SettingsService(db.driver);
  });

  afterEach(async () => {
    await db.close();
  });

  it('unlocks achievements across milestones, prevents duplicate claims, and awards XP + Coins', async () => {
    const initial = await achievements.listAchievements();
    expect(initial).toHaveLength(ACHIEVEMENT_CATALOG.length);
    expect(initial.every((a) => !a.unlocked)).toBe(true);

    // 1. First transaction, consecutive streak 3 days, budget, goal 100%, recurring, shop x3, level 5
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 12_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: '2026-12-01',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 100_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-02',
    });
    await budgets.upsertBudget('cat_exp_food', '2026-12', 2_000_000);

    const goal = await savingGoals.createGoal({
      name: 'Quỹ Dự Phòng',
      targetAmount: 1_000_000,
      accountId: 'acc_bank',
    });
    await savingGoals.allocateToGoal(goal.id, 1_000_000);

    await recurring.createTemplate({
      title: 'Tiền trọ',
      type: 'EXPENSE',
      amount: 3_000_000,
      categoryId: 'cat_exp_housing',
      accountId: 'acc_bank',
      frequency: 'MONTHLY',
      startDate: '2026-12-25',
    });

    await progression.grantBonusReward(1600, 800);
    await shop.purchaseItem('item_plant_bonsai');
    await shop.purchaseItem('item_mid_autumn');
    await shop.purchaseItem('item_ceo_desk');

    const listAfter = await achievements.listAchievements();
    const byId = new Map(listAfter.map((a) => [a.id, a]));

    expect(byId.get('ach_first_tx')?.claimable).toBe(true);
    expect(byId.get('ach_first_budget')?.claimable).toBe(true);
    expect(byId.get('ach_first_goal')?.claimable).toBe(true);
    expect(byId.get('ach_goal_100')?.claimable).toBe(true);
    expect(byId.get('ach_recurring_1')?.claimable).toBe(true);
    expect(byId.get('ach_shop_3')?.claimable).toBe(true);
    expect(byId.get('ach_level_5')?.claimable).toBe(true);
    expect(byId.get('ach_tx_25')?.unlocked).toBe(false);

    const coinsBefore = (await progression.getState()).coins;
    const reward = await achievements.claimAchievement('ach_goal_100');
    expect(reward.awardedXp).toBe(55);
    expect(reward.awardedCoins).toBe(75);
    expect((await progression.getState()).coins).toBe(coinsBefore + 75);

    // Prevent claiming twice
    await expect(achievements.claimAchievement('ach_goal_100')).rejects.toThrow();

    // Even if budget is deleted, unlocked achievement remains unlocked
    await budgets.deleteBudget('cat_exp_food', '2026-12');
    const afterDelete = await achievements.listAchievements();
    expect(afterDelete.find((a) => a.id === 'ach_first_budget')?.unlocked).toBe(true);
  });

  it('tracks staff transaction stats automatically, gates VIP accessories, and survives Backup v2 restore', async () => {
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 8_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: '2026-12-03',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 150_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-03',
    });

    const statsBeforeVip = await staffStats.listStaffStats();
    const totalHandled = statsBeforeVip.reduce((s, x) => s + x.handledCount, 0);
    const totalVolume = statsBeforeVip.reduce((s, x) => s + x.handledVolume, 0);
    expect(totalHandled).toBe(2);
    expect(totalVolume).toBe(8_150_000);

    // VIP accessory locked until item_vip_accessories is purchased
    await expect(staffStats.setCustomAccessory('staff_minh', 'crown')).rejects.toThrow(/VIP/);

    // Unlock Level 2 & purchase VIP pack + seasonal items
    await progression.grantBonusReward(250, 700);
    await shop.purchaseItem('item_vip_accessories');
    await shop.purchaseItem('item_christmas_tree');

    const updatedMinh = await staffStats.setCustomAccessory('staff_minh', 'crown');
    expect(updatedMinh.effectiveAccessory).toBe('crown');

    const mods = await shop.getOfficeModifiers(7);
    expect(mods.equippedItemIds).toContain('item_christmas_tree');
    expect(mods.equipmentSpeedFactor).toBeCloseTo(1.04, 5);

    // Persist through settings & Backup v2 restore
    await settings.setSetting('lighting_mode', 'NIGHT');
    expect((await settings.getSettings()).lightingMode).toBe('NIGHT');

    const json = await backup.exportBackupJson();
    await backup.restoreBackupJson(json);

    const restoredStats = await staffStats.listStaffStats();
    const restoredMinh = restoredStats.find((s) => s.staffId === 'staff_minh')!;
    expect(restoredMinh.customAccessory).toBe('crown');
    expect(restoredStats.reduce((s, x) => s + x.handledVolume, 0)).toBe(8_150_000);
  });

  it('resolves Day / Sunset / Night lighting presets accurately for AUTO and manual overrides', () => {
    expect(resolveEffectiveLighting('DAY', new Date(2026, 11, 3, 22, 0))).toBe('DAY');
    expect(resolveEffectiveLighting('SUNSET', new Date(2026, 11, 3, 10, 0))).toBe('SUNSET');
    expect(resolveEffectiveLighting('NIGHT', new Date(2026, 11, 3, 12, 0))).toBe('NIGHT');

    expect(resolveEffectiveLighting('AUTO', new Date(2026, 11, 3, 9, 30))).toBe('DAY');
    expect(resolveEffectiveLighting('AUTO', new Date(2026, 11, 3, 17, 15))).toBe('SUNSET');
    expect(resolveEffectiveLighting('AUTO', new Date(2026, 11, 3, 21, 0))).toBe('NIGHT');
    expect(resolveEffectiveLighting('AUTO', new Date(2026, 11, 3, 4, 45))).toBe('NIGHT');

    expect(LIGHTING_PRESETS.NIGHT.lampEmissiveBoost).toBeGreaterThan(
      LIGHTING_PRESETS.DAY.lampEmissiveBoost
    );
    expect(LIGHTING_PRESETS.NIGHT.ambientIntensity).toBeGreaterThanOrEqual(0.5);
    expect(LIGHTING_PRESETS.NIGHT.indoorCeilingIntensity).toBeGreaterThan(0);
    expect(LIGHTING_PRESETS.NIGHT.fixturesLit).toBe(true);
    expect(LIGHTING_PRESETS.NIGHT.screenEmissiveBoost).toBeGreaterThan(
      LIGHTING_PRESETS.DAY.screenEmissiveBoost
    );
    expect(LIGHTING_PRESETS.DAY.fixturesLit).toBe(false);
  });

  it('keeps A* paths clear across all 3 tiers when all 20 shop items are equipped and celebrates goals in 3D', () => {
    const allItemIds = new Set(SHOP_CATALOG.map((i) => i.id));
    expect(allItemIds.size).toBe(20);

    for (const [level, staffCount] of [
      [1, 5],
      [2, 7],
      [5, 10],
    ] as const) {
      const layout = buildOfficeTierLayout(level, staffCount, allItemIds);
      const destinations = [
        layout.breakFacilities[0].primarySlot,
        layout.breakFacilities[1].primarySlot,
        layout.jobStationSlots.RECEPTION_DESK[0],
        layout.jobStationSlots.ACCOUNTING_DESK[0],
        layout.jobStationSlots.TREASURY_SERVER[0],
        layout.jobStationSlots.VAULT_SHELF[0],
      ];

      for (const ws of layout.workstations) {
        for (const dest of destinations) {
          const path = [ws.seatPos, ...findPathToPoint(ws.seatPos, dest, layout)];
          expect(path.length).toBeGreaterThanOrEqual(2);
          expect(
            pathCrossesAnyObstacle(path, layout.obstacles, 0.05, chairObstacleId(ws.stationId))
          ).toBe(false);
          expect(pathCrossesAnyWall(path, layout.interiorWalls)).toBe(false);
        }
      }
    }

    const world = new OfficeSimulationWorld(5, 1);
    world.setSavingGoals([
      { id: 'g1', progressPct: 45, color: '#3B82F6', completed: false },
      { id: 'g2', progressPct: 100, color: '#10B981', completed: true },
    ]);
    expect(world.goalVisuals).toHaveLength(2);
    expect(world.goalVisuals[0].completed).toBe(true);

    world.triggerGoalCelebration();
    expect(world.vaultBounceAmplitude).toBe(1);
    expect(world.sparkleBursts.length).toBeGreaterThanOrEqual(1);
    expect(world.agents.every((a) => a.animState === 'CELEBRATE')).toBe(true);
  });
});
