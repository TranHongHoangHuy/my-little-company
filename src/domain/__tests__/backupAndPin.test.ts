import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppDatabase, type AppDatabase } from '../../db/database';
import { AccountService } from '../accountService';
import { BackupService } from '../backupService';
import { BudgetService } from '../budgetService';
import { CompanyProgressionService } from '../companyProgressionService';
import { LedgerService } from '../ledgerService';
import { PinSecurityService } from '../pinSecurityService';
import { QuestService } from '../questService';
import { ShopService } from '../shopService';

describe('Phase 6 BackupService & PinSecurityService (TDD)', () => {
  let db: AppDatabase;
  let accounts: AccountService;
  let progression: CompanyProgressionService;
  let ledger: LedgerService;
  let budgets: BudgetService;
  let shop: ShopService;
  let quests: QuestService;
  let backup: BackupService;
  let pinService: PinSecurityService;

  beforeEach(async () => {
    db = await createAppDatabase({ inMemory: true });
    accounts = new AccountService(db.driver);
    progression = new CompanyProgressionService(db.driver);
    ledger = new LedgerService(db.driver, progression);
    budgets = new BudgetService(db.driver);
    shop = new ShopService(db.driver, progression);
    quests = new QuestService(db.driver, progression);
    backup = new BackupService(db.driver);
    pinService = new PinSecurityService(db.driver);
  });

  afterEach(async () => {
    await db.close();
  });

  it('sets up, verifies, changes, and disables 4-6 digit SHA-256 PIN', async () => {
    expect(await pinService.hasPin()).toBe(false);
    await expect(pinService.setupPin('12')).rejects.toThrow();
    await expect(pinService.setupPin('abcd')).rejects.toThrow();

    await pinService.setupPin('2580');
    expect(await pinService.hasPin()).toBe(true);
    expect(await pinService.getPinLength()).toBe(4);
    expect(await pinService.verifyPin('2580')).toBe(true);
    expect(await pinService.verifyPin('0000')).toBe(false);

    await expect(pinService.changePin('9999', '135790')).rejects.toThrow();
    await pinService.changePin('2580', '135790');
    expect(await pinService.getPinLength()).toBe(6);
    expect(await pinService.verifyPin('135790')).toBe(true);
    expect(await pinService.verifyPin('2580')).toBe(false);

    await expect(pinService.disablePin('111111')).rejects.toThrow();
    await pinService.disablePin('135790');
    expect(await pinService.hasPin()).toBe(false);
  });

  it('exports and restores full financial + 3D company JSON while preserving local PIN and rolling back corrupt payloads', async () => {
    await pinService.setupPin('2468');
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 15_000_000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: '2026-12-02',
      note: 'Lương T12',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 35_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-02',
      note: 'Cà phê sáng',
    });
    await budgets.upsertBudget('cat_exp_food', '2026-12', 2_000_000);
    await shop.purchaseItem('item_plant_bonsai');
    await quests.claimQuest('daily_tx_1', '2026-12-02');

    const jsonSnapshot = await backup.exportBackupJson();
    expect(jsonSnapshot).not.toContain('pin_hash');

    // Corrupt restore attempt must fail AND leave existing 14.965.000 đ intact
    await expect(backup.restoreBackupJson('{bad json')).rejects.toThrow();
    await expect(
      backup.restoreBackupJson(
        JSON.stringify({ format: 'WRONG', schemaVersion: 1, accounts: [] })
      )
    ).rejects.toThrow();
    expect((await accounts.getTotalSummary()).totalAssets).toBe(14_965_000);

    // Wipe database completely into a fresh instance, set a different PIN, then restore
    const db2 = await createAppDatabase({ inMemory: true });
    try {
      const pin2 = new PinSecurityService(db2.driver);
      const backup2 = new BackupService(db2.driver);
      const acc2 = new AccountService(db2.driver);
      const shop2 = new ShopService(db2.driver, new CompanyProgressionService(db2.driver));

      await pin2.setupPin('7777');
      const result = await backup2.restoreBackupJson(jsonSnapshot);
      expect(result.accountCount).toBe(3);
      expect(result.transactionCount).toBe(2);
      expect((await acc2.getTotalSummary()).totalAssets).toBe(14_965_000);
      expect((await shop2.listItems()).find((i) => i.id === 'item_plant_bonsai')?.owned).toBe(true);
      // Local PIN preserved!
      expect(await pin2.verifyPin('7777')).toBe(true);
    } finally {
      await db2.close();
    }
  });

  it('exports UTF-8 BOM Vietnamese CSV and neutralizes Excel formula injection', async () => {
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 45_000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-12-02',
      note: '=SUM(A1), Cơm trưa',
    });

    const csv = await backup.exportTransactionsCsv();
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('Ngày,Loại giao dịch,Danh mục,Tài khoản,Tài khoản đích,Số tiền (VNĐ),Ghi chú');
    expect(csv).toContain('Chi tiêu,Ăn uống,Tiền mặt,,45000,"\'=SUM(A1), Cơm trưa"');
  });
});
