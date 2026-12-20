import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createAppDatabase, type AppDatabase } from '../../db/database';
import { LATEST_SCHEMA_VERSION } from '../../db/migrations';
import { BackupService, BACKUP_SCHEMA_VERSION } from '../backupService';
import { CompanyProgressionService } from '../companyProgressionService';
import { LedgerService } from '../ledgerService';
import { MerchantLearningService } from '../merchantLearningService';
import { QuickTemplateService } from '../quickTemplateService';
import { ReportService } from '../reportService';
import { StaffStatsService } from '../staffStatsService';

describe('v2.4 Finance, Schema v5, Templates, Split, Tags, Search, Annual Report & Merchant Learning', () => {
  let db: AppDatabase;
  let ledger: LedgerService;
  let templates: QuickTemplateService;
  let learning: MerchantLearningService;
  let reports: ReportService;
  let staffStats: StaffStatsService;
  let backup: BackupService;

  beforeEach(async () => {
    db = await createAppDatabase({ inMemory: true });
    const progression = new CompanyProgressionService(db.driver);
    staffStats = new StaffStatsService(db.driver);
    ledger = new LedgerService(db.driver, progression, undefined, staffStats);
    templates = new QuickTemplateService(db.driver);
    learning = new MerchantLearningService(db.driver);
    reports = new ReportService(db.driver);
    backup = new BackupService(db.driver);
  });

  afterEach(async () => {
    await db.close();
  });

  it('migrates cleanly to schema v5 and supports Backup v5 round-trip', async () => {
    expect(LATEST_SCHEMA_VERSION).toBe(5);
    expect(BACKUP_SCHEMA_VERSION).toBe(5);

    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 120000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      txDate: '2026-03-10',
      note: 'Lẩu cùng bạn',
      tags: ['#DaLat2026', 'DuLich'],
    });
    await templates.createTemplate({
      title: 'Cà phê sáng',
      type: 'EXPENSE',
      amount: 35000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_cash',
      note: 'Cà phê sữa đá',
      tags: ['cafe'],
    });
    await learning.learnRule('Highlands Coffee', 'cat_exp_food');
    await staffStats.updateStaffProfile('staff_tuan', {
      customName: 'Minh Quân',
      customArchetype: 'CHEERFUL_HOST',
    });

    const json = await backup.exportBackupJson();
    expect(json).toContain('"schemaVersion": 5');

    const db2 = await createAppDatabase({ inMemory: true });
    try {
      const b2 = new BackupService(db2.driver);
      await b2.restoreBackupJson(json);

      const tpls2 = await new QuickTemplateService(db2.driver).listTemplates();
      expect(tpls2).toHaveLength(1);
      expect(tpls2[0].title).toBe('Cà phê sáng');

      const rule2 = await new MerchantLearningService(db2.driver).findLearnedCategory('Highlands Coffee Q1');
      expect(rule2?.categoryId).toBe('cat_exp_food');

      const st2 = await new StaffStatsService(db2.driver).listStaffStats();
      const tuan = st2.find((s) => s.staffId === 'staff_tuan');
      expect(tuan?.name).toBe('Minh Quân');
      expect(tuan?.customArchetype).toBe('CHEERFUL_HOST');

      const txs2 = await new LedgerService(db2.driver, new CompanyProgressionService(db2.driver)).queryTransactions({
        scope: 'ALL',
        tag: 'DaLat2026',
      });
      expect(txs2[0].items[0].tags).toContain('DaLat2026');
    } finally {
      await db2.close();
    }
  });

  it('creates split transactions sharing splitGroupId and supports all-time filtered search', async () => {
    const parts = await ledger.createSplitTransactions([
      {
        type: 'EXPENSE',
        amount: 350000,
        categoryId: 'cat_exp_food',
        accountId: 'acc_bank',
        txDate: '2025-11-05',
        note: 'Siêu thị BigC',
        tags: ['sieu-thi'],
      },
      {
        type: 'EXPENSE',
        amount: 150000,
        categoryId: 'cat_exp_shopping',
        accountId: 'acc_bank',
        txDate: '2025-11-05',
        note: 'Siêu thị BigC',
        tags: ['sieu-thi'],
      },
    ]);

    expect(parts).toHaveLength(2);
    expect(parts[0].splitGroupId).toBeTruthy();
    expect(parts[0].splitGroupId).toBe(parts[1].splitGroupId);

    const monthScoped = await ledger.queryTransactions({
      scope: 'MONTH',
      monthKey: '2026-12',
      searchQuery: 'BigC',
    });
    expect(monthScoped).toHaveLength(0);

    const allTime = await ledger.queryTransactions({
      scope: 'ALL',
      searchQuery: 'BigC',
      categoryId: 'cat_exp_shopping',
    });
    expect(allTime).toHaveLength(1);
    expect(allTime[0].items[0].amount).toBe(150000);

    const tags = await ledger.listRecentTags();
    expect(tags).toContain('sieu-thi');
  });

  it('computes 12-month AnnualReport with tag spending breakdown', async () => {
    await ledger.createTransaction({
      type: 'INCOME',
      amount: 20000000,
      categoryId: 'cat_inc_salary',
      accountId: 'acc_bank',
      txDate: '2026-01-05',
      note: 'Lương T1',
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 4500000,
      categoryId: 'cat_exp_food',
      accountId: 'acc_bank',
      txDate: '2026-01-12',
      note: 'Ăn uống Tết',
      tags: ['Tet2026'],
    });
    await ledger.createTransaction({
      type: 'EXPENSE',
      amount: 1500000,
      categoryId: 'cat_exp_transport',
      accountId: 'acc_cash',
      txDate: '2026-06-20',
      note: 'Vé tàu',
      tags: ['Tet2026'],
    });

    const annual = await reports.getAnnualReport(2026);
    expect(annual.months).toHaveLength(12);
    expect(annual.totalIncome).toBe(20000000);
    expect(annual.totalExpense).toBe(6000000);
    expect(annual.netSavings).toBe(14000000);
    expect(annual.tagBreakdown[0]).toEqual({ tag: 'Tet2026', amount: 6000000, count: 2 });
  });

  it('learns and matches merchant-to-category rules regardless of Vietnamese tones', async () => {
    await learning.learnRule('Bách Hóa Xanh', 'cat_exp_food');
    const hit = await learning.findLearnedCategory('bach hoa xanh quan 7');
    expect(hit?.categoryId).toBe('cat_exp_food');
    expect(hit?.hitCount).toBe(1);

    await learning.learnRule('Bách Hóa Xanh', 'cat_exp_shopping');
    const updated = await learning.findLearnedCategory('Bách Hóa Xanh');
    expect(updated?.categoryId).toBe('cat_exp_shopping');
    expect(updated?.hitCount).toBe(2);
  });
});
